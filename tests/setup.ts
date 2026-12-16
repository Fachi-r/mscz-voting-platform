import { afterAll } from "vite-plus/test";
import { closeDb } from "../src/lib/server/db";
import { assertTestDatabase } from "./helpers/assert-test-db";

assertTestDatabase(process.env.DATABASE_URL);

afterAll(async () => {
  closeDb();
});
