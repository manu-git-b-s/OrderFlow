import { Router } from "express";
import { z } from "zod";
import { actor, data, database, serve } from "../../../packages/platform/src";
import { startEvents } from "../../../packages/platform/src/events";

async function main() {
  const pool = database("notification");
  await startEvents(
    "notification",
    pool,
    ["notification.requested"],
    async (db, _topic, event) => {
      await db.query(
        `INSERT INTO notifications(order_id,user_id,status) VALUES($1,$2,$3)
       ON CONFLICT(order_id) DO UPDATE SET status=EXCLUDED.status,created_at=now()
       WHERE notifications.status='CONFIRMED' AND EXCLUDED.status='CANCELLED'`,
        [event.orderId, event.userId, event.outcome],
      );
    },
    false,
  );
  const router = Router();
  router.get(
    "/",
    data(async (req) => {
      const user = actor(req);
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(10000)
        .default(1)
        .parse(req.query.page);
      return (
        await pool.query(
          "SELECT order_id,status,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,order_id DESC LIMIT 50 OFFSET $2",
          [user.userId, (page - 1) * 50],
        )
      ).rows;
    }),
  );
  serve("notification-service", 4007, router);
}
void main();
