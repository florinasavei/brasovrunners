import { NextResponse } from "next/server";
import { MAX_ORIGINAL_BYTES } from "@/modules/media/limits";
import { addPrivatePhoto, fileNameOf, hasPrivatePhotos, photoAddressOf, readPrivatePhoto } from "@/modules/media/private-photos";
import { canKeepPrivatePhotos } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { contentDisposition } from "@/shared/http/content-disposition";

/**
 * «Poze private» (§1145), one photograph at a time: the only door to the club's private container. The role is asked here on every request
 * (BR-REQ-060-01), an `<img>`'s included. `?album=` and `?photo=` name the photograph.
 */
async function refusal(): Promise<Response | null> {
  try {
    const actor = await requireStaff();
    if (!canKeepPrivatePhotos(actor.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  } catch (error) {
    if (isDomainError(error)) return NextResponse.json({ error: error.code }, { status: error.code === "FORBIDDEN" ? 403 : 401 });
    throw error;
  }
  return hasPrivatePhotos() ? null : NextResponse.json({ error: "STORAGE_UNCONFIGURED" }, { status: 503 });
}

/** The small copy an album draws, kept an hour by the reader's own browser; with `size=original`, the file as it came, under its own name. */
export async function GET(request: Request): Promise<Response> {
  const refused = await refusal();
  if (refused) return refused;

  const query = new URL(request.url).searchParams;
  const size = query.get("size") === "original" ? "original" : "preview";
  const address = photoAddressOf(query.get("album"), query.get("photo"));
  const file = address && (await readPrivatePhoto(address, size));
  if (!address || !file) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.body.byteLength),
      "Content-Disposition": contentDisposition("inline", fileNameOf(address), "photo"),
      "Cache-Control": size === "original" ? "private, no-store" : "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

/** One photograph in: the body is the file itself and nothing around it, so what is kept is what was on the phone. */
export async function POST(request: Request): Promise<Response> {
  const refused = await refusal();
  if (refused) return refused;
  // Before the body is read: the server holds a file whole, and has no room for whatever is sent.
  if (Number(request.headers.get("content-length")) > MAX_ORIGINAL_BYTES) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 413 });

  const query = new URL(request.url).searchParams;
  try {
    const address = await addPrivatePhoto({ album: query.get("album"), fileName: query.get("photo"), file: Buffer.from(await request.arrayBuffer()) });
    return NextResponse.json(address, { status: 201 });
  } catch (error) {
    if (isDomainError(error)) return NextResponse.json({ error: error.code, detail: error.message }, { status: 400 });
    throw error;
  }
}
