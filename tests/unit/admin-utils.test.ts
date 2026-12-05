import { describe, expect, it } from "vite-plus/test";
import { getPgErrorCode, parseLusakaLocal, toLusakaInput } from "../../src/lib/server/admin";

/**
 * Validates timezone handling for election windows. Zambia is UTC+2 with no DST, so a
 * parsing slip does not crash anything: it silently moves the moment voting opens or closes.
 */
describe("parseLusakaLocal", () => {
  it("should parse a leap-day local time as UTC+2", () => {
    expect(parseLusakaLocal("2024-02-29T00:00")?.toISOString()).toBe("2024-02-28T22:00:00.000Z");
  });

  it.each([
    ["Feb 29 in a non-leap year", "2026-02-29T00:00"],
    ["April 31", "2026-04-31T10:00"],
    ["month 13", "2026-13-01T00:00"],
    ["day 00", "2026-01-00T00:00"],
    ["hour 24 (JS would roll to next day)", "2024-01-01T24:00"],
    ["minute 60", "2024-01-01T23:60"],
  ])("should reject an impossible date instead of rolling it over: %s", (_label, input) => {
    // Regression: new Date("2026-02-29T00:00:00+02:00") is 1 March in V8, not Invalid Date.
    expect(parseLusakaLocal(input)).toBeNull();
  });

  it.each([
    ["garbage", "not-a-date"],
    ["empty string", ""],
    ["whitespace", "   "],
    ["date only", "2024-02-29"],
    ["explicit Z suffix", "2024-02-29T00:00Z"],
    ["explicit offset", "2024-02-29T00:00+05:00"],
    ["space separator", "2024-02-29 00:00"],
  ])("should reject malformed input: %s", (_label, input) => {
    expect(parseLusakaLocal(input)).toBeNull();
  });

  it("should reject null and non-string form values", () => {
    expect(parseLusakaLocal(null)).toBeNull();
    expect(parseLusakaLocal(new File([""], "x.txt"))).toBeNull();
  });

  it("should ignore seconds when the browser sends them", () => {
    expect(parseLusakaLocal("2024-02-29T00:00:45")?.getTime()).toBe(
      parseLusakaLocal("2024-02-29T00:00")?.getTime(),
    );
  });

  it("should apply the same +2h offset in January and July (no DST)", () => {
    expect(parseLusakaLocal("2026-01-15T12:00")?.toISOString()).toBe("2026-01-15T10:00:00.000Z");
    expect(parseLusakaLocal("2026-07-15T12:00")?.toISOString()).toBe("2026-07-15T10:00:00.000Z");
  });

  it("should keep the calendar day across the UTC boundary", () => {
    expect(parseLusakaLocal("2025-12-31T23:59")?.toISOString()).toBe("2025-12-31T21:59:00.000Z");
    expect(parseLusakaLocal("2026-01-01T01:30")?.toISOString()).toBe("2025-12-31T23:30:00.000Z");
  });
});

describe("toLusakaInput", () => {
  it("should render UTC instants in Lusaka time", () => {
    expect(toLusakaInput(new Date("2024-02-28T22:00:00Z"))).toBe("2024-02-29T00:00");
    expect(toLusakaInput(new Date("2026-06-01T00:00:00Z"))).toBe("2026-06-01T02:00");
  });

  it.each(["2024-02-29T00:00", "2026-12-31T23:59", "2026-01-01T00:00", "2030-07-04T13:37"])(
    "should round-trip with parseLusakaLocal: %s",
    (v) => {
      expect(toLusakaInput(parseLusakaLocal(v)!)).toBe(v);
    },
  );
});

/** Drizzle wraps driver errors in `cause`; SQLSTATE lives on the innermost error. */
describe("getPgErrorCode", () => {
  const pg = (code: string) => Object.assign(new Error("pg"), { code });

  it("should read a code directly on the error", () => {
    expect(getPgErrorCode(pg("23505"))).toBe("23505");
  });

  it("should unwrap a single cause", () => {
    expect(getPgErrorCode(new Error("Failed query", { cause: pg("23505") }))).toBe("23505");
  });

  it("should unwrap deeply nested cause chains", () => {
    const err = new Error("a", {
      cause: new Error("b", { cause: new Error("c", { cause: pg("23503") }) }),
    });
    expect(getPgErrorCode(err)).toBe("23503");
  });

  it.each([undefined, null, "23505", 23505, true])(
    "should return undefined for non-object input: %s",
    (v) => {
      expect(getPgErrorCode(v)).toBeUndefined();
    },
  );

  it("should return undefined when no error in the chain has a code", () => {
    expect(getPgErrorCode(new Error("x", { cause: new Error("y") }))).toBeUndefined();
  });

  it("should ignore non-string codes", () => {
    expect(getPgErrorCode({ code: 23505 })).toBeUndefined();
  });

  it("should terminate on a circular cause chain", () => {
    const a: { cause?: unknown } = {};
    a.cause = a;
    expect(getPgErrorCode(a)).toBeUndefined();
  });
});
