import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { bytea } from "./bytea";
import { staffUsers } from "./staff-users";

/** The largest archive an Administrator may upload, in bytes: one request to a function on the host carries at most 4.5 MB. */
export const PR_KIT_ARCHIVE_MAX_BYTES = 4 * 1024 * 1024;

/** The largest file kept from it, in bytes: a 3000-pixel PNG of the logo is a few hundred kilobytes, an SVG about 120. */
export const PR_KIT_FILE_MAX_BYTES = 3 * 1024 * 1024;

/** The longest file name kept, in characters. */
export const PR_KIT_FILE_NAME_MAX = 200;

/**
 * «PR Kit»'s private logo (§1097; the owner, 2026-12-09: «we must keep this private and protected for now… the OSIM file is still
 * under review… we can't show it on the website yet but we can have it under the private PR KIT»): the club's new logo, kept
 * **here, in the database, and never in the repository or the bucket** — the repository is public, and so are the bucket's
 * reads, so a file in either is published.
 *
 * **Read and written by nothing since §NNN** (the owner, 2026-12-10: «we can use it now, just put the V2 everywhere, repo,
 * everywhere!»): the logo is the club's public files now (`public/brand/`, `club.json`'s `logo`), and the upload is gone. The table
 * stays only until a contraction drops it (AGENTS.md §7.6: a migration expands or contracts, never both, and the code that read
 * it ships first).
 *
 * One row per file, exactly as approved — nothing here re-colours or re-draws them: each `shape` (the whole `lockup`, the `emblem`
 * without the words) in each `ink` on each `ground`, as an `svg` and a `png`. A version's set is replaced whole by the next upload
 * of the same version, and a newer version stands beside it; the page shows the newest.
 */
export const prKitLogoFiles = pgTable(
  "pr_kit_logo_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The logo's version as the archive names it: `v2`. */
    version: text("version").notNull(),
    shape: text("shape").notNull(),
    ink: text("ink").notNull(),
    ground: text("ground").notNull(),
    format: text("format").notNull(),
    /** The file's own name in the archive, given back on the download, and the address it is asked by. */
    fileName: text("file_name").notNull(),
    /** The file's length in bytes: the download's `Content-Length`; always the bytes' own (the check). */
    size: integer("size").notNull(),
    bytes: bytea("bytes").notNull(),
    uploadedByStaffUserId: uuid("uploaded_by_staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("pr_kit_logo_files_slot_unique").on(t.version, t.shape, t.ink, t.ground, t.format),
    unique("pr_kit_logo_files_file_name_unique").on(t.fileName),
    check("pr_kit_logo_files_version", sql`${t.version} ~ '^v[0-9]{1,3}$'`),
    check("pr_kit_logo_files_shape", sql`${t.shape} IN ('lockup', 'emblem')`),
    check("pr_kit_logo_files_ink", sql`${t.ink} IN ('primary', 'white', 'black')`),
    check("pr_kit_logo_files_ground", sql`${t.ground} IN ('none', 'primary')`),
    check("pr_kit_logo_files_format", sql`${t.format} IN ('svg', 'png')`),
    check("pr_kit_logo_files_size", sql`${t.size} BETWEEN 1 AND ${sql.raw(String(PR_KIT_FILE_MAX_BYTES))} AND octet_length(${t.bytes}) = ${t.size}`),
    check("pr_kit_logo_files_file_name_length", sql`char_length(${t.fileName}) BETWEEN 1 AND ${sql.raw(String(PR_KIT_FILE_NAME_MAX))}`),
  ],
);
