import { parseLocalizedPath } from "@/i18n/alternate-path";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { findPublishedAlbumSiblingSlug } from "@/modules/content/gallery/repository";
import { OPENED_IN_THE_OTHER_LANGUAGE } from "@/modules/registrations/domain/code-scans";
import {
  findPublishedPageBySlug,
  findPublishedPageSiblingSlug,
} from "@/modules/content/pages/repository";
import { type Database, findPublishedEventBySlug, findPublishedTranslations } from "./repository";

/**
 * Where a language switch lands (BR-REQ-040-01 criterion 5).
 *
 * Kept out of the route handler so it can be tested against a database rather than through
 * HTTP. The one case that matters needs both halves of the system: the two locales of an event
 * have genuinely different slugs — `tura-pe-tampa` and `tampa-trail` are one event — so the
 * obvious implementation of a language switcher, swapping the locale prefix, produces a 404.
 *
 * Three outcomes, and none of them is a broken page:
 *
 *   - the same page in the other language, when there is one;
 *   - that language's event listing, when the page has no published translation there
 *     (BR-REQ-040-02: an unpublished locale is a 404, so it must not be linked to);
 *   - that language's event listing, when the path is not one of ours at all.
 */
export async function resolveLocaleSwitch(
  db: Database,
  from: string,
  target: Locale,
): Promise<string> {
  const parsed = parseLocalizedPath(from);
  const listing = getPathname({ locale: target, href: "/events" });

  if (!parsed) return listing;

  // The group run's self-declaration page (§393) is the event's page in the other language too.
  // The volunteers' page (§768) likewise: its slug per language is the event's — and the raffle's (§984).
  if (
    parsed.route === "/events/[slug]" ||
    parsed.route === "/events/[slug]/register" ||
    parsed.route === "/events/[slug]/declaration" ||
    parsed.route === "/events/[slug]/volunteers" ||
    parsed.route === "/events/[slug]/tombola"
  ) {
    const slug = parsed.params.slug;
    if (!slug) return listing;

    const event = await findPublishedEventBySlug(db, parsed.locale, slug);
    if (!event) return listing;

    const translations = await findPublishedTranslations(db, event.id);
    const sibling = translations.find((translation) => translation.locale === target);
    if (!sibling) return listing;

    return getPathname({
      locale: target,
      href: { pathname: parsed.route, params: { slug: sibling.slug } },
    });
  }

  /**
   * A standing page's address differs per language too, so switching resolves the sibling row
   * rather than reusing this locale's slug (BR-REQ-040-01, BR-REQ-050-03). Falls back to the
   * listing when the other language has no published translation — which publication forbids,
   * but a switcher must not 404 on a rule it does not enforce.
   */
  if (parsed.route === "/gallery/[slug]") {
    const slug = parsed.params.slug;
    if (!slug) return listing;
    const sibling = await findPublishedAlbumSiblingSlug(db, parsed.locale, slug, target);
    if (!sibling) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { slug: sibling } } });
  }

  if (parsed.route === "/pages/[slug]") {
    const slug = parsed.params.slug;
    if (!slug) return listing;

    const page = await findPublishedPageBySlug(db, parsed.locale, slug);
    if (!page) return listing;

    const sibling = await findPublishedPageSiblingSlug(db, page.id, target);
    if (!sibling) return listing;

    return getPathname({
      locale: target,
      href: { pathname: parsed.route, params: { slug: sibling } },
    });
  }

  // The staff routes carry an id rather than a slug, and an id is the same in both languages.
  if (
    parsed.route === "/admin/events/[id]" ||
    parsed.route === "/admin/events/[id]/bibs" ||
    parsed.route === "/admin/events/[id]/badges" ||
    parsed.route === "/admin/events/[id]/erase" ||
    parsed.route === "/admin/events/[id]/urgente" ||
    parsed.route === "/admin/events/[id]/mesaje" ||
    parsed.route === "/admin/events/[id]/locuri" ||
    parsed.route === "/admin/events/[id]/plan-voluntari" ||
    parsed.route === "/admin/events/[id]/results" ||
    parsed.route === "/admin/events/[id]/results/sosire" ||
    parsed.route === "/preview/events/[id]" ||
    parsed.route === "/admin/registrations/[id]" ||
    // A volunteer's page (§839), the same rule.
    parsed.route === "/admin/volunteers/[id]" ||
    parsed.route === "/admin/legal/[id]" ||
    parsed.route === "/admin/legal/[id]/delete" ||
    parsed.route === "/admin/pages/[id]" ||
    parsed.route === "/admin/gallery/[id]" ||
    // A shop product's page (§697), the same rule.
    parsed.route === "/admin/shop/products/[id]"
  ) {
    const id = parsed.params.id;
    if (!id) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { id } } });
  }

  // An email-token link is opaque and locale-independent — the same secret works from either
  // language's URL, and switching language must not reissue or invalidate it.
  if (
    parsed.route === "/registrations/confirm/[token]" ||
    parsed.route === "/registrations/declare/[token]" ||
    parsed.route === "/registrations/manage/[token]" ||
    parsed.route === "/registrations/mine/[token]" ||
    parsed.route === "/registrations/list/[token]" ||
    // The newsletter's two link pages (§445), the same rule.
    parsed.route === "/newsletter/confirm/[token]" ||
    parsed.route === "/newsletter/manage/[token]" ||
    // The «Vin!» message's two links (§811), the same rule.
    parsed.route === "/vin/[token]" ||
    parsed.route === "/registrations/family/[token]" ||
    // An invitation's link (§647), the same rule.
    parsed.route === "/registrations/invitation/[token]" ||
    // The volunteer agreement's link (§758), the same rule.
    parsed.route === "/volunteers/agreement/[token]" ||
    // The guardian's link (§768), the same rule.
    parsed.route === "/volunteers/guardian/[token]"
  ) {
    const token = parsed.params.token;
    if (!token) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { token } } });
  }

  // A repository document's name is the same in either language (§88).
  if (parsed.route === "/devs/docs/[name]") {
    const name = parsed.params.name;
    if (!name) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { name } } });
  }

  // A member's own page (§1176): one address, the same in either language.
  if (parsed.route === "/runners/[address]") {
    const address = parsed.params.address;
    if (!address) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { address } } });
  }

  // A training plan's page (§1162): the plan's id is the same in either language.
  if (parsed.route === "/members-area/training/[planId]" || parsed.route === "/members-area/coach/[planId]") {
    const planId = parsed.params.planId;
    if (!planId) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { planId } } });
  }

  /*
    The desk code is the same in either language (BR-REQ-037-08). And the page in the other language is the page already open, not
    a code scanned again (§996): the switch knows the path alone, never the query the page had — a `?saved=` an hour after the scan,
    the registration's own `?from=registration` — so it lands marked `from=language`, which records no scan.
  */
  if (parsed.route === "/admin/checkin/[code]") {
    const code = parsed.params.code;
    if (!code) return listing;
    return getPathname({ locale: target, href: { pathname: parsed.route, params: { code }, query: { from: OPENED_IN_THE_OTHER_LANGUAGE } } });
  }

  return getPathname({ locale: target, href: parsed.route });
}
