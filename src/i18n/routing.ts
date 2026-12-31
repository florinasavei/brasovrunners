import { defineRouting } from "next-intl/routing";

// BR-REQ-040-01: every public route is locale-prefixed, `ro` is the default, and the prefix is
// always present so `/evenimente` never silently means Romanian.
export const routing = defineRouting({
  locales: ["ro", "en"],
  defaultLocale: "ro",
  localePrefix: "always",
  /**
   * The root URL is Romanian for everyone. next-intl would otherwise read `Accept-Language`
   * and a session cookie and send an English-configured browser to `/en` — which is how the
   * owner, on an English machine, kept landing on the English site. The club is Romanian, the
   * default locale is `ro` (BR-REQ-040-01), and the switcher is one tap away for everyone else.
   * No locale cookie either, since 2026-09-18 ("the default language must be Romanian"): a
   * visitor who once switched to English still landed on `/en` from the root on their next
   * visit, and the owner read that as the site defaulting to English. Every page carries its
   * locale in the address, so English survives navigation; only the bare root is always Romanian.
   */
  localeDetection: false,
  localeCookie: false,
  /**
   * No `Link: <…>; rel="alternate"; hreflang=…` response header (§342). next-intl adds one to
   * every page by default, and on this site it was wrong twice over: its `x-default` is the
   * unprefixed path (`/evenimente`, `/termeni`), which answers 307 to `/ro/…` — a redirecting
   * URL advertised by every page, which Search Console then reports — and on an event, a
   * standing page or an album it swaps the prefix and keeps this locale's slug, so its `en`
   * alternate is a 404 (BR-REQ-040-01 criterion 5 forbids exactly that). The pages declare
   * their alternates in their own metadata instead, from the database (`modules/seo/alternates.ts`).
   */
  alternateLinks: false,

  /**
   * Localized pathnames, per AGENTS.md §9.2. The key is the internal route — the folder under
   * `src/app/[locale]/` — and the value is what a visitor sees per locale. Romanian and
   * English differ, so `/ro/evenimente` and `/en/events` are the same page.
   *
   * Never build one of these URLs by hand. Use the helpers in `navigation.ts`, which resolve
   * the right external path for the active locale; concatenating them is what produces an
   * `hreflang` pointing at a URL that does not exist.
   */
  pathnames: {
    "/": "/",
    "/events": { ro: "/evenimente", en: "/events" },
    // The same word in both languages, and the one page the club's members bookmark (§251).
    "/calendar": { ro: "/calendar", en: "/calendar" },
    "/events/[slug]": { ro: "/evenimente/[slug]", en: "/events/[slug]" },
    "/events/[slug]/register": { ro: "/evenimente/[slug]/inscriere", en: "/events/[slug]/register" },
    // A group run's optional self-declaration (§393): the page that signs it, never a registration.
    "/events/[slug]/declaration": { ro: "/evenimente/[slug]/declaratie", en: "/events/[slug]/declaration" },
    /**
     * The event's volunteers page (§768, amending §754; the owner, 2026-10-14: «formularul trebuie să fie pagină separată, nu
     * embedded în pagina evenimentului»): «Vreau să fiu voluntar la …» — the roles, the form, the agreement's links. A form page
     * like the registration's, never a registration; it answers 404 while the form could not be sent.
     */
    "/events/[slug]/volunteers": { ro: "/evenimente/[slug]/voluntari", en: "/events/[slug]/volunteers" },
    /**
     * The event's raffle sign-up (§984; the owner, 2026-11-18: «Practic oamenii trebuie să își treacă numărul de concurs și numele»):
     * «Înscrie-te la tombolă» — a race number, a name, «Sunt voluntar», the rules and their acceptance. It answers 404 while the
     * raffle's sign-up gate is shut (`raffleSignUpClosedFor`).
     */
    "/events/[slug]/tombola": { ro: "/evenimente/[slug]/tombola", en: "/events/[slug]/raffle" },

    /**
     * The three email-token landing pages (AGENTS.md §13.2, §13.3 scopes verify/complete/
     * manage). Three routes rather than one generic one, because a token's own purpose lives
     * in the database row and reading a GET link must not require guessing it — matching the
     * scope names the token itself carries.
     */
    "/registrations/confirm/[token]": {
      ro: "/inregistrari/confirmare/[token]",
      en: "/registrations/confirm/[token]",
    },
    "/registrations/declare/[token]": {
      ro: "/inregistrari/declaratie/[token]",
      en: "/registrations/declare/[token]",
    },
    "/registrations/manage/[token]": {
      ro: "/inregistrari/gestionare/[token]",
      en: "/registrations/manage/[token]",
    },
    /**
     * The public participant list, the participant's own switch (BR-REQ-039-01; `DECISIONS.md`
     * §143): the page a `LIST_CONSENT` token opens — the choice as it stands, one button.
     */
    "/registrations/list/[token]": {
      ro: "/inregistrari/lista/[token]",
      en: "/registrations/list/[token]",
    },
    /**
     * Another person on a registered address, confirmed from the inbox (§446, amending §389): the
     * page a `REGISTER_ANOTHER_PERSON` token opens — who the address holds, the person the form
     * named, one button that registers them.
     */
    "/registrations/family/[token]": {
      ro: "/inregistrari/familie/[token]",
      en: "/registrations/family/[token]",
    },
    /**
     * A personal invitation to an event (§647): the page an `ACCEPT_INVITATION` token opens — the
     * registration form prefilled with the invited name and address, sent with the token.
     */
    "/registrations/invitation/[token]": {
      ro: "/inregistrari/invitatie/[token]",
      en: "/registrations/invitation/[token]",
    },
    /**
     * The volunteer agreement's link (§758): the page an organizer's «Trimite linkul contractului» opens —
     * the agreement filled for the person, two ticks and one button. The GET reads; only the button writes.
     */
    "/volunteers/agreement/[token]": {
      ro: "/voluntari/contract/[token]",
      en: "/volunteers/agreement/[token]",
    },
    /**
     * The guardian's link (§768, amending §758): the page the email to a minor volunteer's parent or guardian opens — the
     * agreement filled for the volunteer, a typed name, one tick, one button. The GET reads; only the button writes.
     */
    "/volunteers/guardian/[token]": {
      ro: "/voluntari/parinte/[token]",
      en: "/volunteers/guardian/[token]",
    },
    /**
     * "Send me that link again" (§19.4's second surface). No token in the path — this is the
     * route somebody reaches precisely because they have no token, so it takes an address and
     * answers the same way whatever that address turns out to mean.
     */
    "/registrations/resend": {
      ro: "/inregistrari/retrimite",
      en: "/registrations/resend",
    },
    /**
     * "My registrations" (BR-REQ-036-04, `DECISIONS.md` §77): the form that takes an address,
     * and the page a `MANAGE_PROFILE` token opens — every active registration of one person.
     */
    "/registrations/mine": { ro: "/inscrieri/ale-mele", en: "/registrations/mine" },
    "/registrations/mine/[token]": { ro: "/inscrieri/ale-mele/[token]", en: "/registrations/mine/[token]" },

    /**
     * Standing pages the club writes for itself — "About Brașov Runners", "Contact"
     * (BR-REQ-050-03). Under their own prefix rather than at the site root: a page slug and an
     * event slug are then two different URLs, so `contact` may be both without either winning.
     */
    "/pages/[slug]": { ro: "/pagini/[slug]", en: "/pages/[slug]" },
    /** The photo gallery (BR-REQ-054-01): albums, then one album's photos. */
    "/gallery": { ro: "/galerie", en: "/gallery" },
    "/gallery/[slug]": { ro: "/galerie/[slug]", en: "/gallery/[slug]" },

    /**
     * "Scrie-ne" (BR-REQ-070-04, `DECISIONS.md` §149): the form that reaches the club's own
     * mailbox. The same word in both languages, and a different prefix from the club's
     * standing pages, so a page the club calls `contact` keeps its address at `/pagini/contact`.
     */
    "/contact": "/contact",
    /**
     * «Spune-ne ceva» / "Tell us something" (§676): the anonymous wizard the contact page's door opens —
     * how it was, a suggestion, a complaint, and the confidential safety form. Under `/contact`, whose
     * page it belongs to; `?tip=`, `?eveniment=` and `?data=` choose the branch and the event.
     */
    "/contact/feedback": { ro: "/contact/spune-ne", en: "/contact/tell-us" },
    /**
     * The newsletter's two link pages (§445): the double opt-in's confirmation, and the subscriber's
     * own page — the topics and "unsubscribe" — that every newsletter links to. The secret in the
     * path, like every emailed link; nothing about the person.
     */
    "/newsletter/confirm/[token]": { ro: "/noutati/confirmare/[token]", en: "/newsletter/confirm/[token]" },
    "/newsletter/manage/[token]": { ro: "/noutati/abonament/[token]", en: "/newsletter/manage/[token]" },
    /**
     * The two links of a «Vin!» message (§811): «Da, vin» and «Nu vin / Nu mai vin» share one page, which reads the link to know which
     * it is. The secret in the path, like every emailed link; nothing about the person.
     */
    "/vin/[token]": { ro: "/vin/[token]", en: "/coming/[token]" },

    /**
     * «Echipa» / "The team" (§459): the people who run the club, a card each. A platform page like
     * the contact form — not one of the club's standing pages under `/pagini/` — so a page the
     * club once wrote and called `echipa` keeps its own address.
     */
    "/team": { ro: "/echipa", en: "/team" },
    /**
     * A member's own page (§1176, BR-REQ-038-01): the races they ticked, for whom they chose. A 404 for everybody else, never in the
     * sitemap, `noindex`; both prefixes have stood in `robots.ts` since before the page did.
     */
    "/runners/[address]": { ro: "/alergatori/[address]", en: "/runners/[address]" },
    /**
     * «Întrebări frecvente» / "FAQ" (§525): the club's questions and answers, in folds. A platform
     * page like «Echipa», so a standing page the club once called `intrebari` keeps its own
     * address under `/pagini/`.
     */
    "/faq": { ro: "/intrebari", en: "/faq" },
    /** «Unelte» / "Tools": small helpers for a runner — the pace calculator first. A platform page, static, nothing from the database. */
    "/tools": { ro: "/unelte", en: "/tools" },
    /**
     * «Despre noi» / "About us" (§1063): who the club is — its text, and «Rădăcini», the association's facts with the club's
     * words under them. A platform page like «Echipa», so the address is the platform's; the club's own page that had it under
     * `/pagini/` (migration 0233) answers a permanent redirect here.
     */
    "/about": { ro: "/despre-noi", en: "/about" },
    /** «Statistici» / "Statistics" (§1134): how much the site is read, for anyone to see, while the club publishes it. A platform page, static; its figures are Azure's. */
    "/statistics": { ro: "/statistici", en: "/statistics" },
    /**
     * The members' pages (§524): «Beneficiile membrilor», public, with the sign-in button; and the
     * members' zone behind the sign-in, at an address of its own rather than under `/membri/`, so
     * its first segment can be private (`shared/security/private-paths.ts`: never indexed, never
     * publicly cached) while the benefits stay a page a search engine may read.
     */
    "/members": { ro: "/membri", en: "/members" },
    /** «Vreau să fiu membru» (§1165). */
    "/members-area/join": { ro: "/zona-membri/cerere", en: "/members-area/join" },
    "/members-area": { ro: "/zona-membri", en: "/members-area" },
    /**
     * The zone's other tabs (§715, amended: the zone opens on «Alergări»): «Alergări» is the zone's own address — the zone opens on the runs — and the
     * codes, the shop each have one of their own, under the private segment. `/members-area/runs` was the runs' address before
     * the zone opened on them: it stays, as a permanent redirect to the zone (`runs/page.tsx`), so no link made before breaks.
     */
    "/members-area/codes": { ro: "/zona-membri/coduri", en: "/members-area/codes" },
    "/members-area/shop": { ro: "/zona-membri/magazin", en: "/members-area/shop" },
    "/members-area/runs": { ro: "/zona-membri/alergari", en: "/members-area/runs" },
    /** The training plans (§1162): the member's, and the coaches' own tab. */
    "/members-area/training": { ro: "/zona-membri/antrenamente", en: "/members-area/training" },
    /** A workout a member puts in for themselves (§1171): `?day=` a new one, `?id=` one of theirs. */
    "/members-area/training/own": { ro: "/zona-membri/antrenamente/al-meu", en: "/members-area/training/own" },
    "/members-area/training/[planId]": { ro: "/zona-membri/antrenamente/[planId]", en: "/members-area/training/[planId]" },
    /** The members' races and goals (§1162). */
    "/members-area/races": { ro: "/zona-membri/curse", en: "/members-area/races" },
    "/members-area/coach": { ro: "/zona-membri/antrenor", en: "/members-area/coach" },
    "/members-area/coach/workout": { ro: "/zona-membri/antrenor/antrenament", en: "/members-area/coach/workout" },
    "/members-area/coach/[planId]": { ro: "/zona-membri/antrenor/[planId]", en: "/members-area/coach/[planId]" },

    /** The two public legal routes (§9.2), linked from the footer in both locales. */
    "/legal/privacy": { ro: "/confidentialitate", en: "/privacy" },
    "/legal/terms": { ro: "/termeni", en: "/terms" },
    /** The volunteer agreement in force (§758), linked from «Vreau să fiu voluntar»'s tick — its blanks as dots. */
    "/legal/volunteer-agreement": { ro: "/contract-voluntariat", en: "/volunteer-agreement" },

    /**
     * Staff routes. Localized like everything else (AGENTS.md §9.2) but never in public
     * navigation, never in the sitemap, and disallowed in `robots.txt`.
     *
     * `/admin` keeps its English spelling in both locales: §9.2 maps it that way, and it is
     * the word the club already uses for the backoffice.
     */
    "/sign-in": { ro: "/autentificare", en: "/sign-in" },
    "/admin": "/admin",
    /**
     * What this deployment is configured to do (BR-REQ-090-04). Administrator only, and the
     * same spelling in both locales: it is read by whoever is holding the hosting dashboard.
     */
    "/devs": "/devs",
    "/admin/events/new": "/admin/events/new",
    // «Importă un eveniment (JSON)» (§751): a static segment, which wins over `[id]`.
    "/admin/events/import": "/admin/events/import",
    "/admin/events/[id]": "/admin/events/[id]",
    /** Every bib of the event as a picture (`DECISIONS.md` §94). */
    "/admin/events/[id]/bibs": "/admin/events/[id]/bibs",
    /** «Ecusoane pentru voluntari» (§764): the volunteer badges designed and printed per role. */
    "/admin/events/[id]/badges": "/admin/events/[id]/badges",
    /**
     * The hard delete's own screen: what would be destroyed, and the typed confirmation
     * (BR-REQ-037-06). A page rather than a dialog, so it works with JavaScript switched off
     * and so the refusal has somewhere to land.
     */
    "/admin/events/[id]/erase": "/admin/events/[id]/erase",
    /**
     * The emergency sheet (§322): every confirmed runner's phone, emergency contact and health
     * note on one printable page, for the people on the course. The same word the club uses for
     * the paper it replaces, in both locales, because it is printed and handed over.
     */
    "/admin/events/[id]/urgente": "/admin/events/[id]/urgente",
    /**
     * "Trimite un mesaj participanților" (§364): the organizer writes to the people registered for
     * one event, in both languages, and sees what was sent before. One spelling in both locales,
     * like `urgente`: a backoffice address, read by the club.
     */
    "/admin/events/[id]/mesaje": "/admin/events/[id]/mesaje",
    /**
     * «Planul locurilor» (§911): one event's places on one read-only page — who holds them, who sits outside them, the
     * deadlines, what to order and «Istoric capacitate». One spelling in both locales, like `mesaje` and `urgente`.
     */
    "/admin/events/[id]/locuri": "/admin/events/[id]/locuri",
    /**
     * «Planul voluntarilor» (§949): one event's points on the route, each with the volunteers who stand at it, built and printed
     * on one page. One spelling in both locales, like `locuri` and `urgente`: a backoffice address, read by the club.
     */
    "/admin/events/[id]/plan-voluntari": "/admin/events/[id]/plan-voluntari",
    /**
     * «Clasament» (§808): a race's results entered or imported by race number, ranked, and made public by an Administrator. One
     * spelling in both locales, like `mesaje` and `urgente`: a backoffice address, read by the club.
     */
    "/admin/events/[id]/results": "/admin/events/[id]/results",
    /**
     * «Sosire» (§850): the finish line's page under «Clasament» until «Cronometrare» took its place (§986): kept so a saved link still
     * works, it sends the reader on to `/admin/checkin/cronometrare?eventId=<id>`. One spelling in both locales, like `mesaje`.
     */
    "/admin/events/[id]/results/sosire": "/admin/events/[id]/results/sosire",
    "/admin/staff": "/admin/staff",
    "/admin/registrations": "/admin/registrations",
    "/admin/tasks": "/admin/tasks",
    "/admin/registrations/new": "/admin/registrations/new",
    /**
     * Everything held about one person (§322), looked up by address. The address never travels
     * in this URL: the form posts it, and it comes back only sealed (`person-data.ts`).
     */
    "/admin/registrations/person": "/admin/registrations/person",
    "/admin/registrations/[id]": "/admin/registrations/[id]",
    /** «Voluntari» (§839): the events' volunteers as one list, and one person's own page, beside «Înscrieri». */
    "/admin/volunteers": "/admin/volunteers",
    "/admin/volunteers/[id]": "/admin/volunteers/[id]",
    "/devs/theme": "/devs/theme",
    /** The repository's documents, rendered for the roles that read `/devs` (`DECISIONS.md` §88). */
    "/devs/docs/[name]": "/devs/docs/[name]",
    "/admin/guide": "/admin/guide",
    /** «PR Kit» (§1015): the club's logo files, the sticker sheets and the YouTube poster, for every backoffice role. */
    "/admin/pr-kit": "/admin/pr-kit",
    /** «SEO»: Google Search Console's searches, clicks and pages, read-only, for the Organizer and the Administrators. */
    "/admin/seo": "/admin/seo",
    "/admin/seo/visits": "/admin/seo/visits",
    /**
     * The team's undertaking (§1006): where a colleague below the Administrator reads and accepts it before the backoffice opens
     * to them. One spelling in both locales, like every backoffice path.
     */
    "/admin/acord": "/admin/acord",
    /** «Sistemul de design» (§692): the look as the code draws it, and the redesign plan; reached from «Setări» → «Aspect». */
    "/admin/design": "/admin/design",
    /** What a staff member's network lets through, and what to ask IT to allow (§436). */
    "/admin/network": "/admin/network",
    /**
     * «Setări» (§516): the club's settings as one row of tabs. `/admin/emails`,
     * `/admin/pages/appearance` and `/admin/tasks?panel=costs|botCheck` moved here and answer
     * 308 from their old addresses (`src/i18n/moved-paths.ts`). A backoffice address, one spelling.
     */
    "/admin/settings": "/admin/settings",
    /** Every email the platform sends, rendered with sample data (`DECISIONS.md` §91), and the email settings. */
    "/admin/settings/emails": "/admin/settings/emails",
    /** «Emailuri azi»: every email of the club's day, with the names, grouped by the press that sent it (the Administrator's). */
    "/admin/settings/emails/today": "/admin/settings/emails/today",
    "/admin/settings/deadlines": "/admin/settings/deadlines",
    "/admin/settings/appearance": "/admin/settings/appearance",
    "/admin/settings/costs": "/admin/settings/costs",
    "/admin/settings/platform": "/admin/settings/platform",
    /**
     * «Newsletter» (§445): the subscribers as numbers and the composer that writes to them — the
     * backoffice's own entry, after «Emailuri» (the owner, 2026-09-26: "un meniu suplimentar în
     * backoffice cu «Newsletter»"). One spelling in both locales, a backoffice address.
     */
    "/admin/newsletter": "/admin/newsletter",
    /**
     * «Magazin» (§687): the members' shop — the catalogue, the payment words, the orders — its own
     * section since a volunteer may run it; it was a card on «Pagini» → «Membri» (§683).
     */
    "/admin/shop": "/admin/shop",
    /**
     * The shop's parts (§697): the orders and the payment words as tabs beside the product list, and
     * one page per product — a list the owner found «not intuitive at all» as one card of folds.
     */
    "/admin/shop/orders": "/admin/shop/orders",
    "/admin/shop/settings": "/admin/shop/settings",
    "/admin/shop/products/new": "/admin/shop/products/new",
    "/admin/shop/products/[id]": "/admin/shop/products/[id]",
    "/admin/checkin": "/admin/checkin",
    /** «Lucruri de adus» (§979): «Ziua cursei»'s checklist of the things to bring. A static segment, so it wins over `[code]`. */
    "/admin/checkin/lucruri": "/admin/checkin/lucruri",
    /**
     * «Cronometrare» (§986): «Ziua cursei»'s finish line — a number typed or an elite pressed as the runner crosses, saved at once.
     * One spelling in both locales, like `lucruri`; a static segment, so it wins over `[code]`.
     */
    "/admin/checkin/cronometrare": "/admin/checkin/cronometrare",
    /** «Tombolă» (§984): «Ziua cursei»'s raffle tab, the organizers'. A static segment, so it wins over `[code]`. */
    "/admin/checkin/tombola": "/admin/checkin/tombola",
    /**
     * «Jurnal» (§996): «Ziua cursei»'s log — who scanned, who marked present, who ticked a volunteer — the organizers'. One spelling
     * in both locales, like `lucruri`; a static segment, so it wins over `[code]` (a desk code is ten characters, never «jurnal»).
     */
    "/admin/checkin/jurnal": "/admin/checkin/jurnal",
    /**
     * «Declarații» (§1018): «Ziua cursei»'s list of the chosen event's signed declarations — the organizers'. One spelling in both
     * locales, like `jurnal`; a static segment, so it wins over `[code]` (and «DECLARATII» holds an I, which no desk code does).
     */
    "/admin/checkin/declaratii": "/admin/checkin/declaratii",
    "/admin/checkin/[code]": "/admin/checkin/[code]",
    "/admin/legal": "/admin/legal",
    /**
     * «Declarații» in the backoffice's menu (§1154): every signed declaration of the club, the races' and the group runs' — the organizers'. One
     * spelling in both locales, like `/admin/checkin/declaratii`; a static segment, so it wins over `[id]` (a version's id is a uuid).
     */
    "/admin/legal/declaratii": "/admin/legal/declaratii",
    "/admin/legal/new": "/admin/legal/new",
    "/admin/legal/[id]": "/admin/legal/[id]",
    /**
     * Deleting an approved version outright (`DECISIONS.md` §151): what goes, that the number
     * goes with it, and the phrase to type. A page rather than a dialog, for the reasons
     * `/admin/events/[id]/erase` gives — the consequence does not fit in a `confirm()`, the
     * form must work with JavaScript off, and a mistyped confirmation needs somewhere to land.
     */
    "/admin/legal/[id]/delete": "/admin/legal/[id]/delete",
    /**
     * The versions ticked on the list, deleted in one press (§532): what goes, what cannot and
     * why, one reason and one phrase (`DELETE <n>`) for the approved ones. `?id=…` once per tick.
     */
    "/admin/legal/delete": "/admin/legal/delete",
    "/admin/pages": "/admin/pages",
    "/admin/pages/new": "/admin/pages/new",
    /**
     * «Contact» (§442, §461): who reads «Scrie-ne» and the address the site shows — a standard page
     * of «Pagini», so its entry in the row keeps the reader in «Pagini». It was «Setări» → «Contact»
     * (§516) and `/admin/settings/contact` answers 308 here (`src/i18n/moved-paths.ts`).
     */
    "/admin/pages/contact": "/admin/pages/contact",
    /** The cards of «Echipa» (§459): beside the club's own pages, never one of them. */
    "/admin/pages/team": "/admin/pages/team",
    /** The questions of «Întrebări frecvente» (§525): a standard page, beside «Echipa». */
    "/admin/pages/faq": "/admin/pages/faq",
    "/admin/pages/tools": "/admin/pages/tools",
    /** «Despre noi» (§1063): a standard page, beside «Unelte». */
    "/admin/pages/about": "/admin/pages/about",
    /** «Statistici» (§1134): the switch of the site's public figures, and how the page looks. */
    "/admin/pages/statistics": "/admin/pages/statistics",
    /** The members' pages (§524): the public benefits and the member-only words, beside «Echipa». */
    "/admin/pages/members": "/admin/pages/members",
    "/admin/pages/[id]": "/admin/pages/[id]",
    "/admin/gallery": "/admin/gallery",
    "/admin/gallery/new": "/admin/gallery/new",
    /** Every stored picture and where it is used (`DECISIONS.md` §73). */
    "/admin/gallery/pictures": "/admin/gallery/pictures",
    /** The club's private originals, album by album (§1145). */
    "/admin/gallery/private": "/admin/gallery/private",
    "/admin/gallery/[id]": "/admin/gallery/[id]",
    /** The staff-only preview of a draft (BR-REQ-051-02). */
    "/preview/events/[id]": { ro: "/previzualizare/evenimente/[id]", en: "/preview/events/[id]" },
    /** The editor's preview before saving (§579): the frame the card and the page are drawn in, staff only. */
    "/preview/draft": { ro: "/previzualizare/ciorna", en: "/preview/draft" },
  },
});

export type Locale = (typeof routing.locales)[number];
