import { DATABASE_URL } from "$app/env/private";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const url = DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set");
}

// Use local DB or hosted neon db
const isLocal = true;

type DbClient = PostgresJsDatabase<typeof schema> | NeonHttpDatabase<typeof schema>;

let db: DbClient;

if (isLocal) {
  const [{ drizzle }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("postgres")]);

  const client = postgres(url);
  db = drizzle(client, { schema });
} else {
  const [{ drizzle }, { neon }] = await Promise.all([import("drizzle-orm/neon-http"), import("@neondatabase/serverless")]);

  const sql = neon(url);
  db = drizzle(sql, { schema });
}

export { db };
