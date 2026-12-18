// src/routes/onboarding/+page.server.ts
// src/routes/onboarding/+page.server.ts
import { getPgErrorCode } from "#lib/server/admin.ts";
import { user } from "#lib/server/db/auth.schema.ts";
import { db } from "#lib/server/db/index.ts";
import { fail, redirect } from "@sveltejs/kit";
import { and, eq } from "drizzle-orm";
import type { Actions, PageServerLoad } from "./$types";

const NRC_PATTERN = /^\d{6}\/\d{2}\/\d$/;

function normalizeNrc(raw: string): string | null {
  const compact = raw.replace(/\s/g, "");
  const formatted = /^\d{9}$/.test(compact) ? `${compact.slice(0, 6)}/${compact.slice(6, 8)}/${compact.slice(8)}` : compact;
  return NRC_PATTERN.test(formatted) ? formatted : null;
}

export const load: PageServerLoad = async ({ locals }) => {
  if (!locals.user) redirect(303, "/login");

  // Fetch all relevant profile fields
  const [me] = await db
    .select({
      nrc: user.nrc,
      isVerified: user.isVerified,
      name: user.name,
      email: user.email,
      role: user.role,
      msczMembershipNumber: user.msczMembershipNumber,
    })
    .from(user)
    .where(eq(user.id, locals.user.id));

  return {
    nrc: me?.nrc ?? null,
    isVerified: me?.isVerified ?? false,
    name: me?.name ?? "",
    email: me?.email ?? "",
    role: me?.role ?? "voter",
    msczMembershipNumber: me?.msczMembershipNumber ?? null,
  };
};

export const actions: Actions = {
  save: async ({ request, locals }) => {
    if (!locals.user) redirect(303, "/login");
    const f = await request.formData();

    const rawNrc = String(f.get("nrc") ?? "");
    const name = String(f.get("name") ?? "").trim();
    const msczMembershipNumber = String(f.get("msczMembershipNumber") ?? "").trim() || null;

    const nrc = normalizeNrc(rawNrc);
    if (!nrc) {
      return fail(400, { message: "Enter your NRC in the format 123456/78/1." });
    }
    if (!name) {
      return fail(400, { message: "Please enter your full name." });
    }

    try {
      // Only allow updates if the account is not yet verified
      const updated = await db
        .update(user)
        .set({ nrc, name, msczMembershipNumber })
        .where(and(eq(user.id, locals.user.id), eq(user.isVerified, false)))
        .returning({
          id: user.id,
          nrc: user.nrc,
          name: user.name,
          msczMembershipNumber: user.msczMembershipNumber,
        });

      if (updated.length === 0) {
        return fail(403, {
          message: "Your profile is already verified and can't be changed. Contact an administrator.",
        });
      }
    } catch (e) {
      if (getPgErrorCode(e) === "23505" || getPgErrorCode(e) === undefined) {
        return fail(409, {
          message: "That NRC or Membership Number is already registered to another account.",
        });
      }
      throw e;
    }

    return { success: true as const, nrc, name, msczMembershipNumber };
  },
};
