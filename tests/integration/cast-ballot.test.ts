import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import {
  BALLOT_ERROR_CODES,
  BALLOT_ERROR_STATUS,
  BallotError,
  castBallot,
  castBallotWithin,
  type BallotErrorCode,
  type CastBallotInput,
} from "../../src/lib/server/voting/cast-ballot";
import { ballots, user, votes } from "../../src/lib/server/db/schema";
import { columnsOf, db, queryRows, useCleanDb } from "../helpers/db";
import {
  createCandidate,
  createContest,
  createElection,
  createPoll,
  createStandardElection,
  createUser,
  createVoters,
} from "../helpers/factories";
import { endedWindow, fromNow, HOUR, upcomingWindow } from "../helpers/time";

const rejectsWith = (p: Promise<unknown>, code: BallotErrorCode) =>
  expect(p).rejects.toThrowError(expect.objectContaining({ code, name: "BallotError" }));

const counts = async () => ({
  ballots: (await db.select().from(ballots)).length,
  votes: (await db.select().from(votes)).length,
});

/** Runs castBallotWithin in a transaction whose now() is pinned by `prepare` statements. */
async function castInPinnedTx(
  input: CastBallotInput,
  prepare: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>,
) {
  return db.transaction(async (tx) => {
    await prepare(tx);
    await castBallotWithin(tx, input);
  });
}

/** Validates request-shape rules that need no database state. */
describe("castBallot: input validation", () => {
  useCleanDb();

  it.each([
    ["non-numeric poll id", () => ({ abc: [] as number[] })],
    ["fractional poll id", () => ({ "1.5": [1] })],
    ["negative poll id", () => ({ "-1": [1] })],
    ["zero poll id", () => ({ "0": [1] })],
  ])("should reject a %s", async (_l, make) => {
    const { election } = await createStandardElection();
    const voter = await createUser();
    await rejectsWith(
      castBallot({ userId: voter.id, electionId: election.id, selections: make() as never }),
      "INVALID_SELECTION",
    );
  });

  it.each([
    ["fractional candidate id", [1.5]],
    ["negative candidate id", [-3]],
    ["zero candidate id", [0]],
    ["NaN candidate id", [Number.NaN]],
  ])("should reject a %s", async (_l, ids) => {
    const { election, chair } = await createStandardElection();
    const voter = await createUser();
    await rejectsWith(
      castBallot({
        userId: voter.id,
        electionId: election.id,
        selections: { [chair.poll.id]: ids },
      }),
      "INVALID_SELECTION",
    );
  });

  it("should reject a non-array selection value", async () => {
    const { election, chair } = await createStandardElection();
    const voter = await createUser();
    await rejectsWith(
      castBallot({
        userId: voter.id,
        electionId: election.id,
        selections: { [chair.poll.id]: 5 as never },
      }),
      "INVALID_SELECTION",
    );
  });

  it("should reject the same candidate selected twice in one poll", async () => {
    const { election, committee } = await createStandardElection();
    const voter = await createUser();
    const c = committee.candidates[0].id;
    await rejectsWith(
      castBallot({
        userId: voter.id,
        electionId: election.id,
        selections: { [committee.poll.id]: [c, c] },
      }),
      "INVALID_SELECTION",
    );
  });

  it("should validate the request shape before touching the database", async () => {
    // The voter does not exist and the election does not exist, yet the shape error wins.
    await rejectsWith(
      castBallot({ userId: "ghost", electionId: 424242, selections: { "-1": [1] } }),
      "INVALID_SELECTION",
    );
  });

  it("should write nothing when the request is rejected", async () => {
    const { election, chair } = await createStandardElection();
    const voter = await createUser();
    await expect(
      castBallot({
        userId: voter.id,
        electionId: election.id,
        selections: { [chair.poll.id]: [1.5] },
      }),
    ).rejects.toBeInstanceOf(BallotError);
    expect(await counts()).toEqual({ ballots: 0, votes: 0 });
  });
});

/** Only verified, non-suspended members may vote. Eligibility is read from the DB, not the session. */
describe("castBallot: voter eligibility", () => {
  useCleanDb();

  async function setup() {
    const f = await createStandardElection();
    return {
      ...f,
      input: (userId: string): CastBallotInput => ({
        userId,
        electionId: f.election.id,
        selections: {},
      }),
    };
  }

  it("should reject an unknown voter", async () => {
    const { input } = await setup();
    await rejectsWith(castBallot(input("nobody")), "VOTER_NOT_FOUND");
  });

  it("should reject an unverified voter", async () => {
    const { input } = await setup();
    const v = await createUser({ isVerified: false });
    await rejectsWith(castBallot(input(v.id)), "NOT_VERIFIED");
  });

  it("should reject a permanently banned voter (banned, no expiry)", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: true, banExpires: null });
    await rejectsWith(castBallot(input(v.id)), "BANNED");
  });

  it("should reject a voter whose ban has not expired yet", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: true, banExpires: fromNow(HOUR) });
    await rejectsWith(castBallot(input(v.id)), "BANNED");
  });

  it("should allow a voter whose ban expired in the past", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: true, banExpires: fromNow(-HOUR) });
    await expect(castBallot(input(v.id))).resolves.toBeUndefined();
  });

  it("should ignore banExpires when banned is false", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: false, banExpires: fromNow(HOUR) });
    await expect(castBallot(input(v.id))).resolves.toBeUndefined();
  });

  it("should report BANNED (not NOT_VERIFIED) for a voter who is both", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: true, isVerified: false });
    await rejectsWith(castBallot(input(v.id)), "BANNED");
  });

  it("should NOT block a ban that expires exactly at now() (strict > comparison)", async () => {
    // now() is constant inside a transaction, so we can make ban_expires equal it exactly.
    const { input } = await setup();
    const v = await createUser({ banned: true });
    await expect(
      castInPinnedTx(input(v.id), (tx) =>
        tx.execute(
          sql`UPDATE "user" SET ban_expires = (now() AT TIME ZONE 'UTC') WHERE id = ${v.id}`,
        ),
      ),
    ).resolves.toBeUndefined();
  });

  it("should block a ban that expires one microsecond after now()", async () => {
    const { input } = await setup();
    const v = await createUser({ banned: true });
    await rejectsWith(
      castInPinnedTx(input(v.id), (tx) =>
        tx.execute(
          sql`UPDATE "user" SET ban_expires = (now() AT TIME ZONE 'UTC') + interval '1 microsecond' WHERE id = ${v.id}`,
        ),
      ),
      "BANNED",
    );
  });

  it("should read eligibility fresh from the DB on every call", async () => {
    const { input } = await setup();
    const v = await createUser();
    await db.update(user).set({ banned: true }).where(eq(user.id, v.id));
    await rejectsWith(castBallot(input(v.id)), "BANNED");
  });
});

/** The election window is judged by the DB clock: [startsAt, endsAt) and not closed. */
describe("castBallot: election state", () => {
  useCleanDb();

  it("should reject an unknown election", async () => {
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: 999_999, selections: {} }),
      "ELECTION_NOT_FOUND",
    );
  });

  it("should reject voting before the election starts", async () => {
    const { election } = await createStandardElection(upcomingWindow());
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: election.id, selections: {} }),
      "ELECTION_NOT_OPEN",
    );
  });

  it("should reject voting after the window ended even if not formally closed", async () => {
    const { election } = await createStandardElection(endedWindow());
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: election.id, selections: {} }),
      "ELECTION_NOT_OPEN",
    );
  });

  it("should reject voting when isClosed = true even inside the window", async () => {
    const { election } = await createStandardElection({ isClosed: true });
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: election.id, selections: {} }),
      "ELECTION_NOT_OPEN",
    );
  });

  it("should reject voting if election ends exactly at now()", async () => {
    const { election } = await createStandardElection();
    const v = await createUser();
    await rejectsWith(
      castInPinnedTx({ userId: v.id, electionId: election.id, selections: {} }, (tx) =>
        tx.execute(
          sql`UPDATE elections SET starts_at = now() - interval '1 hour', ends_at = now() WHERE id = ${election.id}`,
        ),
      ),
      "ELECTION_NOT_OPEN",
    );
  });

  it("should accept voting if election starts exactly at now() (start is inclusive)", async () => {
    const { election } = await createStandardElection();
    const v = await createUser();
    await expect(
      castInPinnedTx({ userId: v.id, electionId: election.id, selections: {} }, (tx) =>
        tx.execute(
          sql`UPDATE elections SET starts_at = now(), ends_at = now() + interval '1 hour' WHERE id = ${election.id}`,
        ),
      ),
    ).resolves.toBeUndefined();
  });
});

/**
 * An election with nothing contested has no ballot. This used to reuse ELECTION_NOT_FOUND,
 * which told voters the election did not exist.
 */
describe("castBallot: nothing to vote on", () => {
  useCleanDb();

  it("should throw NOTHING_TO_VOTE_ON for an election with no polls", async () => {
    const e = await createElection();
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: e.id, selections: {} }),
      "NOTHING_TO_VOTE_ON",
    );
  });

  it("should throw NOTHING_TO_VOTE_ON when no poll has a valid candidate", async () => {
    const e = await createElection();
    await createContest(e.id, { candidates: 1, status: "submitted" });
    await createContest(e.id, { candidates: 1, status: "under_review" });
    await createContest(e.id, { candidates: 1, status: "invalid" });
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: e.id, selections: {} }),
      "NOTHING_TO_VOTE_ON",
    );
    expect(await counts()).toEqual({ ballots: 0, votes: 0 });
  });

  // Decision (R-2 consequence): an election where every poll is unopposed also has nothing to vote on.
  it("should throw NOTHING_TO_VOTE_ON when every poll is unopposed", async () => {
    const e = await createElection();
    await createContest(e.id, { seats: 1, candidates: 1 });
    await createContest(e.id, { seats: 3, candidates: 3 });
    const v = await createUser();
    await rejectsWith(
      castBallot({ userId: v.id, electionId: e.id, selections: {} }),
      "NOTHING_TO_VOTE_ON",
    );
  });
});

/** The ballot = contested polls only. Participation is recorded per poll, abstentions included. */
describe("castBallot: ballot composition", () => {
  useCleanDb();

  it("should exclude polls whose candidates are all submitted, under_review or invalid", async () => {
    const e = await createElection();
    const chair = await createContest(e.id, { seats: 1, candidates: 2 });
    const dead = await createPoll(e.id, { maxSelections: 1 });
    for (const status of ["submitted", "under_review", "invalid"])
      await createCandidate(dead.id, { status });
    const v = await createUser();

    await castBallot({
      userId: v.id,
      electionId: e.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });

    const rows = await db.select().from(ballots);
    expect(rows.map((r) => r.pollId)).toEqual([chair.poll.id]);
  });

  it("should reject a selection in a poll that is not on the ballot", async () => {
    const e = await createElection();
    const chair = await createContest(e.id, { seats: 1, candidates: 2 });
    const dead = await createPoll(e.id, { maxSelections: 1 });
    const hidden = await createCandidate(dead.id, { status: "submitted" });
    const v = await createUser();
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: e.id,
        selections: { [chair.poll.id]: [], [dead.id]: [hidden.id] },
      }),
      "INVALID_SELECTION",
    );
  });

  it("should leave unopposed polls (R-2) off the ballot, even when the voter picks in them", async () => {
    const e = await createElection();
    const contested = await createContest(e.id, { seats: 1, candidates: 2 });
    const unopposed = await createContest(e.id, { seats: 3, candidates: 3 });
    const v = await createUser();

    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: e.id,
        selections: { [unopposed.poll.id]: [unopposed.candidates[0].id] },
      }),
      "INVALID_SELECTION",
    );

    await castBallot({ userId: v.id, electionId: e.id, selections: { [unopposed.poll.id]: [] } }); // empty is ignored
    expect((await db.select().from(ballots)).map((r) => r.pollId)).toEqual([contested.poll.id]);
  });

  it("should put a poll on the ballot at exactly seats + 1 candidates", async () => {
    const e = await createElection();
    const p = await createContest(e.id, { seats: 3, candidates: 4 });
    const v = await createUser();
    await castBallot({ userId: v.id, electionId: e.id, selections: {} });
    expect((await db.select().from(ballots)).map((r) => r.pollId)).toEqual([p.poll.id]);
  });

  it("should reject a candidate who is not valid (invalid / submitted / under_review)", async () => {
    const e = await createElection();
    const p = await createContest(e.id, { seats: 1, candidates: 2 });
    const v = await createUser();
    for (const status of ["invalid", "submitted", "under_review"]) {
      const bad = await createCandidate(p.poll.id, { status });
      await rejectsWith(
        castBallot({ userId: v.id, electionId: e.id, selections: { [p.poll.id]: [bad.id] } }),
        "INVALID_SELECTION",
      );
    }
  });

  it("should reject a candidate that belongs to another poll", async () => {
    const { election, chair, deputy } = await createStandardElection();
    const v = await createUser();
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: election.id,
        selections: { [chair.poll.id]: [deputy.candidates[0].id] },
      }),
      "INVALID_SELECTION",
    );
  });

  it("should reject more selections than seats", async () => {
    const { election, chair, committee } = await createStandardElection();
    const v = await createUser();
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: election.id,
        selections: { [chair.poll.id]: chair.candidates.slice(0, 2).map((c) => c.id) },
      }),
      "TOO_MANY_SELECTIONS",
    );
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: election.id,
        selections: { [committee.poll.id]: committee.candidates.slice(0, 4).map((c) => c.id) },
      }),
      "TOO_MANY_SELECTIONS",
    );
  });

  it("should accept exactly as many selections as seats and store one vote per pick", async () => {
    const { election, committee } = await createStandardElection();
    const v = await createUser();
    const picks = committee.candidates.slice(0, 3).map((c) => c.id);
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [committee.poll.id]: picks },
    });
    const stored = await db.select().from(votes).where(eq(votes.pollId, committee.poll.id));
    expect(stored.map((r) => r.candidateId).sort()).toEqual([...picks].sort());
  });

  it("should record an abstention (empty array) as a ballot row with no votes", async () => {
    const { election, chair, deputy, committee } = await createStandardElection();
    const v = await createUser();
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [], [deputy.poll.id]: [], [committee.poll.id]: [] },
    });
    expect(await counts()).toEqual({ ballots: 3, votes: 0 });
  });

  it("should treat missing poll ids as abstentions", async () => {
    const { election } = await createStandardElection();
    const v = await createUser();
    await castBallot({ userId: v.id, electionId: election.id, selections: {} });
    expect(await counts()).toEqual({ ballots: 3, votes: 0 });
  });

  it("should record a mix of votes and abstentions", async () => {
    const { election, chair } = await createStandardElection();
    const v = await createUser();
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[1].id] },
    });
    expect(await counts()).toEqual({ ballots: 3, votes: 1 });
  });

  it("should be atomic: a bad later poll leaves no ballots or votes behind", async () => {
    const { election, chair, committee } = await createStandardElection();
    const v = await createUser();
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: election.id,
        selections: {
          [chair.poll.id]: [chair.candidates[0].id],
          [committee.poll.id]: committee.candidates.map((c) => c.id),
        },
      }),
      "TOO_MANY_SELECTIONS",
    );
    expect(await counts()).toEqual({ ballots: 0, votes: 0 });
  });

  it("should reject a second ballot by the same voter and keep the first intact", async () => {
    const { election, chair } = await createStandardElection();
    const v = await createUser();
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });
    await rejectsWith(
      castBallot({
        userId: v.id,
        electionId: election.id,
        selections: { [chair.poll.id]: [chair.candidates[1].id] },
      }),
      "ALREADY_VOTED",
    );
    expect(await counts()).toEqual({ ballots: 3, votes: 1 });
  });

  it("should let different voters vote independently", async () => {
    const { election, chair } = await createStandardElection();
    const [a, b] = await createVoters(2);
    await castBallot({
      userId: a.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });
    await castBallot({
      userId: b.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });
    expect(await counts()).toEqual({ ballots: 6, votes: 2 });
  });
});

/** Admins are members too: the admin role must neither grant nor remove the right to vote. */
describe("castBallot: privileged roles", () => {
  useCleanDb();

  it.each(["admin", "super_admin"])("should let a verified %s cast a ballot", async (role) => {
    const { election, chair } = await createStandardElection();
    const v = await createUser({ role });
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });
    expect((await counts()).ballots).toBe(3);
  });

  it("should not let the admin role bypass verification or a ban", async () => {
    const { election } = await createStandardElection();
    const unverified = await createUser({ role: "admin", isVerified: false });
    const banned = await createUser({ role: "super_admin", banned: true });
    await rejectsWith(
      castBallot({ userId: unverified.id, electionId: election.id, selections: {} }),
      "NOT_VERIFIED",
    );
    await rejectsWith(
      castBallot({ userId: banned.id, electionId: election.id, selections: {} }),
      "BANNED",
    );
  });
});

/** The unique (userId, pollId) index must make double-voting impossible even under a race. */
describe("castBallot: concurrency", () => {
  useCleanDb();

  it("should let exactly one of two simultaneous identical ballots succeed", async () => {
    const { election, chair } = await createStandardElection();
    const v = await createUser();
    const input = {
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    };

    const results = await Promise.allSettled([castBallot(input), castBallot(input)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ name: "BallotError", code: "ALREADY_VOTED" });

    const rows = await db.select().from(ballots).where(eq(ballots.userId, v.id));
    expect(rows).toHaveLength(3); // one per poll on the ballot, never doubled
    expect(await db.select().from(votes)).toHaveLength(1);
  });

  it("should still allow only one success when many identical ballots race", async () => {
    const { election, chair } = await createStandardElection();
    const v = await createUser();
    const input = {
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    };

    const results = await Promise.allSettled(Array.from({ length: 6 }, () => castBallot(input)));

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((x): x is PromiseRejectedResult => x.status === "rejected")) {
      expect(r.reason).toMatchObject({ code: "ALREADY_VOTED" });
    }
    expect(await counts()).toEqual({ ballots: 3, votes: 1 });
  });

  it("should let many different voters vote at the same time without blocking each other", async () => {
    const { election, chair } = await createStandardElection();
    const voters = await createVoters(8);
    const results = await Promise.allSettled(
      voters.map((v) =>
        castBallot({
          userId: v.id,
          electionId: election.id,
          selections: { [chair.poll.id]: [chair.candidates[0].id] },
        }),
      ),
    );
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await counts()).toEqual({ ballots: 24, votes: 8 });
  });
});

/** Validates the secret-ballot invariant: a vote cannot be linked back to a voter. */
describe("secret ballot", () => {
  useCleanDb();

  it("should have no user column, no timestamp and a random uuid key on votes", async () => {
    expect(await columnsOf("votes")).toEqual(["candidate_id", "id", "poll_id"]);
    const [idCol] = await queryRows<{ data_type: string }>(
      sql`SELECT data_type FROM information_schema.columns WHERE table_name = 'votes' AND column_name = 'id'`,
    );
    expect(idCol.data_type).toBe("uuid");
  });

  it("should reference only candidates: no foreign key from votes to ballots or user", async () => {
    const fks = await queryRows<{ ref: string }>(
      sql`SELECT confrelid::regclass::text AS ref FROM pg_constraint WHERE conrelid = 'votes'::regclass AND contype = 'f'`,
    );
    expect(fks.map((f) => f.ref)).toEqual(["candidates"]);
  });

  it("should store no choice on the ballots table", async () => {
    expect(await columnsOf("ballots")).toEqual(["cast_at", "id", "poll_id", "user_id"]);
  });

  it("should write only (poll, candidate) pairs to votes after a real ballot", async () => {
    const { election, chair } = await createStandardElection();
    const v = await createUser();
    await castBallot({
      userId: v.id,
      electionId: election.id,
      selections: { [chair.poll.id]: [chair.candidates[0].id] },
    });

    const rows = await queryRows<Record<string, unknown>>(sql`SELECT * FROM votes`);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["candidate_id", "id", "poll_id"]);
    expect(JSON.stringify(rows[0])).not.toContain(v.id);
  });
});

/** Every error code the API can raise must have an explicit HTTP status. */
describe("BALLOT_ERROR_STATUS", () => {
  useCleanDb();

  it("should map every BallotErrorCode, and nothing else", () => {
    expect(Object.keys(BALLOT_ERROR_STATUS).sort()).toEqual([...BALLOT_ERROR_CODES].sort());
  });

  it.each([
    ["VOTER_NOT_FOUND", 401],
    ["NOT_VERIFIED", 403],
    ["BANNED", 403],
    ["ELECTION_NOT_FOUND", 404],
    ["ELECTION_NOT_OPEN", 409],
    ["NOTHING_TO_VOTE_ON", 409],
    ["INVALID_SELECTION", 400],
    ["TOO_MANY_SELECTIONS", 400],
    ["ALREADY_VOTED", 409],
  ] as const)("should map %s to HTTP %i", (code, status) => {
    expect(BALLOT_ERROR_STATUS[code]).toBe(status);
  });
});
