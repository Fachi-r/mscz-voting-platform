import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { electionStatusSql } from "../../src/lib/server/admin";
import { elections } from "../../src/lib/server/db/schema";
import { db, useCleanDb } from "../helpers/db";
import { createElection } from "../helpers/factories";
import { endedWindow, openWindow, upcomingWindow } from "../helpers/time";

const statusOf = async (id: number) =>
  (await db.select({ status: electionStatusSql }).from(elections).where(eq(elections.id, id)))[0]
    .status;

/** The status badge shown to admins is computed with the DB clock; `closed` always outranks the window. */
describe("electionStatusSql", () => {
  useCleanDb();

  it.each([
    ["upcoming", upcomingWindow, false],
    ["open", openWindow, false],
    ["ended", endedWindow, false],
  ] as const)(
    "should report %s for an unclosed election in that window",
    async (expected, window, isClosed) => {
      const e = await createElection({ ...window(), isClosed });
      expect(await statusOf(e.id)).toBe(expected);
    },
  );

  it.each([
    ["not yet started", upcomingWindow],
    ["inside its window", openWindow],
    ["past its window", endedWindow],
  ] as const)(
    "should report closed when isClosed = true and the election is %s",
    async (_l, window) => {
      const e = await createElection({ ...window(), isClosed: true });
      expect(await statusOf(e.id)).toBe("closed");
    },
  );

  it("should report ended (not open) when endsAt is exactly now()", async () => {
    const e = await createElection();
    const status = await db.transaction(async (tx) => {
      await tx
        .update(elections)
        .set({ startsAt: sql`now() - interval '1 hour'`, endsAt: sql`now()` })
        .where(eq(elections.id, e.id));
      return (
        await tx.select({ status: electionStatusSql }).from(elections).where(eq(elections.id, e.id))
      )[0].status;
    });
    expect(status).toBe("ended");
  });

  it("should report open when startsAt is exactly now()", async () => {
    const e = await createElection();
    const status = await db.transaction(async (tx) => {
      await tx
        .update(elections)
        .set({ startsAt: sql`now()`, endsAt: sql`now() + interval '1 hour'` })
        .where(eq(elections.id, e.id));
      return (
        await tx.select({ status: electionStatusSql }).from(elections).where(eq(elections.id, e.id))
      )[0].status;
    });
    expect(status).toBe("open");
  });
});
