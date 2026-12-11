import { Router } from "express";
import { z } from "zod";
import { actor, data, database, productId, serve } from "../../../packages/platform/src";
import { startEvents } from "../../../packages/platform/src/events";
import { release, reserve } from "./reservations";

async function main() {
  const pool = database("inventory");
  await startEvents("inventory", pool, ["order.created", "payment.failed", "payment.refunded", "order.confirmed"], async (db, topic, event) => {
    if (topic === "order.created") await reserve(db, event);
    else if (topic === "order.confirmed") {
      await db.query("UPDATE reservations SET status='COMMITTED' WHERE order_id=$1 AND status='RESERVED'", [event.orderId]);
    } else await release(db, event, topic === "payment.refunded");
  });
  const router = Router();
  router.get("/", data(async (req) => {
    actor(req, true);
    return (await pool.query('SELECT product_id AS "productId",available FROM stock ORDER BY product_id')).rows;
  }));
  router.put("/:id", data(async (req) => {
    actor(req, true);
    const id = productId.parse(req.params.id);
    const { available } = z.object({ available: z.number().int().min(0).max(1_000_000) }).parse(req.body);
    return (await pool.query(
      'INSERT INTO stock(product_id,available) VALUES($1,$2) ON CONFLICT(product_id) DO UPDATE SET available=EXCLUDED.available RETURNING product_id AS "productId",available',
      [id, available],
    )).rows[0];
  }));
  serve("inventory-service", 4004, router);
}
void main();
