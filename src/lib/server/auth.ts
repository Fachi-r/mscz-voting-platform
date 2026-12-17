import { BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ORIGIN } from "$app/env/private";

import { db } from "#lib/server/db/index.ts";
import { getRequestEvent } from "$app/server";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { admin, magicLink } from "better-auth/plugins";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { ac, roles } from "#lib/permissions.ts";
import { ADMIN_ROLES, ROLE } from "#lib/roles.ts";

export const auth = betterAuth({
  baseURL: ORIGIN,
  secret: BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: { enabled: true },
  socialProviders: {
    github: {
      clientId: GITHUB_CLIENT_ID,
      clientSecret: GITHUB_CLIENT_SECRET,
    },
    google: {
      prompt: "select_account",
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
    },
  },
  user: {
    additionalFields: {
      nrc: { type: "string", required: false, input: true, unique: true },
      isVerified: { type: "boolean", defaultValue: false, input: false }, // critical
      msczMembershipNumber: {
        type: "string",
        required: false,
        input: true,
        unique: true,
      },
      blastedAt: { type: "date", required: false },
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // Cache session in cookie for 5 minutes
    },
  },
  plugins: [
    admin({
      defaultRole: ROLE.voter,
      adminRoles: [...ADMIN_ROLES],
      ac,
      roles,
    }),
    magicLink({
      disableSignUp: true, // Blocks non-seeded emails from creating accounts
      expiresIn: 60 * 60 * 14, // 14 hours (covers a full Friday election window)
      sendMagicLink: async ({ email, url }) => {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": process.env.BREVO_API_KEY!,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            sender: { name: "MSCZ Elections", email: "farairubvuta@gmail.com" },
            to: [{ email }],
            subject: "Your Official MSCZ Election Voting Link",
            htmlContent: `
              <div style="font-family: sans-serif; max-width: 520px; line-height: 1.5; color: #111;">
                <p>Hello,</p>
                <p>The MSCZ Election polls are now open. Click below to sign in and access your ballot:</p>
                <p style="margin: 24px 0;">
                  <a href="${url}" style="background: #0f172a; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600;">
                    Open My Ballot
                  </a>
                </p>
                <p style="font-size: 13px; color: #555;">
                  If the button does not work, copy and paste this link into your browser:<br />
                  <a href="${url}">${url}</a>
                </p>
                <p style="font-size: 13px; color: #555;">
                  Note: This link is single-use. If it expires or does not work, visit ${process.env.BETTER_AUTH_URL} and enter your email to request a fresh link.
                </p>
              </div>
            `,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Brevo API error (${res.status}): ${errText}`);
        }
      },
    }),
    sveltekitCookies(getRequestEvent), // make sure this is the last plugin in the array
  ],
});
