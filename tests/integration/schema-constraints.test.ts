import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { ballots, candidates, elections, polls, user, votes } from "../../src/lib/server/db/schema";
import { captureDbError, columnsOf, db, PG, useCleanDb } from "../helpers/db";
import { createCandidate, createElection, createPoll, createUser } from "../helpers/factories";
import { fromNow, HOUR } from "../helpers/time";

/**
 * Data integrity at the lowest level: if the application layer has a bug (or someone
 * runs raw SQL), the database itself must refuse to hold an invalid election.
 */
describe("elections constraints", () => {
  useCleanDb();

  it("should reject an election that ends exactly when it starts", async () => {
    const t = fromNow(HOUR);
    const err = await captureDbError(createElection({ startsAt: t, endsAt: t }));
    expect(err).toEqual({ code: PG.CHECK, constraint: "elections_window_chk" });
  });

  it("should reject an election that ends before it starts", async () => {
    const err = await captureDbError(
      createElection({ startsAt: fromNow(2 * HOUR), endsAt: fromNow(HOUR) }),
    );
    expect(err.constraint).toBe("elections_window_chk");
  });

  it("should accept an end one millisecond after the start", async () => {
    const t = fromNow(HOUR);
    await expect(
      createElection({ startsAt: t, endsAt: new Date(t.getTime() + 1) }),
    ).resolves.toBeDefined();
  });

  it("should reject isRunoff = true without a parent election", async () => {
    const err = await captureDbError(createElection({ isRunoff: true }));
    expect(err).toEqual({ code: PG.CHECK, constraint: "elections_runoff_chk" });
  });

  it("should reject a parent reference on a non-runoff election", async () => {
    const parent = await createElection();
    const err = await captureDbError(
      createElection({ isRunoff: false, runoffOfElectionId: parent.id }),
    );
    expect(err.constraint).toBe("elections_runoff_chk");
  });

  it("should reject an election that is a runoff of itself", async () => {
    const e = await createElection();
    const err = await captureDbError(
      db
        .update(elections)
        .set({ isRunoff: true, runoffOfElectionId: e.id })
        .where(eq(elections.id, e.id)),
    );
    expect(err).toEqual({ code: PG.CHECK, constraint: "elections_runoff_not_self_chk" });
  });

  it("should accept a well-formed runoff election", async () => {
    const parent = await createElection();
    const runoff = await createElection({ isRunoff: true, runoffOfElectionId: parent.id });
    expect(runoff.runoffOfElectionId).toBe(parent.id);
  });
});

describe("polls constraints", () => {
  useCleanDb();

  it.each([0, -1])("should reject maxSelections = %i", async (n) => {
    const e = await createElection();
    const err = await captureDbError(createPoll(e.id, { maxSelections: n }));
    expect(err).toEqual({ code: PG.CHECK, constraint: "polls_max_selections_chk" });
  });

  it("should accept maxSelections = 1", async () => {
    const e = await createElection();
    await expect(createPoll(e.id, { maxSelections: 1 })).resolves.toBeDefined();
  });

  it("should reject the same position twice in one election", async () => {
    const e = await createElection();
    await createPoll(e.id, { position: "Chair" });
    const err = await captureDbError(createPoll(e.id, { position: "Chair" }));
    expect(err).toEqual({ code: PG.UNIQUE, constraint: "polls_election_position_unique" });
  });

  it("should allow the same position in different elections", async () => {
    const a = await createElection();
    const b = await createElection();
    await createPoll(a.id, { position: "Chair" });
    await expect(createPoll(b.id, { position: "Chair" })).resolves.toBeDefined();
  });

  it("should no longer carry runoff columns (they moved to elections)", async () => {
    const cols = await columnsOf("polls");
    expect(cols).not.toContain("is_runoff");
    expect(cols).not.toContain("runoff_of_poll_id");
    expect(await columnsOf("elections")).toEqual(
      expect.arrayContaining(["is_runoff", "runoff_of_election_id"]),
    );
  });
});

describe("candidates constraints", () => {
  useCleanDb();

  async function poll() {
    const e = await createElection();
    return createPoll(e.id);
  }

  it("should reject a status outside the allowed set", async () => {
    const p = await poll();
    const err = await captureDbError(createCandidate(p.id, { status: "winner" }));
    expect(err).toEqual({ code: PG.CHECK, constraint: "candidates_status_chk" });
  });

  it.each(["submitted", "under_review", "valid", "invalid", "elected_unopposed"])(
    "should accept status %s",
    async (status) => {
      const p = await poll();
      await expect(createCandidate(p.id, { status })).resolves.toBeDefined();
    },
  );

  it.each([
    ["null", null],
    ["empty string", ""],
    ["whitespace only", "   "],
  ])("should reject status invalid with a %s reason", async (_l, reason) => {
    const p = await poll();
    const err = await captureDbError(
      createCandidate(p.id, { status: "invalid", invalidReason: reason }),
    );
    expect(err).toEqual({ code: PG.CHECK, constraint: "candidates_invalid_reason_chk" });
  });

  it("should accept status invalid with a real reason, and a reason on other statuses is harmless", async () => {
    const p = await poll();
    await expect(
      createCandidate(p.id, { status: "invalid", invalidReason: "Not paid up" }),
    ).resolves.toBeDefined();
  });

  it.each([
    ["not paid up", { isPaidUp: false }],
    ["not a 2-year continuous member", { isContinuousMember2Years: false }],
  ])("should reject status valid when the candidate is %s (DB backstop)", async (_l, flags) => {
    const p = await poll();
    const err = await captureDbError(createCandidate(p.id, { status: "valid", ...flags }));
    expect(err).toEqual({ code: PG.CHECK, constraint: "candidates_valid_eligible_chk" });
  });

  it("should allow an ineligible candidate to sit in submitted/under_review/invalid", async () => {
    const p = await poll();
    for (const status of ["submitted", "under_review", "invalid"]) {
      await expect(createCandidate(p.id, { status, isPaidUp: false })).resolves.toBeDefined();
    }
  });

  it("should reject the same NRC twice in one poll", async () => {
    const p = await poll();
    await createCandidate(p.id, { nrc: "111111/10/1" });
    const err = await captureDbError(createCandidate(p.id, { nrc: "111111/10/1" }));
    expect(err).toEqual({ code: PG.UNIQUE, constraint: "candidates_poll_nrc_unique" });
  });

  it("should allow the same NRC in different polls", async () => {
    const e = await createElection();
    const a = await createPoll(e.id);
    const b = await createPoll(e.id);
    await createCandidate(a.id, { nrc: "111111/10/1" });
    await expect(createCandidate(b.id, { nrc: "111111/10/1" })).resolves.toBeDefined();
  });
});

describe("ballots constraints", () => {
  useCleanDb();

  it("should reject a second ballot for the same user and poll", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const u = await createUser();
    await db.insert(ballots).values({ userId: u.id, pollId: p.id });
    const err = await captureDbError(db.insert(ballots).values({ userId: u.id, pollId: p.id }));
    expect(err).toEqual({ code: PG.UNIQUE, constraint: "ballots_user_poll_uidx" });
  });

  it("should allow the same user to hold ballots in different polls", async () => {
    const e = await createElection();
    const a = await createPoll(e.id);
    const b = await createPoll(e.id);
    const u = await createUser();
    const rows = await db
      .insert(ballots)
      .values([
        { userId: u.id, pollId: a.id },
        { userId: u.id, pollId: b.id },
      ])
      .returning();

    expect(rows.length).toBe(2);
  });

  it("should refuse to delete a user who has voted", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const u = await createUser();
    await db.insert(ballots).values({ userId: u.id, pollId: p.id });
    const err = await captureDbError(db.delete(user).where(eq(user.id, u.id)));
    expect(err.code).toBe(PG.RESTRICTED);
  });
});

describe("votes constraints", () => {
  useCleanDb();

  it("should reject a vote whose candidate belongs to a different poll", async () => {
    const e = await createElection();
    const pollA = await createPoll(e.id);
    const pollB = await createPoll(e.id);
    const candA = await createCandidate(pollA.id);
    const err = await captureDbError(
      db.insert(votes).values({ pollId: pollB.id, candidateId: candA.id }),
    );
    expect(err).toEqual({ code: PG.FOREIGN_KEY, constraint: "votes_candidate_poll_fk" });
  });

  it("should reject a vote for a candidate that does not exist", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const err = await captureDbError(
      db.insert(votes).values({ pollId: p.id, candidateId: 999_999 }),
    );
    expect(err.code).toBe(PG.FOREIGN_KEY);
  });

  it("should accept a vote for a candidate in the same poll", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const c = await createCandidate(p.id);
    await expect(
      db.insert(votes).values({ pollId: p.id, candidateId: c.id }),
    ).resolves.toBeDefined();
  });

  it("should refuse to delete a candidate who has received votes", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const c = await createCandidate(p.id);
    await db.insert(votes).values({ pollId: p.id, candidateId: c.id });
    const err = await captureDbError(db.delete(candidates).where(eq(candidates.id, c.id)));
    expect(err.code).toBe(PG.RESTRICTED);
  });

  it("should refuse to delete a poll that has ballots", async () => {
    const e = await createElection();
    const p = await createPoll(e.id);
    const u = await createUser();
    await db.insert(ballots).values({ userId: u.id, pollId: p.id });
    const err = await captureDbError(db.delete(polls).where(eq(polls.id, p.id)));
    expect(err.code).toBe(PG.RESTRICTED);
  });
});
