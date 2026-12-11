import { z } from "zod";
import { database, HttpError } from "../../../packages/platform/src";

import { listInput, productInput } from "./validation";

const db = database("product");
const sorts = { name: "name ASC", "price-asc": "price ASC", "price-desc": "price DESC" };

export async function listProducts(query: z.infer<typeof listInput>, admin = false) {
  const { rows } = await db.query(`
    SELECT id, name, description, price, category_id AS "categoryId", active
    FROM products WHERE (active OR $1) AND ($2::uuid IS NULL OR category_id=$2)
    AND ($3 = '' OR strpos(lower(name), lower($3)) > 0)
    ORDER BY ${sorts[query.sort]}, id LIMIT $4 OFFSET $5
  `, [admin, query.categoryId ?? null, query.search || "", query.limit + 1, (query.page - 1) * query.limit]);
  return { products: rows.slice(0, query.limit), page: query.page, hasMore: rows.length > query.limit };
}

export async function categories() {
  return (await db.query("SELECT id,name FROM categories ORDER BY name")).rows;
}

export async function createCategory(name: string) {
  return (await db.query("INSERT INTO categories(name) VALUES($1) RETURNING id,name", [name])).rows[0];
}

export async function writeProduct(input: z.infer<typeof productInput>, id?: string) {
  const values = [input.name, input.description, input.price, input.categoryId, input.active];
  const sql = id
    ? "UPDATE products SET name=$1,description=$2,price=$3,category_id=$4,active=$5 WHERE id=$6 RETURNING id"
    : "INSERT INTO products(name,description,price,category_id,active) VALUES($1,$2,$3,$4,$5) RETURNING id";
  try {
    const result = await db.query(sql, id ? [...values, id] : values);
    if (!result.rowCount) throw new HttpError(404, "Product not found");
    return { ...input, id: result.rows[0].id as string };
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "23503") {
      throw new HttpError(400, "Category does not exist");
    }
    throw error;
  }
}

export async function archiveProduct(id: string) {
  const result = await db.query("UPDATE products SET active=false WHERE id=$1 RETURNING id", [id]);
  if (!result.rowCount) throw new HttpError(404, "Product not found");
  return { id };
}

export async function productDetails(id: string) {
  const { rows } = await db.query('SELECT id,name,description,price,category_id AS "categoryId" FROM products WHERE id=$1 AND active', [id]);
  if (!rows.length) throw new HttpError(404, "Product not found");
  return rows[0];
}

export async function quote(ids: string[]) {
  return (await db.query("SELECT id,name,price FROM products WHERE active AND id=ANY($1::uuid[])", [ids])).rows;
}
