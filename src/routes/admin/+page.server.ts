// src/routes/admin/+page.server.ts
import { electionStatusSql, parseLusakaLocal, requireAdmin } from "#lib/server/admin.ts";
import { user } from "#lib/server/db/auth.schema.ts";
import { db } from "#lib/server/db/index.ts";
import { elections, polls, votes } from "#lib/server/db/schema.ts";
import { fail, redirect } from "@sveltejs/kit";
import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Actions, PageServerLoad } from "./$types";

const STANDARD_POSITIONS = [
  { position: "Chair", maxSelections: 1 },
  { position: "Deputy Chair", maxSelections: 1 },
  { position: "Committee Member", maxSelections: 3 },
];

export const load: PageServerLoad = async ({ locals }) => {
  const admin = requireAdmin(locals);

  const [memberStats, pendingVerification, electionStats, totalVotes] = await Promise.all([
    db
      .select({
        total: count(),
        verified: count(sql`CASE WHEN ${user.isVerified} = true THEN 1 END`),
      })
      .from(user),
    db
      .select({ n: count() })
      .from(user)
      .where(and(isNotNull(user.nrc), eq(user.isVerified, false), eq(user.banned, false))),
    db
      .select({
        total: count(),
        open: count(sql`CASE WHEN (${electionStatusSql}) = 'open' THEN 1 END`),
        upcoming: count(sql`CASE WHEN (${electionStatusSql}) = 'upcoming' THEN 1 END`),
        closed: count(sql`CASE WHEN (${electionStatusSql}) = 'closed' THEN 1 END`),
      })
      .from(elections),
    db.select({ n: count() }).from(votes),
  ]);

  const recentElections = await db
    .select({
      id: elections.id,
      title: elections.title,
      startsAt: elections.startsAt,
      endsAt: elections.endsAt,
      status: electionStatusSql,
    })
    .from(elections)
    .orderBy(desc(elections.startsAt))
    .limit(5);

  return {
    adminName: admin.name,
    stats: {
      members: memberStats[0],
      pendingVerification: pendingVerification[0]?.n ?? 0,
      elections: electionStats[0],
      totalVotes: totalVotes[0]?.n ?? 0,
    },
    recentElections,
  };
};

export const actions: Actions = {
  create: async ({ request, locals }) => {
    requireAdmin(locals);

    const f = await request.formData();
    const title = String(f.get("title") ?? "").trim();
    const description = String(f.get("description") ?? "").trim() || null;
    const startsAt = parseLusakaLocal(f.get("startsAt"));
    const endsAt = parseLusakaLocal(f.get("endsAt"));
    const addStandard = f.get("standardPositions") === "on";

    if (!title || title.length > 200) {
      return fail(400, { message: "Enter a title (max 200 characters)." });
    }
    if (!startsAt || !endsAt) {
      return fail(400, { message: "Enter valid start and end times." });
    }
    if (endsAt <= startsAt) {
      return fail(400, {
        message: "The end time must be after the start time.",
      });
    }

    const id = await db.transaction(async (tx) => {
      const [created] = await tx.insert(elections).values({ title, description, startsAt, endsAt }).returning({ id: elections.id });

      if (addStandard) {
        await tx.insert(polls).values(
          STANDARD_POSITIONS.map((p, i) => ({
            electionId: created.id,
            position: p.position,
            maxSelections: p.maxSelections,
            displayOrder: i,
          })),
        );
      }
      return created.id;
    });

    redirect(303, `/admin/elections/${id}`);
  },
};
