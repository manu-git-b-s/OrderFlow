import { createClient } from "redis";
import { createLogger } from "@orderflow/logger";

export async function connectRedis(name: string) {
  const logger = createLogger(name);
  const client = createClient({
    url: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    disableOfflineQueue: true,
  });
  client.on("error", () => logger.warn("Redis connection error"));
  await client.connect();
  return client;
}
