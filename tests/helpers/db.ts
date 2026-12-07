import { sql } from "drizzle-orm";
import { beforeEach } from "vite-plus/test";
import { db } from "../../src/lib/server/db";
import { getPgErrorCode } from "../../src/lib/server/admin";
import { resetFactories } from "./factories";

export { db };

export async function truncateAll() {
  await db.execute(
    sql.raw(
      `TRUNCATE TABLE "votes","ballots","candidates","polls","elections","session","account","verification","user" RESTART IDENTITY CASCADE`,
    ),
  );
  resetFactories();
}

/** Call at the top of every describe block: guarantees isolation between tests. */
export function useCleanDb() {
  beforeEach(truncateAll);
}

/** Rows from db.execute(), regardless of driver result shape. */
export async function queryRows<T = Record<string, unknown>>(
  query: ReturnType<typeof sql>,
): Promise<T[]> {
  const res = (await db.execute(query)) as unknown;
  return (Array.isArray(res) ? res : ((res as { rows?: T[] }).rows ?? [])) as T[];
}

function findField(err: unknown, field: string, depth = 0): string | undefined {
  if (depth > 10 || typeof err !== "object" || err === null) return undefined;
  const v = (err as Record<string, unknown>)[field];
  if (typeof v === "string") return v;
  return findField((err as { cause?: unknown }).cause, field, depth + 1);
}

/** Runs a statement that MUST fail and returns the SQLSTATE and violated constraint name. */
export async function captureDbError(p: PromiseLike<unknown>) {
  try {
    await p;
  } catch (err) {
    return { code: getPgErrorCode(err), constraint: findField(err, "constraint_name") };
  }
  throw new Error("Expected the statement to fail, but it succeeded.");
}

export const PG = {
  FOREIGN_KEY: "23503",
  RESTRICTED: "23001",
  UNIQUE: "23505",
  CHECK: "23514",
} as const;

export async function columnsOf(table: string): Promise<string[]> {
  const rows = await queryRows<{ column_name: string }>(
    sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table} ORDER BY column_name`,
  );
  return rows.map((r) => r.column_name);
}
