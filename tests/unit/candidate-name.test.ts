import { describe, expect, it } from "vite-plus/test";
import { candidateName } from "../../src/lib/candidate-name";

/** Display names shown on ballots and result sheets. Must be safe to call from client code. */
describe("candidateName", () => {
  it("should join given names and surname", () => {
    expect(candidateName({ givenNames: "Chanda", surname: "Mwale" })).toBe("Chanda Mwale");
  });

  it("should prefer split names over the legacy name field", () => {
    expect(candidateName({ givenNames: "Chanda", surname: "Mwale", name: "Old Name" })).toBe(
      "Chanda Mwale",
    );
  });

  it("should fall back to the legacy name when a split name part is missing", () => {
    expect(candidateName({ surname: "Mwale", name: "C. Mwale" })).toBe("C. Mwale");
    expect(candidateName({ givenNames: "Chanda", name: "C. Mwale" })).toBe("C. Mwale");
  });

  it("should treat empty strings as missing", () => {
    expect(candidateName({ givenNames: "", surname: "", name: "Legacy" })).toBe("Legacy");
  });

  it("should return a placeholder when nothing is known", () => {
    expect(candidateName({})).toBe("Unknown Candidate");
    expect(candidateName({ surname: "Mwale" })).toBe("Unknown Candidate");
  });

  it("should keep multi-word given names intact", () => {
    expect(candidateName({ givenNames: "Mary Ann", surname: "Banda" })).toBe("Mary Ann Banda");
  });
});
