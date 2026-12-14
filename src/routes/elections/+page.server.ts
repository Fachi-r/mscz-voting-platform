// src/routes/elections/+page.server.ts
import { electionStatusSql } from "#lib/server/admin.ts";
import { db } from "#lib/server/db/index.ts";
import { ballots, elections, polls } from "#lib/server/db/schema.ts";
import { redirect } from "@sveltejs/kit";
import { desc, eq } from "drizzle-orm";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  if (!locals.user) redirect(303, "/login");

  const t0 = performance.now();
  const [list, votedIn] = await Promise.all([
    db
      .select({
        id: elections.id,
        title: elections.title,
        startsAt: elections.startsAt,
        endsAt: elections.endsAt,
        status: electionStatusSql,
      })
      .from(elections)
      .orderBy(desc(elections.startsAt)),

    db
      .selectDistinct({ electionId: polls.electionId })
      .from(ballots)
      .innerJoin(polls, eq(ballots.pollId, polls.id))
      .where(eq(ballots.userId, locals.user.id)),
  ]);

  const dbMs = (performance.now() - t0).toFixed(1);
  console.log(`[elections load] DB took ${dbMs}ms`);

  const votedSet = new Set(votedIn.map((v) => v.electionId));

  return {
    elections: list.map((e) => ({ ...e, hasVoted: votedSet.has(e.id) })),
    needsNrc: !locals.user.nrc,
    isVerified: locals.user.isVerified,
  };
};
