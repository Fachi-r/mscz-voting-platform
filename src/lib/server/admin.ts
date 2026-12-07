// src/lib/server/admin.ts
import { error, redirect } from "@sveltejs/kit";
import { sql } from "drizzle-orm";
import { elections } from "./db/schema";
import { hasRole, isAdminRole, ROLE } from "../roles";

type SessionUser = NonNullable<App.Locals["user"]>;

/** Active ban = banned AND (permanent OR not yet expired). Mirrors the check in castBallot. */
export function isBanActive(
  u: { banned?: boolean | null; banExpires?: Date | null },
  now: Date = new Date(),
): boolean {
  if (!u.banned) return false;
  return !u.banExpires || u.banExpires.getTime() > now.getTime();
}

/**
 * Defense in depth: `hooks.server.ts` already gates /admin, but every load and
 * action re-checks, so a future routing mistake can't expose admin actions.
 *
 * A ban applies to EVERY role. `super_admin` is a superset of admin for permissions,
 * but it never bypasses a ban (another `super_admin` must lift it).
 */
export function requireAdmin(locals: App.Locals, now: Date = new Date()): SessionUser {
  const user = locals.user;
  if (!user) redirect(303, "/login");
  if (!isAdminRole(user.role) || isBanActive(user, now)) error(403, "Admins only");
  return user;
}

/** For role management / destructive actions. */
export function requireSuperAdmin(locals: App.Locals, now: Date = new Date()): SessionUser {
  const user = locals.user;
  if (!user) redirect(303, "/login");
  if (!hasRole(user.role, [ROLE.superAdmin]) || isBanActive(user, now)) {
    error(403, "Super admins only");
  }
  return user;
}

/** Postgres error code, unwrapping Drizzle's `cause` chain (depth-capped: cycles can't hang it). */
export function getPgErrorCode(err: unknown, depth = 0): string | undefined {
  if (depth > 10 || typeof err !== "object" || err === null) return undefined;
  if ("code" in err && typeof err.code === "string") return err.code;
  if ("cause" in err) return getPgErrorCode(err.cause, depth + 1);
  return undefined;
}

// Zambia is UTC+2 all year (no DST), so a fixed offset is safe.
const LUSAKA_OFFSET_MS = 2 * 60 * 60 * 1000;

/** Formats a Date for a datetime-local input, in Africa/Lusaka time. */
export function toLusakaInput(d: Date): string {
  return new Date(d.getTime() + LUSAKA_OFFSET_MS).toISOString().slice(0, 16);
}

/**
 * Parses a <input type="datetime-local"> value as Africa/Lusaka time.
 *
 * `new Date()` silently ROLLS OVER impossible dates ("2026-02-29" -> 1 March,
 * "T24:00" -> next day, April 31 -> May 1), which would quietly shift an election window.
 * We therefore round-trip the result and reject anything that doesn't come back identical.
 * Seconds, if present, are ignored.
 */
export function parseLusakaLocal(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/.exec(value);
  if (!m) return null;
  const d = new Date(`${m[1]}:00+02:00`);
  if (Number.isNaN(d.getTime())) return null;
  if (toLusakaInput(d) !== m[1]) return null; // rolled over => the input was not a real time
  return d;
}

/** upcoming | open | ended (window over, not yet closed) | closed. Uses the DB clock. */
export const electionStatusSql = sql<"upcoming" | "open" | "ended" | "closed">`CASE
  WHEN ${elections.isClosed} THEN 'closed'
  WHEN now() < ${elections.startsAt} THEN 'upcoming'
  WHEN now() >= ${elections.endsAt} THEN 'ended'
  ELSE 'open' END`;
