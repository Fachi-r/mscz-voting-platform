/**
 * Import paid-up MSCZ members from Excel into the `user` table.
 *
 *   npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz && npm i -D tsx
 *   npx tsx --env-file=.env import-members.ts members.xlsx            # dry run
 *   npx tsx --env-file=.env import-members.ts members.xlsx --commit   # write
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";

const SHEET = "Paid-up Members (Voter List)";
const FIRST_DATA_ROW = 4; // rows 1-3 are titles and headers
const MIN_PAID_AMOUNT = 100;

type Member = {
  row: number;
  name: string;
  email: string;
  nrc: string | null;
  isVerified: boolean;
};
type Issue = { row: number; name: string; reason: string };

const clean = (s: string) => s.replace(/\s+/g, " ").trim(); // \s includes non-breaking spaces

// "BANDA" -> "Banda", "NG'ANDU" -> "Ng'andu"; mixed-case words are left alone
const titleCase = (s: string) => s.replace(/[^\s-]+/g, (w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w));

// Parses numeric values and strips currency prefixes/commas (e.g. "K 150.00" -> 150)
function parseAmount(raw: string): number {
  if (!raw) return NaN;
  const normalized = raw.replace(/[^0-9.-]/g, "");
  return normalized ? Number(normalized) : NaN;
}

// Common domain typos mapped to their intended domains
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

    // 1. Skip unpaid or underpaid members strictly
    if (Number.isNaN(amount) || amount < MIN_PAID_AMOUNT) {
      skipped.push({
        row,
        name,
        reason: rawAmount ? `Unpaid or insufficient amount: ${rawAmount}` : "Unpaid (blank amount)",
      });
      continue;
    }

    // 2. Fix common email domain typos before validating format
    const { fixed: email, wasFixed } = fixEmailDomain(rawEmail);
    if (wasFixed) {
      warnings.push({ row, name, reason: `Auto-fixed email typo: ${rawEmail} -> ${email}` });
    }

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      skipped.push({ row, name, reason: email ? `Invalid email: ${email}` : "No email" });
      continue;
    }

    // 3. Validate NRC; missing or invalid NRC marks user as unverified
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
      // Same person listed twice: keep the entry that has an NRC and upgrade verification
      if (!existing.nrc && nrc) {
        byEmail.set(email, { row, name, email, nrc, isVerified: true });
      }
      warnings.push({ row, name, reason: `Duplicate of row ${existing.row}, merged` });
      continue;
    }

    byEmail.set(email, { row, name, email, nrc, isVerified });
  }

  // NRC is unique too: catch one NRC shared between different emails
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

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) throw new Error("Usage: import-members.ts <file.xlsx> [--commit]");

  const { members, skipped, warnings } = readMembers(file);
  let inserted = 0;

  if (flag === "--commit") {
    const { db } = await import("../server/db");
    const { user } = await import("#lib/server/db/auth.schema.ts");
    const { sql } = await import("drizzle-orm");

    for (const m of members) {
      try {
        const result = await db
          .insert(user)
          .values({
            id: randomUUID(),
            name: m.name,
            email: m.email,
            nrc: m.nrc,
            role: "voter",
            isVerified: m.isVerified, // true only if a valid NRC is present
            emailVerified: true,
          })
          .onConflictDoUpdate({
            target: user.email,
            set: {
              // Only fill in NRC if they didn't already have one, and never downgrade their role
              nrc: sql`COALESCE(${user.nrc}, ${m.nrc})`,
              isVerified: sql`${user.isVerified} OR ${m.isVerified}`,
            },
          })
          .returning({ id: user.id });

        if (result.length) inserted++;
        else skipped.push({ row: m.row, name: m.name, reason: "Email or NRC already in database" });
      } catch (error) {
        skipped.push({
          row: m.row,
          name: m.name,
          reason: `Insert failed: ${(error as Error).message}`,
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
      ? `Inserted ${inserted} of ${members.length} importable members (${verifiedCount} verified, ${unverifiedCount} unverified).`
      : `Dry run: ${members.length} members ready (${verifiedCount} verified, ${unverifiedCount} unverified). Add --commit to write them.`,
  );

  const csv = [...skipped, ...warnings].map((i) => [i.row, i.name, i.reason].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  writeFileSync("import-report.csv", `row,name,reason\n${csv}\n`);
}

main()
  .then(() => process.exit(0)) // close the DB pool
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
