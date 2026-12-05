// Runs once per `vitest run`: rebuilds the test schema from src/lib/server/db/schema.ts so the
// tests always validate the CURRENT schema, never a stale migration state.
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { pushSchema } from "drizzle-kit/api";
import * as schema from "../src/lib/server/db/schema";
import { assertTestDatabase } from "./helpers/assert-test-db";

export default async function setup() {
  const url = process.env.DATABASE_URL;
  console.log(url);

  assertTestDatabase(url);

  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });
  try {
    await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await db.execute(sql`CREATE SCHEMA public`);
    const { apply } = await pushSchema(schema, db as never);
    await apply();
  } finally {
    await client.end();
  }
}
