// src/hooks.server.ts
import { isAdminRole } from "#lib/roles.ts";
import { isBanActive } from "#lib/server/admin.ts";
import { auth } from "#lib/server/auth.ts";
import { building } from "$app/env";
import { redirect } from "@sveltejs/kit";
import { sequence, type Handle } from "@sveltejs/kit/hooks";
import { svelteKitHandler } from "better-auth/svelte-kit";

// 1. Load the session onto event.locals and measure its duration
const loadSession: Handle = async ({ event, resolve }) => {
  if (building || event.url.pathname === "/api/health") return resolve(event);

  const t0 = performance.now();
  try {
    const session = await auth.api.getSession({
      headers: event.request.headers,
    });

    if (session) {
      event.locals.session = session.session;
      event.locals.user = session.user;
    }
  } catch (err) {
    console.error("Failed to load session:", err);
  }
  const sessionMs = (performance.now() - t0).toFixed(1);

  const t1 = performance.now();
  const response = await resolve(event);
  const routeMs = (performance.now() - t1).toFixed(1);

  // Attach timings to the HTTP response headers
  response.headers.append("Server-Timing", `session;dur=${sessionMs};desc="BetterAuth getSession", route;dur=${routeMs};desc="Route + Load"`);

  return response;
};

// 2. Gate /admin routes. Role is checked server-side on every request.
const guardAdmin: Handle = async ({ event, resolve }) => {
  if (event.url.pathname.startsWith("/admin")) {
    const user = event.locals.user;
    if (!user) redirect(303, "/login");
    if (!isAdminRole(user.role) || isBanActive(user)) redirect(303, "/");
  }
  return resolve(event);
};

// 3. Better Auth's own handler (serves /api/auth/*)
const betterAuth: Handle = ({ event, resolve }) => svelteKitHandler({ event, resolve, auth, building });

export const handle: Handle = sequence(loadSession, guardAdmin, betterAuth);
