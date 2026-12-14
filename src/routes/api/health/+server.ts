// src/routes/api/health/+server.ts
import { db } from "#lib/server/db/index.ts";
import { CRON_SECRET } from "$app/env/private";
import { sql } from "drizzle-orm";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ request }) => {
  const authHeader = request.headers.get("authorization");

  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const t0 = performance.now();
  await db.execute(sql`SELECT 1`);
  const ms = (performance.now() - t0).toFixed(1);

  return Response.json({
    ok: true,
    dbMs: Number(ms),
    timestamp: new Date().toISOString(),
  });
};
