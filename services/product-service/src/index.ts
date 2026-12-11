import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { actor, data, productId, serve } from "../../../packages/platform/src";
import { connectRedis } from "../../../packages/platform/src/redis";
import { archiveProduct, categories, createCategory, listProducts, productDetails, quote, writeProduct } from "./catalog";

import { listInput, productInput } from "./validation";

async function main() {
  const cache = await connectRedis("product-service");
  const generationKey = "catalog:generation";
  const invalidate = async () => {
    // A cache outage leaves existing entries subject to their short TTL.
    await cache.set(generationKey, randomUUID()).catch(() => undefined);
  };
  const router = Router();
  router.get("/", data(async (req) => {
    const query = listInput.parse(req.query);
    const generation = await cache.get(generationKey).catch(() => null);
    const key = `catalog:${generation ?? "initial"}:${JSON.stringify(query)}`;
    const cached = await cache.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as unknown;
    const result = await listProducts(query);
    await cache.set(key, JSON.stringify(result), { expiration: { type: "EX", value: 30 } }).catch(() => undefined);
    return result;
  }));
  router.get("/admin", data((req) => { actor(req, true); return listProducts(listInput.parse(req.query), true); }));
  router.get("/categories", data(categories));
  router.post("/categories", data(async (req) => {
    actor(req, true);
    return createCategory(z.object({ name: z.string().trim().min(2).max(100) }).parse(req.body).name);
  }, 201));
  router.post("/quote", data((req) => {
    actor(req);
    return quote(z.object({ ids: z.array(productId).min(1).max(50) }).parse(req.body).ids);
  }));
  router.get("/:id", data((req) => productDetails(productId.parse(req.params.id))));
  router.post("/", data(async (req) => {
    actor(req, true);
    const result = await writeProduct(productInput.parse(req.body));
    await invalidate();
    return result;
  }, 201));
  router.put("/:id", data(async (req) => {
    actor(req, true);
    const result = await writeProduct(productInput.parse(req.body), productId.parse(req.params.id));
    await invalidate();
    return result;
  }));
  router.delete("/:id", data(async (req) => {
    actor(req, true);
    const result = await archiveProduct(productId.parse(req.params.id));
    await invalidate();
    return result;
  }));
  serve("product-service", 4002, router);
}
void main();
