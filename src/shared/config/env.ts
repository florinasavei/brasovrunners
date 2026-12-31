import { CLUB } from "@/club/config";
import { parseCoordinates } from "@/modules/events/domain/sun";
import { isValidEmail } from "@/modules/participants/domain/canonical-email";
import { z } from "zod";
import { ALLOW_EVERY_RECIPIENT, APP_ENVIRONMENTS, EMAIL_DELIVERY_MODES, STAFF_AUTH_MODES, TRANSLATE_PROVIDERS } from "./env-enums";

// AGENTS.md §7.1: APP_ENV is the environment identity; NODE_ENV is not.
// AGENTS.md §8: APP_BASE_URL is the single source of every absolute URL the app emits.

/**
 * Comma-separated addresses, empty by default.
 *
 * Parsed here rather than at the point of use so that a malformed allowlist is a startup
 * failure with the offending entry named, not a message quietly captured six weeks later
 * because someone typed a semicolon.
 */
const allowlist = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry !== ""),
  );

/** How Azure writes the id of a directory or of an identity. */
const AZURE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** …and of a billing profile, the whole path: nothing after it, so no other address can be built from the variable. */
const AZURE_BILLING_PROFILE_ID = /^\/providers\/Microsoft\.Billing\/billingAccounts\/[\w:.-]+\/billingProfiles\/[\w-]+$/i;

export const envSchema = z
  .object({
    APP_ENV: z.enum(APP_ENVIRONMENTS).default("local"),
    /**
     * The default is the port `yarn dev` actually starts on (`scripts/dev.mjs`), not 3000.
     *
     * It said 3000 and the dev server has never used it — `scripts/dev.mjs` picks 47821,
     * deliberately far from 3000, 5173, 8000 and 8080 so it does not collide with another
     * project. Every absolute URL this application emits derives from this value (§8), so the
     * mismatch meant a locally rendered confirmation link pointed at a port with nothing
     * listening on it, and the developer who clicked it learned nothing about their change.
     *
     * A trailing slash is dropped here, once. The value is typed by a person into a dashboard
     * and `z.url()` accepts `https://host/`; some forty call sites join it as
     * `${env.APP_BASE_URL}${pathname}`, and with the slash every one of them emitted
     * `https://host//ro/…` — the sitemap, the `.ics` feed, every link in every email and the
     * event page's own canonical, which is the address a scraper failed to match to the page
     * (`events/share-links.ts`). Normalised rather than refused: a slash is a spelling, not an
     * unsafe combination like the guards below, and a production that will not boot over one
     * costs more than the character it removes. A base with a path prefix keeps the prefix.
     */
    APP_BASE_URL: z
      .url()
      .default("http://localhost:47821")
      .transform((value) => value.replace(/\/+$/, "")),
    // Optional only until WEEKEND.md step 2 lands the first table; then it is required.
    DATABASE_URL: z.url().optional(),
    /**
     * How many connections one function instance's pool holds (`src/db/client.ts`, `docs/AZURE.md`
     * Part 2). Ten by default, which is what Neon's pooled host has always had. A server with no
     * pooler in front of it — Azure Database for PostgreSQL on Burstable, where PgBouncer does not
     * run and B1ms takes 35 user connections — sets 3, so that warm instances times 3 stays under it.
     */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

    /**
     * How a member of staff proves who they are (AGENTS.md §8, §13.1).
     *
     * `dev-switcher` is the seeded switcher: pick a synthetic identity from a list, no
     * password, no provider. It is a development tool and nothing else, so it is refused
     * outright in qa and production below.
     *
     * `provider` is the real thing: Auth.js with the Zitadel OAuth provider, gated on the
     * `staff_users` allowlist. Named for the mechanism rather than the vendor — matching
     * `EMAIL_DELIVERY_MODE`'s style — so a future change to what Zitadel's own login policy
     * offers is not an env var rename.
     *
     * `disabled` means there is no way to sign in at all — the safe default for qa and
     * production until an operator explicitly turns `provider` on for that environment. The
     * backoffice is not hidden when disabled — it is unreachable, because every guarded call
     * starts by asking who is signing this request and gets nobody.
     *
     * Left optional so the safe value is derived rather than typed: local and test get the
     * switcher, every other environment gets nothing until stated. Stating `dev-switcher`
     * outside local or test fails at startup.
     */
    STAFF_AUTH_MODE: z.enum(STAFF_AUTH_MODES).optional(),

    // Auth.js (AGENTS.md §13.1). Required together when STAFF_AUTH_MODE=provider.
    AUTH_SECRET: z.string().min(1).optional(),
    AUTH_ZITADEL_ID: z.string().min(1).optional(),
    AUTH_ZITADEL_SECRET: z.string().min(1).optional(),
    AUTH_ZITADEL_ISSUER: z.url().optional(),
    /**
     * A Zitadel service user's personal access token with `user.write` on the organization
     * (`SETUP.md` §37): with it, adding a colleague on Echipa creates their Zitadel account and
     * Zitadel emails the invitation (`DECISIONS.md` §123). Without it the row is still added
     * and the page says to create the account in the console.
     */
    ZITADEL_MANAGEMENT_PAT: z.string().min(1).optional(),
    /**
     * The club members' own sign-in (§1160): a Microsoft Entra External ID tenant, apart from the team's Zitadel. Read by
     * Auth.js's `microsoft-entra-id` provider under exactly these names; all three or none. Set, and once the privacy notice
     * in force names `{{membersSignIn}}`, a `MEMBER` signs in here and no longer at Zitadel (`membersSignInByEntra`).
     */
    AUTH_MICROSOFT_ENTRA_ID_ID: z.string().min(1).optional(),
    AUTH_MICROSOFT_ENTRA_ID_SECRET: z.string().min(1).optional(),
    AUTH_MICROSOFT_ENTRA_ID_ISSUER: z.url().optional(),
    /**
     * The club's application at Strava (§1172, `SETUP.md` §55): with the pair, and once the privacy notice in force names
     * `{{stravaLink}}`, a member may link their own Strava account. One of the two, or one mistyped, is no link at all and
     * never a site that does not start.
     */
    STRAVA_CLIENT_ID: z.string().trim().regex(/^\d+$/).optional().catch(undefined),
    STRAVA_CLIENT_SECRET: z.string().trim().min(1).optional().catch(undefined),
    /**
     * The club's application at Garmin (§1175, `SETUP.md` §56): with the pair, with the club's private half of the code in the build
     * (`modules/watch/adapter.ts`) and once the privacy notice in force names `{{garminLink}}`, a member may link their own watch.
     */
    GARMIN_CLIENT_ID: z.string().trim().min(1).optional().catch(undefined),
    GARMIN_CLIENT_SECRET: z.string().trim().min(1).optional().catch(undefined),

    // Verifies job-endpoint callers (AGENTS.md §16.2) — a scheduler, not a staff session.
    JOB_SECRET: z.string().min(1).optional(),
    /** How often the day-time monitor pings the job endpoints, in minutes (§148): 15 on production, 60 on QA. */
    PINGER_CADENCE_MINUTES: z.coerce.number().int().min(1).max(240).default(15),

    // Reads the database's CU-hours, plan and quota for `/devs`, `/admin/tasks` and `/api/health`
    // (SETUP.md §33), and writes the size ceiling and the quota from `/admin/tasks` → Costuri
    // (§335). A project-scoped key has Editor access to its one project, which covers both.
    NEON_API_KEY: z.string().min(1).optional(),
    NEON_PROJECT_ID: z.string().min(1).optional(),
    /**
     * `playwright.config.ts`'s `webServer` alone, never a developer's own shell: a developer's
     * `.env.local` legitimately carries a real `NEON_API_KEY`/`NEON_PROJECT_ID` — reading the
     * account's real figures while developing is the point of them — but that same file backs
     * the end-to-end suite's `yarn build && yarn start`, and a suite must not call a real third
     * party. Setting the two variables to `""` in `webServer.env` does not work: they are
     * `z.string().min(1)`, so an empty string is refused rather than treated as absent. This
     * flag is read once, below, to blank both regardless of what `.env.local` set — the schema
     * itself treats them as unset, rather than each caller learning to check a second variable.
     */
    E2E_DISABLE_NEON: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    /**
     * The weather forecast's stand-in (§402): `playwright.config.ts`'s `webServer` sets it, so
     * the end-to-end suite's server answers every forecast with the same fixed hour and never
     * reaches Open-Meteo — a suite must not call a real third party, and a real forecast would
     * change what the page says from one run to the next. Ignored on production
     * (`WEATHER_SOURCE`, below).
     */
    E2E_WEATHER_STUB: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    /**
     * `playwright.config.ts`'s `webServer` alone, never a developer's own shell (found by
     * re-review, `DECISIONS.md` §403): a page or event save fetches a YouTube film's poster
     * from `i.ytimg.com` once, server-side (`modules/media/video-poster.ts`) — a real third
     * party a CI runner may have no route to, which otherwise leaves the end-to-end suite
     * either hanging on the fetch's own timeout or asserting a poster that never arrived. This
     * flag swaps the *default* `fetchImpl` for a fixture image built in-process (`sharp`, no
     * network at all) rather than asking every save path to thread a stub through from the
     * route — the same shape as `E2E_DISABLE_NEON` above.
     */
    E2E_STUB_YOUTUBE_POSTER: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    /**
     * `playwright.config.ts`'s `webServer` alone (§430): under `APP_ENV=test` — CI's end-to-end
     * job — the store is `fake`, a Map inside the server process a spec cannot reach, so a spec
     * that needs a picture stored the way the site stored one *before* an upload could (the
     * older pictures' button: a version-4 prefix no upload makes any more) had no way to put
     * one there. With this flag a miss in the fake store reads `.media/<key>` from the disk,
     * read-only, where the spec writes its fixture — what `local` mode reads anyway. Only ever
     * consulted in `fake` mode, which production never is.
     */
    E2E_FAKE_MEDIA_FROM_DISK: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    /**
     * `playwright.config.ts`'s `webServer` alone: under `APP_ENV=test` — CI's end-to-end job — the
     * request that queues a message does not drain the outbox after its response
     * (`notifications/drain.ts`), so nothing reached the capture `/devs` shows and every message
     * stayed pending, which no laptop run (`local`, which drains) ever saw. With this flag the
     * suite's server drains as every other environment does. Only ever consulted under `test`.
     */
    E2E_DRAIN_OUTBOX: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    // Read-only, for `/devs` to show this month's deployments and build minutes (§101). The
    // project id is under the Vercel project's Settings → General; the team id only on a team.
    VERCEL_API_TOKEN: z.string().min(1).optional(),
    VERCEL_PROJECT_ID: z.string().min(1).optional(),
    VERCEL_TEAM_ID: z.string().min(1).optional(),

    /**
     * «SEO» (`/admin/seo`): Google Search Console read as the club's Google account, read-only
     * (`webmasters.readonly`) — an OAuth client of the club's Google Cloud project and the refresh
     * token its one consent gave (the owner, 2026-12-11). A service account was the first try;
     * Search Console refused to add a new one («email not found», Google's own bug since May 2026).
     * All three or the page says it is not set up. The property is `sc-domain:` and
     * `APP_BASE_URL`'s host, never a literal.
     */
    GSC_OAUTH_CLIENT_ID: z.string().min(1).optional(),
    GSC_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),
    GSC_OAUTH_REFRESH_TOKEN: z.string().min(1).optional(),

    /**
     * The club's domain's renewal reminder (§435): the day it was registered, `YYYY-MM-DD`, and
     * how many years have been paid from that day **in total** — renewing for three more years
     * after the first is `4`. Their sum is the expiry `/admin/tasks` counts down to (amber at 90
     * days, red at 30) and `/api/health` warns about at 30. Not secrets and not the domain's
     * name: the name is `APP_BASE_URL`'s, so a change of domain changes these two and nothing
     * else. Unset, the row says the date is not known.
     */
    DOMAIN_REGISTERED_ON: z.preprocess((value) => (value === "" ? undefined : value), z.iso.date().optional()),
    DOMAIN_RENEWAL_YEARS: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.coerce.number().int().min(1).max(10).default(1),
    ),

    /**
     * The club's real site, for the "this is not the real site" banner to link to (§7.5).
     *
     * Deliberately not derived from `APP_BASE_URL`: that is *this* environment's host, and the
     * whole point here is to name a different one. Optional, and unset on a developer's machine
     * — there is no other site to send anybody to from localhost, and the banner just ends its
     * sentence. Production never renders the banner at all.
     */
    PRODUCTION_SITE_URL: z.url().optional(),

    /**
     * The club's own profiles elsewhere, for the footer and for the `sameAs` of the
     * `SportsOrganization` structured data (BR-REQ-052-02 criterion 1, which has been
     * incomplete for exactly this reason: inventing a profile URL misinforms a search engine
     * rather than merely being wrong).
     *
     * Configuration and not a constant, because §8 forbids a hostname anywhere under `src/` and
     * exempts no provider — and because a club that changes network should not need a release.
     * All optional: unset, the footer shows no social links and `sameAs` is omitted entirely,
     * which is the honest state rather than an empty array. Strava is where the club's runs are
     * actually recorded, which for a running club is the profile that matters most.
     */
    CLUB_FACEBOOK_URL: z.url().optional(),
    CLUB_INSTAGRAM_URL: z.url().optional(),
    CLUB_STRAVA_URL: z.url().optional(),
    /** The club's YouTube channel (§854): after Strava in the header and the footer, and in `sameAs`. */
    CLUB_YOUTUBE_URL: z.url().optional(),

    /**
     * Where the club runs, "latitude,longitude" in decimal degrees (§394): the place whose sunset
     * decides whether a start is a night event — the pill, the calendar line and the reminder's
     * line, unless the organizer said "Da" or "Nu". A fact of the club like `CLUB_NAME` (§369),
     * but configuration rather than a constant because another club running this platform
     * runs somewhere else. Never a secret; unset is the club's centre from `club/club.json` (§882).
     * A value that is not two numbers in range fails at startup with the value named, like the
     * allowlist: a typo here would otherwise move every sunset without anybody noticing.
     */
    CLUB_COORDINATES: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined || value.trim() === "") return { ...CLUB.place.coordinates };
        const parsed = parseCoordinates(value);
        if (!parsed) {
          ctx.addIssue({ code: "custom", message: `CLUB_COORDINATES must be "latitude,longitude" in decimal degrees, e.g. "${CLUB.place.coordinates.latitude},${CLUB.place.coordinates.longitude}"; got "${value}".` });
          return z.NEVER;
        }
        return parsed;
      }),

    /**
     * Where uploaded photos live (AGENTS.md §17; `DECISIONS.md` §66).
     *
     * Cloudflare R2 through its S3 API. Five values, all from the bucket's page and its API
     * token (`SETUP.md` §32): the S3 endpoint is configuration rather than assembled from an
     * account id, because §8 forbids a hostname literal under `src/` and exempts no provider;
     * `R2_PUBLIC_BASE_URL` is the address the bucket's objects are read at — its `r2.dev`
     * subdomain, or a custom one — so a photo is served by Cloudflare, never through a function.
     *
     * All optional here, and `STORAGE_MODE` below says what an incomplete set means: qa and
     * production run without a gallery until the five exist, rather than refusing to boot.
     */
    R2_ENDPOINT: z.url().optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    R2_BUCKET: z.string().min(1).optional(),
    R2_PUBLIC_BASE_URL: z.url().optional(),
    /**
     * The second place for pictures (§1142; `SETUP.md` §53): the club's own container on Azure, its whole public address. Written to with
     * no password, as the site's own identity (`AZURE_TENANT_ID`, `AZURE_VISITS_READER_CLIENT_ID`). Without it every upload goes to the
     * bucket, and «Azure» beside an upload is greyed. A value of the wrong shape counts as unset.
     */
    AZURE_PICTURES_BASE_URL: z.string().trim().pipe(z.url({ protocol: /^https$/ })).optional().catch(undefined),
    /**
     * «Poze private» (§1145; `SETUP.md` §54): the club's own originals, in a container of another account that is open to nobody but the
     * site's identity. The container's whole address and no secret. Without it the page says that the archive is not set up here.
     */
    AZURE_PRIVATE_PHOTOS_BASE_URL: z.string().trim().pipe(z.url({ protocol: /^https$/ })).optional().catch(undefined),

    /**
     * Cloudflare Turnstile on the public registration form (`DECISIONS.md` §97). Both or
     * neither: with both set the widget shows and the server verifies; with neither the
     * honeypot and the timing check stand alone, as before.
     */
    TURNSTILE_SITE_KEY: z.string().min(1).optional(),
    TURNSTILE_SECRET_KEY: z.string().min(1).optional(),

    /**
     * The club's Google Ads measurement (§1111; Google Ad Grants, free for the ONG). `GOOGLE_ADS_TAG_ID` is the account's
     * tag, `AW-` and digits; `GOOGLE_ADS_CONVERSION_LABEL` is the label of the conversion «Înscriere trimisă» that
     * Google Ads gives beside it. Both public — the page itself sends them to Google. Without the tag nothing is drawn;
     * with it, the consent banner shows only while the privacy notice in force names `{{adMeasurement}}`, and Google's
     * script loads only after the visitor's «Accept». Without the label the tag loads and no conversion is sent. A value
     * of the wrong shape counts as unset (`.catch`), so a typo on the host turns the measurement off, never the site.
     */
    GOOGLE_ADS_TAG_ID: z.string().trim().regex(/^AW-\d{6,}$/).optional().catch(undefined),
    GOOGLE_ADS_CONVERSION_LABEL: z.string().trim().regex(/^[A-Za-z0-9_-]{4,}$/).optional().catch(undefined),

    /**
     * The site's visits (§1126): counted in this environment's own Azure Application Insights and read back on «SEO» →
     * «Vizitatori» (`docs/AZURE.md` Part 7). `APPLICATIONINSIGHTS_CONNECTION_STRING` is the resource's own, from its page in the
     * portal: it says where a page view goes and can read nothing. Without it nothing is counted; with it, only while the privacy
     * notice in force names `{{siteVisits}}`. The other two let the backoffice read the figures back with no password: the club's
     * Azure directory and the read-only identity that trusts this deployment. A value of the wrong shape counts as unset.
     *
     * `AZURE_BILLING_PROFILE` (§1136) is where the club's Azure credit is kept, for «Costuri» and its alerts: the billing profile's id,
     * read by that same identity once it is made a reader of it (`SETUP.md` §52). On the live site only; without it nothing is asked.
     */
    APPLICATIONINSIGHTS_CONNECTION_STRING: z.string().trim().min(1).optional().catch(undefined),
    AZURE_TENANT_ID: z.string().trim().regex(AZURE_ID).optional().catch(undefined),
    AZURE_VISITS_READER_CLIENT_ID: z.string().trim().regex(AZURE_ID).optional().catch(undefined),
    AZURE_BILLING_PROFILE: z.string().trim().regex(AZURE_BILLING_PROFILE_ID).optional().catch(undefined),

    /**
     * Bing Webmaster Tools' proof that the site is the club's: the `content` of its `msvalidate.01` meta tag, 32 hexadecimal
     * characters, written into every page's head while set. Public — every page shows it. On the host and never in the code, so
     * a fork does not claim this club's site; a value of the wrong shape counts as unset.
     */
    BING_SITE_VERIFICATION: z.string().trim().regex(/^[A-Fa-f0-9]{32}$/).optional().catch(undefined),

    /**
     * «Tradu din română» (`DECISIONS.md` §464): which engine fills an English box from the
     * Romanian one. `deepl` by default — one DeepL key with a one-time credit of 1 000 000 characters that
     * does not renew (§497), the owner's choice for an ONG — and live only once `DEEPL_API_KEY` is set; `off` hides every button
     * whatever keys exist. Without a key the buttons are absent and `/admin/tasks` shows the row.
     */
    TRANSLATE_PROVIDER: z.enum(TRANSLATE_PROVIDERS).default("deepl"),
    DEEPL_API_KEY: z.string().trim().min(1).optional(),

    // AGENTS.md §7.2 and §16.4. Defaults to the mode that transmits nothing.
    /**
     * Whether the registration form offers "appear publicly under another name" (§95, the
     * club's organiser: kits are handed out against an identity card, so a nickname on the
     * list only invites "somebody else took it"). Off unless set to `true`; the column and
     * the list's fallback to the registered name stay either way.
     */
    FEATURE_DISPLAY_NAME: z
      .string()
      .optional()
      .transform((value) => value === "true" || value === "1"),
    EMAIL_DELIVERY_MODE: z.enum(EMAIL_DELIVERY_MODES).default("capture"),
    EMAIL_ALLOWLIST: allowlist,
    MAILGUN_API_KEY: z.string().min(1).optional(),
    MAILGUN_DOMAIN: z.string().min(1).optional(),
    /**
     * Mailgun's API base, e.g. its US or EU region endpoint.
     *
     * Configuration for the same reason the club's profile URLs are: §8 forbids a hostname under
     * `src/` and exempts no provider. It also happens to matter — Mailgun's EU region is a
     * different host, and a club whose participants are European may need it.
     */
    MAILGUN_API_BASE_URL: z.url().optional(),

    /**
     * Who the club's email comes from, and where a reply goes (AGENTS.md §8, §16.4).
     *
     * Configuration rather than a literal, because a sending address contains a hostname and
     * §8 exempts no provider. It is also what lets one build run against a Mailgun sandbox
     * today and the club's own domain later without a line of code changing.
     *
     * Both are optional and both have a working default: the address falls back to
     * `noreply@<MAILGUN_DOMAIN>`, which is valid on a sandbox from the moment the account
     * exists. The club's real sender name and address are an owner decision (`BUSINESS.md`
     * §9) and can be filled in whenever they are made.
     *
     * The name's default is the club's one name (`club/club.json`, read here as `brand.ts#CLUB_NAME` is,
     * §215, §357, §882), never the name written in again here: the From line of every message and the
     * contact form's sender read it, so a renamed club is renamed in one place. `EMAIL_FROM_NAME` still
     * wins when it is set.
     */
    EMAIL_FROM_ADDRESS: z.email().optional(),
    EMAIL_FROM_NAME: z.string().min(1).max(120).default(CLUB.name),
    /**
     * Absent means a reply goes to the from address, which for `noreply@` means nowhere.
     * Setting this to a mailbox the club actually reads is the whole of "people can reply".
     */
    EMAIL_REPLY_TO: z.email().optional(),
    /**
     * The club's legal identity, written into the legal templates before the club reads them
     * (`DECISIONS.md` §132). Environment and not source, for the reason the club's domain is
     * kept out of `src/` (§8): the repository is public, and a registered seat is somebody's
     * address. The values live on the Vercel projects and in `.env.local`.
     */
    CLUB_LEGAL_NAME: z.string().trim().min(1).max(200).optional(),
    CLUB_REGISTRATION_NUMBER: z.string().trim().min(1).max(60).optional(),
    CLUB_REGISTERED_ADDRESS: z.string().trim().min(1).max(300).optional(),
    /**
     * The club's archive mailbox for signed declarations (`DECISIONS.md` §99). Set, every
     * signature — electronic or on paper at the desk — also queues `DECLARATION_ARCHIVE` to
     * this address with the same PDF attached, so the archive builds itself; unset, the
     * participant's copy and the per-event bundle on the event page are the archive.
     */
    DECLARATIONS_ARCHIVE_TO: z.email().optional(),
    /**
     * The contact form's own way out (`DECISIONS.md` §149; the owner: "a contact form that
     * submits to the club's Gmail and bypasses Mailgun"). Plain SMTP with a Gmail app password
     * — the one message the platform sends that never touches the outbox or the Mailgun
     * allowance, because it is correspondence, not transactional mail. The host and port are
     * Google's defaults and stay configuration (§8); `CONTACT_FORM_TO` is where the message
     * lands — the club's Gmail and a colleague's Yahoo, comma-separated — because the club
     * decides who reads its mail, not the code. Never validated as a set at startup: a
     * deployment without them shows "write to us at …" instead of the form (`CONTACT_FORM_MODE`).
     *
     * Since §164 `CONTACT_FORM_TO` is the *fallback*: the club edits the recipients and the
     * copy list on `/admin/emails`, and that list answers only while the setting names
     * nobody. There is no `CONTACT_FORM_CC` and there will not be one — a copy for a
     * colleague is a club decision, made in the app, not a redeploy.
     */
    CONTACT_SMTP_HOST: z.string().trim().min(1).default("smtp.gmail.com"),
    CONTACT_SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(465),
    CONTACT_SMTP_USER: z.email().optional(),
    CONTACT_SMTP_PASSWORD: z.string().min(1).optional(),
    CONTACT_FORM_TO: allowlist,
    // Verifies inbound Mailgun webhooks (AGENTS.md §16.5) — a separate secret from the API
    // key, since the two prove different things: one authenticates outbound calls this
    // application makes, the other authenticates inbound calls Mailgun makes to it.
    MAILGUN_WEBHOOK_SIGNING_KEY: z.string().min(1).optional(),
  })
  /**
   * BR-REQ-080-03 criterion 3: an unsafe combination fails at startup.
   *
   * At startup, and not at send time, because the failure these rules prevent is a message
   * reaching a real person from a system that was not supposed to reach anyone. By the time a
   * send is attempted the participant has already registered on a test system, the QA database
   * already holds their address, and the mail is already going out. A process that refuses to
   * boot is noticed by whoever deployed it, within seconds, before anything happened.
   */
  .superRefine((value, ctx) => {
    const { APP_ENV, EMAIL_DELIVERY_MODE, EMAIL_ALLOWLIST } = value;

    /**
     * The development staff switcher never runs where real content lives.
     *
     * AGENTS.md §13.1 permits a seeded switcher in local and test and requires it to be
     * unavailable in qa and production. It hands out staff authority to whoever asks, so a
     * process configured this way in qa is a backoffice with the lock taken off. Refused at
     * startup, by the same reasoning as live email: a deployment that will not boot is noticed
     * within seconds, and a permissive one is noticed after someone has used it.
     */
    if (value.STAFF_AUTH_MODE === "dev-switcher" && APP_ENV !== "local" && APP_ENV !== "test") {
      ctx.addIssue({
        code: "custom",
        path: ["STAFF_AUTH_MODE"],
        message: `the development staff switcher is only permitted when APP_ENV is local or test; this process has APP_ENV=${APP_ENV}. AGENTS.md §13.1, BR-REQ-060-01.`,
      });
    }

    // A mode that can authenticate real staff needs Auth.js's own secret and the Zitadel
    // credentials — missing one would surface as a broken sign-in for the first person who
    // tries it, rather than as a deployment that did not start.
    if (
      value.STAFF_AUTH_MODE === "provider" &&
      (!value.AUTH_SECRET || !value.AUTH_ZITADEL_ID || !value.AUTH_ZITADEL_SECRET || !value.AUTH_ZITADEL_ISSUER)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["STAFF_AUTH_MODE"],
        message:
          "STAFF_AUTH_MODE=provider requires AUTH_SECRET, AUTH_ZITADEL_ID, AUTH_ZITADEL_SECRET and AUTH_ZITADEL_ISSUER. AGENTS.md §13.1.",
      });
    }

    // The members' Entra sign-in (§1160): all three or none — two of them would be a sign-in button that fails.
    const entra = [value.AUTH_MICROSOFT_ENTRA_ID_ID, value.AUTH_MICROSOFT_ENTRA_ID_SECRET, value.AUTH_MICROSOFT_ENTRA_ID_ISSUER];
    if (entra.some(Boolean) && !entra.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_MICROSOFT_ENTRA_ID_ID"],
        message: "AUTH_MICROSOFT_ENTRA_ID_ID, AUTH_MICROSOFT_ENTRA_ID_SECRET and AUTH_MICROSOFT_ENTRA_ID_ISSUER go together. DECISIONS.md §1160.",
      });
    }


    /**
     * Live delivery belongs to production alone.
     *
     * This is the rule the requirement names by example — "QA configured for live delivery" —
     * and it is stated as a property of `live` rather than as a list of forbidden
     * environments, so a fifth environment added later is refused by default rather than
     * missed.
     */
    if (EMAIL_DELIVERY_MODE === "live" && APP_ENV !== "production") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_DELIVERY_MODE"],
        message: `live email delivery is only permitted when APP_ENV=production; this process has APP_ENV=${APP_ENV}. AGENTS.md §16.4, BR-REQ-080-03.`,
      });
    }

    // §7.1: local and test capture. Not allowlist either — a developer's own address on an
    // allowlist is still a real inbox, reached from a machine running seed data.
    if ((APP_ENV === "local" || APP_ENV === "test") && EMAIL_DELIVERY_MODE !== "capture") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_DELIVERY_MODE"],
        message: `APP_ENV=${APP_ENV} must capture email; ${EMAIL_DELIVERY_MODE} transmits. AGENTS.md §7.1, §16.4.`,
      });
    }

    // `*` (§163) is every recipient, and only where email is not live: on production the mode
    // is `live` and the list is not read, so a stray star there would be a lie in the console.
    if (EMAIL_ALLOWLIST.includes(ALLOW_EVERY_RECIPIENT) && EMAIL_DELIVERY_MODE !== "allowlist") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_ALLOWLIST"],
        message: 'EMAIL_ALLOWLIST="*" means "send to anyone" and is read only in allowlist mode. Remove it, or set EMAIL_DELIVERY_MODE=allowlist.',
      });
    }

    if (EMAIL_DELIVERY_MODE === "allowlist" && EMAIL_ALLOWLIST.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_ALLOWLIST"],
        message:
          "EMAIL_DELIVERY_MODE=allowlist with an empty EMAIL_ALLOWLIST would transmit to nobody while looking like live delivery. Set the authorized addresses, or use capture.",
      });
    }

    for (const entry of EMAIL_ALLOWLIST) {
      // `*` is the one entry that is not an address (§163): every recipient. The rule above
      // has already refused it outside allowlist mode; here it must pass, or a deployment
      // carrying the star cannot boot — which is how the QA build broke on 2026-09-20.
      if (entry === ALLOW_EVERY_RECIPIENT) continue;
      if (!isValidEmail(entry)) {
        ctx.addIssue({
          code: "custom",
          path: ["EMAIL_ALLOWLIST"],
          // The entry is configuration written by an operator, not participant data, so
          // naming it is what makes the error fixable.
          message: `EMAIL_ALLOWLIST entry is not a valid address: "${entry}".`,
        });
      }
    }

    // Configuration typed by an operator, so the bad entry is named (the allowlist's reasoning).
    for (const entry of value.CONTACT_FORM_TO) {
      if (!isValidEmail(entry)) {
        ctx.addIssue({
          code: "custom",
          path: ["CONTACT_FORM_TO"],
          message: `CONTACT_FORM_TO entry is not a valid address: "${entry}".`,
        });
      }
    }

    // A mode that can transmit needs credentials. Missing ones would surface as a failed send
    // per message rather than as a deployment that did not start.
    if (
      EMAIL_DELIVERY_MODE !== "capture" &&
      (!value.MAILGUN_API_KEY || !value.MAILGUN_DOMAIN || !value.MAILGUN_API_BASE_URL)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["MAILGUN_API_KEY"],
        message: `EMAIL_DELIVERY_MODE=${EMAIL_DELIVERY_MODE} requires MAILGUN_API_KEY, MAILGUN_DOMAIN and MAILGUN_API_BASE_URL.`,
      });
    }

    /**
     * The check deliberately absent: production is NOT required to be live.
     *
     * AGENTS.md §7.2 pairs production with live delivery, and that is where this ends up. It
     * is not enforced yet because it would refuse to start the pilot — production runs public
     * event pages, has no Mailgun account, and enqueues no message of any kind, so capture
     * there transmits nothing because there is nothing to transmit. The day the first message
     * type ships (BR-REQ-080-01), production capturing email means participants never receive
     * a confirmation, and this check must be added with it.
     */
  })
  /**
   * Derive the staff authentication mode when nobody stated one.
   *
   * Done here rather than with a Zod default so the safe value depends on the environment:
   * a default of `dev-switcher` would enable the switcher in production the first time
   * someone forgot the variable, and a default of `disabled` would mean every developer and
   * the end-to-end suite must set it before they can sign in at all.
   */
  .transform((value) => {
    const neonSwitchedOff = e2eNeonSwitchOff(value);
    return {
      ...value,
      E2E_DISABLE_NEON: neonSwitchedOff,
      // Same guard as `E2E_DISABLE_NEON`, for the same reason: a stray copy of this flag must
      // never make production hand back a fixture image instead of the real poster.
      E2E_STUB_YOUTUBE_POSTER: e2eStubYoutubePoster(value),
      STAFF_AUTH_MODE:
        value.STAFF_AUTH_MODE ??
        (value.APP_ENV === "local" || value.APP_ENV === "test"
          ? ("dev-switcher" as const)
          : ("disabled" as const)),
      /**
       * `E2E_DISABLE_NEON` blanks both regardless of what `.env.local` set (its own comment,
       * above), so every reader of `env.NEON_API_KEY`/`env.NEON_PROJECT_ID` — there is no second
       * copy to keep in sync — sees the end-to-end run as an environment with no Neon key at all.
       * Never on production (`e2eNeonSwitchOff`).
       */
      NEON_API_KEY: neonSwitchedOff ? undefined : value.NEON_API_KEY,
      NEON_PROJECT_ID: neonSwitchedOff ? undefined : value.NEON_PROJECT_ID,
      /**
       * Derived, never set: `local` writes under `.media/` on a developer's disk and `fake`
       * keeps objects in memory for tests, so neither environment needs a bucket; `r2` when
       * the five variables are all present, and `unconfigured` when a deployed environment has
       * not got them yet — the gallery then refuses uploads with a sentence and `/admin/tasks`
       * says what to create. Deriving it from the variables is what makes "is the bucket wired"
       * a fact the task board can read rather than a mode somebody remembers to flip.
       */
      STORAGE_MODE:
        value.APP_ENV === "local"
          ? ("local" as const)
          : value.APP_ENV === "test"
            ? ("fake" as const)
            : value.R2_ENDPOINT &&
                value.R2_ACCESS_KEY_ID &&
                value.R2_SECRET_ACCESS_KEY &&
                value.R2_BUCKET &&
                value.R2_PUBLIC_BASE_URL
              ? ("r2" as const)
              : ("unconfigured" as const),
      /**
       * Derived like `STORAGE_MODE`: local and test never open a socket — the message is kept
       * in memory for the developer and the tests to read (§149); a deployment sends over SMTP
       * when the sender and its password exist, and is `off` otherwise, which the contact page
       * renders as "write to us at …" rather than a form that fails.
       *
       * The recipients are deliberately not part of this since §164: they live in
       * `platform_settings.contactRecipients`, which a startup-time derivation cannot see, and
       * `CONTACT_FORM_TO` is only their fallback. So this says whether the deployment can send
       * at all, and `contact/delivery.ts` says whether there is anybody to send to — a form
       * needs both, and either one missing shows the club's address instead.
       */
      CONTACT_FORM_MODE:
        value.APP_ENV === "local" || value.APP_ENV === "test"
          ? ("capture" as const)
          : value.CONTACT_SMTP_USER && value.CONTACT_SMTP_PASSWORD
            ? ("smtp" as const)
            : ("off" as const),
      /**
       * Where the weather forecast comes from (§402). Derived, never set: `stub` for the
       * end-to-end suite's server (`E2E_WEATHER_STUB`, whatever its APP_ENV — CI runs the suite
       * under `test`), a fixed forecast with no request; `off` in the unit and integration tests
       * (APP_ENV=test), which never open a socket — a test that wants a forecast hands one in;
       * `open-meteo` everywhere else, a local `yarn dev` included, since the API is public and
       * keyless. Production is always `open-meteo`: a stray flag there would print an invented
       * forecast to every visitor.
       */
      WEATHER_SOURCE:
        value.E2E_WEATHER_STUB && value.APP_ENV !== "production"
          ? ("stub" as const)
          : value.APP_ENV === "test"
            ? ("off" as const)
            : ("open-meteo" as const),
    };
  });

/**
 * Whether `E2E_DISABLE_NEON` takes effect — everywhere but production (§335, Neon limits).
 *
 * The flag exists for the end-to-end suite's own server, so it never calls the real Neon API.
 * On production it would switch off exactly what the owner asked to keep: the 80% quota warning
 * on `/api/health`, the limits card and the task-board row — the one early alarm before Neon
 * suspends the site at its cap (§327). So a production process ignores it and says so once, at
 * startup, in the log. Ignored rather than refused: a stray variable must not be able to stop
 * the site from booting either, and ignoring it leaves production exactly as it would be
 * without it.
 */
function e2eNeonSwitchOff(value: { E2E_DISABLE_NEON: boolean; APP_ENV: string }): boolean {
  if (!value.E2E_DISABLE_NEON) return false;
  if (value.APP_ENV === "production") {
    console.warn(
      "[env] E2E_DISABLE_NEON is set on production and is ignored: production always reads its Neon quota (the 80% warning on /api/health). Remove the variable from this environment.",
    );
    return false;
  }
  return true;
}

/**
 * Whether `E2E_STUB_YOUTUBE_POSTER` takes effect — everywhere but production, exactly like
 * `e2eNeonSwitchOff` above and for the same reason: a stray copy of the variable must never
 * make a real deployment hand back a fixture image instead of the real one.
 */
function e2eStubYoutubePoster(value: { E2E_STUB_YOUTUBE_POSTER: boolean; APP_ENV: string }): boolean {
  if (!value.E2E_STUB_YOUTUBE_POSTER) return false;
  if (value.APP_ENV === "production") {
    console.warn(
      "[env] E2E_STUB_YOUTUBE_POSTER is set on production and is ignored: production always fetches the real poster. Remove the variable from this environment.",
    );
    return false;
  }
  return true;
}

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
