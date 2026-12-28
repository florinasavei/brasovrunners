import { hasLocale } from "next-intl";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { routing } from "@/i18n/routing";
import { recordAuditEvent } from "@/modules/audit/repository";
import { renderGroupRunDeclarationsPdf } from "@/modules/group-run-declarations/pdf";
import { pdfResponse } from "@/modules/registrations/declaration-labels";
import { canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { isDomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";

/**
 * Every declaration signed for one group run in one PDF, oldest first (§1154): for a run what
 * `…/declarations` is for a race (§95), so an organizer who must show them all hands over one file.
 * The address may name any date of a weekly run: one signature covers them all (§523), so the file
 * is the run's. Whoever may read the registrations (§289), asserted here and not by hiding the
 * link (BR-REQ-060-01). `?locale=` chooses the words of the labels; each declaration is in the
 * language it was signed in. A run nobody signed for has no file, and nothing is recorded.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  let actor;
  try {
    actor = await requireStaff();
  } catch (error) {
    if (isDomainError(error)) return NextResponse.json({ error: error.code }, { status: 401 });
    throw error;
  }
  if (!canReadRegistrations(actor.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const locale = new URL(request.url).searchParams.get("locale") ?? routing.defaultLocale;
  if (!hasLocale(routing.locales, locale)) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });

  const now = new Date();
  const db = getDb();
  const bundle = await renderGroupRunDeclarationsPdf(db, id, locale, now);
  if (!bundle) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  // The file leaves the application with every name in it, and no erase reaches it (§324): the trail
  // says it was made — the event and how many, never who.
  await recordAuditEvent(db, {
    actorStaffUserId: actor.id,
    action: "event.declarations_downloaded",
    entityType: "event",
    entityId: id,
    metadata: { format: "pdf", rowCount: bundle.count },
    now,
  });
  return pdfResponse(bundle.pdf, `declaratii-${id.slice(0, 8)}.pdf`, "attachment");
}
