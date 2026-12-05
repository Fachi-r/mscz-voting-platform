import { afterAll } from "vite-plus/test";
import { assertTestDatabase } from "./helpers/assert-test-db";
import { db } from "../src/lib/server/db";

assertTestDatabase(process.env.DATABASE_URL);

afterAll(async () => {
  // drizzle's postgres-js driver exposes the underlying client as $client
  await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
});
