// src/lib/candidate-name.ts
// Pure + client-safe. (It used to live in server/voting/results.ts, which imports the DB
// and therefore can never be imported by client code.)

export function candidateName(c: { name?: string; surname?: string; givenNames?: string }): string {
  if (c.givenNames && c.surname) return `${c.givenNames} ${c.surname}`;
  return c.name || "Unknown Candidate";
}
