import { describe, expect, it } from "vite-plus/test";
import {
  isContested,
  isUnopposed,
  STANDING_STATUSES,
} from "../../src/lib/server/voting/ballot-rules";

/**
 * R-2 (unopposed rule): a poll with 0 < standing candidates <= seats needs no ballot.
 * castBallot and loadElectionResults both derive from these two functions.
 */
describe("ballot rules (R-2)", () => {
  it.each([
    // standing, seats, unopposed, contested
    [0, 1, false, false],
    [0, 3, false, false],
    [1, 1, true, false],
    [2, 3, true, false],
    [3, 3, true, false],
    [4, 3, false, true],
    [2, 1, false, true],
  ])(
    "with %i standing candidate(s) for %i seat(s): unopposed=%s contested=%s",
    (standing, seats, unopp, cont) => {
      expect(isUnopposed(standing, seats)).toBe(unopp);
      expect(isContested(standing, seats)).toBe(cont);
    },
  );

  it("should never classify a poll as both unopposed and contested", () => {
    for (let standing = 0; standing <= 6; standing++)
      for (let seats = 1; seats <= 4; seats++)
        expect(isUnopposed(standing, seats) && isContested(standing, seats)).toBe(false);
  });

  it("should count valid and legacy elected_unopposed candidates, nothing else", () => {
    expect([...STANDING_STATUSES]).toEqual(["valid", "elected_unopposed"]);
  });
});
