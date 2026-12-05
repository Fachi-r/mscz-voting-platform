// src/lib/server/voting/runoff.ts
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { candidates, elections, polls } from "../db/schema";
import { loadElectionResults } from "./results";

export type RunoffErrorCode =
  | "ELECTION_NOT_FOUND"
  | "PARENT_NOT_CLOSED"
  | "NO_TIES"
  | "ALREADY_HAS_RUNOFF"
  | "INVALID_WINDOW";

export class RunoffError extends Error {
  constructor(
    public readonly code: RunoffErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RunoffError";
  }
}

/** Every poll in a runoff election is a runoff poll: the flag lives on the election. */
export async function isRunoffPoll(pollId: number): Promise<boolean> {
  const [row] = await db
    .select({ isRunoff: elections.isRunoff })
    .from(polls)
    .innerJoin(elections, eq(elections.id, polls.electionId))
    .where(eq(polls.id, pollId));
  return row?.isRunoff ?? false;
}

export interface CreateRunoffInput {
  parentElectionId: number;
  title?: string;
  startsAt: Date;
  endsAt: Date;
}

/**
 * Creates a runoff election from a CLOSED election, for every poll whose result is a tie.
 *
 *  - Candidates strictly above the tied cutoff are already elected in the parent.
 *  - The tied candidates are cloned into the runoff poll (status 'valid', NO re-validation,
 *    `sourceCandidateId` set) and compete for the REMAINING seats: parentSeats - alreadyElected.
 *    Because a tie straddles the cutoff, tied > remaining seats, so the runoff is always contested.
 *  - At most one runoff per parent election.
 */
export async function createRunoffElection(
  input: CreateRunoffInput,
): Promise<{ electionId: number; pollIds: number[] }> {
  const { parentElectionId, startsAt, endsAt } = input;
  if (!(endsAt.getTime() > startsAt.getTime())) {
    throw new RunoffError("INVALID_WINDOW", "The runoff must end after it starts.");
  }

  const [parent] = await db.select().from(elections).where(eq(elections.id, parentElectionId));
  if (!parent) throw new RunoffError("ELECTION_NOT_FOUND", "Election not found.");
  if (!parent.isClosed) {
    throw new RunoffError(
      "PARENT_NOT_CLOSED",
      "Results are only final once the election is closed.",
    );
  }

  // A closed election is immutable (no ballots, no candidate edits), so reading results
  // outside the write transaction is safe.
  const results = await loadElectionResults(parentElectionId);
  const tiedPolls = results.filter((r) => r.tie);
  if (tiedPolls.length === 0)
    throw new RunoffError("NO_TIES", "This election has no tied results.");

  return db.transaction(async (tx) => {
    // Serialise concurrent "create runoff" clicks on the same parent.
    await tx
      .select({ id: elections.id })
      .from(elections)
      .where(eq(elections.id, parent.id))
      .for("update");
    const [existing] = await tx
      .select({ id: elections.id })
      .from(elections)
      .where(eq(elections.runoffOfElectionId, parent.id));
    if (existing)
      throw new RunoffError("ALREADY_HAS_RUNOFF", "A runoff already exists for this election.");

    const [runoff] = await tx
      .insert(elections)
      .values({
        title: input.title ?? `${parent.title} (Runoff)`,
        description: `Runoff for tied positions in "${parent.title}".`,
        startsAt,
        endsAt,
        isRunoff: true,
        runoffOfElectionId: parent.id,
      })
      .returning({ id: elections.id });

    const parentPolls = await tx
      .select()
      .from(polls)
      .where(
        inArray(
          polls.id,
          tiedPolls.map((t) => t.pollId),
        ),
      );

    const pollIds: number[] = [];
    for (const result of tiedPolls) {
      const parentPoll = parentPolls.find((p) => p.id === result.pollId)!;
      const alreadyElected = result.rows.filter((r) => r.status === "elected").length;
      const tiedRows = result.rows.filter((r) => r.status === "tied");

      const [runoffPoll] = await tx
        .insert(polls)
        .values({
          electionId: runoff.id,
          position: parentPoll.position,
          description: parentPoll.description,
          displayOrder: parentPoll.displayOrder,
          maxSelections: result.seats - alreadyElected,
        })
        .returning({ id: polls.id });
      pollIds.push(runoffPoll.id);

      const sources = await tx
        .select()
        .from(candidates)
        .where(
          inArray(
            candidates.id,
            tiedRows.map((r) => r.id),
          ),
        );

      await tx.insert(candidates).values(
        sources.map(({ id, pollId: _pollId, ...rest }) => ({
          ...rest,
          pollId: runoffPoll.id,
          sourceCandidateId: id,
          status: "valid", // already validated in the parent election
          invalidReason: null,
        })),
      );
    }

    return { electionId: runoff.id, pollIds };
  });
}
