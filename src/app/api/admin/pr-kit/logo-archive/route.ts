import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { PR_KIT_ARCHIVE_MAX_BYTES } from "@/db/schema/pr-kit-logo-files";
import { getPathname } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { storeLogoArchive } from "@/modules/pr-kit/uploaded-logo";
import { canUploadPrKitLogo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { DomainError, isDomainError } from "@/shared/errors/domain-error";
import { flashOutcome } from "@/shared/feedback/flash";

/**
 * «PR Kit» → «Încarcă arhiva logo-ului» (§1097): `POST` the designer's archive, a zip of the sixteen files, kept in the database
 * by `storeLogoArchive` — never the public repository or the media bucket, whose reads are public. The owner, 2026-12-09: «we
 * must keep this private and protected for now».
 *
 * **The Administrators** (`canUploadPrKitLogo`), asserted here and again by the service (BR-REQ-060-01): no session is 401, any
 * other role 403 — the Organizer opens the kit and downloads, never uploads. A body past one archive at the limit is refused
 * before it is read. The form posts with scripts off and comes back to the kit (303): the toast in the flash cookie, a refusal's
 * code in the address (`?prKitError=`). A refusal writes nothing.
 */

/** The most a request here may carry: one archive at the limit, and the multipart envelope around it. */
const REQUEST_MAX_BYTES = PR_KIT_ARCHIVE_MAX_BYTES + 256 * 1024;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/** The page's language as the form posted it; the default otherwise. */
function localeOf(form: FormData | null): Locale {
  const raw = form?.get("locale");
  return typeof raw === "string" && (routing.locales as readonly string[]).includes(raw) ? (raw as Locale) : routing.defaultLocale;
}

export async function POST(request: Request): Promise<Response> {
  let actor;
  try {
    actor = await requireStaff();
  } catch (error) {
    if (isDomainError(error)) return NextResponse.json({ error: error.code }, { status: 401, headers: NO_STORE });
    throw error;
  }
  if (!canUploadPrKitLogo(actor.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers: NO_STORE });
  if (Number(request.headers.get("content-length") ?? 0) > REQUEST_MAX_BYTES) return NextResponse.json({ error: "PR_KIT_ARCHIVE_TOO_LARGE" }, { status: 413, headers: NO_STORE });
  const form = await request.formData().catch(() => null);
  const locale = localeOf(form);

  /** Back to the kit's logo: the toast in the flash cookie, a refusal's code in the address. A path alone, no host. */
  const backToKit = async (outcome: { saved?: string; error?: string }): Promise<Response> => {
    const path = getPathname({ locale, href: "/admin/pr-kit" });
    if (outcome.saved) await flashOutcome({ saved: outcome.saved });
    const location = outcome.error ? `${path}?prKitError=${encodeURIComponent(outcome.error)}#logo` : `${path}#logo`;
    return new Response(null, { status: 303, headers: { Location: location, ...NO_STORE } });
  };

  try {
    const file = form?.get("archive");
    // A form with no file — nothing chosen — is the empty archive's refusal.
    if (!form || !(file instanceof File)) throw new DomainError("PR_KIT_ARCHIVE_EMPTY", "no archive");
    const stored = await storeLogoArchive(getDb(), actor, Buffer.from(await file.arrayBuffer()), new Date());
    return backToKit({ saved: stored.replaced ? "prKitLogoReplaced" : "prKitLogoUploaded" });
  } catch (error) {
    if (!isDomainError(error)) throw error;
    return backToKit({ error: error.code });
  }
}
