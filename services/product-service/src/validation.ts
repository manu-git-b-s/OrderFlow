import { z } from "zod";

export const productInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000),
  price: z.number().int().min(1).max(200_000),
  categoryId: z.uuid(),
  active: z.boolean().default(true),
});
export const listInput = z.object({
  categoryId: z.uuid().optional(),
  search: z.string().trim().max(100).default(""),
  sort: z.enum(["name", "price-asc", "price-desc"]).default("name"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
