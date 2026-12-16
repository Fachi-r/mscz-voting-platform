import { DATABASE_URL } from "$app/env/private";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import ws from "ws";
import * as schema from "./schema";

if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");

export type Db = NeonDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Neon needs the WebSocket driver (interactive transactions). Anything else is plain TCP. */
function isNeon(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h.endsWith(".neon.tech") || h.endsWith(".neon.build");
  } catch {
    return false;
  }
}

let db: Db;
let close: () => Promise<void>;

if (isNeon(DATABASE_URL)) {
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: DATABASE_URL, max: 10 });
  pool.on("error", (err: Error) => console.error("[neon pool] idle client error", err));
  db = drizzleNeon(pool, { schema });
  close = () => pool.end();
} else {
  const client = postgres(DATABASE_URL, { max: 10 });
  db = drizzlePostgres(client, { schema }) as unknown as Db;
  close = () => client.end({ timeout: 5 });
}

export { db };
/** Test teardown only. Open sockets keep the event loop alive and Vitest will hang. */
export const closeDb = () => close();
