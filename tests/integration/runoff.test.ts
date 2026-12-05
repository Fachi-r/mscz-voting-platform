import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { castBallot } from "../../src/lib/server/voting/cast-ballot";
import {
  createRunoffElection,
  isRunoffPoll,
  RunoffError,
  type RunoffErrorCode,
} from "../../src/lib/server/voting/runoff";
import { loadElectionResults } from "../../src/lib/server/voting/results";
import { candidates, elections, polls } from "../../src/lib/server/db/schema";
import { captureDbError, db, PG, useCleanDb } from "../helpers/db";
import {
  createContest,
  createElection,
  createPoll,
  createUser,
  seedTally,
} from "../helpers/factories";
import { endedWindow, openWindow, upcomingWindow, fromNow, HOUR } from "../helpers/time";

const rejectsWith = (p: Promise<unknown>, code: RunoffErrorCode) =>
  expect(p).rejects.toThrowError(expect.objectContaining({ code, name: "RunoffError" }));

const closed = () => createElection({ ...endedWindow(), isClosed: true });

/** Closed election whose single poll tallies `tally` (one vote count per candidate). */
async function tiedElection(seats: number, tally: number[]) {
  const parent = await closed();
  const contest = await createContest(parent.id, { seats, candidates: tally.length });
  await seedTally(
    contest.poll.id,
    100,
    tally.map((n, i) => [contest.candidates[i].id, n] as [number, number]),
  );
  return { parent, ...contest };
}

/** Runoff lineage lives on the election: every poll under a runoff election IS a runoff poll. */
describe("runoff: denormalised schema and inheritance", () => {
  useCleanDb();

  it("should treat every poll created under a runoff election as a runoff poll", async () => {
    const parent = await createElection();
    const runoff = await createElection({ isRunoff: true, runoffOfElectionId: parent.id });
    const a = await createPoll(runoff.id);
    const b = await createPoll(runoff.id);
    expect(await isRunoffPoll(a.id)).toBe(true);
    expect(await isRunoffPoll(b.id)).toBe(true);
  });

  it("should not treat polls of an ordinary election as runoff polls", async () => {
    const e = await createElection();
    expect(await isRunoffPoll((await createPoll(e.id)).id)).toBe(false);
  });

  it("should return false for an unknown poll", async () => {
    expect(await isRunoffPoll(999_999)).toBe(false);
  });
});

/** The parent election cannot disappear from under its runoff. */
describe("runoff: delete restriction", () => {
  useCleanDb();

  it("should refuse to delete a parent election while a runoff references it", async () => {
    // The parent has no polls, so the ONLY thing that can block the delete is the runoff FK.
    const parent = await createElection();
    await createElection({ isRunoff: true, runoffOfElectionId: parent.id });
    const err = await captureDbError(db.delete(elections).where(eq(elections.id, parent.id)));
    expect(err.code).toBe(PG.FOREIGN_KEY);
    expect(err.constraint).toMatch(/runoff_of_election_id/);
  });

  it("should allow deleting the parent once the runoff is gone", async () => {
    const parent = await createElection();
    const runoff = await createElection({ isRunoff: true, runoffOfElectionId: parent.id });
    await db.delete(elections).where(eq(elections.id, runoff.id));
    await expect(db.delete(elections).where(eq(elections.id, parent.id))).resolves.toBeDefined();
  });
});

/** Tied candidates are cloned into a new election without re-validation and compete for the REMAINING seats. */
describe("runoff: createRunoffElection", () => {
  useCleanDb();

  it("should clone the tied candidates of a single-seat tie, with lineage and no re-validation", async () => {
    const { parent, poll, candidates: c } = await tiedElection(1, [5, 5, 1]);
    const { electionId, pollIds } = await createRunoffElection({
      parentElectionId: parent.id,
      ...upcomingWindow(),
    });

    const [runoff] = await db.select().from(elections).where(eq(elections.id, electionId));
    expect(runoff).toMatchObject({
      isRunoff: true,
      runoffOfElectionId: parent.id,
      isClosed: false,
    });

    const [runoffPoll] = await db.select().from(polls).where(eq(polls.id, pollIds[0]));
    expect(runoffPoll).toMatchObject({ electionId, position: poll.position, maxSelections: 1 });

    const clones = await db.select().from(candidates).where(eq(candidates.pollId, runoffPoll.id));
    expect(clones.map((x) => x.sourceCandidateId).sort()).toEqual([c[0].id, c[1].id].sort()); // the 1-vote candidate stays behind
    for (const clone of clones) {
      const source = c.find((s) => s.id === clone.sourceCandidateId)!;
      expect(clone.status).toBe("valid"); // never went through submitted/under_review again
      expect(clone).toMatchObject({
        surname: source.surname,
        nrc: source.nrc,
        msczMembershipNumber: source.msczMembershipNumber,
        reviewedBy: source.reviewedBy,
        invalidReason: null,
      });
      expect(clone.id).not.toBe(source.id);
    }
  });

  it("should leave the parent election untouched", async () => {
    const { parent, poll } = await tiedElection(1, [5, 5]);
    const before = await db.select().from(candidates).where(eq(candidates.pollId, poll.id));
    await createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() });
    expect(await db.select().from(candidates).where(eq(candidates.pollId, poll.id))).toEqual(
      before,
    );
    expect(await isRunoffPoll(poll.id)).toBe(false);
  });

  it("should give a cutoff tie only the REMAINING seats (3 seats, 2 already elected -> 1 seat)", async () => {
    const { parent } = await tiedElection(3, [10, 9, 5, 5, 1]);
    const { pollIds } = await createRunoffElection({
      parentElectionId: parent.id,
      ...upcomingWindow(),
    });
    const [p] = await db.select().from(polls).where(eq(polls.id, pollIds[0]));
    expect(p.maxSelections).toBe(1);
    expect(await db.select().from(candidates).where(eq(candidates.pollId, p.id))).toHaveLength(2);
  });

  it("should clone all three candidates of a 3-way cutoff tie into a 2-seat runoff", async () => {
    const { parent } = await tiedElection(3, [10, 5, 5, 5, 1]);
    const { pollIds } = await createRunoffElection({
      parentElectionId: parent.id,
      ...upcomingWindow(),
    });
    const [p] = await db.select().from(polls).where(eq(polls.id, pollIds[0]));
    expect(p.maxSelections).toBe(2);
    expect(await db.select().from(candidates).where(eq(candidates.pollId, p.id))).toHaveLength(3);
  });

  it("should only create runoff polls for tied positions", async () => {
    const { parent } = await tiedElection(1, [5, 5]);
    const clear = await createContest(parent.id, {
      seats: 1,
      candidates: 2,
      position: "Clear Winner",
    });
    await seedTally(clear.poll.id, 10, [
      [clear.candidates[0].id, 9],
      [clear.candidates[1].id, 1],
    ]);
    const { pollIds } = await createRunoffElection({
      parentElectionId: parent.id,
      ...upcomingWindow(),
    });
    expect(pollIds).toHaveLength(1);
  });

  it("should always produce a contested poll, so it will actually be on the ballot", async () => {
    for (const [seats, tally] of [
      [1, [5, 5]],
      [3, [10, 9, 5, 5, 1]],
      [3, [10, 5, 5, 5, 1]],
    ] as const) {
      const { parent } = await tiedElection(seats, [...tally]);
      const { pollIds } = await createRunoffElection({
        parentElectionId: parent.id,
        ...upcomingWindow(),
      });
      const [p] = await db.select().from(polls).where(eq(polls.id, pollIds[0]));
      const n = (await db.select().from(candidates).where(eq(candidates.pollId, p.id))).length;
      expect(n).toBeGreaterThan(p.maxSelections);
    }
  });

  it("should default the title and honour a custom one", async () => {
    const { parent } = await tiedElection(1, [5, 5]);
    const { electionId } = await createRunoffElection({
      parentElectionId: parent.id,
      title: "Chair Runoff 2026",
      ...upcomingWindow(),
    });
    expect((await db.select().from(elections).where(eq(elections.id, electionId)))[0].title).toBe(
      "Chair Runoff 2026",
    );
  });

  it("should reject an unknown parent election", async () => {
    await rejectsWith(
      createRunoffElection({ parentElectionId: 999_999, ...upcomingWindow() }),
      "ELECTION_NOT_FOUND",
    );
  });

  it("should reject a parent that is not closed yet", async () => {
    const parent = await createElection(endedWindow()); // window over, but not formally closed
    await createContest(parent.id, { seats: 1, candidates: 2 });
    await rejectsWith(
      createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() }),
      "PARENT_NOT_CLOSED",
    );
  });

  it("should reject a parent without ties", async () => {
    const { parent } = await tiedElection(1, [9, 1]);
    await rejectsWith(
      createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() }),
      "NO_TIES",
    );
  });

  it("should reject a second runoff for the same parent", async () => {
    const { parent } = await tiedElection(1, [5, 5]);
    await createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() });
    await rejectsWith(
      createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() }),
      "ALREADY_HAS_RUNOFF",
    );
  });

  it("should allow only one of two simultaneous runoff creations", async () => {
    const { parent } = await tiedElection(1, [5, 5]);
    const results = await Promise.allSettled([
      createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() }),
      createRunoffElection({ parentElectionId: parent.id, ...upcomingWindow() }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected")!;
    expect(rejected.reason).toBeInstanceOf(RunoffError);
    expect(
      await db.select().from(elections).where(eq(elections.runoffOfElectionId, parent.id)),
    ).toHaveLength(1);
  });

  it("should reject a runoff window that ends before it starts, creating nothing", async () => {
    const { parent } = await tiedElection(1, [5, 5]);
    await rejectsWith(
      createRunoffElection({
        parentElectionId: parent.id,
        startsAt: fromNow(2 * HOUR),
        endsAt: fromNow(HOUR),
      }),
      "INVALID_WINDOW",
    );
    expect(
      await db.select().from(elections).where(eq(elections.runoffOfElectionId, parent.id)),
    ).toHaveLength(0);
  });

  it("should run end to end: tie -> runoff -> vote -> a single winner", async () => {
    const { parent, candidates: c } = await tiedElection(1, [5, 5, 1]);
    const { electionId, pollIds } = await createRunoffElection({
      parentElectionId: parent.id,
      ...openWindow(),
    });
    const voters = [await createUser(), await createUser(), await createUser()];
    const clones = await db.select().from(candidates).where(eq(candidates.pollId, pollIds[0]));
    const winner = clones.find((x) => x.sourceCandidateId === c[0].id)!;
    const loser = clones.find((x) => x.sourceCandidateId === c[1].id)!;

    await castBallot({
      userId: voters[0].id,
      electionId,
      selections: { [pollIds[0]]: [winner.id] },
    });
    await castBallot({
      userId: voters[1].id,
      electionId,
      selections: { [pollIds[0]]: [winner.id] },
    });
    await castBallot({
      userId: voters[2].id,
      electionId,
      selections: { [pollIds[0]]: [loser.id] },
    });

    await db.update(elections).set({ isClosed: true }).where(eq(elections.id, electionId));
    const [r] = await loadElectionResults(electionId);
    expect(r.tie).toBe(false);
    expect(r.rows.find((x) => x.id === winner.id)).toMatchObject({ votes: 2, status: "elected" });
    expect(r.rows.find((x) => x.id === loser.id)!.status).toBe("");
  });
});
