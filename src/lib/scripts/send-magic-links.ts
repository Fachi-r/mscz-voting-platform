/**
 * Send magic link emails in rate-limited batches via Better Auth + Brevo.
 *
 *   npx tsx --env-file=.env blast-magic-links.ts            # dry run
 *   npx tsx --env-file=.env blast-magic-links.ts --send     # send emails
 */
import { writeFileSync } from "node:fs";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";
import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "#lib/server/db/index.ts";
import { user } from "#lib/server/db/auth.schema.ts";
import { ADMIN_ROLES } from "#lib/roles.ts";

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 1000;
const CALLBACK_URL = "/elections";
const ADMIN_CALLBACK_URL = "/admin";
const TARGET_ROLES = ["voter", "admin", "super_admin"];
const ONLY_VERIFIED_NRC = false; // Set true if unverified (no-NRC) users should not receive links yet

const origin = process.env.BETTER_AUTH_URL || process.env.ORIGIN;
const secret = process.env.BETTER_AUTH_SECRET;
const brevoApiKey = process.env.BREVO_API_KEY;

const isLiveSend = process.argv.includes("--send");

if (!origin || !secret || !brevoApiKey) {
  throw new Error("Missing required env vars: ORIGIN (or BETTER_AUTH_URL), BETTER_AUTH_SECRET, BREVO_API_KEY");
}

// Standalone Better Auth instance without SvelteKit virtual modules ($app/*)
const cliAuth = betterAuth({
  baseURL: origin,
  secret,
  database: drizzleAdapter(db, { provider: "pg" }),
  plugins: [
    magicLink({
      disableSignUp: true,
      expiresIn: 60 * 60 * 14, // Matches your 14-hour window in server/auth.ts
      sendMagicLink: async ({ email, url }) => {
        // In dry-run mode, log the exact URL Better Auth generated and skip Brevo
        if (!isLiveSend) {
          const parsed = new URL(url);
          console.log(`[DRY RUN] ${email} -> callbackURL=${parsed.searchParams.get("callbackURL")}`);
          console.log(`          Full link: ${url}\n`);
          return;
        }

        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": brevoApiKey,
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
                  Note: This link is single-use. If it expires or does not work, visit <a href="${origin}">${origin}</a> and enter your email to request a fresh link.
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
  ],
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const conditions = [
    inArray(user.role, TARGET_ROLES),
    isNull(user.blastedAt), // Automatically skips anyone already blasted
  ];
  if (ONLY_VERIFIED_NRC) {
    conditions.push(eq(user.isVerified, true));
  }

  const queue = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified,
    })
    .from(user)
    .where(and(...conditions));

  console.log(`Unblasted recipients ready in queue: ${queue.length}`);

  if (!isLiveSend) {
    console.log("\nDry run preview (first 10 recipients):");
    console.table(
      queue.slice(0, 10).map((r) => ({
        email: r.email,
        role: r.role,
        targetRedirect: ADMIN_ROLES.includes(r.role ?? "voter") ? ADMIN_CALLBACK_URL : CALLBACK_URL,
      })),
    );

    // Test real URL generation on 1 admin and 1 voter without sending emails or touching blastedAt
    const sampleAdmin = queue.find((r) => ADMIN_ROLES.includes(r.role ?? "voter"));
    const sampleVoter = queue.find((r) => !ADMIN_ROLES.includes(r.role ?? "voter"));

    console.log("\nVerifying generated Better Auth magic links:");
    for (const sample of [sampleAdmin, sampleVoter].filter(Boolean)) {
      await cliAuth.api.signInMagicLink({
        body: {
          email: sample!.email,
          name: sample!.name,
          callbackURL: ADMIN_ROLES.includes(sample!.role ?? "voter") ? ADMIN_CALLBACK_URL : CALLBACK_URL,
        },
        headers: new Headers(),
      });
    }

    console.log("Add --send to trigger the live Brevo blast.");
    return;
  }

  let succeeded = 0;
  const failed: { email: string; reason: string }[] = [];

  for (let i = 0; i < queue.length; i += BATCH_SIZE) {
    const batch = queue.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(queue.length / BATCH_SIZE);

    console.log(`Sending batch ${batchNum}/${totalBatches} (${batch.length} emails)...`);

    await Promise.all(
      batch.map(async (recipient) => {
        try {
          await cliAuth.api.signInMagicLink({
            body: {
              email: recipient.email,
              name: recipient.name,
              callbackURL: ADMIN_ROLES.includes(recipient.role ?? "voter") ? ADMIN_CALLBACK_URL : CALLBACK_URL,
            },
            headers: new Headers(),
          });

          // Mark blastedAt in DB so re-running never double-sends
          await db.update(user).set({ blastedAt: new Date() }).where(eq(user.id, recipient.id));

          succeeded++;
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          console.error(`  [FAILED] ${recipient.email}: ${reason}`);
          failed.push({ email: recipient.email, reason });
        }
      }),
    );

    if (i + BATCH_SIZE < queue.length) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  console.log(`\nBlast complete. Sent: ${succeeded}, Failed: ${failed.length}.`);
  if (failed.length > 0) {
    console.table(failed);
    writeFileSync("blast-failed.json", JSON.stringify(failed, null, 2));
    console.log("Failed recipients saved to blast-failed.json. Re-run --send to retry only unsent users.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Blast crashed:", err);
    process.exit(1);
  });
