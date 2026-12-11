import { readFile } from "node:fs/promises";
import { database, transaction } from "../packages/platform/src";
import { provisionTopics } from "../packages/platform/src/events";

async function migrate() {
  for (const name of [
    "product",
    "inventory",
    "order",
    "payment",
    "notification",
  ] as const) {
    const pool = database(name);
    try {
      await transaction(pool, async (db) => {
        await db.query("SELECT pg_advisory_xact_lock(184210)");
        await db.query(
          "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY)",
        );
        const migrations: string[] = [name];
        if (name !== "product") migrations.push("events");
        if (name === "payment") migrations.push("payment-refunds");
        for (const migration of migrations) {
          const result = await db.query(
            "INSERT INTO schema_migrations(name) VALUES($1) ON CONFLICT DO NOTHING",
            [migration],
          );
          if (result.rowCount) {
            await db.query(
              await readFile(
                `infrastructure/migrations/${migration}.sql`,
                "utf8",
              ),
            );
          }
        }
      });
      console.log(`${name}_db schema is current`);
    } finally {
      await pool.end();
    }
  }
  await provisionTopics();
  console.log("Kafka topics are available");
}

void migrate().catch((error: unknown) => {
  console.error(
    "Migration failed",
    error instanceof Error ? error.name : "unknown",
  );
  process.exitCode = 1;
});
