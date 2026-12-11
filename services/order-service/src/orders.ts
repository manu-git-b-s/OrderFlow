import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { HttpError, item, transaction } from "../../../packages/platform/src";
import { enqueue, type Event } from "../../../packages/platform/src/events";

const quoteSchema = z.object({ data: z.array(z.object({
  id: z.uuid(), name: z.string(), price: z.number().int().min(1).max(200_000),
})) });
const cartSchema = z.object({ data: z.array(item).max(50) });

interface Checkout {
  userId: string;
  key: string;
  simulation: Event["simulation"];
  authorization: string;
  correlationId: string;
}

async function readService(url: string, checkout: Checkout, body?: object): Promise<unknown> {
  const headers = { authorization: checkout.authorization, "x-request-id": checkout.correlationId, "content-type": "application/json" };
  try {
    const response = await fetch(url, {
      headers,
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) return await response.json();
  } catch {
    // Transport and decoding failures use the same retryable response.
  }
  throw new HttpError(503, "Checkout dependency temporarily unavailable");
}

export function orderResource(pool: Pool) {
  return {
    async checkout(input: Checkout) {
      const whereKey = [input.userId, input.key];
      const existing = await pool.query("SELECT * FROM orders WHERE user_id=$1 AND idempotency_key=$2", whereKey);
      if (existing.rowCount) return existing.rows[0];
      const cart = (process.env.CART_SERVICE_URL ?? "http://127.0.0.1:4003").replace(/\/$/, "");
      const products = (process.env.PRODUCT_SERVICE_URL ?? "http://127.0.0.1:4002").replace(/\/$/, "");
      const { data: items } = cartSchema.parse(await readService(cart, input));
      if (!items.length) throw new HttpError(409, "Cart is empty");
      const { data: prices } = quoteSchema.parse(await readService(`${products}/quote`, input, {
        ids: items.map(({ productId }) => productId),
      }));
      const byId = new Map(prices.map((product) => [product.id, product]));
      const snapshot = items.map((entry) => {
        const product = byId.get(entry.productId);
        if (!product) throw new HttpError(409, "A cart product is no longer available");
        return { ...entry, name: product.name, unitPrice: product.price };
      });
      const total = snapshot.reduce((sum, entry) => sum + entry.unitPrice * entry.quantity, 0);
      return transaction(pool, async (db) => {
        const orderId = randomUUID();
        const result = await db.query(
          `INSERT INTO orders(id,user_id,idempotency_key,simulation,items,total)
           VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING *`,
          [orderId, ...whereKey, input.simulation, JSON.stringify(snapshot), total],
        );
        if (!result.rowCount) {
          return (await db.query("SELECT * FROM orders WHERE user_id=$1 AND idempotency_key=$2", whereKey)).rows[0];
        }
        await enqueue(db, "order.created", {
          orderId, userId: input.userId, correlationId: input.correlationId,
          items, total, simulation: input.simulation,
        });
        return result.rows[0];
      });
    },

    async list(userId: string, isAdmin: boolean, page: number) {
      return (await pool.query(
        "SELECT id,user_id,items,total,status,created_at FROM orders WHERE ($2 OR user_id=$1) ORDER BY created_at DESC,id DESC LIMIT 50 OFFSET $3",
        [userId, isAdmin, (page - 1) * 50],
      )).rows;
    },

    async get(id: string, userId: string, isAdmin: boolean) {
      const { rows } = await pool.query(
        "SELECT id,user_id,items,total,status,created_at FROM orders WHERE id=$1 AND ($3 OR user_id=$2)",
        [id, userId, isAdmin],
      );
      if (!rows.length) throw new HttpError(404, "Order not found");
      return rows[0];
    },
  };
}

const transitions = {
  "inventory.reserved": { to: "AWAITING_PAYMENT", from: ["PENDING"] },
  "inventory.failed": { to: "CANCELLED", from: ["PENDING"] },
  "payment.completed": { to: "CONFIRMED", from: ["PENDING", "AWAITING_PAYMENT"] },
  "payment.failed": { to: "CANCELLING", from: ["PENDING", "AWAITING_PAYMENT"] },
  "inventory.released": { to: "CANCELLED", from: ["PENDING", "AWAITING_PAYMENT", "CANCELLING", "CONFIRMED"] },
} as const;
type TransitionTopic = keyof typeof transitions;
export const transitionTopics = Object.keys(transitions) as TransitionTopic[];

export async function transition(db: PoolClient, topic: TransitionTopic, event: Event) {
  const { to, from } = transitions[topic];
  const result = await db.query(
    "UPDATE orders SET status=$2 WHERE id=$1 AND status=ANY($3::text[])",
    [event.orderId, to, from],
  );
  if (!result.rowCount) return;
  if (to === "CONFIRMED" || to === "CANCELLED") {
    await enqueue(db, to === "CONFIRMED" ? "order.confirmed" : "order.cancelled", event);
    await enqueue(db, "notification.requested", { ...event, outcome: to });
  }
}
