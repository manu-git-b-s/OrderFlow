import type { PoolClient } from "pg";
import { enqueue, type Event } from "../../../packages/platform/src/events";

export async function reserve(db: PoolClient, event: Event) {
  // The order ID guards against duplicates with different envelope IDs.
  const inserted = await db.query(
    "INSERT INTO reservations(order_id,items,status) VALUES($1,$2,'FAILED') ON CONFLICT DO NOTHING",
    [event.orderId, JSON.stringify(event.items)],
  );
  if (!inserted.rowCount) return;
  const items = [...event.items].sort((left, right) => left.productId.localeCompare(right.productId));
  const { rows } = await db.query<{ product_id: string; available: number }>(
    "SELECT product_id,available FROM stock WHERE product_id=ANY($1::uuid[]) ORDER BY product_id FOR UPDATE",
    [items.map(({ productId }) => productId)],
  );
  const stock = new Map(rows.map((row) => [row.product_id, row.available]));
  if (items.some(({ productId, quantity }) => (stock.get(productId) ?? 0) < quantity)) {
    await enqueue(db, "inventory.failed", event);
    return;
  }
  for (const { productId, quantity } of items) {
    await db.query("UPDATE stock SET available=available-$2 WHERE product_id=$1", [productId, quantity]);
  }
  await db.query("UPDATE reservations SET status='RESERVED' WHERE order_id=$1", [event.orderId]);
  await enqueue(db, "inventory.reserved", event);
}

export async function release(db: PoolClient, event: Event, refund: boolean) {
  const result = await db.query<{ items: Event["items"] }>(
    "UPDATE reservations SET status='RELEASED' WHERE order_id=$1 AND status=ANY($2::text[]) RETURNING items",
    [event.orderId, refund ? ["RESERVED", "COMMITTED"] : ["RESERVED"]],
  );
  if (!result.rowCount) return;
  for (const { productId, quantity } of result.rows[0].items.sort((left, right) => left.productId.localeCompare(right.productId))) {
    await db.query("UPDATE stock SET available=available+$2 WHERE product_id=$1", [productId, quantity]);
  }
  await enqueue(db, "inventory.released", event);
}
