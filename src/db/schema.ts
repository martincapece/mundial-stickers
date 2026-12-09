import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** Integrantes del grupo. Pueden existir sin usuario (sin poder loguearse todavía). */
export const people = pgTable("people", {
  id: serial("id").primaryKey(),
  displayName: text("display_name").notNull(),
  username: text("username").unique(),
  passwordHash: text("password_hash"),
  role: text("role", { enum: ["admin", "voter"] }).notNull().default("voter"),
  avatarColor: text("avatar_color").notNull().default("#f5b301"),
  avatarEmoji: text("avatar_emoji"),
  inviteTokenHash: text("invite_token_hash"),
  inviteExpiresAt: ts("invite_expires_at"),
  /** Se incrementa para cerrar todas las sesiones abiertas de la persona. */
  sessionVersion: integer("session_version").notNull().default(0),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: ts("locked_until"),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const stickers = pgTable(
  "stickers",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    currentImageId: integer("current_image_id"),
    /**
     * La edición del Mundial a la que pertenece (un sticker juega una sola edición).
     * null = libre, todavía sin edición. Es un número suelto (sin FK) porque las ediciones se
     * declaran más abajo; si se borra la edición, el sticker queda libre (ver deleteTournament).
     */
    editionId: integer("edition_id"),
    /** Especial: puede jugar cualquier edición, aunque ya haya jugado otra. */
    special: boolean("special").notNull().default(false),
    archivedAt: ts("archived_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("stickers_name_idx").on(t.name), index("stickers_edition_idx").on(t.editionId)],
);

/** Versiones inmutables de la imagen de un sticker. */
export const stickerImages = pgTable(
  "sticker_images",
  {
    id: serial("id").primaryKey(),
    stickerId: integer("sticker_id")
      .notNull()
      .references(() => stickers.id),
    urlFull: text("url_full").notNull(),
    urlThumb: text("url_thumb").notNull(),
    /** PNG chico, para la imagen exportable del bracket. */
    urlPng: text("url_png").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    animated: boolean("animated").notNull().default(false),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("sticker_images_sticker_idx").on(t.stickerId)],
);

export const tournaments = pgTable("tournaments", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  editionNumber: integer("edition_number"),
  year: integer("year").notNull(),
  description: text("description"),
  /** played = se vota en la app · historical_photo = foto + podio · historical_detailed = cruces cargados a mano */
  kind: text("kind", { enum: ["played", "historical_photo", "historical_detailed"] }).notNull().default("played"),
  /** Foto del bracket (ediciones históricas). */
  posterUrl: text("poster_url"),
  /** knockout = eliminatoria directa · groups = fase de grupos y después eliminatoria. */
  format: text("format", { enum: ["knockout", "groups"] }).notNull().default("knockout"),
  /** Fase de grupos: cuántos grupos, de cuántos stickers y cuántos pasan directo de cada uno. */
  groupCount: integer("group_count"),
  groupSize: integer("group_size"),
  groupAdvance: integer("group_advance"),
  /** Lugares del armado: en eliminatoria, el tamaño del bracket; en grupos, grupos × tamaño. */
  bracketSize: integer("bracket_size"),
  drawMethod: text("draw_method", { enum: ["random", "manual", "random_edited"] }),
  drawSeed: text("draw_seed"),
  thirdPlace: text("third_place", { enum: ["undecided", "played", "skipped"] }).notNull().default("undecided"),
  /** Si está activo, el conteo se ve mientras se vota. */
  liveResults: boolean("live_results").notNull().default(false),
  /** Si está activo, se ve quién votó a quién (cuando el conteo es visible). */
  showVoters: boolean("show_voters").notNull().default(false),
  /** Cómo se muestra a cada votante en los votos públicos: su nombre (lo elige cada uno) o su usuario. */
  voterLabel: text("voter_label", { enum: ["name", "username"] }).notNull().default("name"),
  /** Ya no se usa (era el "bracket en vivo", que se sacó). Queda la columna para no migrar la base. */
  liveBracket: boolean("live_bracket").notNull().default(false),
  status: text("status", { enum: ["draft", "ready", "in_progress", "finished", "cancelled"] })
    .notNull()
    .default("draft"),
  championStickerId: integer("champion_sticker_id").references(() => stickers.id),
  runnerUpStickerId: integer("runner_up_sticker_id").references(() => stickers.id),
  thirdStickerId: integer("third_sticker_id").references(() => stickers.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  confirmedAt: ts("confirmed_at"),
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
});

/** Padrón: quiénes votan en cada edición. */
export const tournamentVoters = pgTable(
  "tournament_voters",
  {
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id),
  },
  (t) => [primaryKey({ columns: [t.tournamentId, t.personId] })],
);

/** Inscripción de un sticker en una edición. */
export const entries = pgTable(
  "entries",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    stickerId: integer("sticker_id")
      .notNull()
      .references(() => stickers.id),
    /** La versión de imagen con la que compitió. */
    imageId: integer("image_id").references(() => stickerImages.id),
    displayName: text("display_name").notNull(),
    /** Posición en el bracket (0..bracketSize-1). En grupos: grupo = slot / tamaño del grupo. */
    slot: integer("slot"),
    /** Fase de grupos: orden que eligió el admin para un empate que los criterios no resuelven (menor = mejor). */
    groupTiebreak: integer("group_tiebreak"),
    finalPosition: integer("final_position"),
  },
  (t) => [
    uniqueIndex("entries_tournament_sticker_idx").on(t.tournamentId, t.stickerId),
    uniqueIndex("entries_tournament_slot_idx").on(t.tournamentId, t.slot),
  ],
);

export const rounds = pgTable(
  "rounds",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    /** 1 = primera ronda. El 3.er puesto usa el mismo número que la final. */
    number: integer("number").notNull(),
    name: text("name").notNull(),
    /** group = una fecha de la fase de grupos · knockout = una ronda de la eliminatoria. */
    stage: text("stage", { enum: ["knockout", "group"] }).notNull().default("knockout"),
    isThirdPlace: boolean("is_third_place").notNull().default(false),
    openedAt: ts("opened_at"),
    closedAt: ts("closed_at"),
    publishedAt: ts("published_at"),
  },
  (t) => [uniqueIndex("rounds_tournament_number_idx").on(t.tournamentId, t.number, t.isThirdPlace)],
);

export const MATCH_STATUSES = ["waiting", "ready", "open", "pending_decision", "decided", "published"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const matches = pgTable(
  "matches",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    roundId: integer("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** Fase de grupos: a qué grupo pertenece (0 = A). */
    groupIndex: integer("group_index"),
    entryAId: integer("entry_a_id").references(() => entries.id),
    entryBId: integer("entry_b_id").references(() => entries.id),
    nextMatchId: integer("next_match_id"),
    nextSlot: text("next_slot", { enum: ["a", "b"] }),
    status: text("status", { enum: MATCH_STATUSES }).notNull().default("waiting"),
    isBye: boolean("is_bye").notNull().default(false),
    votesA: integer("votes_a"),
    votesB: integer("votes_b"),
    closedBy: text("closed_by", { enum: ["auto", "admin"] }),
    winnerEntryId: integer("winner_entry_id").references(() => entries.id),
    resolution: text("resolution", { enum: ["votes", "admin", "bye"] }),
    openedAt: ts("opened_at"),
    closedAt: ts("closed_at"),
    decidedAt: ts("decided_at"),
    publishedAt: ts("published_at"),
  },
  (t) => [
    uniqueIndex("matches_round_position_idx").on(t.roundId, t.position),
    index("matches_tournament_idx").on(t.tournamentId),
  ],
);

export const votes = pgTable(
  "votes",
  {
    matchId: integer("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id),
    entryId: integer("entry_id")
      .notNull()
      .references(() => entries.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.personId] }), index("votes_person_idx").on(t.personId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    actorId: integer("actor_id").references(() => people.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    tournamentId: integer("tournament_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    reason: text("reason"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt), index("audit_log_tournament_idx").on(t.tournamentId)],
);

export type Person = typeof people.$inferSelect;
export type Sticker = typeof stickers.$inferSelect;
export type StickerImage = typeof stickerImages.$inferSelect;
export type Tournament = typeof tournaments.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Round = typeof rounds.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type Vote = typeof votes.$inferSelect;
