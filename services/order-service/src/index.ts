import { Router } from "express";
import { z } from "zod";
import { actor, data, database, requestId, serve } from "../../../packages/platform/src";
import { startEvents } from "../../../packages/platform/src/events";
import { orderResource, transition, transitionTopics } from "./orders";

async function main() {
  const pool = database("order");
  await startEvents("order", pool, transitionTopics, (db, topic, event) => {
    const subscribed = transitionTopics.find((entry) => entry === topic);
    return subscribed ? transition(db, subscribed, event) : Promise.resolve();
  });
  const orders = orderResource(pool);
  const router = Router();
  router.post("/", data((req) => {
    const user = actor(req);
    const key = z.uuid().parse(req.get("idempotency-key"));
    const { simulation } = z.object({ simulation: z.enum(["success", "failure"]).default("success") }).parse(req.body);
    return orders.checkout({
      userId: user.userId, key, simulation, authorization: req.get("authorization") ?? "",
      correlationId: requestId(req),
    });
  }, 202));
  router.get("/", data((req) => {
    const user = actor(req);
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    return orders.list(user.userId, user.role === "ADMIN", page);
  }));
  router.get("/:id/events", async (req, res) => {
    const user = actor(req);
    const id = z.uuid().parse(req.params.id);
    const read = () => orders.get(id, user.userId, user.role === "ADMIN");
    let order = await read();
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    res.on("close", () => { closed = true; clearTimeout(timer); });
    const end = setTimeout(() => res.end(), 25_000);
    res.on("close", () => clearTimeout(end));
    let lastStatus: string | undefined;
    async function publish() {
      if (closed) return;
      if (order.status !== lastStatus) {
        res.write(`data: ${JSON.stringify(order)}\n\n`);
        lastStatus = order.status;
      } else {
        res.write(": keepalive\n\n");
      }
      if (lastStatus === "CONFIRMED" || lastStatus === "CANCELLED") {
        res.end();
        return;
      }
      timer = setTimeout(async () => {
        try {
          order = await read();
          await publish();
        } catch {
          res.end();
        }
      }, 1500);
    }
    await publish();
  });
  router.get("/:id", data((req) => {
    const user = actor(req);
    return orders.get(z.uuid().parse(req.params.id), user.userId, user.role === "ADMIN");
  }));
  serve("order-service", 4005, router);
}
void main();
