import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { parseLogoFile } from "@/modules/pr-kit/domain/kit";
import { kitDownload, refusePrKit } from "@/modules/pr-kit/http";
import { renderLogoPdf } from "@/modules/pr-kit/logo-pdf";
import { kitFilePath } from "@/modules/pr-kit/logo-vector";

/**
 * «PR Kit» → «Logo» (§1015): one logo file, by its own name — `GET /api/admin/pr-kit/logo/<slug>-logo-primary.svg`, `…-4000px.png`
 * or `….pdf`, the whole logo or its emblem (§1098), in the primary, white or black, the white also `-on-primary` (§1046). The SVG
 * and the PNG are the files `yarn brand:assets` wrote (`public/brand/kit/`), public files all the same, handed out here as an
 * attachment under their slug name; the PDF is drawn here from the SVG.
 *
 * Any other name is not found: it is matched whole against the kit's list, never reaching a disk as a path. The Organizer and
 * the Administrators (`refusePrKit`); a GET that writes nothing.
 */
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }): Promise<Response> {
  const refused = await refusePrKit();
  if (refused) return refused;
  const { file } = await context.params;
  const named = parseLogoFile(file);
  if (!named) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (named.format === "pdf") return kitDownload(await renderLogoPdf({ shape: named.shape, ink: named.ink, ground: named.ground, style: named.style, generatedAt: new Date() }), "application/pdf", file);
  return kitDownload(await readFile(kitFilePath(file)), named.format === "svg" ? "image/svg+xml" : "image/png", file);
}
