import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { membersOnSite, menuSectionsOnSite } from "@/modules/content/menu/on-site";
import type { MenuSectionKey } from "@/modules/content/menu/order";
import { cachedPublishedAlbums, cachedPublishedEventNames, cachedPublishedPages } from "@/modules/public-cache/reads";
import { publicPageOf } from "./domain/pages";
import type { NamedPage } from "./domain/statistics";

/**
 * The public pages with one address in each language, each by the name the site already gives it (§1134). A test holds every counted page
 * to a name, all but «Spune-ne ceva»: its form is anonymous (§676), so how often it is opened is for the club, on «Vizitatori».
 */
export const PAGE_NAMES = {
  // The site's root is a page of its own only while «Pagina principală» is on (§714); off, it leads to the events and is never counted.
  "/": "Statistics.home",
  "/events": "Site.nav.events",
  "/calendar": "Site.nav.calendar",
  "/gallery": "Site.nav.gallery",
  "/contact": "Site.nav.contact",
  "/team": "Site.nav.team",
  "/faq": "Faq.title",
  "/tools": "Site.nav.tools",
  "/about": "Site.nav.about",
  "/members": "Members.title",
  "/statistics": "Statistics.title",
  "/legal/privacy": "Legal.privacyTitle",
  "/legal/terms": "Legal.termsTitle",
  "/legal/volunteer-agreement": "Legal.volunteerAgreementTitle",
} as const satisfies Partial<Record<keyof typeof routing.pathnames, string>>;

/** The ones the club can take off the site, by their key in the menu; the members' zone is the footer's. */
const SECTIONS: Partial<Record<keyof typeof PAGE_NAMES, MenuSectionKey>> = {
  "/gallery": "gallery",
  "/contact": "contact",
  "/team": "team",
  "/faq": "faq",
  "/tools": "tools",
  "/about": "about",
};

type Row = { id: string; slug: string; title: string };

/** One kind of page: from its slug in either language to the same page in the reader's. */
async function inLanguage(locale: Locale, published: (locale: Locale) => Promise<readonly Row[]>) {
  const lists = await Promise.all(routing.locales.map(async (each) => ({ each, rows: await published(each) })));
  const ids = new Map(lists.flatMap(({ each, rows }) => rows.map((row) => [`${each}/${row.slug}`, row.id] as const)));
  const own = new Map(lists.flatMap(({ each, rows }) => (each === locale ? rows.map((row) => [row.id, row] as const) : [])));
  return (asked: Locale, slug: string) => own.get(ids.get(`${asked}/${slug}`) ?? "");
}

/**
 * What each counted address is called, for a reader of this language (§1134): the page's own title and its address there, or null for one
 * with neither — an event no longer on the site, a members' event, an address somebody made up. The lists behind it are the published
 * ones and the sections the menu's own, so a page that is not on the site now has no name here, however often it was opened before.
 */
export async function pageNames(locale: Locale): Promise<(address: string) => NamedPage | null> {
  const [t, eventOf, clubPageOf, albumOf, sections, members] = await Promise.all([
    getTranslations({ locale }),
    inLanguage(locale, cachedPublishedEventNames),
    inLanguage(locale, cachedPublishedPages),
    inLanguage(locale, cachedPublishedAlbums),
    menuSectionsOnSite(locale),
    membersOnSite(locale),
  ]);
  const onSite = (route: keyof typeof PAGE_NAMES) => {
    const section = SECTIONS[route];
    return route === "/members" ? members : section === undefined || sections[section];
  };
  return (address) => {
    const page = publicPageOf(address);
    if (!page) return null;
    if (page.slug === null) {
      const route = page.route as keyof typeof PAGE_NAMES;
      return PAGE_NAMES[route] && onSite(route) ? { title: t(PAGE_NAMES[route]), href: getPathname({ locale, href: route }) } : null;
    }
    // The event's own page and its forms, which say nothing alone: «Înscriere» is of some event.
    if (page.route.startsWith("/events/")) {
      const event = eventOf(page.locale, page.slug);
      return event ? { title: event.title, href: getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: event.slug } } }) } : null;
    }
    if (page.route.startsWith("/gallery/")) {
      const album = albumOf(page.locale, page.slug);
      // An event's album often has the event's own name.
      return album
        ? { title: t("Statistics.album", { title: album.title }), href: getPathname({ locale, href: { pathname: "/gallery/[slug]", params: { slug: album.slug } } }) }
        : null;
    }
    const clubPage = clubPageOf(page.locale, page.slug);
    return clubPage ? { title: clubPage.title, href: getPathname({ locale, href: { pathname: "/pages/[slug]", params: { slug: clubPage.slug } } }) } : null;
  };
}
