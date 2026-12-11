import { randomUUID } from "node:crypto";
import { Kafka, KafkaJSError, Partitioners, type KafkaMessage } from "kafkajs";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { createLogger } from "@orderflow/logger";
import { item, transaction } from "./index";

export const topics = [
  "order.created",
  "order.confirmed",
  "order.cancelled",
  "inventory.reserved",
  "inventory.failed",
  "inventory.released",
  "payment.completed",
  "payment.failed",
  "payment.refunded",
  "notification.requested",
] as const;
type Topic = (typeof topics)[number];
const status = z.enum(["CONFIRMED", "CANCELLED"]);
export const eventEnvelope = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  userId: z.uuid(),
  correlationId: z.string().max(80),
  items: z
    .array(item)
    .min(1)
    .max(50)
    .refine(
      (items) =>
        new Set(items.map(({ productId }) => productId)).size === items.length,
    ),
  total: z.number().int().min(1).max(1_000_000_000),
  simulation: z.enum(["success", "failure"]),
  outcome: status.optional(),
});
export type Event = z.infer<typeof eventEnvelope>;
type Handler = (db: PoolClient, topic: Topic, event: Event) => Promise<void>;

const kafka = () =>
  new Kafka({
    clientId: "orderflow",
    brokers: (process.env.KAFKA_BROKERS ?? "localhost:9092").split(","),
  });

export async function enqueue(
  db: PoolClient,
  topic: Topic,
  payload: Omit<Event, "id">,
) {
  const value = { ...payload, id: randomUUID() };
  await db.query("INSERT INTO outbox(id, topic, payload) VALUES($1,$2,$3)", [
    value.id,
    topic,
    value,
  ]);
}

export async function provisionTopics() {
  const admin = kafka().admin();
  await admin.connect();
  try {
    const existing = new Set(await admin.listTopics());
    const missing = [...topics, "orderflow.dead-letter"].filter((topic) => !existing.has(topic));
    if (!missing.length) return;
    await admin.createTopics({
      topics: missing.map((topic) => ({
        topic,
        numPartitions: 1,
        replicationFactor: 1,
      })),
    });
  } finally {
    await admin.disconnect();
  }
}

function decode(message: KafkaMessage) {
  try {
    const payload: unknown = JSON.parse(message.value?.toString() ?? "");
    return eventEnvelope.safeParse(payload);
  } catch {
    return undefined;
  }
}

export async function startEvents(
  name: string,
  pool: Pool,
  subscriptions: readonly Topic[],
  handler: Handler,
  publish = true,
) {
  const logger = createLogger(name);
  const broker = kafka();
  const producer = broker.producer({ allowAutoTopicCreation: false, createPartitioner: Partitioners.DefaultPartitioner });
  const consumer = broker.consumer({
    groupId: `orderflow-${name}`,
    sessionTimeout: 15_000,
    allowAutoTopicCreation: false,
  });
  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topics: [...subscriptions], fromBeginning: true });
  await consumer.run({
    partitionsConsumedConcurrently: name === "inventory" ? 2 : 1,
    eachMessage: async ({ topic, partition, message }) => {
      const decoded = decode(message);
      const parsed = z.enum(topics).safeParse(topic);
      if (
        !decoded?.success ||
        !parsed.success ||
        (topic === "notification.requested" && !decoded.data.outcome)
      ) {
        await producer.send({
          topic: "orderflow.dead-letter",
          messages: [
            {
              key: `${topic}:${partition}:${message.offset}`,
              value: JSON.stringify({
                topic,
                partition,
                offset: message.offset,
                reason: "Invalid envelope",
              }),
            },
          ],
        });
        return;
      }
      const value = decoded.data;
      try {
        await transaction(pool, async (db) => {
          const inserted = await db.query(
            "INSERT INTO inbox(id) VALUES($1) ON CONFLICT DO NOTHING",
            [value.id],
          );
          if (inserted.rowCount) await handler(db, parsed.data, value);
        });
      } catch (error) {
        logger.warn(
          { topic, eventId: value.id, correlationId: value.correlationId, errorType: error instanceof Error ? error.name : "unknown" },
          "Handler failed. Kafka will retry the uncommitted event.",
        );
        throw new KafkaJSError("Database handler failed", { retriable: true });
      }
      logger.debug(
        { topic, eventId: value.id, correlationId: value.correlationId },
        "Event handled",
      );
    },
  });

  if (!publish) return;
  async function relay() {
    let delay = 300;
    try {
      await transaction(pool, async (db) => {
        const { rows } = await db.query<{
          id: string;
          topic: Topic;
          payload: Event;
        }>(
          "SELECT id, topic, payload FROM outbox WHERE published_at IS NULL ORDER BY sequence LIMIT 20 FOR UPDATE SKIP LOCKED",
        );
        for (const record of rows) {
          await producer.send({
            topic: record.topic,
            messages: [
              {
                key: record.payload.orderId,
                value: JSON.stringify(record.payload),
                headers: { "x-request-id": record.payload.correlationId },
              },
            ],
          });
          await db.query("UPDATE outbox SET published_at=now() WHERE id=$1", [
            record.id,
          ]);
        }
      });
    } catch (error) {
      logger.warn(
        { errorType: error instanceof Error ? error.name : "unknown" },
        "Outbox relay will retry",
      );
      delay = 2000;
    } finally {
      setTimeout(() => {
        void relay();
      }, delay);
    }
  }
  void relay();
}
