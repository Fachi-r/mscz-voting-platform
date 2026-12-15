import { dev } from "$app/env";
import { DATABASE_URL } from "$app/env/private";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import ws from "ws";
import * as schema from "./schema";

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

function createDb(): NeonDatabase<typeof schema> {
  if (dev) {
    // Local Docker Postgres
    const client = postgres(DATABASE_URL);
    return drizzlePostgres(client, { schema }) as unknown as NeonDatabase<typeof schema>;
  }

  // Production Vercel Node.js runtime via WebSockets
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: DATABASE_URL });
  return drizzleNeon(pool, { schema });
}

export const db = createDb();

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
