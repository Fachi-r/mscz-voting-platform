import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { castBallot, castBallotWithin } from "../../src/lib/server/voting/cast-ballot";
import { ballots, elections } from "../../src/lib/server/db/schema";
import { db, queryRows, useCleanDb } from "../helpers/db";
import { createStandardElection, createUser } from "../helpers/factories";
import { sql } from "drizzle-orm";

/**
 * Validates the election row lock: castBallot holds FOR SHARE on the election, so an admin
 * closing or editing it must WAIT for in-flight ballots (and a ballot that starts behind an
 * uncommitted close must see the close). Otherwise a vote could land in a just-closed election.
 */
describe("castBallot SHARE lock on the election row", () => {
  useCleanDb();

  let admin: ReturnType<typeof postgres>; // an independent connection, like a second app server
  beforeAll(() => {
    admin = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} });
  });
  afterAll(async () => {
    await admin.end();
  });

  const gate = () => {
    let open!: () => void;
    const promise = new Promise<void>((r) => (open = r));
    return { promise, open };
  };

  /** Resolves once a backend is waiting on a lock while running a statement containing `fragment`. */
  async function waitUntilBlocked(fragment: string) {
    for (let i = 0; i < 60; i++) {
      const rows = await queryRows(
        sql`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND pid <> pg_backend_pid() AND query ILIKE ${"%" + fragment + "%"}`,
      );
      if (rows.length > 0) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`No backend became lock-blocked running: ${fragment}`);
  }

  const withTimeout = <T>(p: Promise<T>, ms = 3000) =>
    Promise.race([
      p,
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error(`Timed out after ${ms}ms`)), ms),
      ),
    ]);

  it.each([
    ["closing the election", "is_closed = true"],
    ["editing the election title", "title = 'edited'"],
  ])("should block an admin %s until the in-flight ballot commits", async (_label, assignment) => {
    const { election, chair } = await createStandardElection();
    const voter = await createUser();

    const inFlight = gate();
    const release = gate();
    const voting = db.transaction(async (tx) => {
      await castBallotWithin(tx, {
        userId: voter.id,
        electionId: election.id,
        selections: { [chair.poll.id]: [chair.candidates[0].id] },
      });
      inFlight.open();
      await release.promise; // hold the transaction (and its SHARE lock) open: "paused before commit"
    });
    await inFlight.promise;

    let updateDone = false;
    const update = admin
      .unsafe(`UPDATE elections SET ${assignment} WHERE id = ${election.id}`)
      .then(() => void (updateDone = true));

    await waitUntilBlocked(assignment); // the UPDATE is genuinely waiting on a lock...
    expect(updateDone).toBe(false); // ...and has not completed

    release.open(); // commit the ballot
    await withTimeout(voting);
    await withTimeout(update); // the UPDATE now completes promptly
    expect(updateDone).toBe(true);

    expect(await db.select().from(ballots)).toHaveLength(3); // the vote was not lost
    const [row] = await db.select().from(elections);
    expect(assignment.startsWith("is_closed") ? row.isClosed : row.title).toBe(
      assignment.startsWith("is_closed") ? true : "edited",
    );
  });

  it("should not make voters wait for each other", async () => {
    const { election, chair } = await createStandardElection();
    const [first, second] = [await createUser(), await createUser()];

    const inFlight = gate();
    const release = gate();
    const holding = db.transaction(async (tx) => {
      await castBallotWithin(tx, { userId: first.id, electionId: election.id, selections: {} });
      inFlight.open();
      await release.promise;
    });
    await inFlight.promise;

    // Voter 2 completes while voter 1's transaction is still open: SHARE locks are compatible.
    await withTimeout(
      castBallot({
        userId: second.id,
        electionId: election.id,
        selections: { [chair.poll.id]: [chair.candidates[0].id] },
      }),
    );

    release.open();
    await withTimeout(holding);
    expect(await db.select().from(ballots)).toHaveLength(6);
  });

  it("should make a ballot that starts behind an uncommitted close wait, then reject it", async () => {
    const { election } = await createStandardElection();
    const voter = await createUser();

    const closeHeld = gate();
    const commitClose = gate();
    const closing = admin.begin(async (tx) => {
      await tx`UPDATE elections SET is_closed = true WHERE id = ${election.id}`;
      closeHeld.open();
      await commitClose.promise;
    });
    await closeHeld.promise;

    const attempt = castBallot({ userId: voter.id, electionId: election.id, selections: {} });
    const settled = attempt.then(
      () => "resolved",
      (e) => e,
    );
    await waitUntilBlocked("for share"); // the voter is queued behind the admin's row lock

    commitClose.open();
    await withTimeout(closing);
    expect(await withTimeout(settled)).toMatchObject({
      name: "BallotError",
      code: "ELECTION_NOT_OPEN",
    });
    expect(await db.select().from(ballots)).toHaveLength(0);
  });
});
