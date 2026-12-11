import { database, transaction } from "../packages/platform/src";

const samples = [
  { id: "10000000-0000-4000-8000-000000000001", category: "Desk essentials", name: "Felt desk mat", description: "Soft charcoal felt with a nonslip backing.", price: 2400 },
  { id: "10000000-0000-4000-8000-000000000002", category: "Desk essentials", name: "Cable organizer", description: "A compact oak holder for three desk cables.", price: 1400 },
  { id: "10000000-0000-4000-8000-000000000003", category: "Stationery", name: "Lay-flat notebook", description: "Dot-grid pages with a slate cloth cover.", price: 1800 },
];

async function seed() {
  const catalog = database("product");
  const inventory = database("inventory");
  try {
    await transaction(catalog, async (db) => {
      for (const entry of samples) {
        await db.query("INSERT INTO categories(name) VALUES($1) ON CONFLICT DO NOTHING", [entry.category]);
        await db.query(
          `INSERT INTO products(id,category_id,name,description,price)
           SELECT $1,id,$2,$3,$4 FROM categories WHERE name=$5 ON CONFLICT(id) DO NOTHING`,
          [entry.id, entry.name, entry.description, entry.price, entry.category],
        );
      }
    });
    await transaction(inventory, async (db) => {
      for (const entry of samples) {
        await db.query("INSERT INTO stock(product_id,available) VALUES($1,20) ON CONFLICT DO NOTHING", [entry.id]);
      }
    });
    console.log("Demo products and stock are ready.");
  } finally {
    await Promise.all([catalog.end(), inventory.end()]);
  }
}

void seed().catch((error: unknown) => {
  console.error("Seed failed", error instanceof Error ? error.name : "unknown");
  process.exitCode = 1;
});
