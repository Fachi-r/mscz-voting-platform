import { DATABASE_URL } from "$app/env/private";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { Agent } from "undici";
import { neonConfig } from "@neondatabase/serverless";

const url = DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set");
}

// Use local DB or hosted neon db
const isLocal = false;
const isLocalNeon = true;

type DbClient = PostgresJsDatabase<typeof schema> | NeonHttpDatabase<typeof schema>;

let db: DbClient;

if (isLocal) {
  const [{ drizzle }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("postgres")]);

  const client = postgres(url);
  db = drizzle(client, { schema });
} else {
  const [{ drizzle }, { neon }] = await Promise.all([import("drizzle-orm/neon-http"), import("@neondatabase/serverless")]);

  if (isLocalNeon) {
    const agent = new Agent({
      keepAliveTimeout: 60_000, // Keep TLS connection warm for 60s instead of 4s
      keepAliveMaxTimeout: 60_000,
    });

    neonConfig.fetchFunction = (url: string, init: RequestInit) => fetch(url, { ...init, dispatcher: agent } as RequestInit);
  }

  const sql = neon(url);
  db = drizzle(sql, { schema });
}

export { db };
