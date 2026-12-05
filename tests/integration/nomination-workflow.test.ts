import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import {
  ALLOWED_TRANSITIONS,
  NominationError,
  submitNomination,
  transitionCandidate,
  type CandidateStatus,
  type NominationErrorCode,
  type SubmitNominationInput,
} from "../../src/lib/server/voting/nominations";
import { candidates } from "../../src/lib/server/db/schema";
import { captureDbError, db, PG, useCleanDb } from "../helpers/db";
import { createCandidate, createElection, createPoll } from "../helpers/factories";
import { endedWindow, upcomingWindow } from "../helpers/time";

const rejectsWith = (p: Promise<unknown>, code: NominationErrorCode) =>
  expect(p).rejects.toThrowError(expect.objectContaining({ code, name: "NominationError" }));

const nomination = (
  pollId: number,
  o: Partial<SubmitNominationInput> = {},
): SubmitNominationInput => ({
  pollId,
  surname: "Mwale",
  givenNames: "Chanda",
  nrc: "148291/10/1",
  msczMembershipNumber: "MSCZ-1000",
  highestQualification: "MBChB",
  isPaidUp: true,
  isContinuousMember2Years: true,
  receivedVia: "email",
  receivedBy: "admin-1",
  ...o,
});

/** Nominations can only be taken before voting opens, and every one leaves a receipt. */
describe("nominations: submission & receipt logging", () => {
  useCleanDb();

  async function openForNominations() {
    const e = await createElection(upcomingWindow());
    return { e, poll: await createPoll(e.id) };
  }

  it("should store a submitted candidate with receivedAt, receivedVia and receivedBy", async () => {
    const { poll } = await openForNominations();
    const c = await submitNomination(
      nomination(poll.id, { receivedVia: "hand_delivery", receivedBy: "admin-7" }),
    );

    expect(c.status).toBe("submitted");
    expect(c.receivedVia).toBe("hand_delivery");
    expect(c.receivedBy).toBe("admin-7");
    expect(c.receivedAt).toBeInstanceOf(Date);
    expect(Math.abs(Date.now() - c.receivedAt!.getTime())).toBeLessThan(60_000);
    expect([c.reviewedBy, c.reviewedAt, c.invalidReason, c.sourceCandidateId]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("should record eligibility declarations as given and default them to false", async () => {
    const { poll } = await openForNominations();
    const c = await submitNomination(
      nomination(poll.id, { isPaidUp: undefined, isContinuousMember2Years: undefined }),
    );
    expect([
      c.isPaidUp,
      c.isContinuousMember2Years,
      c.isAssociateMember,
      c.hasDisciplinaryRecord,
    ]).toEqual([false, false, false, false]);
  });

  it.each([
    "receivedVia",
    "receivedBy",
    "surname",
    "givenNames",
    "nrc",
    "msczMembershipNumber",
    "highestQualification",
  ] as const)("should reject a nomination with a blank %s", async (field) => {
    const { poll } = await openForNominations();
    await rejectsWith(submitNomination(nomination(poll.id, { [field]: "  " })), "INVALID_INPUT");
    expect(await db.select().from(candidates)).toHaveLength(0);
  });

  it("should reject the same NRC twice in one poll but allow it in another poll", async () => {
    const { e, poll } = await openForNominations();
    await submitNomination(nomination(poll.id));
    await rejectsWith(submitNomination(nomination(poll.id)), "DUPLICATE_NOMINATION");
    const other = await createPoll(e.id);
    await expect(submitNomination(nomination(other.id))).resolves.toBeDefined();
  });

  it("should reject a nomination for an unknown poll", async () => {
    await rejectsWith(submitNomination(nomination(999_999)), "POLL_NOT_FOUND");
  });

  it("should close nominations once voting has started", async () => {
    const e = await createElection(); // open window = voting already started
    const poll = await createPoll(e.id);
    await rejectsWith(submitNomination(nomination(poll.id)), "NOMINATIONS_CLOSED");
  });

  it("should close nominations once the election is closed", async () => {
    const e = await createElection({ ...endedWindow(), isClosed: true });
    const poll = await createPoll(e.id);
    await rejectsWith(submitNomination(nomination(poll.id)), "NOMINATIONS_CLOSED");
  });
});

/** submitted -> under_review -> valid | invalid, plus disqualification (valid -> invalid) and appeal (invalid -> under_review). */
describe("nominations: status transitions", () => {
  useCleanDb();

  async function candidateIn(status: string, flags: Partial<typeof candidates.$inferInsert> = {}) {
    const e = await createElection(upcomingWindow());
    const poll = await createPoll(e.id);
    return createCandidate(poll.id, { status, ...flags });
  }
  const reload = async (id: number) =>
    (await db.select().from(candidates).where(eq(candidates.id, id)))[0];

  it("should walk submitted -> under_review -> valid and stamp the reviewer", async () => {
    const c = await candidateIn("submitted", { reviewedBy: null, reviewedAt: null });
    const a = await transitionCandidate({
      candidateId: c.id,
      to: "under_review",
      reviewerId: "admin-1",
    });
    expect(a.status).toBe("under_review");
    expect(a.reviewedBy).toBeNull(); // not decided yet

    const b = await transitionCandidate({ candidateId: c.id, to: "valid", reviewerId: "admin-2" });
    expect(b).toMatchObject({ status: "valid", reviewedBy: "admin-2", invalidReason: null });
    expect(b.reviewedAt).toBeInstanceOf(Date);
  });

  it("should walk under_review -> invalid with a trimmed reason", async () => {
    const c = await candidateIn("under_review");
    const r = await transitionCandidate({
      candidateId: c.id,
      to: "invalid",
      reviewerId: "admin-1",
      reason: "  Subscription lapsed  ",
    });
    expect(r).toMatchObject({
      status: "invalid",
      invalidReason: "Subscription lapsed",
      reviewedBy: "admin-1",
    });
  });

  it.each([undefined, null, "", "   "])(
    "should require a reason to mark invalid (got %j)",
    async (reason) => {
      const c = await candidateIn("under_review");
      await rejectsWith(
        transitionCandidate({ candidateId: c.id, to: "invalid", reviewerId: "a", reason }),
        "REASON_REQUIRED",
      );
      expect((await reload(c.id)).status).toBe("under_review");
    },
  );

  it("should allow an appeal (invalid -> under_review) and clear the old reason", async () => {
    const c = await candidateIn("invalid", { invalidReason: "Not paid up" });
    const r = await transitionCandidate({
      candidateId: c.id,
      to: "under_review",
      reviewerId: "admin-1",
    });
    expect(r).toMatchObject({ status: "under_review", invalidReason: null });
  });

  it("should allow disqualifying a valid candidate (valid -> invalid) with a reason", async () => {
    const c = await candidateIn("valid");
    const r = await transitionCandidate({
      candidateId: c.id,
      to: "invalid",
      reviewerId: "admin-1",
      reason: "Misconduct found",
    });
    expect(r.status).toBe("invalid");
  });

  const illegal: [CandidateStatus, CandidateStatus][] = [
    ["submitted", "valid"],
    ["submitted", "invalid"],
    ["submitted", "submitted"],
    ["under_review", "submitted"],
    ["under_review", "under_review"],
    ["valid", "submitted"],
    ["valid", "under_review"],
    ["valid", "valid"],
    ["invalid", "submitted"],
    ["invalid", "valid"],
    ["invalid", "invalid"],
  ];
  it.each(illegal)("should reject %s -> %s", async (from, to) => {
    const c = await candidateIn(from);
    await rejectsWith(
      transitionCandidate({ candidateId: c.id, to, reviewerId: "a", reason: "r" }),
      "INVALID_TRANSITION",
    );
    expect((await reload(c.id)).status).toBe(from);
  });

  it("should treat legacy elected_unopposed as terminal", () => {
    expect(ALLOWED_TRANSITIONS.elected_unopposed).toEqual([]);
  });

  it("should reject an unknown candidate", async () => {
    await rejectsWith(
      transitionCandidate({ candidateId: 999_999, to: "under_review", reviewerId: "a" }),
      "CANDIDATE_NOT_FOUND",
    );
  });
});

/** The app gives readable errors; the DB check candidates_valid_eligible_chk is the backstop. */
describe("nominations: eligibility enforcement", () => {
  useCleanDb();

  async function underReview(flags: Partial<typeof candidates.$inferInsert>) {
    const e = await createElection(upcomingWindow());
    const poll = await createPoll(e.id);
    return createCandidate(poll.id, { status: "under_review", ...flags });
  }

  it.each([
    ["not paid up", { isPaidUp: false }, ["Membership subscription is not paid up."]],
    [
      "not a 2-year continuous member",
      { isContinuousMember2Years: false },
      ["Not a continuous member for at least 2 years."],
    ],
    [
      "both",
      { isPaidUp: false, isContinuousMember2Years: false },
      ["Membership subscription is not paid up.", "Not a continuous member for at least 2 years."],
    ],
  ])("should refuse to mark valid a candidate who is %s", async (_l, flags, reasons) => {
    const c = await underReview(flags);
    const err = await transitionCandidate({
      candidateId: c.id,
      to: "valid",
      reviewerId: "a",
    }).catch((e) => e);
    expect(err).toBeInstanceOf(NominationError);
    expect(err).toMatchObject({ code: "NOT_ELIGIBLE", details: reasons });
    expect((await db.select().from(candidates).where(eq(candidates.id, c.id)))[0].status).toBe(
      "under_review",
    );
  });

  it("should still let an ineligible candidate be marked invalid", async () => {
    const c = await underReview({ isPaidUp: false });
    await expect(
      transitionCandidate({
        candidateId: c.id,
        to: "invalid",
        reviewerId: "a",
        reason: "Not paid up",
      }),
    ).resolves.toBeDefined();
  });

  it("should stop raw SQL from making an ineligible candidate valid", async () => {
    const c = await underReview({ isPaidUp: false });
    const err = await captureDbError(
      db.execute(sql`UPDATE candidates SET status = 'valid' WHERE id = ${c.id}`),
    );
    expect(err).toEqual({ code: PG.CHECK, constraint: "candidates_valid_eligible_chk" });
  });
});

/** Fairness lock: nobody joins the ballot after voting opens; after close, everything is frozen. */
describe("nominations: election locks", () => {
  useCleanDb();

  async function inElection(election: Parameters<typeof createElection>[0], status: string) {
    const e = await createElection(election);
    const poll = await createPoll(e.id);
    return createCandidate(poll.id, { status });
  }

  it("should refuse to add a candidate to the ballot once voting has started", async () => {
    const c = await inElection({}, "under_review"); // default window is open
    await rejectsWith(
      transitionCandidate({ candidateId: c.id, to: "valid", reviewerId: "a" }),
      "ELECTION_LOCKED",
    );
  });

  it("should still allow disqualifying a valid candidate while voting is open", async () => {
    const c = await inElection({}, "valid");
    const r = await transitionCandidate({
      candidateId: c.id,
      to: "invalid",
      reviewerId: "a",
      reason: "Disqualified",
    });
    expect(r.status).toBe("invalid");
  });

  it.each([
    ["under_review", "invalid"],
    ["valid", "invalid"],
    ["invalid", "under_review"],
    ["submitted", "under_review"],
  ] as const)("should freeze %s -> %s once the election is closed", async (from, to) => {
    const c = await inElection({ ...endedWindow(), isClosed: true }, from);
    await rejectsWith(
      transitionCandidate({ candidateId: c.id, to, reviewerId: "a", reason: "r" }),
      "ELECTION_LOCKED",
    );
  });
});
