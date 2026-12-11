import { Router } from "express";
import { actor, data, HttpError, item, productId, serve } from "../../../packages/platform/src";
import { connectRedis } from "../../../packages/platform/src/redis";

const updateCart = `
  if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 and redis.call('HLEN', KEYS[1]) >= 50 then
    return 0
  end
  redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
  redis.call('EXPIRE', KEYS[1], 604800)
  return 1
`;

async function main() {
  const redis = await connectRedis("cart-service");
  const router = Router();
  router.get("/", data(async (req) => {
    const entries = await redis.hGetAll(`cart:${actor(req).userId}`);
    return Object.entries(entries).map(([productId, count]) => ({ productId, quantity: Number(count) }));
  }));
  router.put("/items/:id", data(async (req) => {
    const key = `cart:${actor(req).userId}`;
    const input = item.parse({ ...req.body, productId: req.params.id });
    const saved = await redis.eval(updateCart, { keys: [key], arguments: [input.productId, String(input.quantity)] });
    if (saved === 0) throw new HttpError(409, "Cart limit reached");
    return input;
  }));
  router.delete("/items/:id", data(async (req) => {
    const key = `cart:${actor(req).userId}`;
    await redis.hDel(key, productId.parse(req.params.id));
    return { removed: true };
  }));
  serve("cart-service", 4003, router);
}
void main();
