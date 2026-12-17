/**
 * Import paid-up MSCZ members from Excel into the `user` table and seed admins.
 *
 *   npm i https://sheetjs.com && npm i -D tsx
 *   npx tsx --env-file=.env import-members.ts members.xlsx            # dry run
 *   npx tsx --env-file=.env import-members.ts members.xlsx --commit   # write
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import * as XLSX from "xlsx";

const SHEET = "Paid-up Members (Voter List)";
const FIRST_DATA_ROW = 4; // rows 1-3 are titles and headers
const MIN_PAID_AMOUNT = 100;

type AdminSeed = {
  id: string;
  name: string;
  email: string;
  nrc?: string | null;
  role: "admin" | "super_admin";
  msczMembershipNumber?: string;
  password?: string; // Only set for the emergency credential fallback admin
};

// Hardcoded admins—add as many magic-link admins as needed, and keep password on fallback
const ADMIN_ACCOUNTS: AdminSeed[] = [
  {
    id: "admin-fallback",
    name: "System Admin",
    email: "admin@mscz.org.zm",
    role: "super_admin",
    isVerified: true,
    password: process.env.SEED_ADMIN_PASSWORD || "ChangeMeBeforeTomorrow123!",
  } as AdminSeed,
  {
    id: "admin-returning-officer-3",
    name: "Kholiwe Miti",
    email: "kholiwemiti@gmail.com",
    role: "admin",
  },
  {
    id: "admin-returning-officer-2",
    name: "Clement Zulu",
    email: "clementzulu53@gmail.com",
    role: "admin",
  },
  {
    id: "admin-returning-officer-1",
    name: "Elijah Rubvuta",
    email: "rubvuta@gmail.com",
    role: "admin",
  },
  {
    id: "system-admin",
    name: "Farai Rubvuta",
    email: "farairubvuta@gmail.com",
    role: "admin",
  },
];

type Member = {
  row: number;
  name: string;
  email: string;
  nrc: string | null;
  isVerified: boolean;
};
type Issue = { row: number; name: string; reason: string };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

const titleCase = (s: string) => s.replace(/[^\s-]+/g, (w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w));

function parseAmount(raw: string): number {
  if (!raw) return NaN;
  const normalized = raw.replace(/[^0-9.-]/g, "");
  return normalized ? Number(normalized) : NaN;
}

const DOMAIN_TYPOS: Record<string, string> = {
  "gamil.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmil.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cpm": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "yaoo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "yahoo.cpm": "yahoo.com",
  "yahoo.cm": "yahoo.com",
  "hotmal.com": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outllok.com": "outlook.com",
  "outlook.con": "outlook.com",
};

function fixEmailDomain(email: string): { fixed: string; wasFixed: boolean } {
  const atIndex = email.lastIndexOf("@");
  if (atIndex === -1) return { fixed: email, wasFixed: false };

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const correctedDomain = DOMAIN_TYPOS[domain];

  if (correctedDomain) {
    return { fixed: `${local}@${correctedDomain}`, wasFixed: true };
  }
  return { fixed: email, wasFixed: false };
}

function readMembers(path: string) {
  const sheet = XLSX.read(readFileSync(path)).Sheets[SHEET];
  if (!sheet) throw new Error(`Sheet "${SHEET}" not found`);

  const byEmail = new Map<string, Member>();
  const skipped: Issue[] = [];
  const warnings: Issue[] = [];

  const lastRow = XLSX.utils.decode_range(sheet["!ref"]!).e.r + 1;

  for (let row = FIRST_DATA_ROW; row <= lastRow; row++) {
    // Columns: A S/N, B surname, C other names, D NRC, E phone, F email, G institution, H amount
    const cell = (col: number) => clean(String(sheet[XLSX.utils.encode_cell({ r: row - 1, c: col - 1 })]?.v ?? ""));
    const surname = cell(2);
    const otherNames = cell(3);
    if (!surname && !otherNames) continue;

    const name = titleCase(clean(`${otherNames} ${surname}`));
    const rawEmail = cell(6).toLowerCase().replace(/\s+/g, "");
    const rawAmount = cell(8);
    const amount = parseAmount(rawAmount);
    let nrc: string | null = cell(4).replace(/\s/g, "") || null;

    if (!surname) {
      skipped.push({ row, name, reason: "No surname (possibly a stray row)" });
      continue;
    }

    if (Number.isNaN(amount) || amount < MIN_PAID_AMOUNT) {
      skipped.push({
        row,
        name,
        reason: rawAmount ? `Unpaid or insufficient amount: ${rawAmount}` : "Unpaid (blank amount)",
      });
      continue;
    }

    const { fixed: email, wasFixed } = fixEmailDomain(rawEmail);
    if (wasFixed) {
      warnings.push({ row, name, reason: `Auto-fixed email typo: ${rawEmail} -> ${email}` });
    }

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      skipped.push({ row, name, reason: email ? `Invalid email: ${email}` : "No email" });
      continue;
    }

    if (nrc && !/^\d{5,6}\/\d{2}\/\d$/.test(nrc)) {
      warnings.push({ row, name, reason: `Invalid NRC left empty (marked unverified): ${nrc}` });
      nrc = null;
    } else if (!nrc) {
      warnings.push({ row, name, reason: "No NRC provided (marked unverified)" });
    }

    const isVerified = Boolean(nrc);

    const existing = byEmail.get(email);
    if (existing) {
      if (existing.nrc && nrc && existing.nrc !== nrc) {
        skipped.push({ row, name, reason: `Same email as row ${existing.row}, different NRC` });
        continue;
      }
      if (!existing.nrc && nrc) {
        byEmail.set(email, { row, name, email, nrc, isVerified: true });
      }
      warnings.push({ row, name, reason: `Duplicate of row ${existing.row}, merged` });
      continue;
    }

    byEmail.set(email, { row, name, email, nrc, isVerified });
  }

  const members: Member[] = [];
  const seenNrc = new Map<string, number>();
  for (const m of byEmail.values()) {
    const other = m.nrc ? seenNrc.get(m.nrc) : undefined;
    if (other) {
      skipped.push({ row: m.row, name: m.name, reason: `Same NRC as row ${other}` });
      continue;
    }
    if (m.nrc) seenNrc.set(m.nrc, m.row);
    members.push(m);
  }

  return { members, skipped, warnings };
}

async function seedAdmins(db: any, schema: any) {
  for (const admin of ADMIN_ACCOUNTS) {
    const email = admin.email.toLowerCase().trim();

    const [upsertedUser] = await db
      .insert(schema.user)
      .values({
        id: admin.id,
        name: admin.name,
        email,
        nrc: admin.nrc ?? null,
        role: admin.role,
        isVerified: true,
        emailVerified: true,
        msczMembershipNumber: admin.msczMembershipNumber ?? null,
      })
      .onConflictDoUpdate({
        target: schema.user.email,
        set: {
          role: admin.role,
          isVerified: true,
          emailVerified: true,
        },
      })
      .returning({ id: schema.user.id });

    // Only create a credential account row if a fallback password is specified
    if (admin.password) {
      const hashedPassword = await hashPassword(admin.password);
      await db
        .insert(schema.account)
        .values({
          id: `account-${upsertedUser.id}`,
          accountId: upsertedUser.id,
          providerId: "credential",
          userId: upsertedUser.id,
          password: hashedPassword,
        })
        .onConflictDoUpdate({
          target: schema.account.id,
          set: { password: hashedPassword },
        });
    }
  }

  console.log(`Seeded ${ADMIN_ACCOUNTS.length} admin account(s).`);
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) throw new Error("Usage: import-members.ts <file.xlsx> [--commit]");

  const { members, skipped, warnings } = readMembers(file);
  let upserted = 0;

  if (flag === "--commit") {
    const { db } = await import("../server/db");
    const schema = await import("#lib/server/db/auth.schema.ts");

    // 1. Seed hardcoded admins first
    await seedAdmins(db, schema);

    // 2. Upsert paid voters without downgrading existing admin roles
    for (const m of members) {
      try {
        const result = await db
          .insert(schema.user)
          .values({
            id: randomUUID(),
            name: m.name,
            email: m.email,
            nrc: m.nrc,
            role: "voter",
            isVerified: m.isVerified,
            emailVerified: true,
          })
          .onConflictDoUpdate({
            target: schema.user.email,
            set: {
              nrc: sql`COALESCE(${schema.user.nrc}, ${m.nrc})`,
              isVerified: sql`${schema.user.isVerified} OR ${m.isVerified}`,
              emailVerified: true,
            },
          })
          .returning({ id: schema.user.id });

        if (result.length) upserted++;
      } catch (error) {
        skipped.push({
          row: m.row,
          name: m.name,
          reason: `Upsert failed: ${(error as Error).message}`,
        });
      }
    }
  }

  const verifiedCount = members.filter((m) => m.isVerified).length;
  const unverifiedCount = members.length - verifiedCount;

  console.log("\nWarnings:");
  console.table(warnings);
  console.log("\nSkipped:");
  console.table(skipped);
  console.log(
    flag === "--commit"
      ? `Processed ${upserted} of ${members.length} paid members (${verifiedCount} verified, ${unverifiedCount} unverified).`
      : `Dry run: ${members.length} members ready (${verifiedCount} verified, ${unverifiedCount} unverified). Add --commit to write them.`,
  );

  const csv = [...skipped, ...warnings].map((i) => [i.row, i.name, i.reason].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  writeFileSync("import-report.csv", `row,name,reason\n${csv}\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
