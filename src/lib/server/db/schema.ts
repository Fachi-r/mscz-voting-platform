// src/lib/server/db/schema.ts
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { user } from "./auth.schema";

export * from "./auth.schema";

// ---------------------------------------------------------------------------
// Elections: one voting window containing several polls (Chair, Deputy, Committee).
// A runoff is a new election (isRunoff = true) containing only the tied polls.
// ---------------------------------------------------------------------------
export const elections = pgTable(
  "elections",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    title: text("title").notNull(),
    description: text("description"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    isClosed: boolean("is_closed").default(false).notNull(),
    // Runoff lineage lives on the election: every poll inside a runoff election IS a runoff poll.
    isRunoff: boolean("is_runoff").default(false).notNull(),
    runoffOfElectionId: integer("runoff_of_election_id").references(
      (): AnyPgColumn => elections.id,
      { onDelete: "restrict" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("elections_window_chk", sql`${table.endsAt} > ${table.startsAt}`),
    check(
      "elections_runoff_chk",
      sql`(${table.isRunoff} = false AND ${table.runoffOfElectionId} IS NULL)
       OR (${table.isRunoff} = true  AND ${table.runoffOfElectionId} IS NOT NULL)`,
    ),
    check(
      "elections_runoff_not_self_chk",
      sql`${table.runoffOfElectionId} IS NULL OR ${table.runoffOfElectionId} <> ${table.id}`,
    ),
    index("elections_status_endsAt_idx").on(table.isClosed, table.endsAt),
    index("elections_runoffOf_idx").on(table.runoffOfElectionId),
  ],
);

// ---------------------------------------------------------------------------
// Polls: one position within an election.
// maxSelections = number of seats (1 for Chair/Deputy, 3 for Committee).
// ---------------------------------------------------------------------------
export const polls = pgTable(
  "polls",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    electionId: integer("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "restrict" }),
    position: text("position").notNull(),
    description: text("description"),
    maxSelections: integer("max_selections").default(1).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
  },
  (table) => [
    unique("polls_election_position_unique").on(table.electionId, table.position),
    check("polls_max_selections_chk", sql`${table.maxSelections} >= 1`),
  ],
);

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------
export const candidates = pgTable(
  "candidates",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    pollId: integer("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),

    // Identity (split per form)
    surname: text("surname").notNull(),
    givenNames: text("given_names").notNull(),
    nrc: text("nrc").notNull(),

    // MSCZ membership
    msczMembershipNumber: text("mscz_membership_number").notNull(),
    msczMembershipEvidence: text("mscz_membership_evidence"),

    // Eligibility declarations (as declared by candidate)
    isPaidUp: boolean("is_paid_up").notNull().default(false),
    isContinuousMember2Years: boolean("is_continuous_member_2_years").notNull().default(false),
    isAssociateMember: boolean("is_associate_member").notNull().default(false),
    hasDisciplinaryRecord: boolean("has_disciplinary_record").notNull().default(false),

    // Full details
    highestQualification: text("highest_qualification").notNull(),
    address: text("address"),

    // Media
    image: text("image"),

    // Undertaking
    signature: text("signature"),
    signedAt: timestamp("signed_at", { withTimezone: true }),

    // Review workflow
    status: text("status").notNull().default("submitted"),
    invalidReason: text("invalid_reason"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    receivedVia: text("received_via"),
    receivedBy: text("received_by"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),

    // Runoff lineage
    sourceCandidateId: integer("source_candidate_id").references((): AnyPgColumn => candidates.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("candidates_pollId_idx").on(table.pollId),
    unique("candidates_id_pollId_unique").on(table.id, table.pollId),
    // One person per poll (defends against accidental duplicate submissions)
    unique("candidates_poll_nrc_unique").on(table.pollId, table.nrc),
    check(
      "candidates_status_chk",
      sql`${table.status} IN ('submitted','under_review','valid','invalid','elected_unopposed')`,
    ),
    check(
      "candidates_invalid_reason_chk",
      sql`(${table.status} <> 'invalid')
       OR (${table.invalidReason} IS NOT NULL AND btrim(${table.invalidReason}) <> '')`,
    ),
    // Defense in depth: the app layer gives friendly errors, but even raw SQL cannot
    // produce a ballot-eligible candidate who declared themselves ineligible.
    check(
      "candidates_valid_eligible_chk",
      sql`${table.status} NOT IN ('valid','elected_unopposed')
       OR (${table.isPaidUp} AND ${table.isContinuousMember2Years})`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Ballots: records THAT a user took part in a poll (no choices stored).
// castBallot inserts one row per poll in the election, even when the voter abstains.
// ---------------------------------------------------------------------------
export const ballots = pgTable(
  "ballots",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    pollId: integer("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "restrict" }),
    castAt: timestamp("cast_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ballots_user_poll_uidx").on(table.userId, table.pollId),
    index("ballots_pollId_idx").on(table.pollId),
  ],
);

// ---------------------------------------------------------------------------
// Votes: one row per selected candidate. No userId, no timestamp, random id.
// "At most maxSelections per voter" and "no duplicate picks" are enforced in
// castBallot (the DB can't, by design: there's no link to the voter).
// Audit invariant per poll: count(votes) <= count(ballots) * maxSelections.
// ---------------------------------------------------------------------------
export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: integer("poll_id").notNull(),
    candidateId: integer("candidate_id").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.candidateId, table.pollId],
      foreignColumns: [candidates.id, candidates.pollId],
      name: "votes_candidate_poll_fk",
    }).onDelete("restrict"),
    index("votes_pollId_candidateId_idx").on(table.pollId, table.candidateId),
  ],
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------
export const electionsRelations = relations(elections, ({ one, many }) => ({
  polls: many(polls),
  runoffOf: one(elections, {
    fields: [elections.runoffOfElectionId],
    references: [elections.id],
    relationName: "election_runoff",
  }),
  runoffs: many(elections, { relationName: "election_runoff" }),
}));

export const pollsRelations = relations(polls, ({ one, many }) => ({
  election: one(elections, {
    fields: [polls.electionId],
    references: [elections.id],
  }),
  candidates: many(candidates),
  ballots: many(ballots),
  votes: many(votes),
}));

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  poll: one(polls, { fields: [candidates.pollId], references: [polls.id] }),
  votes: many(votes),
}));

export const ballotsRelations = relations(ballots, ({ one }) => ({
  user: one(user, { fields: [ballots.userId], references: [user.id] }),
  poll: one(polls, { fields: [ballots.pollId], references: [polls.id] }),
}));

export const votesRelations = relations(votes, ({ one }) => ({
  poll: one(polls, { fields: [votes.pollId], references: [polls.id] }),
  candidate: one(candidates, {
    fields: [votes.candidateId, votes.pollId],
    references: [candidates.id, candidates.pollId],
  }),
}));
