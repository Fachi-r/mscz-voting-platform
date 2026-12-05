// src/lib/server/voting/nominations.ts
// Nomination intake + review workflow. This is the application layer that decides who may
// become `valid` (and therefore appear on a ballot).
import { eq, sql } from "drizzle-orm";
import { db } from "../db";
import { candidates, elections, polls } from "../db/schema";
import { getPgErrorCode } from "../admin";

export type CandidateStatus =
  | "submitted"
  | "under_review"
  | "valid"
  | "invalid"
  | "elected_unopposed";

export type NominationErrorCode =
  | "INVALID_INPUT"
  | "POLL_NOT_FOUND"
  | "CANDIDATE_NOT_FOUND"
  | "NOMINATIONS_CLOSED"
  | "DUPLICATE_NOMINATION"
  | "INVALID_TRANSITION"
  | "NOT_ELIGIBLE"
  | "REASON_REQUIRED"
  | "ELECTION_LOCKED";

export class NominationError extends Error {
  constructor(
    public readonly code: NominationErrorCode,
    message: string,
    public readonly details: string[] = [],
  ) {
    super(message);
    this.name = "NominationError";
  }
}

/**
 * Allowed moves. `valid -> invalid` is a disqualification (allowed until close, reason required);
 * `invalid -> under_review` is an appeal. Everything else is rejected.
 */
export const ALLOWED_TRANSITIONS: Record<CandidateStatus, CandidateStatus[]> = {
  submitted: ["under_review"],
  under_review: ["valid", "invalid"],
  valid: ["invalid"],
  invalid: ["under_review"],
  elected_unopposed: [], // legacy
};

/**
 * Eligibility rules for becoming `valid`. To add a rule (e.g. associate members or a
 * disciplinary record) append one entry; the DB check `candidates_valid_eligible_chk`
 * is the backstop for the first two.
 */
export const ELIGIBILITY_RULES: {
  key: string;
  ok: (c: { isPaidUp: boolean; isContinuousMember2Years: boolean }) => boolean;
  reason: string;
}[] = [
  { key: "paid_up", ok: (c) => c.isPaidUp, reason: "Membership subscription is not paid up." },
  {
    key: "continuous_2y",
    ok: (c) => c.isContinuousMember2Years,
    reason: "Not a continuous member for at least 2 years.",
  },
];

export const checkEligibility = (c: { isPaidUp: boolean; isContinuousMember2Years: boolean }) =>
  ELIGIBILITY_RULES.filter((r) => !r.ok(c)).map((r) => r.reason);

const blank = (v: string | null | undefined) => !v || v.trim() === "";

export interface SubmitNominationInput {
  pollId: number;
  surname: string;
  givenNames: string;
  nrc: string;
  msczMembershipNumber: string;
  highestQualification: string;
  address?: string | null;
  isPaidUp?: boolean;
  isContinuousMember2Years?: boolean;
  isAssociateMember?: boolean;
  hasDisciplinaryRecord?: boolean;
  /** Receipt log: how the nomination arrived ("email", "hand_delivery", ...) and who logged it. */
  receivedVia: string;
  receivedBy: string;
}

/** Records a nomination as `submitted`, with a receipt (DB clock). Only possible before voting starts. */
export async function submitNomination(input: SubmitNominationInput) {
  const required: (keyof SubmitNominationInput)[] = [
    "surname",
    "givenNames",
    "nrc",
    "msczMembershipNumber",
    "highestQualification",
    "receivedVia",
    "receivedBy",
  ];
  const missing = required.filter((k) => blank(input[k] as string));
  if (missing.length) {
    throw new NominationError("INVALID_INPUT", "Missing required fields.", missing as string[]);
  }

  const [poll] = await db
    .select({
      nominationsOpen: sql<boolean>`${elections.isClosed} = false AND now() < ${elections.startsAt}`,
    })
    .from(polls)
    .innerJoin(elections, eq(elections.id, polls.electionId))
    .where(eq(polls.id, input.pollId));
  if (!poll) throw new NominationError("POLL_NOT_FOUND", "Poll not found.");
  if (!poll.nominationsOpen) {
    throw new NominationError("NOMINATIONS_CLOSED", "Nominations close when voting opens.");
  }

  try {
    const [row] = await db
      .insert(candidates)
      .values({
        pollId: input.pollId,
        surname: input.surname.trim(),
        givenNames: input.givenNames.trim(),
        nrc: input.nrc.trim(),
        msczMembershipNumber: input.msczMembershipNumber.trim(),
        highestQualification: input.highestQualification.trim(),
        address: input.address ?? null,
        isPaidUp: input.isPaidUp ?? false,
        isContinuousMember2Years: input.isContinuousMember2Years ?? false,
        isAssociateMember: input.isAssociateMember ?? false,
        hasDisciplinaryRecord: input.hasDisciplinaryRecord ?? false,
        status: "submitted",
        receivedAt: sql`now()`,
        receivedVia: input.receivedVia.trim(),
        receivedBy: input.receivedBy.trim(),
      })
      .returning();
    return row;
  } catch (err) {
    if (getPgErrorCode(err) === "23505") {
      throw new NominationError(
        "DUPLICATE_NOMINATION",
        "This person is already nominated for this position.",
      );
    }
    throw err;
  }
}

export interface TransitionInput {
  candidateId: number;
  to: CandidateStatus;
  reviewerId: string;
  /** Required when `to` is 'invalid'. */
  reason?: string | null;
}

/**
 * Moves a candidate through the review workflow.
 * Election locks: once voting has started nobody can be ADDED to the ballot (`-> valid`);
 * disqualification (`valid -> invalid`) stays possible until the election is closed;
 * after close everything is frozen (results must not change).
 */
export async function transitionCandidate({
  candidateId,
  to,
  reviewerId,
  reason,
}: TransitionInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        candidate: candidates,
        isClosed: elections.isClosed,
        started: sql<boolean>`now() >= ${elections.startsAt}`,
      })
      .from(candidates)
      .innerJoin(polls, eq(polls.id, candidates.pollId))
      .innerJoin(elections, eq(elections.id, polls.electionId))
      .where(eq(candidates.id, candidateId))
      .for("update", { of: candidates });

    if (!row) throw new NominationError("CANDIDATE_NOT_FOUND", "Candidate not found.");
    const { candidate } = row;
    const from = candidate.status as CandidateStatus;

    if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
      throw new NominationError(
        "INVALID_TRANSITION",
        `Cannot move a candidate from ${from} to ${to}.`,
      );
    }
    if (row.isClosed) {
      throw new NominationError(
        "ELECTION_LOCKED",
        "This election is closed; candidates are frozen.",
      );
    }
    if (to === "valid" && row.started) {
      throw new NominationError(
        "ELECTION_LOCKED",
        "Voting has started; no one can be added to the ballot.",
      );
    }
    if (to === "valid") {
      const failures = checkEligibility(candidate);
      if (failures.length) {
        throw new NominationError(
          "NOT_ELIGIBLE",
          "Candidate does not meet the eligibility rules.",
          failures,
        );
      }
    }
    if (to === "invalid" && blank(reason)) {
      throw new NominationError(
        "REASON_REQUIRED",
        "A reason is required to mark a candidate invalid.",
      );
    }

    const decided = to === "valid" || to === "invalid";
    const [updated] = await tx
      .update(candidates)
      .set({
        status: to,
        invalidReason: to === "invalid" ? reason!.trim() : null,
        reviewedBy: decided ? reviewerId : candidate.reviewedBy,
        reviewedAt: decided ? sql`now()` : candidate.reviewedAt,
      })
      .where(eq(candidates.id, candidateId))
      .returning();
    return updated;
  });
}
