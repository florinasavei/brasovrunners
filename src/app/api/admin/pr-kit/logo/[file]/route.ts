import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { parseLogoFile } from "@/modules/pr-kit/domain/kit";
import { kitDownload, refusePrKit } from "@/modules/pr-kit/http";
import { renderLogoPdf, renderUploadedLogoPdf } from "@/modules/pr-kit/logo-pdf";
import { kitFilePath, parseUploadedSvg } from "@/modules/pr-kit/logo-vector";
import { uploadedLogoFile } from "@/modules/pr-kit/uploaded-logo";

/** A kept file's name ends in its format; the PDF of one is asked by the SVG's name with `.pdf`. */
const PDF_NAME = /^(.+)\.pdf$/;

/**
 * «PR Kit» → «Logo» (§1015): one logo file, by its own name. Two sets answer:
 *
 * - the club's public logo, «Logo V1 — învechit» since §1097 — `GET /api/admin/pr-kit/logo/<slug>-logo-primary.svg`, `…-4000px.png`
 *   or `….pdf`, the lockup or the mountains, in the primary, white or black, the white also `-on-primary` (§1046). The SVG and
 *   the PNG are the files `yarn brand:assets` wrote (`public/brand/kit/`), public files all the same; the PDF is drawn here.
 * - the private logo an Administrator uploaded (§1097): a kept file by its own name, its bytes from the database exactly as
 *   approved, and the PDF of a kept SVG drawn here from it. These exist nowhere else: this route, behind its door, is the only
 *   way out — never cached, always an attachment.
 *
 * Any other name is not found: it is matched whole against the kit's list or the kept names, never reaching a disk as a path.
 * The Organizer and the Administrators (`refusePrKit`); a GET that writes nothing.
 */
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }): Promise<Response> {
  const refused = await refusePrKit();
  if (refused) return refused;
  const { file } = await context.params;
  const named = parseLogoFile(file);
  if (named) {
    if (named.format === "pdf") return kitDownload(await renderLogoPdf({ shape: named.shape, ink: named.ink, ground: named.ground, generatedAt: new Date() }), "application/pdf", file);
    return kitDownload(await readFile(kitFilePath(file)), named.format === "svg" ? "image/svg+xml" : "image/png", file);
  }
  const db = getDb();
  const kept = await uploadedLogoFile(db, file);
  if (kept) return kitDownload(kept.bytes, kept.format === "svg" ? "image/svg+xml" : "image/png", kept.fileName);
  const stem = PDF_NAME.exec(file)?.[1];
  const source = stem ? await uploadedLogoFile(db, `${stem}.svg`) : null;
  if (!stem || !source || source.format !== "svg") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const vector = parseUploadedSvg(source.bytes.toString("utf8"));
  return kitDownload(await renderUploadedLogoPdf({ vector, title: stem, generatedAt: new Date() }), "application/pdf", file);
}
