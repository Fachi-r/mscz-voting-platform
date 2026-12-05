import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { loadElectionResults } from "../../src/lib/server/voting/results";
import { candidates } from "../../src/lib/server/db/schema";
import { db, useCleanDb } from "../helpers/db";
import {
  createCandidate,
  createContest,
  createElection,
  createPoll,
  seedBallots,
  seedTally,
  seedVotes,
} from "../helpers/factories";
import { endedWindow } from "../helpers/time";

const closedElection = () => createElection({ ...endedWindow(), isClosed: true });
const idsOf = (cs: { id: number }[]) => cs.map((c) => c.id);

/** Candidate vote share is votes / (ballots x seats) x 100 (R-8): the share of the maximum possible mandate. */
describe("results: percentage formula (R-8)", () => {
  useCleanDb();

  it("should compute 50.0 for 150 votes in a 3-seat poll with 100 ballots", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 3, candidates: 5 });
    await seedTally(poll.id, 100, [
      [c[0].id, 150],
      [c[1].id, 100],
      [c[2].id, 50],
    ]);

    const [r] = await loadElectionResults(e.id);
    expect(r.rows.map((x) => x.pct)).toEqual([50, 33.3, 16.7, 0, 0]);
    expect(r.ballots).toBe(100);
    expect(r.totalVotes).toBe(300);
  });

  it("should equal votes/ballots for a single-seat poll", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 2 });
    await seedTally(poll.id, 10, [
      [c[0].id, 7],
      [c[1].id, 3],
    ]);
    const [r] = await loadElectionResults(e.id);
    expect(r.rows.map((x) => x.pct)).toEqual([70, 30]);
  });

  it("should round to one decimal place", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 2 });
    await seedTally(poll.id, 3, [[c[0].id, 1]]);
    const [r] = await loadElectionResults(e.id);
    expect(r.rows[0].pct).toBe(33.3);
  });

  it("should show 33.3 (not 100) for a candidate on every ballot of a 3-seat poll", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 3, candidates: 4 });
    await seedTally(poll.id, 30, [[c[0].id, 30]]);
    const [r] = await loadElectionResults(e.id);
    expect(r.rows[0].pct).toBe(33.3);
  });

  it("should return 0 (not NaN) when a contested poll received no ballots", async () => {
    const e = await closedElection();
    await createContest(e.id, { seats: 1, candidates: 2 });
    const [r] = await loadElectionResults(e.id);
    expect(r.rows.every((x) => x.pct === 0 && x.votes === 0)).toBe(true);
    expect(r.tie).toBe(false);
    expect(r.auditOk).toBe(true);
  });
});

/** R-2: standing candidates <= seats means everyone is seated with no ballot. Computed, never stored. */
describe("results: unopposed rule (R-2)", () => {
  useCleanDb();

  it("should seat 2 valid candidates for 3 seats with zero ballots", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 3, candidates: 2 });

    const [r] = await loadElectionResults(e.id);
    expect(r).toMatchObject({
      pollId: poll.id,
      unopposed: true,
      ballots: 0,
      totalVotes: 0,
      abstentions: null,
      tie: false,
      auditOk: true,
    });
    expect(r.rows.map((x) => [x.id, x.status, x.votes])).toEqual(
      idsOf(c).map((id) => [id, "elected", 0]),
    );
  });

  it.each([
    ["1 candidate, 1 seat", 1, 1, true],
    ["3 candidates, 3 seats", 3, 3, true],
    ["4 candidates, 3 seats", 3, 4, false],
    ["2 candidates, 1 seat", 1, 2, false],
  ])("should judge %s: unopposed=%s", async (_l, seats, n, unopposed) => {
    const e = await closedElection();
    await createContest(e.id, { seats, candidates: n });
    const [r] = await loadElectionResults(e.id);
    expect(r.unopposed).toBe(unopposed);
  });

  it("should not count invalid, submitted or under_review candidates", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 1 });
    for (const status of ["invalid", "submitted", "under_review"])
      await createCandidate(poll.id, { status });
    const [r] = await loadElectionResults(e.id);
    expect(r.unopposed).toBe(true);
    expect(idsOf(r.rows)).toEqual(idsOf(c));
  });

  it("should treat legacy elected_unopposed candidates like valid ones", async () => {
    const e = await closedElection();
    const poll = await createPoll(e.id, { maxSelections: 2 });
    await createCandidate(poll.id, { status: "valid" });
    await createCandidate(poll.id, { status: "elected_unopposed" });
    const [r] = await loadElectionResults(e.id);
    expect(r.unopposed).toBe(true);
    expect(r.rows.map((x) => x.status)).toEqual(["elected", "elected"]);
  });

  it("should not need any stored elected_unopposed status", async () => {
    const e = await closedElection();
    const { candidates: c } = await createContest(e.id, {
      seats: 1,
      candidates: 1,
      status: "valid",
    });
    expect(c[0].status).toBe("valid");
    expect((await loadElectionResults(e.id))[0].unopposed).toBe(true);
  });
});

/** A position nobody validly stood for is not a result: it must not appear at all. */
describe("results: empty polls", () => {
  useCleanDb();

  it("should return [] for an election with no polls", async () => {
    const e = await closedElection();
    expect(await loadElectionResults(e.id)).toEqual([]);
  });

  it("should omit a poll whose candidates are all submitted/invalid/under_review", async () => {
    const e = await closedElection();
    await createContest(e.id, { seats: 1, candidates: 1, status: "submitted" });
    await createContest(e.id, { seats: 1, candidates: 1, status: "invalid" });
    await createContest(e.id, { seats: 1, candidates: 1, status: "under_review" });
    expect(await loadElectionResults(e.id)).toEqual([]);
  });

  it("should return only the non-empty polls, in display order", async () => {
    const e = await closedElection();
    const first = await createContest(e.id, { seats: 1, candidates: 2, position: "B-first" });
    await createContest(e.id, { seats: 1, candidates: 1, status: "invalid", position: "Empty" });
    const last = await createContest(e.id, { seats: 1, candidates: 2, position: "A-last" });
    const results = await loadElectionResults(e.id);
    expect(results.map((r) => r.pollId)).toEqual([first.poll.id, last.poll.id]);
  });

  it("should keep polls independent of each other's ballots", async () => {
    const e = await closedElection();
    const a = await createContest(e.id, { seats: 1, candidates: 2 });
    const b = await createContest(e.id, { seats: 1, candidates: 2 });
    await seedTally(a.poll.id, 5, [[a.candidates[0].id, 5]]);
    await seedTally(b.poll.id, 2, [[b.candidates[1].id, 2]]);
    const [ra, rb] = await loadElectionResults(e.id);
    expect([ra.ballots, ra.totalVotes, rb.ballots, rb.totalVotes]).toEqual([5, 5, 2, 2]);
  });
});

/** A tie at the seat cutoff cannot be resolved by the system; it must be flagged for a runoff. */
describe("results: tie detection", () => {
  useCleanDb();

  const run = async (seats: number, tally: number[]) => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats, candidates: tally.length });
    await seedTally(
      poll.id,
      100,
      tally.map((n, i) => [c[i].id, n] as [number, number]),
    );
    const [r] = await loadElectionResults(e.id);
    return { r, c };
  };

  it("should flag a single-seat tie for first place and mark both as tied", async () => {
    const { r, c } = await run(1, [5, 5, 1]);
    expect(r.tie).toBe(true);
    const tied = r.rows
      .filter((x) => x.status === "tied")
      .map((x) => x.id)
      .sort();
    expect(tied).toEqual([c[0].id, c[1].id].sort());
    expect(r.rows.find((x) => x.id === c[2].id)!.status).toBe("");
  });

  it("should mark every candidate in a three-way single-seat tie", async () => {
    const { r } = await run(1, [4, 4, 4, 1]);
    expect(r.rows.filter((x) => x.status === "tied")).toHaveLength(3);
  });

  it("should flag a tie between ranks 3 and 4 in a 3-seat poll", async () => {
    const { r, c } = await run(3, [10, 9, 5, 5, 1]);
    expect(r.tie).toBe(true);
    const status = (i: number) => r.rows.find((x) => x.id === c[i].id)!.status;
    expect([status(0), status(1), status(2), status(3), status(4)]).toEqual([
      "elected",
      "elected",
      "tied",
      "tied",
      "",
    ]);
  });

  it("should mark every candidate tied at the cutoff when 3 share the last seats", async () => {
    const { r } = await run(3, [10, 5, 5, 5, 1]);
    expect(r.rows.map((x) => x.status)).toEqual(["elected", "tied", "tied", "tied", ""]);
  });

  it("should NOT flag a tie when equal candidates are both inside the seats", async () => {
    const { r } = await run(3, [10, 5, 5, 2, 1]); // ranks 2 and 3 tie, rank 4 is lower
    expect(r.tie).toBe(false);
    expect(r.rows.map((x) => x.status)).toEqual(["elected", "elected", "elected", "", ""]);
  });

  it("should NOT flag a tie when the equal votes are zero", async () => {
    const { r } = await run(1, [0, 0, 0]);
    expect(r.tie).toBe(false);
    expect(r.rows.every((x) => x.status === "")).toBe(true);
  });

  it("should not flag a tie below the cutoff", async () => {
    const { r } = await run(1, [9, 3, 3]);
    expect(r.tie).toBe(false);
    expect(r.rows[0].status).toBe("elected");
  });

  it("should order equal vote counts deterministically by name", async () => {
    const { r } = await run(1, [5, 5]);
    expect(r.rows.map((x) => x.name)).toEqual(
      r.rows.map((x) => x.name).sort((a, b) => a.localeCompare(b)),
    );
  });
});

/** Audit invariant: totalVotes <= ballots x seats, judged only over candidates still standing. */
describe("results: audit invariant", () => {
  useCleanDb();

  it("should pass when votes are within ballots x seats", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 2 });
    await seedTally(poll.id, 10, [
      [c[0].id, 6],
      [c[1].id, 3],
    ]);
    expect((await loadElectionResults(e.id))[0].auditOk).toBe(true);
  });

  it("should pass at exactly ballots x seats", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 3, candidates: 4 });
    await seedTally(poll.id, 10, [
      [c[0].id, 10],
      [c[1].id, 10],
      [c[2].id, 10],
    ]);
    expect((await loadElectionResults(e.id))[0].auditOk).toBe(true);
  });

  it("should fail when there are more votes than ballots x seats", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 2 });
    await seedTally(poll.id, 1, [[c[0].id, 4]]); // stuffed
    const [r] = await loadElectionResults(e.id);
    expect(r.auditOk).toBe(false);
    expect(r.totalVotes).toBe(4);
  });

  /** If a candidate is disqualified after voting, their votes stay in the DB but leave the tally. */
  describe("candidate invalidated after voting", () => {
    it("should drop the candidate and recompute totals and audit from the remaining candidates", async () => {
      const e = await closedElection();
      const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 3 });
      await seedTally(poll.id, 100, [
        [c[0].id, 60],
        [c[1].id, 30],
        [c[2].id, 10],
      ]);

      await db
        .update(candidates)
        .set({ status: "invalid", invalidReason: "Disqualified after count" })
        .where(eq(candidates.id, c[0].id));

      const [r] = await loadElectionResults(e.id);
      expect(idsOf(r.rows)).toEqual([c[1].id, c[2].id]);
      expect(r.rows.map((x) => x.votes)).toEqual([30, 10]);
      expect(r.totalVotes).toBe(40); // not 100
      expect(r.ballots).toBe(100);
      expect(r.auditOk).toBe(true);
      expect(r.rows.find((x) => x.id === c[1].id)!.status).toBe("elected");
    });

    it("should evaluate the audit only over remaining candidates, so stuffing for a removed candidate is not counted", async () => {
      const e = await closedElection();
      const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 3 });
      await seedBallots(poll.id, 10);
      await seedVotes(poll.id, c[0].id, 50); // impossible volume, all for the candidate who gets removed
      await seedVotes(poll.id, c[1].id, 4);
      await db
        .update(candidates)
        .set({ status: "invalid", invalidReason: "x" })
        .where(eq(candidates.id, c[0].id));
      const [r] = await loadElectionResults(e.id);
      expect(r.totalVotes).toBe(4);
      expect(r.auditOk).toBe(true);
    });
  });
});

describe("results: row content", () => {
  useCleanDb();

  it("should list only valid candidates, named 'Given Surname', sorted by votes", async () => {
    const e = await closedElection();
    const { poll, candidates: c } = await createContest(e.id, { seats: 1, candidates: 2 });
    for (const status of ["invalid", "submitted", "under_review"])
      await createCandidate(poll.id, { status });
    await seedTally(poll.id, 5, [
      [c[1].id, 4],
      [c[0].id, 1],
    ]);
    const [r] = await loadElectionResults(e.id);
    expect(r.rows.map((x) => x.id)).toEqual([c[1].id, c[0].id]);
    expect(r.rows[0].name).toBe(`${c[1].givenNames} ${c[1].surname}`);
  });

  it("should derive abstentions only for single-seat polls", async () => {
    const e = await closedElection();
    const one = await createContest(e.id, { seats: 1, candidates: 2 });
    const three = await createContest(e.id, { seats: 3, candidates: 4 });
    await seedTally(one.poll.id, 10, [[one.candidates[0].id, 7]]);
    await seedTally(three.poll.id, 10, [[three.candidates[0].id, 7]]);
    const [r1, r3] = await loadElectionResults(e.id);
    expect(r1.abstentions).toBe(3);
    expect(r3.abstentions).toBeNull();
  });
});
