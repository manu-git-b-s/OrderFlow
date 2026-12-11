import { Router } from "express";
import { z } from "zod";
import { actor, data, database, HttpError, requestId, serve, transaction } from "../../../packages/platform/src";
import { enqueue, eventEnvelope, startEvents } from "../../../packages/platform/src/events";

async function main() {
  const pool = database("payment");
  await startEvents("payment", pool, ["inventory.reserved"], async (db, _topic, event) => {
    const failed = event.simulation === "failure";
    const result = await db.query(
      "INSERT INTO payments(order_id,user_id,total,status,event_payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [event.orderId, event.userId, event.total, failed ? "FAILED" : "COMPLETED", event],
    );
    if (result.rowCount) await enqueue(db, failed ? "payment.failed" : "payment.completed", event);
  });
  const router = Router();
  router.post("/:id/refund", data((req) => {
    actor(req, true);
    const id = z.uuid().parse(req.params.id);
    return transaction(pool, async (db) => {
      const { rows } = await db.query<{ status: string; event_payload: unknown }>(
        "SELECT status,event_payload FROM payments WHERE order_id=$1 FOR UPDATE", [id],
      );
      const payment = rows[0];
      if (!payment) throw new HttpError(404, "Payment not found");
      if (payment.status === "REFUNDED") return { order_id: id, status: "REFUNDED" };
      const payload = eventEnvelope.safeParse(payment.event_payload);
      if (payment.status !== "COMPLETED" || !payload.success) {
        throw new HttpError(409, "This payment cannot be refunded");
      }
      await db.query("UPDATE payments SET status='REFUNDED' WHERE order_id=$1", [id]);
      await enqueue(db, "payment.refunded", { ...payload.data, correlationId: requestId(req) });
      return { order_id: id, status: "REFUNDED" };
    });
  }));
  router.get("/", data(async (req) => {
    actor(req, true);
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    return (await pool.query("SELECT order_id,user_id,total,status,created_at FROM payments ORDER BY created_at DESC,order_id DESC LIMIT 50 OFFSET $1", [(page - 1) * 50])).rows;
  }));
  router.get("/:id", data(async (req) => {
    const user = actor(req);
    const { rows } = await pool.query(
      "SELECT order_id,user_id,total,status,created_at FROM payments WHERE order_id=$1 AND ($3 OR user_id=$2)",
      [z.uuid().parse(req.params.id), user.userId, user.role === "ADMIN"],
    );
    if (!rows.length) throw new HttpError(404, "Payment not found");
    return rows[0];
  }));
  serve("payment-service", 4006, router);
}
void main();
