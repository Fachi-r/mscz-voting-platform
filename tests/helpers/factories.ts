import { db } from "../../src/lib/server/db";
import { ballots, candidates, elections, polls, user, votes } from "../../src/lib/server/db/schema";
import { openWindow } from "./time";

let seq = 0;
const pollCounts = new Map<number, number>();
/** Identity columns restart on TRUNCATE, so per-election counters must restart too. */
export function resetFactories() {
  seq = 0;
  pollCounts.clear();
}
const next = () => ++seq;

// ------------------------------------------------------------------ users
export async function createUser(overrides: Partial<typeof user.$inferInsert> = {}) {
  const n = next();
  const [row] = await db
    .insert(user)
    .values({
      id: `test-user-${n}`,
      name: `Test User ${n}`,
      email: `user${n}@test.local`,
      emailVerified: true,
      role: "voter",
      isVerified: true,
      nrc: `${100000 + n}/10/1`,
      msczMembershipNumber: `MSCZ-T-${n}`,
      ...overrides,
    })
    .returning();
  return row;
}

export async function createVoters(count: number) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(await createUser());
  return out;
}

// -------------------------------------------------------------- elections
export async function createElection(overrides: Partial<typeof elections.$inferInsert> = {}) {
  const n = next();
  const [row] = await db
    .insert(elections)
    .values({ title: `Test Election ${n}`, ...openWindow(), ...overrides })
    .returning();
  return row;
}

// ------------------------------------------------------------------ polls
const POSITIONS = [
  { position: "Chairperson", maxSelections: 1 },
  { position: "Deputy Chairperson", maxSelections: 1 },
  { position: "Committee Member", maxSelections: 3 },
];

/** Cycles Chairperson(1) -> Deputy Chairperson(1) -> Committee Member(3); suffixes on repeat. */
export async function createPoll(
  electionId: number,
  overrides: Partial<typeof polls.$inferInsert> = {},
) {
  const idx = pollCounts.get(electionId) ?? 0;
  pollCounts.set(electionId, idx + 1);
  const tpl = POSITIONS[idx % POSITIONS.length];
  const round = Math.floor(idx / POSITIONS.length);
  const [row] = await db
    .insert(polls)
    .values({
      electionId,
      position: round === 0 ? tpl.position : `${tpl.position} ${round + 1}`,
      maxSelections: tpl.maxSelections,
      displayOrder: idx,
      ...overrides,
    })
    .returning();
  return row;
}

// ------------------------------------------------------------- candidates
/** NRCs are unique per poll (not globally) but the factory makes them globally unique anyway. */
export async function createCandidate(
  pollId: number,
  overrides: Partial<typeof candidates.$inferInsert> = {},
) {
  const n = next();
  const status = overrides.status ?? "valid";
  const [row] = await db
    .insert(candidates)
    .values({
      pollId,
      surname: `Surname${n}`,
      givenNames: `Given${n}`,
      nrc: `${300000 + n}/10/1`,
      msczMembershipNumber: `MSCZ-C-${n}`,
      highestQualification: "MBChB",
      isPaidUp: true,
      isContinuousMember2Years: true,
      status,
      // auto-fill so `status: "invalid"` is convenient; pass invalidReason explicitly (even null) to override
      ...(status === "invalid" && !("invalidReason" in overrides)
        ? { invalidReason: "Test invalidation" }
        : {}),
      receivedAt: new Date(),
      receivedVia: "email",
      receivedBy: "test-admin",
      ...overrides,
    })
    .returning();
  return row;
}

export async function createCandidates(
  pollId: number,
  count: number,
  overrides: Partial<typeof candidates.$inferInsert> = {},
) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(await createCandidate(pollId, overrides));
  return out;
}

/** A poll with `candidates` standing candidates (default status valid). */
export async function createContest(
  electionId: number,
  opts: { seats?: number; candidates: number; position?: string; status?: string },
) {
  const poll = await createPoll(electionId, {
    ...(opts.seats !== undefined ? { maxSelections: opts.seats } : {}),
    ...(opts.position ? { position: opts.position } : {}),
  });
  const cands = await createCandidates(
    poll.id,
    opts.candidates,
    opts.status ? { status: opts.status } : {},
  );
  return { poll, candidates: cands };
}

/**
 * Open election, all three polls CONTESTED:
 *   Chairperson (1 seat, 3 candidates), Deputy Chairperson (1 seat, 2), Committee Member (3 seats, 5).
 */
export async function createStandardElection(
  electionOverrides: Partial<typeof elections.$inferInsert> = {},
) {
  const election = await createElection(electionOverrides);
  const chair = await createContest(election.id, { candidates: 3 });
  const deputy = await createContest(election.id, { candidates: 2 });
  const committee = await createContest(election.id, { candidates: 5 });
  return { election, chair, deputy, committee };
}

// ---------------------------------------------- raw ballots/votes (results)
/** Inserts `count` participation rows for a poll (bypassing castBallot), each with a fresh user. */
export async function seedBallots(pollId: number, count: number) {
  if (count === 0) return;
  const users = await db
    .insert(user)
    .values(
      Array.from({ length: count }, () => {
        const n = next();
        return {
          id: `test-user-${n}`,
          name: `Test User ${n}`,
          email: `user${n}@test.local`,
          isVerified: true,
          role: "voter",
          nrc: `${100000 + n}/10/1`,
          msczMembershipNumber: `MSCZ-T-${n}`,
        };
      }),
    )
    .returning({ id: user.id });
  await db.insert(ballots).values(users.map((u) => ({ userId: u.id, pollId })));
}

/** Inserts `count` anonymous votes for a candidate (bypassing castBallot). */
export async function seedVotes(pollId: number, candidateId: number, count: number) {
  if (count === 0) return;
  await db.insert(votes).values(Array.from({ length: count }, () => ({ pollId, candidateId })));
}

/** Convenience: ballots + per-candidate vote counts in one call. */
export async function seedTally(
  pollId: number,
  ballotCount: number,
  votesByCandidate: [number, number][],
) {
  await seedBallots(pollId, ballotCount);
  for (const [candidateId, n] of votesByCandidate) await seedVotes(pollId, candidateId, n);
}
