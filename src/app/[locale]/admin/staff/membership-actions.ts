"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { approveRequest, declineRequest } from "@/modules/membership/service";
import { inEmailPress } from "@/modules/notifications/press";
import { canManageStaff } from "@/modules/staff-identity/domain/roles";
import { requireStaffCapability } from "@/modules/staff-identity/session";
import { flashOutcome } from "@/shared/feedback/flash";
import { type FormOutcome, refused } from "@/shared/forms/outcome";
import { mailSkippedOf, sendEmailOf } from "@/shared/forms/send-email";

/** The two answers to a membership request (§1165), the Administrator's: asked here and again by the service (BR-REQ-060-01). */
const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function backToTeam(form: FormData, outcome: Record<string, string | undefined>): Promise<never> {
  const locale: Locale = form.get("uiLocale") === "en" ? "en" : "ro";
  await flashOutcome(outcome);
  redirect(getPathname({ locale, href: "/admin/staff" }));
}

export async function approveMembershipAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  // An email press (`notifications/press.ts`): the answer carries this cause, its id and who pressed.
  return inEmailPress("club.membershipApprove", async (press) => {
    const sendEmail = sendEmailOf(form);
    let outcome: Record<string, string | undefined>;
    try {
      const actor = await requireStaffCapability(canManageStaff);
      press.by(actor.id);
      const { added } = await approveRequest(getDb(), actor, { requestId: text(form, "requestId"), tierId: text(form, "tierId"), sendEmail, now: new Date() });
      outcome = added ? { saved: "membershipApproved", ...mailSkippedOf(sendEmail) } : { saved: "membershipAlreadyThere" };
    } catch (error) {
      return refused(error, form);
    }
    return backToTeam(form, outcome);
  });
}

export async function declineMembershipAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  // An email press (`notifications/press.ts`): the answer carries this cause, its id and who pressed.
  return inEmailPress("club.membershipDecline", async (press) => {
    const sendEmail = sendEmailOf(form);
    try {
      const actor = await requireStaffCapability(canManageStaff);
      press.by(actor.id);
      await declineRequest(getDb(), actor, { requestId: text(form, "requestId"), sendEmail, now: new Date() });
    } catch (error) {
      return refused(error, form);
    }
    return backToTeam(form, { saved: "membershipDeclined", ...mailSkippedOf(sendEmail) });
  });
}
