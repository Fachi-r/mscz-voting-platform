// src/lib/server/voting/ballot-rules.ts
// Single source of truth for "who is on the ballot". Used by castBallot, results and seed,
// so the voting rules cannot drift apart.

/**
 * Candidate statuses that count as "standing" in an election.
 * `elected_unopposed` is LEGACY: unopposed is now a computed outcome (R-2), never a
 * precondition. It is still counted here so old rows behave exactly like `valid`.
 */
export const STANDING_STATUSES = ["valid", "elected_unopposed"] as const;

/** R-2: a poll is unopposed when 0 < standing candidates <= seats. All are seated, no vote. */
export const isUnopposed = (standing: number, seats: number) => standing > 0 && standing <= seats;

/** A poll appears on the ballot only if it is genuinely contested. */
export const isContested = (standing: number, seats: number) => standing > seats;
