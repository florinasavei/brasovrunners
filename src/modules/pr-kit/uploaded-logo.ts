import { and, eq } from "drizzle-orm";
import type { Database } from "@/db/types";
import { PR_KIT_ARCHIVE_MAX_BYTES, PR_KIT_FILE_MAX_BYTES, prKitLogoFiles } from "@/db/schema/pr-kit-logo-files";
import type { StaffUser } from "@/db/schema/staff-users";
import { recordAuditEvent } from "@/modules/audit/repository";
import { canUploadPrKitLogo } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { PR_KIT_COLOURS } from "@/theme/brand";
import type { LogoGround, LogoInk } from "./domain/kit";
import { checkArchive, type UploadedFormat, type UploadedShape, versionNumber } from "./domain/uploaded-logo";
import { type LogoVector, parseUploadedSvg, readLogoVector } from "./logo-vector";
import { readZip, ZipError } from "./zip";

/**
 * «PR Kit»'s private logo (§1096; the owner, 2026-12-09: «we must keep this private and protected for now… we can't show it on the
 * website yet but we can have it under the private PR KIT»): the designer's archive, uploaded by an Administrator and kept in the
 * database (`pr_kit_logo_files`) — never in the public repository or the bucket — and read back only by the signed-in «PR Kit»,
 * which only the Organizer and the Administrators open (`canOpenPrKit`, asserted by the page and every route).
 *
 * The files are kept exactly as approved: nothing here re-colours or re-draws them. The PDFs, the sticker sheets and the poster
 * draw from the same SVGs (`parseUploadedSvg`), so what they print is the approved artwork; while no archive is uploaded — a new
 * environment, the tests — they draw the club's public logo as before (`kitLogoForPrint`).
 */

type Actor = Pick<StaffUser, "id" | "role">;

/** One kept file, without its bytes: what the page lists. */
export type UploadedLogoFileFacts = { shape: UploadedShape; ink: LogoInk; ground: LogoGround; format: UploadedFormat; fileName: string; size: number };

/** The newest version kept: its name, when it was uploaded, and its sixteen files. */
export type UploadedLogoSet = { version: string; uploadedAt: Date; files: UploadedLogoFileFacts[] };

/** The most entries an archive may list, its notes and previews included; the set itself is sixteen. */
const ARCHIVE_MAX_ENTRIES = 200;

/**
 * «Încarcă arhiva» (§1096): the archive read, checked whole and kept — or refused with nothing written. Asserted first
 * (`canUploadPrKitLogo`: the Administrators), then: `PR_KIT_ARCHIVE_EMPTY` (no bytes), `…_TOO_LARGE` (past
 * `PR_KIT_ARCHIVE_MAX_BYTES`, or a file in it past `PR_KIT_FILE_MAX_BYTES`), `…_NOT_ZIP`, `…_INCOMPLETE` (a file of the sixteen
 * missing, one twice, two versions), `…_UNSAFE` (a file that is not a clean SVG or PNG, or an SVG the PDFs cannot draw). The
 * same version uploaded again replaces its files in one transaction; one trail row says which, never a byte.
 */
export async function storeLogoArchive<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: Actor,
  archive: Buffer,
  now: Date,
): Promise<{ version: string; replaced: boolean; files: number }> {
  if (!canUploadPrKitLogo(actor.role)) throw new DomainError("FORBIDDEN", "only an Administrator uploads the PR Kit's logo");
  if (archive.length === 0) throw new DomainError("PR_KIT_ARCHIVE_EMPTY", "no archive");
  if (archive.length > PR_KIT_ARCHIVE_MAX_BYTES) throw new DomainError("PR_KIT_ARCHIVE_TOO_LARGE", `the archive is over ${PR_KIT_ARCHIVE_MAX_BYTES} bytes`);
  let entries;
  try {
    entries = readZip(archive, { maxEntries: ARCHIVE_MAX_ENTRIES, maxEntryBytes: PR_KIT_FILE_MAX_BYTES, maxTotalBytes: ARCHIVE_MAX_ENTRIES * PR_KIT_FILE_MAX_BYTES });
  } catch (error) {
    if (!(error instanceof ZipError)) throw error;
    throw new DomainError(error.message.startsWith("an entry over") ? "PR_KIT_ARCHIVE_TOO_LARGE" : "PR_KIT_ARCHIVE_NOT_ZIP", error.message);
  }
  const checked = checkArchive(entries);
  if (!checked.ok) throw new DomainError(checked.problem === "incomplete" ? "PR_KIT_ARCHIVE_INCOMPLETE" : "PR_KIT_ARCHIVE_UNSAFE", checked.detail.join("; "));
  // Every SVG must be one the PDFs can draw: refused here, at the upload, rather than at a sticker sheet's first download.
  for (const file of checked.files.filter(({ format }) => format === "svg")) {
    try {
      parseUploadedSvg(file.bytes.toString("utf8"));
    } catch (error) {
      throw new DomainError("PR_KIT_ARCHIVE_UNSAFE", `${file.fileName}: ${(error as Error).message}`);
    }
  }
  const { version, files } = checked;
  return db.transaction(async (tx) => {
    const [previous] = await tx.select({ id: prKitLogoFiles.id }).from(prKitLogoFiles).where(eq(prKitLogoFiles.version, version)).limit(1);
    await tx.delete(prKitLogoFiles).where(eq(prKitLogoFiles.version, version));
    await tx.insert(prKitLogoFiles).values(
      files.map((file) => ({
        version,
        shape: file.shape,
        ink: file.ink,
        ground: file.ground,
        format: file.format,
        fileName: file.fileName,
        size: file.bytes.length,
        bytes: file.bytes,
        uploadedByStaffUserId: actor.id,
        uploadedAt: now,
      })),
    );
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: previous ? "pr_kit.logo_replaced" : "pr_kit.logo_uploaded",
      entityType: "pr_kit_logo",
      entityId: null,
      metadata: { version, files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes.length, 0) },
      now,
    });
    return { version, replaced: Boolean(previous), files: files.length };
  });
}

/** The newest version kept, its files listed without their bytes; null while none is. */
export async function uploadedLogoSet<T extends Record<string, unknown>>(db: Database<T>): Promise<UploadedLogoSet | null> {
  const rows = await db
    .select({
      version: prKitLogoFiles.version,
      shape: prKitLogoFiles.shape,
      ink: prKitLogoFiles.ink,
      ground: prKitLogoFiles.ground,
      format: prKitLogoFiles.format,
      fileName: prKitLogoFiles.fileName,
      size: prKitLogoFiles.size,
      uploadedAt: prKitLogoFiles.uploadedAt,
    })
    .from(prKitLogoFiles);
  if (rows.length === 0) return null;
  const version = rows.map((row) => row.version).sort((a, b) => versionNumber(b) - versionNumber(a))[0];
  const own = rows.filter((row) => row.version === version);
  return {
    version,
    uploadedAt: own.reduce((latest, row) => (row.uploadedAt > latest ? row.uploadedAt : latest), own[0].uploadedAt),
    files: own.map((row) => ({
      shape: row.shape as UploadedShape,
      ink: row.ink as LogoInk,
      ground: row.ground as LogoGround,
      format: row.format as UploadedFormat,
      fileName: row.fileName,
      size: row.size,
    })),
  };
}

/** One kept file by its own name, with its bytes; null for any other name. The route asks by name, never by a path. */
export async function uploadedLogoFile<T extends Record<string, unknown>>(
  db: Database<T>,
  fileName: string,
): Promise<{ fileName: string; format: UploadedFormat; shape: UploadedShape; ink: LogoInk; ground: LogoGround; bytes: Buffer } | null> {
  const [row] = await db
    .select({
      fileName: prKitLogoFiles.fileName,
      format: prKitLogoFiles.format,
      shape: prKitLogoFiles.shape,
      ink: prKitLogoFiles.ink,
      ground: prKitLogoFiles.ground,
      bytes: prKitLogoFiles.bytes,
    })
    .from(prKitLogoFiles)
    .where(eq(prKitLogoFiles.fileName, fileName))
    .limit(1);
  return row ? { ...row, format: row.format as UploadedFormat, shape: row.shape as UploadedShape, ink: row.ink as LogoInk, ground: row.ground as LogoGround } : null;
}

/** A kept SVG of a version as paths, for a PDF. */
export async function uploadedLogoVector<T extends Record<string, unknown>>(
  db: Database<T>,
  slot: { version: string; shape: UploadedShape; ink: LogoInk; ground: LogoGround },
): Promise<LogoVector | null> {
  const [row] = await db
    .select({ bytes: prKitLogoFiles.bytes })
    .from(prKitLogoFiles)
    .where(
      and(
        eq(prKitLogoFiles.version, slot.version),
        eq(prKitLogoFiles.shape, slot.shape),
        eq(prKitLogoFiles.ink, slot.ink),
        eq(prKitLogoFiles.ground, slot.ground),
        eq(prKitLogoFiles.format, "svg"),
      ),
    )
    .limit(1);
  return row ? parseUploadedSvg(row.bytes.toString("utf8")) : null;
}

/**
 * The logo the printed things draw (§1096): the whole logo on paper, the same on the blue ground, and the two colours that go
 * with it — the ink a page's own lines take beside it and the ground a sheet on colour is filled with. The newest uploaded
 * version when one is kept (its blue file, and its white-on-blue file whose own black trail stays black), else the club's
 * public kit as before (§1015).
 */
export type KitLogoForPrint = { onPaper: LogoVector; onGround: LogoVector; ink: string; ground: string };

export async function kitLogoForPrint<T extends Record<string, unknown>>(db: Database<T>): Promise<KitLogoForPrint> {
  const set = await uploadedLogoSet(db);
  if (set) {
    const [onPaper, onGround] = await Promise.all([
      uploadedLogoVector(db, { version: set.version, shape: "lockup", ink: "primary", ground: "none" }),
      uploadedLogoVector(db, { version: set.version, shape: "lockup", ink: "white", ground: "primary" }),
    ]);
    if (onPaper && onGround) {
      const ink = onPaper.paths.find((path) => path.fill)?.fill ?? PR_KIT_COLOURS.ink.primary;
      return { onPaper, onGround, ink, ground: onGround.ground ?? ink };
    }
  }
  const [onPaper, onGround] = await Promise.all([readLogoVector("lockup", "primary"), readLogoVector("lockup", "white")]);
  return { onPaper, onGround, ink: PR_KIT_COLOURS.ink.primary, ground: PR_KIT_COLOURS.ink.primary };
}
