// global-setup.ts
import { config } from "dotenv";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import postgres from "postgres";
import * as schema from "../src/lib/server/db/schema";
import { assertTestDatabase } from "./helpers/assert-test-db";

export default async function setup() {
  config({ path: ".env.test", override: true });

  // DDL over a DIRECT connection. Neon recommends unpooled for schema migrations.
  const url = process.env.TEST_DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  assertTestDatabase(url);

  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  const client = postgres(url!, { max: 1, onnotice: () => {} });
  try {
    await client.begin(async (tx) => {
      await tx.unsafe("DROP SCHEMA IF EXISTS public CASCADE");
      await tx.unsafe("CREATE SCHEMA public");
      for (const statement of statements) await tx.unsafe(statement);
    });
  } finally {
    await client.end();
  }
}
