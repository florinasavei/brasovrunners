<!-- PROJECT_BASELINE: BR-V6.50-2027-01-02 -->

# Brașov Runners Platform

**Baseline `BR-V6.50-2027-01-02`** · versioned with the whole set · [changelog](./CHANGELOG.md)

> **Write code once, run forever, always vibe.**

**Minimal costs** (the owner, 2026-09-29): the site costs as little as possible. An idle site consumes nothing — no database wake, no function call, no third-party call (Turnstile, the weather, translation, email) until a person does something, apart from one daily maintenance window. Free tiers only, since the club is an NGO; every change is judged by its cost per visit and by what it costs while nobody visits.
>
> Built by [Claude Code](https://claude.com/claude-code) — Anthropic's coding agent — with the club's owner steering: the
> application, its documents and the dispatcher that lands every release were written this way, in one weekend and the
> week after it.


A bilingual public website, mini CMS, and free event-registration platform for **Brașov Runners**, a small local running club in Brașov that organizes weekly meetups, larger community events, and local running races or contests.

The project is intentionally one maintainable Next.js modular monolith. It should be simple enough for a freelancer to build, operate, and hand over without introducing unnecessary infrastructure.

## Current status

| | |
| --- | --- |
| Baseline | The `PROJECT_BASELINE` marker on line 1 of every root document; `MANIFEST.txt` repeats it. `docs:check` rejects a mismatch or a stale copy anywhere else. |
| Repository | [`florinasavei/brasovrunners`](https://github.com/florinasavei/brasovrunners); to be transferred to a club-owned organization before handover |
| Code | M1 complete in code. Public event pages; a backoffice where an organizer creates, duplicates, configures, previews, publishes, archives and deletes a race, with every column an organizer owns and both languages going live together; staff sign-in through Auth.js and Zitadel; the full registration lifecycle — submission, email confirmation, the declaration hold, capacity, the waiting list, self-unregistration — proven against real PostgreSQL under concurrent load; versioned legal documents, with clearly marked sample text everywhere but production and no invented text there at all; ten transactional message types through the outbox; a registrations backoffice that can enter, rename and cancel a registration — and nothing else — each with an audit row, and a CSV export and labelled test registrations for exercising the queue. Registration is reachable from the public pages, and a public participant list exists and is switched off everywhere until the club's approved privacy notice describes it. See [`DECISIONS.md`](./DECISIONS.md) §26–§34. |
| Priority | Account creation and DevOps, not application code: DNS for the club's `.com` domain (bought 2026-09-16; a `.ro` follows in a year — [`DECISIONS.md`](./DECISIONS.md) §55), a Mailgun sending domain verified on it, a production Zitadel application, the first release PR, and the club's approved privacy notice and declaration text. The production site and its database are on Azure since 2026-12-24 ([`docs/AZURE.md`](./docs/AZURE.md)) |
| Now | Production is live on the club domain. **Both sites and both databases are on Azure**, in the EU, paid from the club's nonprofit grant: a small server and a PostgreSQL server for each environment, QA's database since 2026-12-17, its site since 2026-12-23, production's site and database since 2026-12-24. Neon, which held the data until then, only holds production's old copy, locked, until it is deleted by 2027-01-07; Vercel, the host until then, is on its free plan and is the spare. See [`docs/AZURE.md`](./docs/AZURE.md), [`docs/PLATFORM.md`](./docs/PLATFORM.md) and [`SETUP.md`](./SETUP.md) §51. `WEEKEND.md` records the narrower pilot this replaced. |
| History | [`CHANGELOG.md`](./CHANGELOG.md), one entry per baseline |
| Open questions | Owner decisions in [`BUSINESS.md`](./BUSINESS.md) §9; provisional baseline decisions in [`DECISIONS.md`](./DECISIONS.md) §6 |

## Versioning

Everything in this repository is versioned by one identifier, the **baseline**:

```text
BR-V<major>.<minor>-<YYYY-MM-DD>
```

- It appears as the `PROJECT_BASELINE` marker on line 1 of all six root documents, in
  `MANIFEST.txt`, and as the top heading of [`CHANGELOG.md`](./CHANGELOG.md). `docs:check`
  fails if any of these disagree or if a stale copy appears elsewhere.
- **Minor** bumps for any change to a rule, requirement, scope, structure, or process.
  **Major** bumps when the product itself changes generation, which is not before M1 ships.
  The date is the day the change set was made.
- Every bump is one pull request containing the whole change set, a `CHANGELOG.md` entry,
  and an appended `DECISIONS.md` section explaining why.
- On merge to `main`, tag the commit `baseline/<baseline>`.
- Every document shows its baseline in a visible line under its title, not only in the
  hidden marker, so a printed or emailed copy still says which version it is.
- **Filenames inside the repository stay stable.** `README.md` must be called `README.md` for
  GitHub to render it, and every link, `CODEOWNERS` line, and check keys on the current names.
  Renaming files per version would break all of them on every bump.
- **Filenames outside the repository are versioned.** `yarn release` builds
  `dist/brasovrunners-<baseline>/`, the archive `dist/brasovrunners-<baseline>.zip`, and
  `dist/share/<NAME>-<baseline>.md` standalone copies of every document for sending to people
  who do not use git. It refuses to run when `docs:check` fails. An archive or a shared copy
  without the baseline in its name is not a release.
- Application code, once it exists, is versioned separately by semantic version in
  `package.json` and tagged `v<semver>` on `main`. A code release names the documentation
  baseline it was built against in its changelog entry.

## Start here

**Terminology.** Older passages that say "V1" mean the scoped product as a whole, across
milestones M1 to M5. The launch is **M1**. Milestone assignment is always by the tables in
[`BUSINESS.md`](./BUSINESS.md) §8 and [`AGENTS.md`](./AGENTS.md) §2, never by the word "V1".

### Root documents

Six synchronized documents. All carry the same `PROJECT_BASELINE` marker on line 1, and a
lasting decision updates every affected one and bumps that marker in the same pull request.

| Document | Audience | Purpose |
| --- | --- | --- |
| [`README.md`](./README.md) | Everyone | Entry point, repository map, project summary, branch flow, environments, and commands |
| [`BUSINESS.md`](./BUSINESS.md) | Club organizers and non-technical stakeholders | Plain-language product behavior and the numbered `BR-BUS-*` business rules |
| [`SPECS.md`](./SPECS.md) | Product owner, QA, and developers | The `BR-REQ-*` requirements, priorities, acceptance criteria, and release scope |
| [`AGENTS.md`](./AGENTS.md) | Developers and AI coding/review agents | Architecture, data model, implementation rules, security, testing, and delivery constraints |
| [`SETUP.md`](./SETUP.md) | Repository owner and implementer | Step-by-step repository, provider, environment, and first-release setup |
| [`DECISIONS.md`](./DECISIONS.md) | Maintainers, freelancers, and AI agents | Decision history and rationale; context only, and never overrides the current authoritative documents |

### Supporting files

| Path | Purpose |
| --- | --- |
| [`CLAUDE.md`](./CLAUDE.md) | Entry point for AI coding agents: current mode, live commands, the rules that cannot be broken, the pilot fast lane |
| [`WEEKEND.md`](./WEEKEND.md) | The pilot scope: what one weekend builds, in order, and what it defers and why |
| [`LICENSE`](./LICENSE) | all rights reserved, copyright Brașov Runners; readable, not reusable without the club's written permission (§685); the club owns the platform per BR-BUS-101 |
| [`MANIFEST.txt`](./MANIFEST.txt) | One-page handoff summary of the baseline and the headline decisions |
| [`CHANGELOG.md`](./CHANGELOG.md) | One entry per baseline, newest first; top heading must equal the marker |
| [`scripts/db-migrate.mjs`](./scripts/db-migrate.mjs) | `yarn db:migrate:env <local\|qa\|production\|a copy's name>` — the only supported way to migrate a deployed database. Prints the target and the pending migrations before applying; production needs `--yes` (`AGENTS.md` §7.6) |
| [`scripts/db-error.mjs`](./scripts/db-error.mjs) | `describeError(error)` — a database error as a person can act on it: every level of its `.cause` chain with its code (drizzle's own message is only «Failed query: …»), then what to do for the causes met so far — Neon's quota suspension (`53000`), a wrong password, a host that does not resolve or answer. Printed by `db-migrate.mjs` and `wait-for-migration.mjs` (`DECISIONS.md` §868) |
| [`scripts/email-probe.ts`](./scripts/email-probe.ts) | `yarn email:probe [--fail] <address>` — sends one message through the real Mailgun adapter, to an address typed on the command line. Exercises the provider half of `AGENTS.md` §16 (key, region, sending domain, and the transient/permanent mapping) without going near the outbox |
| [`scripts/bind-domain.mjs`](./scripts/bind-domain.mjs) | `yarn domain:bind <qa\|production> <domain> [--alias-of <canonical>] [--apply]` — the scriptable half of `docs/RUNBOOKS.md` § Domain binding, through `vercel api`: adds the hostnames to that environment's own Vercel project, redirects `www` to the apex, sets `APP_BASE_URL` for a canonical domain or a permanent redirect for a second one, prints the DNS records to create and the consoles a machine must not touch. Dry run unless `--apply` |
| [`scripts/idle-cost.mjs`](./scripts/idle-cost.mjs) | `yarn idle:measure [--hours 24] [--neon-project <id>] [--vercel-project <name>]` — read-only: Neon's wakes from its operations log, classed inside or outside the 04:00 maintenance window, and the last hour of Vercel's requests by kind; the procedure and the before-and-after table are `docs/PLATFORM.md` § Idle cost |
| [`scripts/backstop-verdict.mjs`](./scripts/backstop-verdict.mjs) | The verdict of `.github/workflows/scheduled-jobs.yml` (`DECISIONS.md` §874): reads the deep health answer saved before the pokes and the clock, prints the database, the Neon budget and `::error::` / `::warning::` lines, exits 1 on a database that does not answer, a red budget, a stale or failing job or a stalled outbox — `registration-maintenance` stale between 03:05 and 04:00 in Brașov excepted. No dependency; `docs/RUNBOOKS.md` § A red backstop run |
| [`scripts/db-sizes.mjs`](./scripts/db-sizes.mjs) | `yarn db:sizes [--env local\|qa\|production]` — read-only (one `BEGIN READ ONLY` transaction): the database's size, the eight largest tables with their table/index split and rows, what each table that grows gained in thirty days, and the registrations by state and by the age of their event — the same queries as `/devs` → «Baza de date» (`src/modules/diagnostics/domain/db-sizes.ts`); the numbers the retention periods are chosen on, `docs/PLATFORM.md` § Keeping the database light, long term |
| [`scripts/smoke.mjs`](./scripts/smoke.mjs) | `yarn smoke <base-url>` — turns `/api/health?deep=1` into an exit code. Ends every deployment: a green build is not a working site |
| [`scripts/ship.mjs`](./scripts/ship.mjs) | `yarn ship <batch PR> <new baseline> <previous baseline> "<title>"` — one small release end to end: merges the batch PR into `qa` when green, opens and merges the `qa → main` PR, approves the gated migration run, and waits for production's `/api/health` to name the new baseline. Production's origin comes from `SHIP_PRODUCTION_URL` in the environment or `.env.local` (`docs/DISPATCHER.md`, `DECISIONS.md` §368) |
| [`scripts/handoff.mjs`](./scripts/handoff.mjs) | `yarn handoff` — where everything stands, for the session that takes over: production's and `qa`'s baselines, the open pull requests, every branch with work `qa` does not have (its release entry and migrations), the next free migration number, and local work not on GitHub. Read-only (`docs/DISPATCHER.md` § When a session stops, `DECISIONS.md` §688) |
| [`scripts/pr-merge-gate.mjs`](./scripts/pr-merge-gate.mjs) | Whether `yarn ship` may merge the release PR: the union of GitHub's required list (read with the pull-request token where possible) and the house's four checks, with their shards, and its merge state count; a Vercel status is named, never waited on (`DECISIONS.md` §703) |
| [`scripts/ship-checks.mjs`](./scripts/ship-checks.mjs) | How `yarn ship` reads a pull request's checks: nothing is judged while one is pending, and the same checks with none pending must be read twice, 10 s apart, before a PR is called green or red (`docs/DISPATCHER.md`, `DECISIONS.md` §426) |
| [`scripts/screens-only.mjs`](./scripts/screens-only.mjs) | Which road a change takes to production: `screens` when it only changes words, colours or layout, whose browser tests then run on `main` after it is published; `long` for anything else, a file it does not know included. `docs-check.yml` asks the copy of the branch a change goes into (`docs/RUNBOOKS.md` § Release from the phone, `DECISIONS.md` §1197) |
| [`scripts/land-batch.mjs`](./scripts/land-batch.mjs) | `yarn docs:land <manifest.json> [--apply]` — lands a batch's documentation from the chains' structured results: bumps the baseline, numbers the decisions, numbers each decision placeholder in the code by the commit that wrote it, appends DECISIONS.md and CHANGELOG.md, adds the SPECS.md criteria. A dry run without `--apply` (`docs/DISPATCHER.md`, `DECISIONS.md` §368) |
| [`scripts/land-entry.mjs`](./scripts/land-entry.mjs) | What `yarn docs:land` makes of one item's saved results — its DECISIONS title and body, its CHANGELOG bullet, its SPECS criteria — kept apart from `land-batch.mjs`, which writes files on import, so the rules are testable (`docs/DISPATCHER.md`, `DECISIONS.md` §426) |
| [`scripts/club-files.mjs`](./scripts/club-files.mjs) | `readClub()` and `readInfra()` — `club/club.json` and `club/infra.json` read with `fs` and `JSON.parse`, so a plain script needs no compiler — and the own-hostname patterns `docs:check` builds from `domainLabels`; what the scripts use instead of writing the club's names (`DECISIONS.md` §886) |
| [`scripts/land-tree.mjs`](./scripts/land-tree.mjs) | The release facts a branch carries in `.release/*.json` — what `yarn docs:land --tree` makes of them: an entry checked (by `yarn docs:check` too, so a bad one fails on its pull request), the next `BR-V2.NN`, the queue's Released row, and the hand work an unattended landing refuses (`.release/README.md`, `DECISIONS.md` §535) |
| [`scripts/merge-branches.mjs`](./scripts/merge-branches.mjs) | `yarn batch:merge <ref> […] [--no-probe] [--no-checks]` — merges refs into the branch checked out, resolving the journal, the catalogues and the tests by rule, re-linking sibling snapshots; stops (exit 2) on any other conflict, on a journal that moved a migration production or QA applied, or when `yarn migrations:check` or `yarn typecheck` fails on the merged tree (`docs/DISPATCHER.md`, `DECISIONS.md` §535) |
| [`scripts/merge-resolve.mjs`](./scripts/merge-resolve.mjs) | The rules `yarn batch:merge` resolves a conflict by — the journal rebuilt in file order, the catalogues merged by key, a test file as the union with one import per module — kept apart so they are testable (`DECISIONS.md` §535) |
| [`scripts/wait-for-migration.mjs`](./scripts/wait-for-migration.mjs) | First step of `yarn build`: on a Vercel production deployment, waits until the environment's database has applied the migration the build was compiled against, so new code never goes live against an old schema. Applies nothing (`AGENTS.md` §7.6, `DECISIONS.md` §62). `--ask <address>` asks a running site instead of the database: how `azure-site.yml` waits, with no password |
| [`scripts/azure-start.sh`](./scripts/azure-start.sh) | What Azure App Service runs to start the copy of the site: opens the packed site on the server's own disk and starts it, its page cache empty (`docs/AZURE.md` Part 3) |
| [`scripts/warm.mjs`](./scripts/warm.mjs) | Opens every page of the sitemap once on the address it is given, one at a time, so that nobody waits for a page to be made after a release: the last step of `azure-site.yml` for production. Never fails a release (`docs/AZURE.md` Part 3, `DECISIONS.md` §1147) |
| [`scripts/infra.mjs`](./scripts/infra.mjs) | `yarn infra <environment> [--apply]` — the club's Azure against what `infra/` writes: a dry run says what differs; `--apply` makes it so, and for a new copy of the site also its database, its first settings and GitHub's leave to send it releases (`infra/README.md`, `DECISIONS.md` §1130) |
| [`scripts/migration-check.mjs`](./scripts/migration-check.mjs) | `yarn migrations:check` — refuses a migration that both expands and contracts, and a contract migration without its `-- contract:` line; a leading `-- expand:` / `-- contract:` note overrides the classification; runs in `yarn check` (`AGENTS.md` §7.6, `DECISIONS.md` §426) |
| [`.github/workflows/e2e-dev-nightly.yml`](./.github/workflows/e2e-dev-nightly.yml) | Once a night on `qa`: the `next dev` walk of every backoffice and public route (`yarn test:e2e:dev`, §370) — minutes, so it is not on every pull request; a red run emails whoever last changed the schedule (`DECISIONS.md` §426) |
| [`.github/workflows/date-nightly.yml`](./.github/workflows/date-nightly.yml) | Once a night on `main`: `yarn test:clock` (the suite with the real clock at +1 month, +1 year, +10 years, one runner each) and the whole end-to-end suite in six shards — what only the date breaks; a red run emails the owner, and it is not a required check (`DECISIONS.md` §878) |
| [`scripts/brand-assets.mjs`](./scripts/brand-assets.mjs) | `yarn brand:assets` — rasterises the club's lockup from `public/brand/*.svg` into the two places that cannot take an SVG: the PDFs (flat, no alpha — an alpha channel reaches a PDF as a soft mask and prints as an outline) and the email header, plus the glyph on the emails' "I can no longer come" button (`DECISIONS.md` §558), in the colours of `club/club.json`'s palette, and the «PR Kit»'s logo files in `public/brand/kit/` (`scripts/brand-kit.mjs`); then writes `club/assets.lock.json`. Outputs are committed; run it after changing the source or the palette (`DECISIONS.md` §174, §885) |
| [`scripts/brand-assets-lock.mjs`](./scripts/brand-assets-lock.mjs) | What the committed rasters were built from: each SVG source's sha256 (LF-normalised) and the palette colours they are painted in — written by `yarn brand:assets` to `club/assets.lock.json`, recomputed by `tests/unit/theme/brand-assets-lock.test.ts`, which fails with «run yarn brand:assets» when they differ (`DECISIONS.md` §885); since the «PR Kit» also each kit file's sha256 |
| [`scripts/brand-kit.mjs`](./scripts/brand-kit.mjs) | The «PR Kit»'s logo files, for `yarn brand:assets`: the club's own drawings — the whole logo (`logo.lockup`) and the emblem (`logo.mark`) — each in the primary, white (also on the primary) and black, in the designer's frame at an explicit 200 mm, and a 4000-pixel PNG, named from the club's slug, into `public/brand/kit/` — the backoffice's «PR Kit» hands them out and draws its PDFs from the same paths; tested by `tests/unit/theme/brand-kit.test.ts` |
| [`scripts/test-clock.mjs`](./scripts/test-clock.mjs) | `yarn test:clock [dates…] [--workers N] [--concurrency] [-- files…]` — the unit and database suite with the real clock moved forward (`TEST_CLOCK_AT`, read by `tests/helpers/shifted-clock.mjs`), by default to +1 month, +1 year and +10 years; `--concurrency` runs `tests/concurrency/` instead; prints every test that fails there — a fixture date some code path compares with the real clock. Not in `yarn check` (minutes); run before a release batch and after writing a dated fixture (`docs/DEVELOPMENT.md` § Tests that the calendar breaks, `DECISIONS.md` §719) |
| [`scripts/test-categories.mjs`](./scripts/test-categories.mjs) | `yarn test:categories [--files <name>]`, `yarn test:fast [vitest args…]`, `yarn test:skip <names…> [vitest args…]` — the six test categories of `tests/categories.mjs` (each a Vitest project): the listing, and the suite run without some of them as one `--project` per category kept; «trust» is never left out (`docs/DEVELOPMENT.md` § Test categories, `DECISIONS.md` §867) |
| [`scripts/unused-exports.mjs`](./scripts/unused-exports.mjs) | `node scripts/unused-exports.mjs [--types] [--local]` — the dead-code sweep: exports under `src/` that nothing else in the repository names, as candidates to read; a grep walk with no dependency, not in `yarn check` (`docs/DEVELOPMENT.md`, `DECISIONS.md` §489) |
| [`scripts/docs-check.mjs`](./scripts/docs-check.mjs) | Enforces documentation synchronization; runs in `yarn check` and CI |
| [`scripts/secrets-check.mjs`](./scripts/secrets-check.mjs) | Refuses a commit carrying a provider credential — the repository is public; runs in `yarn check` and CI (`DECISIONS.md` §98) — and, where `.env.local` holds them, the club's legal name, CIF or seat (§565) |
| [`scripts/club-facts-values.mjs`](./scripts/club-facts-values.mjs) | The club's legal facts as this machine knows them (the environment, then `.env.local`), for `secrets:check` and the no-literal test that refuse them in any tracked file; prints no value (`DECISIONS.md` §132, §565) |
| [`scripts/release.mjs`](./scripts/release.mjs) | `yarn release`: versioned folder, archive, and standalone versioned copies under `dist/` |
| [`scripts/calendar-image-preview.mjs`](./scripts/calendar-image-preview.mjs) | `yarn calendar:preview` — «Salvează ca imagine» drawn without a server or a database, with the dialog's own fonts and drawing ([`page.ts`](./scripts/calendar-image-preview/page.ts)), every theme asked in its three layouts and four formats, and with `--week` the month's weeks («Perioada» → «Săptămâna») in every format, into `dist/calendar-preview/` |
| [`scripts/calendar-image-preview/june.json`](./scripts/calendar-image-preview/june.json), [`busy.json`](./scripts/calendar-image-preview/busy.json), [`sparse.json`](./scripts/calendar-image-preview/sparse.json), [`fortnight.json`](./scripts/calendar-image-preview/fortnight.json), [`empty.json`](./scripts/calendar-image-preview/empty.json) | The months `yarn calendar:preview` draws: June 2026 as the club's own poster had it, a busy six-week August in English, a November with two dates, a September with a series on two weekdays, a fortnightly series, a 69-character title with a 17-letter word and three dates on one day, and an empty October |
| [`scripts/db-reset-local.mjs`](./scripts/db-reset-local.mjs) | `yarn db:reset:local`: drops both schemas, migrates and seeds; refuses any non-local database |
| [`scripts/dev.mjs`](./scripts/dev.mjs) | `yarn dev`: starts on port 47821, or the next free one, and keeps `APP_BASE_URL` matching |
| [`scripts/sync-flags.mjs`](./scripts/sync-flags.mjs) | `yarn flags:sync`: copies the country flags from `flag-icons` into `public/flags/`. Runs on install and as the first half of `yarn build`; the output is generated and git-ignored |
| [`scripts/setup.mjs`](./scripts/setup.mjs) | `yarn setup`: points git at `.githooks` so `yarn check` runs before every commit, and adds the `git gone` alias |
| [`scripts/cloud-setup.sh`](./scripts/cloud-setup.sh) | Run by the `SessionStart` hook in `.claude/settings.json` in a Claude Code cloud session only (`CLAUDE_CODE_REMOTE=true`): installs the dependencies, starts a local PostgreSQL with the throwaway `brasov_runners` role and database, writes a local-values `.env.local` when there is none, migrates and seeds. Idempotent; `--force` runs it on any Linux machine (`docs/DEVELOPMENT.md` § Coding from the phone, `DECISIONS.md` §501) |
| [`.githooks/pre-commit`](./.githooks/pre-commit) | Runs `yarn check:static` and the tests of the staged files (`vitest related`), and blocks the commit on failure; CI runs the whole `yarn check` |
| [`.githooks/pre-push`](./.githooks/pre-push) | Refuses a push to `qa` or `main`; those branches move through pull requests only |
| [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) | How to run this locally: prerequisites, first run, every command, and what will catch you out |
| [`docs/VIBECODING.md`](./docs/VIBECODING.md) | The one page before asking an AI to change anything: the loop, where things live (one line a row), adding a field end to end, the rules that bite; kept under 16 000 characters by `docs:check` |
| [`docs/WHERE-THINGS-LIVE.md`](./docs/WHERE-THINGS-LIVE.md) | The whole map behind VIBECODING's «Where things live»: each thing a change touches, its files, its why and its decisions — read the one row before changing that thing |
| [`docs/OWNER-TODO.md`](./docs/OWNER-TODO.md) | What the club still owes — its own work rather than code (legal texts to approve, the race's event, accounts, settings); moved out of CLAUDE.md, which every AI session loads; `/admin/tasks` is the authority |
| [`docs/REDESIGN.md`](./docs/REDESIGN.md) | The redesign plan (2026): the twelve decisions only the club can make, what exists versus what is new, the visual system, the phases and their gates, the content the club provides, the open questions. Kept by the dispatcher; its rows and their statuses are drawn at `/admin/design` («Setări» → «Aspect» → «Sistemul de design») |
| [`docs/PRACTICES.md`](./docs/PRACTICES.md) | Practice guides and checklists: code priorities, delivery, mobile-first, SEO, AIO, accessibility, performance, editorial, launch. Guidance, not authority |
| [`docs/brand/README.md`](./docs/brand/README.md) | The club's logo, kit photograph and display typeface: what each file is, which of the two blues is authoritative, and why the kit font cannot set a Romanian word |
| [`docs/PLATFORM.md`](./docs/PLATFORM.md) | Every account the platform runs on: plan, what it holds, who can recover it, and **what its limits stop the club from doing**. Operational fact, not authority; no secret and no hostname |
| [`docs/AZURE.md`](./docs/AZURE.md) | The move to Azure under the nonprofit grant, planned on 2026-11-08 and made in December 2026: the two databases (Part 2) and the two sites (Part 3), each with the record of its move, what it taught and the way back; the email and the members' sign-in, which have not moved; the grant's balance and its renewal; the counting of the visits |
| [`docs/QUEUE.md`](./docs/QUEUE.md) | The work queue: what the owner asked for, what is being built, what waits on the owner, and what shipped in which baseline — updated with every batch. A list, not authority: the decisions are in `DECISIONS.md` The release plan — what V2.13, V2.14, V2.15 and V2.16 carry — is at its top; the backoffice shows the same page on the Tasks screen, under its Application tab. |
| [`docs/DISPATCHER.md`](./docs/DISPATCHER.md) | How one orchestrating session runs the queue through subagents: the prompt to start it, the loop, which Claude model each kind of task gets, the usage bands, the machine's limits, and a card per kind of work. Its workflows are `.claude/workflows/br-chain.js` and `br-fix-round.js` (`DECISIONS.md` §368) |
| [`docs/RUNBOOKS.md`](./docs/RUNBOOKS.md) | Three runbooks: [repository bootstrap](./docs/RUNBOOKS.md#repository-bootstrap) for the first push, [domain binding](./docs/RUNBOOKS.md#domain-binding) at the end of M1, [legal document version](./docs/RUNBOOKS.md#legal-document-version) whenever approved wording changes, [race results: registering the finishers](./docs/RUNBOOKS.md#race-results-registering-the-finishers) for race day and after |
| [`docs/FINISH-PHOTOS.md`](./docs/FINISH-PHOTOS.md) | Race-day finish-line photos (2026-10-26): the DJI Action 4 watches, ContaCam detects motion, digiCamControl fires the Nikon D3500 and saves stills to the laptop — the hardware, the decisions and the steps still to test. Equipment, not platform code |
| [`docs/history/ORIGINAL_PLAN_2026-08.md`](./docs/history/ORIGINAL_PLAN_2026-08.md) | Original planning input, retained for traceability. **Not authoritative.** It predates Material UI, staff-only auth, passwordless participants, waiting lists, the `qa`/`main` flow, and every hosting decision since. |
| [`.github/workflows/docs-check.yml`](./.github/workflows/docs-check.yml) | Runs `yarn check`, the build and the browser tests on every pull request and on `qa`/`main`, one tree once (§504); on a change of screens alone the browser tests run on `main`, after it is published (§1197); read-only permissions |
| [`.github/workflows/release.yml`](./.github/workflows/release.yml) | A release from GitHub alone: the label `ship` on a pull request into `qa`, or a run by hand with its number (and `dry_run` to rehearse), merges `qa` in by rule, lands the branch's `.release/` entries, pushes the landing and runs `yarn ship` with the `SHIP_TOKEN` secret; every step's outcome on the run's summary page. Setup in `SETUP.md` § 41, use in `docs/RUNBOOKS.md` § Release from the phone (`DECISIONS.md` §535) |
| [`.github/workflows/migrate.yml`](./.github/workflows/migrate.yml) | Applies committed migrations to a deployed database: automatically to QA when one lands on `qa`, and to production only as a reviewed manual run. GitHub Environments hold the per-environment `DATABASE_URL` |
| [`.github/workflows/azure-site.yml`](./.github/workflows/azure-site.yml) | The copy of the site on Azure App Service: on a push to `qa` or `main`, builds the same commit on Linux as a server of its own, waits for the release's migration, sends it and waits until it answers. The half of the watch link that speaks to Garmin comes from a private repository, once it is named (`SETUP.md` § 56). Off until the repository variable `AZURE_SITES` names the branch; no password, GitHub's own statement signs it in (`docs/AZURE.md` Part 3, `SETUP.md` § 51) |
| [`.github/workflows/scheduled-jobs.yml`](./.github/workflows/scheduled-jobs.yml) | Four times a day: reads each environment's deep health, calls its email-outbox and registration-maintenance endpoints with that environment's `JOB_SECRET`, and turns red on a stale job or stalled outbox (`scripts/backstop-verdict.mjs`). The backstop for the external pinger, which runs them: serverless functions have no persistent process for an interval (`AGENTS.md` §16.2) |
| [`.github/CODEOWNERS`](./.github/CODEOWNERS) | Review ownership of the root documents |
| [`.github/pull_request_template.md`](./.github/pull_request_template.md) | Per-pull-request checks, including the documentation sync checklist |
| [`package.json`](./package.json) | Scripts and exact-pinned dependencies; `yarn check` is the aggregate gate |
| [`drizzle.config.ts`](./drizzle.config.ts) | Drizzle Kit config: schema path, migration output, `DATABASE_URL` |
| [`playwright.config.ts`](./playwright.config.ts) | Playwright config: mobile (320px) and desktop projects; `yarn test:e2e` |
| [`vitest.config.mts`](./vitest.config.mts) | Vitest config; `.mts` because Vite loads a `.ts` config as CommonJS. Excludes the concurrency suite, so `yarn test` needs no database |
| [`vitest.concurrency.config.mts`](./vitest.concurrency.config.mts) | The suite that needs two real PostgreSQL connections; `yarn test:concurrency` |
| [`vitest.fork.config.mts`](./vitest.fork.config.mts) | The fork check: `@club` pointed at a made-up club (`tests/fixtures/fork-club/`) and `tests/fork/` asserting none of this club's words comes out; `yarn test:fork`, a step of CI's `checks` job (`DECISIONS.md` §882) |
| [`club/`](./club/) | Which club this platform is: `club/club.json` — the name, slug, short mark, wordmark, place, time zone, coordinates, hashtags, palette and logo files — read at build time through `src/club/config.ts` by `brand.ts`, `place.ts`, `dates.ts`, `sun.ts` and `env.ts` alone; `club/decor.json`, the mountains drawing, read through `src/club/decor.ts` by the drawing's readers alone; `club/assets.lock.json`, what the committed rasters were built from (`yarn brand:assets`); `club/guard-words.json`, the words the literal check refuses, read by that check alone; `club/legal.json`, the club's own choices in its legal texts — the data protection officer, the mailbox, the photo channels, the prize money — written into the platform's templates where their `<PLACEHOLDER>` stands, read by `legal-documents/templates/club-facts.ts` alone; `club/infra.json`, the names the tooling holds (the hostname labels, the Vercel projects, the release commit's author), read by the scripts and the release workflow alone and never by `src/`; `club/messages/<locale>.json`, the club's own sentences — its home page, its places, its history — laid over the platform's neutral catalogues by `src/i18n/catalogue.ts` alone; [`club/README.md`](./club/README.md) (`DECISIONS.md` §882, §884–§886, §887) |
| [`infra/`](./infra/) | The club's Azure, written in Bicep: an environment's server, site, database, GitHub's way in, alerts and visit counter, and one small file for each environment. [`infra/README.md`](./infra/README.md) says how to change it, how to make a whole new copy of the site and what is left out (`DECISIONS.md` §1130) |
| [`next.config.ts`](./next.config.ts) | Next.js configuration, wrapped by the next-intl plugin; nothing host-specific |
| [`vercel.json`](./vercel.json) | Vercel settings both projects read: feature branches create **no** deployment, so the Hobby plan's hundred a day is spent on `qa` and `main` only (`DECISIONS.md` §313) — both projects cancelled those builds anyway, but a cancelled build still counted |
| [`tsconfig.json`](./tsconfig.json) | TypeScript, strict, as generated by create-next-app |
| [`eslint.config.mjs`](./eslint.config.mjs) | ESLint flat config from `eslint-config-next`; `yarn lint` |
| [`.nvmrc`](./.nvmrc) | Node version — the major, `26`; CI reads it via `node-version-file` (§125). `engines.node` states the supported major, `26.x` |
| [`.yarnrc.yml`](./.yarnrc.yml) | Yarn 4 settings: node-modules linker, exact version pins, supply-chain gates |
| [`docker-compose.yml`](./docker-compose.yml) | Local PostgreSQL for development (`SETUP.md` §9); tests do not use it |
| [`.env.example`](./.env.example) | Environment variable names and safe local examples, never real values (`AGENTS.md` §8) |
| [`yarn.lock`](./yarn.lock) | Lockfile, so `yarn install --immutable` works from a clean clone; currently no dependencies |
| [`.gitignore`](./.gitignore), [`.editorconfig`](./.editorconfig), [`.gitattributes`](./.gitattributes) | Repository hygiene: ignored paths, editor defaults, line endings |

**This index is complete by rule.** Every file under the repository root, `docs/`,
`scripts/`, `.github/`, and `.githooks/` must be linked from this README. `docs:check` fails
when one is not, so a file added without a row here cannot merge. Application source under
`src/` is described by the structure section below rather than linked file by file.

## If you are an AI agent

Start with [`CLAUDE.md`](./CLAUDE.md), then [`WEEKEND.md`](./WEEKEND.md) while the pilot is
the current mode. Then read this section fully before making any change.

**Order of authority.** When two sources disagree, the higher one wins:

1. the project owner's latest explicit instruction;
2. [`BUSINESS.md`](./BUSINESS.md) for business behavior;
3. [`SPECS.md`](./SPECS.md) for accepted scope and acceptance criteria;
4. [`AGENTS.md`](./AGENTS.md) for implementation;
5. [`SETUP.md`](./SETUP.md) for setup procedure;
6. [`DECISIONS.md`](./DECISIONS.md) and [`docs/history/`](./docs/history/) for rationale only, never as a source of requirements;
7. implementation decisions recorded in [`DECISIONS.md`](./DECISIONS.md);
8. existing tests and repository conventions.

**Read order for a first task.** This README, then [`AGENTS.md`](./AGENTS.md) §0 to §4, then the `BR-REQ-*` requirements your task implements in [`SPECS.md`](./SPECS.md), then the `BR-BUS-*` rules those cite in [`BUSINESS.md`](./BUSINESS.md). Read [`SETUP.md`](./SETUP.md) only for the step you are performing.

**Before writing code, state which requirement IDs you are implementing.** Work that
implements no `BR-REQ-*` either needs a new requirement first or is out of scope. If a task
description conflicts with a requirement, stop and say so rather than choosing.

**Hard rules that are easy to violate:**

- Never invent legal wording, declaration text, privacy text, package exports, provider APIs, GitHub permission names, vendor limits, or traffic and conversion numbers. Record uncertainty instead. See [`AGENTS.md`](./AGENTS.md) §1.2.
- Never add a hostname literal to `src/`. Every absolute URL derives from `APP_BASE_URL`. `docs:check` fails on a violation.
- Never write a rule into exactly one document. Use the change-type matrix in [`AGENTS.md`](./AGENTS.md) §1.4 and edit the whole row in one pull request.
- Never claim a command, table, or field exists until it is in `package.json`, a migration, or the code.
- Never mark a declaration accepted on a participant's behalf, and never bypass email confirmation.
- Never introduce a second frontend, a separate API service, a broker, or an external CMS without a decision recorded in [`DECISIONS.md`](./DECISIONS.md). See [`AGENTS.md`](./AGENTS.md) §3.4.
- Read [`AGENTS.md`](./AGENTS.md) §1.3 and §1.5 before generating code; they list the rejected patterns and the priority order that decides conflicts.
- Do not write a hostname, crawler user-agent name, provider limit, or vendor behavior from memory. Verify it against current official documentation first, and record when you checked.

**Guides worth opening before building a public page:** [`docs/PRACTICES.md` § Mobile-first](./docs/PRACTICES.md#mobile-first),
[`docs/PRACTICES.md` § SEO](./docs/PRACTICES.md#seo),
[`docs/PRACTICES.md` § AIO](./docs/PRACTICES.md#aio),
[`docs/PRACTICES.md` § Accessibility](./docs/PRACTICES.md#accessibility), and
[`docs/PRACTICES.md` § Performance](./docs/PRACTICES.md#performance). They are guidance rather
than authority, and each names the requirement IDs it serves.

**Repository-connected AI integrations are read-only.** That boundary is about credentials,
not about who writes code: see [`AGENTS.md`](./AGENTS.md) §22 and [`DECISIONS.md` §6.11](./DECISIONS.md). A local agent working on a
short-lived branch under a human developer's credentials, whose output goes through normal
pull-request review, is expected and unrestricted by that section.

**Definition of done for any change:** `yarn check` passes, including `docs:check`; tests
cover the acceptance criteria of every requirement you listed; the documentation rows in the
change-type matrix are complete; and the pull-request template checklist is filled in.

## Where a rule lives

| Looking for | Go to |
| --- | --- |
| What the product does, in plain language | [`BUSINESS.md`](./BUSINESS.md) §4 |
| Which milestone something belongs to | [`SPECS.md`](./SPECS.md) §3 and §6; [`BUSINESS.md`](./BUSINESS.md) §8 |
| Acceptance criteria for a behavior | [`SPECS.md`](./SPECS.md) §4, indexed by rule in §5 |
| Registration states and allowed transitions | [`AGENTS.md`](./AGENTS.md) §10.5 |
| Capacity, holds, and queue priority | [`AGENTS.md`](./AGENTS.md) §10.6 and §10.7 |
| Email canonicalization rules | [`AGENTS.md`](./AGENTS.md) §10.4 |
| Database tables and fields | [`AGENTS.md`](./AGENTS.md) §12 |
| Routes and locale slugs | [`AGENTS.md`](./AGENTS.md) §9.2 |
| Message types and the outbox | [`AGENTS.md`](./AGENTS.md) §16 |
| Roles and what each may do | [`BUSINESS.md`](./BUSINESS.md) §3 and BR-BUS-060; [`AGENTS.md`](./AGENTS.md) §10.2 |
| Timing constants | [`AGENTS.md`](./AGENTS.md) §8 and [`SETUP.md`](./SETUP.md) §10 |
| Environment configuration and secrets | [`SETUP.md`](./SETUP.md) §3 and §10 |
| Hostnames and deployment applications | [`SETUP.md`](./SETUP.md) §26, the only hostname table |
| Pull-request sequence, by milestone | [`SETUP.md`](./SETUP.md) §29 |
| Why a decision was made | [`DECISIONS.md`](./DECISIONS.md); baseline `BR-V1.4` decisions are in §6 |
| What wins when two engineering goals conflict | [`AGENTS.md`](./AGENTS.md) §1.5 and [`docs/PRACTICES.md` § Code priorities](./docs/PRACTICES.md#code-priorities) |
| How to sequence the build, and the non-technical risks | [`docs/PRACTICES.md` § Delivery](./docs/PRACTICES.md#delivery) |
| Mobile-first rules and the journeys that must be excellent on a phone | [`AGENTS.md`](./AGENTS.md) §18.5 and [`docs/PRACTICES.md` § Mobile-first](./docs/PRACTICES.md#mobile-first) |
| How to do SEO, structured data, or sitemaps well | [`docs/PRACTICES.md` § SEO](./docs/PRACTICES.md#seo) |
| How to be found and quoted correctly by AI assistants | [`docs/PRACTICES.md` § AIO](./docs/PRACTICES.md#aio) |
| Accessibility expectations and the WCAG 2.2 specifics | [`docs/PRACTICES.md` § Accessibility](./docs/PRACTICES.md#accessibility) |
| Performance targets and MUI cost control | [`docs/PRACTICES.md` § Performance](./docs/PRACTICES.md#performance) |
| How to write an event page or article | [`docs/PRACTICES.md` § Editorial](./docs/PRACTICES.md#editorial) |
| What must be true before the first production release | [`docs/PRACTICES.md` § Launch checklist](./docs/PRACTICES.md#launch-checklist) |

## Product summary

The platform lets people:

- discover Brașov Runners meetups, community runs, events, and races;
- read useful event information in Romanian or English;
- see the exact number of currently available places for capped events, and enter from the event page or the featured event on the landing page;
- ask to be left off the public participant list, on any event, whether or not that event publishes one;
- register without creating an account or password;
- confirm control of their email address;
- sign the approved event declaration before becoming confirmed;
- join a waiting list when an event is full;
- claim a place from a time-limited waiting-list offer;
- unregister through a secure link received by email;
- optionally publish a small runner profile containing selected social links such as Strava;
- read club articles and view public galleries.

The club can:

- manage events, capacity, registrations, waiting lists, declarations, and transactional email from one backoffice, saving an event's settings and both languages together in one save;
- enter a registration for somebody who asks in person, on the phone, or after a run — it takes its place in the same queue as one made online, and the participant still confirms and signs for themselves;
- publish the names of the people coming to a particular event, once the approved privacy notice says so, with any participant able to keep their own name off it;
- resend the email appropriate to a participant's current registration state;
- cancel, safely restart, waitlist, or promote registrations with an audit trail; a restart re-enters the flow at the correct step for the participant's verification state and never lands directly on Confirmed;
- let approved contributors write and publish content through a small built-in CMS;
- export participant data without exposing it publicly.

## Authentication model

Authentication is deliberately limited to staff:

- `AUTHOR`, `EDITOR`, and `ADMIN` users sign in to the CMS/backoffice through Auth.js and the Zitadel OAuth provider, against the `staff_users` allowlist — an unknown Zitadel account is refused before a session issues ([`DECISIONS.md`](./DECISIONS.md) §26). Local and test use the development switcher instead; qa and production refuse every staff request until an operator turns `STAFF_AUTH_MODE=provider` on for that environment, which needs a Zitadel tenant to exist first;
- an administrator maintains that list: add a colleague by email and role, change a role, revoke access. Nobody outside it can sign in;
- ordinary participants do **not** create an application account;
- participant identity is based on a verified email address;
- participant actions use short-lived, purpose-limited email links;
- public profile editing also uses a secure emailed management link.

This avoids password, account-recovery, and user-management friction for runners while keeping staff access protected.

## Registration lifecycle

```text
Submit name + email + privacy acknowledgment
        |
        v
PENDING_EMAIL_CONFIRMATION ----------------+
        |                                  |
        | confirm email                    | link unused for 48h
        v                                  v
  +-----+--------------------------+    EXPIRED
  |                                |
  | place available                | event full
  v                                v
PENDING_DECLARATION             WAITLISTED
  |         |                      |     |
  |         | hold lapses          |     | event starts
  |         v                      |     v
  |      EXPIRED                   |  EXPIRED
  |                                |
  | sign declaration               | place released
  v                                v
CONFIRMED                     WAITLIST_OFFERED
  |                                |     |
  | unregister                     |     | deadline passes
  v                                |     v
CANCELLED                          |  EXPIRED
                                   | sign before deadline
                                   v
                                CONFIRMED

CANCELLED or EXPIRED -> restart while registration is open:
  participant email already verified -> PENDING_DECLARATION or WAITLISTED
  participant email not verified     -> PENDING_EMAIL_CONFIRMATION
```

A registration expires when the confirmation link is unused for 48 hours, when the
declaration hold lapses, when a waiting-list offer deadline passes, or when the
event starts while the participant is still on the waiting list. A restart always
passes through the same capacity transaction and queue allocator as a first-time
registration, so it can never leapfrog an existing waiting list.

A place is counted as occupied by a confirmed registration or by an unexpired temporary hold while the participant completes the declaration or accepts a waiting-list offer.

An existing waiting list has priority over later registrations. The public number means **places immediately available to a new registrant after active holds and waiting-list priority are respected**. A capacity-changing transaction promotes eligible waiting participants before giving a direct place to someone who arrived later.

## Duplicate prevention

The system keeps one participant identity per canonical email and one registration per participant per event.

Email comparison is case-insensitive and trims surrounding whitespace. For consumer Gmail addresses (`gmail.com` and `googlemail.com`, which are the same inbox), dots in the local part and a `+tag` suffix are ignored for duplicate detection, and both domains collapse to one canonical identity. Those Gmail-specific rules are not applied to custom domains or other providers.

This prevents common aliases of the same inbox from creating duplicate registrations. It does not claim to prove that two completely different email addresses belong to the same human.

Because the verified email is the participant identity, the backoffice does not silently edit it or merge participant records. An Administrator may move one registration to another address with «Schimbă adresa» (`AGENTS.md` §15.11 verb 8): one registration per press, audited, both addresses told, and no participant row rewritten. Participant merges stay deferred.

## Public runner profiles

A verified participant may opt into a public profile containing:

- public display name;
- short biography;
- optional Strava, Instagram, Facebook, TikTok, YouTube, or personal website links.

V1 profiles:

- never display the participant's email address;
- never display private registration history;
- are not a Strava API integration and do not import activity data;
- are hidden until the participant explicitly publishes them;
- may be moderated or unpublished by an administrator;
- are public by direct URL but excluded from the public sitemap and served with `noindex, nofollow` in V1.

A club member with an account has a page of their own first (`DECISIONS.md` §1176): the past races they choose, each with its result, its
links and one picture, and by a tick of theirs their last workouts, for nobody but them, for the club's members, or for anyone with
the link.

## Scope and milestones

The launchable product is **M1**. Later milestones are scheduled in the owner's order and
built in that order. Full lists: [`BUSINESS.md`](./BUSINESS.md) §8, [`AGENTS.md`](./AGENTS.md) §2.

| Milestone | Delivers |
| --- | --- |
| **M1 — Launch** | Mobile-first public event pages with exact free-place counts; the complete registration journey: confirmation, declaration, holds, waiting list, timed offers, unregistration; staff login and a minimal backoffice; live transactional email; versioned legal documents; production on the custom domain |
| **M2 — Race features** | Multi-distance races, one bib per race across distances, results import and publishing with consent, backoffice completeness (resend, export, staff-created registrations). Per-event bib numbers and the printed sheet are M1 since 2026-09-17 |
| **M3 — Announcements** | Timestamped event updates with editorial approval; notices to registered participants |
| **M4 — Runner profiles** | Opt-in public profiles with social links, moderation |
| **M5 — Mini CMS** | Articles, static pages, galleries and media, Author role in full |

Not planned without an owner decision: payments, minors, medical or identity data, age and
gender categories, paper declarations, check-in and timing integration, recurring-event
automation, Strava/Garmin sync beyond a member's own link, gamification, newsletters, page builders, a separate backend.

## Technical baseline

### What this is built with, and why

Plain-language version first. Exact pinned versions live in `package.json`, which is the only
place that cannot go stale.

**One application, not several.** Everything — the public website, the registration flow, and
the staff backoffice — is a single Next.js application talking to a single PostgreSQL database.
There is no separate API service, no message broker, no second frontend. A club of this size
should be able to hand the whole thing to one developer, and every extra moving part is
something the next person has to learn, host, and pay for.

**Next.js 16, App Router.** Pages render on the server, so the date, meeting point and start
time of a run are in the HTML that arrives — readable by a search engine, an AI assistant, or a
phone on a bad connection, without waiting for JavaScript. That is a requirement here
(BR-REQ-070-03), not a preference.

**TypeScript in strict mode**, currently 5.9. Not 7: `eslint-config-next` pulls in
`typescript-eslint`, which refuses TypeScript 7 outright, and a working linter is worth more
than a version number.

**Material UI 9 with Emotion.** A component library that already handles accessibility,
keyboard behaviour and responsive layout, so the effort goes into the club's content rather
than into rebuilding a date field. The site is themed to look like Brașov Runners, not like a
default admin dashboard. No paid MUI X component is needed.

**next-intl 4** for Romanian and English. Every URL carries its locale — `/ro/evenimente` and
`/en/events` are the same page with different addresses. Crucially, there is **no fallback
between languages**: an event that has not been translated into English returns 404 in English
rather than showing Romanian text under an English URL. Half-translated pages are the ones
people screenshot.

**PostgreSQL with Drizzle ORM.** A real relational database because the hard part of this
product is correctness under concurrency — two people claiming the last place at the same
instant — and that is what database transactions are for. Drizzle keeps the SQL visible instead
of hiding it behind magic. Hosted on **Azure Database for PostgreSQL** since December 2026, a server
each for QA and production, in the EU; a local Docker container for development.

**Azure App Service** hosts it since December 2026, one server per environment, in the EU; **Vercel**, its
host until then, stays as the spare, on its free plan. The application stays portable by
rule: it must build and run as an ordinary Node server on any host, and no Vercel-only API is
allowed anywhere in the code. Moving hosts should be a configuration change, not a rewrite.

**Testing on three levels.** Pure rules are unit-tested. Database rules run against **PGlite** —
real PostgreSQL compiled to WebAssembly, in-process — so the whole suite runs with no database,
no Docker and no setup. Journeys run in a real browser through **Playwright**, at a 320-pixel
phone viewport as well as a desktop one, because the phone is the design target.

**Still to come**, each documented and deliberately not built yet: a small Tiptap-based CMS for
organizers (articles, static pages, galleries) and image storage. Staff login and transactional
email now exist — see [`DECISIONS.md`](./DECISIONS.md) §26 and the current-status table above.

### The table

| Area | Choice | Notes |
| --- | --- | --- |
| Runtime | Node.js 26 | The major in `.nvmrc`, which CI reads; `engines.node` says the same, `26.x` (§125) |
| Package manager | Yarn 4 via Corepack | Exact version pins by default, no floating ranges |
| Application | Next.js 16 App Router | One modular monolith; Server Components by default |
| Language | TypeScript 6.0, strict | |
| UI | Material UI 9 + Emotion | Official App Router integration; custom club theme |
| Rich-text editor | Tiptap open-source core | JSON is the canonical editorial body — not built yet |
| Internationalization | next-intl 4 | `ro` default and `en`; localized paths; no cross-locale fallback |
| Database | PostgreSQL + Drizzle ORM | Azure Database for PostgreSQL, a separate server in QA and production; Docker locally |
| Validation | Zod | At every boundary, including environment variables |
| Hosting | Azure App Service, Warsaw; Vercel is the spare | One server per environment; portable by rule |
| Domain / DNS | The club's registrar; a `.com` first, a `.ro` added later | Exactly one canonical host, every other domain redirects to it, switched by `yarn domain:bind`; see [`SETUP.md`](./SETUP.md) §26 |
| Staff authentication | Auth.js with the Zitadel OAuth provider, `staff_users` as the allowlist | Live in QA; production needs its own Zitadel application ([`docs/RUNBOOKS.md`](./docs/RUNBOOKS.md) § Staff sign-in) |
| Participant access | Verified email action links | No participant account or password, ever |
| Email | Transactional outbox behind an adapter | Documented as Mailgun; needs the domain first — deferred |
| Storage | Object storage behind an adapter | Documented as Cloudflare R2 — deferred |
| Source control | GitHub, `qa` and `main` | Pull requests into `qa`; releases are `qa → main` |
| Testing | Vitest, PGlite, Playwright | Unit, database, and browser at mobile and desktop |

Material UI keeps frontend conventions close to Flyward while the public design remains specific
to Brașov Runners rather than looking like a generic administration dashboard.

No paid MUI X or Tiptap cloud feature is required for V1.

## Branch and deployment flow

There are two long-lived branches:

```text
feat/*, fix/*, chore/*
            |
            v
           qa  ------------------> QA host
            |
            | reviewed release PR
            v
          main ------------------> production host
```

Rules:

- `qa` is the default branch and current integrated release candidate;
- normal branches start from `qa` and open pull requests into `qa`;
- a branch is named for what it carries — every change in it, never a generated name such as
  `claude/quirky-ramanujan-…` (`SETUP.md` § Contributing, `DECISIONS.md` §988);
- feat/fix pull requests use squash merge;
- production promotion is a reviewed `qa -> main` pull request;
- the release pull request uses a merge commit so branch ancestry remains clear;
- direct pushes to `qa` and `main` are blocked;
- `qa` and `main` must pass required CI checks;
- there is no `develop` branch;
- emergency fixes start from `main`, deploy through a reviewed hotfix PR, and are immediately merged back into `qa`.


### Hosting rule

Azure App Service is the application's host since December 2026, one server per environment; Vercel, the V1 host, is the spare, one project per environment. Keep the application portable: it must build with `yarn build`, start with `yarn start`, use the runtime `PORT`, and use no Vercel-only runtime API. Neither host runs `yarn start` — Azure starts Next's own packed server, Vercel builds serverless functions — so CI must exercise that contract, or a portability regression stays invisible until a host change (BR-REQ-101-01).

Each branch has its app on Azure and its project on Vercel, from the same repository:

```text
              on Azure, which answers        on Vercel, the spare
qa branch     app-brasovrunners-qa           brasov-runners-qa          <- QA host
main branch   app-brasovrunners-production   brasov-runners-production  <- production host
```

Hostnames are deliberately not written into this document. Both applications run on
their provider-assigned default hostnames until the custom domain is bound at the end
of V1. [`SETUP.md`](./SETUP.md) §26 holds the only hostname table, and
[`docs/RUNBOOKS.md` § Domain binding](./docs/RUNBOOKS.md#domain-binding) is the binding procedure.

`APP_BASE_URL` is the single source of every absolute URL the application produces:
email action links, canonical tags, `hreflang` alternates, `sitemap.xml`, `robots.txt`,
Open Graph URLs, authentication callbacks, and the Mailgun webhook URL. No hostname
literal may appear in `src/`.

The domain and normal DNS stay with whichever registrar holds the club's domains. The club may hold more than one; exactly one is canonical at a time, the others redirect to it, and the application does not care which ([`DECISIONS.md`](./DECISIONS.md) §55). Cloudflare remains the documented object-storage provider through R2; using R2 does not by itself require moving the main site's DNS to Cloudflare.

Time-driven work such as email-outbox retries and waitlist/hold expiry must be idempotent and restart-safe. No capacity or queue decision may depend on the maintenance job having run: every read and every capacity-changing transaction evaluates hold expiry against the current time. The scheduler is a delivery and liveness mechanism only, it invokes protected internal job endpoints, and it is infrastructure rather than domain logic.

## Environments

| Environment | Purpose | Data and providers |
| --- | --- | --- |
| Local | Daily development | Local PostgreSQL, the development staff switcher, captured email, local/fake storage |
| Test | CI and automated integration tests | Disposable PostgreSQL and fake/capture adapters |
| QA | Integrated testing and club acceptance | Dedicated database and R2, allowlisted or captured email, staff sign-in through its own Zitadel application; synthetic data only |
| Production | Live website | Dedicated production resources and authorized real data |

`APP_ENV` distinguishes these environments. `NODE_ENV` is not used as the environment identity.

QA never uses raw production participant data, never sends arbitrary live email, and is always `noindex`.

## Mini CMS

The CMS is part of the same application and supports only real club needs:

- articles and announcements;
- event titles, descriptions, locations, images, SEO fields, and translations;
- selected static content such as About and homepage introduction;
- gallery titles, descriptions, captions, and alternative text;
- Romanian and English content;
- draft, review, publish, unpublish, and archive actions;
- protected preview;
- a small media library;
- optimistic concurrency so one editor cannot silently overwrite another.

**What is built today** is the whole of an event: create it, duplicate last year's, set every
column it carries — type and surface, event status, both times, the end time and the time zone,
the map link and the route link, distance, climb, difficulty, the featured flag, and the whole registration block
including the capacity, the window and the approved declaration a participant signs — write both
languages, preview it, publish it, archive it when it is over, delete one made by mistake. Draft →
In review → Published → Archived belongs to the *event*: both languages go live together, and
publishing is refused while either is incomplete ([`DECISIONS.md`](./DECISIONS.md) §28). Deleting
is the Administrator's alone and is refused for an event anybody has registered for. Every save
carries the version it was loaded with. It was built during M1 rather than M5, deliberately and on
the record (§25, §28); the requirements keep their M5 release field and carry a status line.
Articles, static pages, galleries and the media library are not built.

Tiptap JSON is stored as the canonical editable body. Public rendering uses an allowlisted Tiptap schema; arbitrary HTML, scripts, remote embeds, collaboration cloud, comments, and paid editor extensions are excluded from V1.

Legal documents (privacy notice, terms, and the event declaration) are versioned, Admin-controlled content stored outside the ordinary Author/Editor workflow. Their wording requires human approval. AI must not invent them. V1 has no editor screen for them; new versions arrive through [the legal document runbook](./docs/RUNBOOKS.md#legal-document-version). An event *points at* an approved declaration version from the editor, which is a selection and never an edit.

Until the club approves its own wording, every environment except production carries a clearly
marked **sample** set: complete in structure so the club or its lawyer edits a concrete draft
rather than facing a blank page, every club-specific fact a visible `<PLACEHOLDER>`, and a
not-approved banner as the first thing on each rendered page. Production is refused outright
([`DECISIONS.md`](./DECISIONS.md) §29), and registration there correctly refuses everyone until
the approved text is loaded.

## Read-only AI review

This section governs **repository-connected AI integrations**: any GitHub App, workflow,
or bot that authenticates to the repository. It does not govern a local AI coding tool
operated by a human developer, which works on a short-lived branch under that
developer's own credentials and whose output goes through the normal pull-request
review like any other commit.

Claude, Codex, or another AI reviewer may be connected in **review-only mode**.

Default reviewer access is strictly read-only:

- read repository files and history;
- read pull-request diffs and discussions;
- read checks, Actions runs, statuses, and pipeline logs;
- run tests in an ephemeral runner without repository write credentials;
- publish findings in the workflow job summary or as a review artifact;
- suggest patches as text.

Posting comments is optional. When enabled, a separate trusted relay receives validated review output and posts the comment; the AI review job itself keeps read-only repository permissions.

The scope of this boundary is recorded in [`DECISIONS.md` §6.11](./DECISIONS.md).

Forbidden:

- push commits or tags;
- create, delete, or modify branches;
- open implementation pull requests automatically, or commit without a human author;
- approve, merge, or close releases;
- modify workflow files or repository settings;
- rerun, cancel, or dispatch workflows;
- trigger deployments;
- read repository, provider, or environment secrets.

Enforce this with GitHub App/workflow permissions, branch protection, and deployment permissions—not only with an instruction prompt.

## Local setup contract

After the foundation pull request, a new developer should be able to run:

```bash
yarn install --immutable
yarn setup
cp .env.example .env.local
docker compose up -d db
yarn db:migrate
yarn db:seed
yarn dev
```

`yarn setup` is the one step that is already live today: it points git at
[`.githooks`](./.githooks/pre-commit), so the static checks and the tests of what changed run before every commit,
and CI runs the whole `yarn check` before a merge. Run it once per clone. The step-by-step
contributor walkthrough is [`SETUP.md`](./SETUP.md) § Contributing.

The repository should expose stable commands:

```text
yarn setup
yarn dev
yarn build
yarn start
yarn lint
yarn format
yarn format:check
yarn typecheck
yarn test
yarn test:unit
yarn test:integration
yarn test:concurrency
yarn test:clock
yarn test:e2e
yarn check
yarn docs:check
yarn migrations:check
yarn db:generate
yarn db:migrate
yarn db:seed
yarn db:reset:local
yarn flags:sync
yarn deploy:build
```

Exact versions belong in `package.json`, `yarn.lock`, and the pinned Node version. Contributors must inspect those files rather than assume versions from this document.

## Suggested repository structure

```text
README.md
BUSINESS.md
SPECS.md
AGENTS.md
SETUP.md
DECISIONS.md
MANIFEST.txt

scripts/
  docs-check.mjs        documentation synchronization check
  secrets-check.mjs     no provider credential in a tracked or staged file
  release.mjs           versioned release build into dist/
  setup.mjs             yarn setup: installs the tracked git hooks
  cloud-setup.sh        prepares a Claude Code cloud session, local values only

.githooks/
  pre-commit            runs check:static + the staged files' tests, blocks a failing commit

src/
  app/
  modules/
    staff-identity/
    participants/
    registrations/
    events/
    declarations/
    profiles/
    content/
    media/
    notifications/
    audit/
  db/
  infrastructure/
  i18n/
  shared/
  theme/

messages/
  ro.json
  en.json

content/
  legal/          approved source text used to seed the first legal document version

.github/
  workflows/
    docs-check.yml
    scheduled-jobs.yml
  CODEOWNERS
  pull_request_template.md

docs/
  PRACTICES.md    all practice guides in one file: code priorities, delivery, mobile,
                  SEO, AIO, accessibility, performance, editorial, launch checklist
  RUNBOOKS.md     repository bootstrap, domain binding, legal document version
  history/        non-authoritative original planning input

tests/
  unit/
  integration/
  e2e/
```

Create folders only when they contain real code.

## Documentation synchronization

| Change | Required document updates |
| --- | --- |
| Participant or club behavior | `BUSINESS.md` and `SPECS.md` |
| Scope, priority, or acceptance criteria | `SPECS.md`; also `BUSINESS.md` when behavior changes |
| Architecture, security, data model, or implementation | `AGENTS.md` |
| Provider/repository/environment setup | `SETUP.md` and relevant technical docs |
| Entry-point summary, branches, environments, or commands | `README.md` |
| Roles, locales, registration lifecycle, CMS workflow, hosting topology, or release flow | Normally all six |
| Baseline decision or headline scope change | All six plus `MANIFEST.txt`, with an appended entry in `DECISIONS.md` |

`AGENTS.md` §1.4 holds the full change-type matrix. A documentation change is never a
single-file edit: it is the complete set of edits across every affected document, in one
pull request, with the baseline marker bumped in the same commit.

[`scripts/docs-check.mjs`](./scripts/docs-check.mjs) implements `yarn docs:check`, which verifies:

- all six baseline markers are identical;
- relative document links resolve;
- business-rule IDs referenced by `SPECS.md` exist in `BUSINESS.md`;
- required root documents exist, including `DECISIONS.md`;
- every requirement ID referenced anywhere in the repository exists in `SPECS.md`;
- every file under the root, `docs/`, `scripts/`, `.github/`, and `.githooks/` is linked from this README;
- no hostname literal appears under `src/`, and the club's own hostname appears nowhere outside [`SETUP.md`](./SETUP.md) §26.

## Implementation order

Summary of [`SETUP.md`](./SETUP.md) §29, which is authoritative.

**M1 — Launch**

1. Foundation: repository, protections, CI, `docs:check`, Next.js, MUI, i18n shell.
2. Database, migrations, seeds, including the three M2 schema footprints.
3. Walking skeleton: one event, one registration, capture-mode email, confirmed, on QA.
4. Staff auth and minimal backoffice.
5. Event pages with exact capacity and structured data.
6. Identity, tokens, legal documents.
7. Registration lifecycle with concurrency tests.
8. Waiting list, jobs, scheduler.
9. Live email. Requires the domain.
10. Launch gate: domain binding, approved legal texts, backups, monitoring, one real registration.

**M2** race features · **M3** announcements · **M4** runner profiles · **M5** mini CMS.

## Ownership

Brașov Runners is Asociația Sportivă Alergători cu Jumătate de Normă (Brașov Runners) · CIF 52207751,
seat: Str. Drumul cu Plopi nr. 116, Sânpetru, jud. Brașov; its president, Enescu Ardeleanu Amalia Florentina,
represents it (`DECISIONS.md` §1060). The name, «BVR» and the club's identity are the association's, as
[`LICENSE`](./LICENSE) says; the club's own facts live in `club/` and the environment, never in `src/`.

Brașov Runners must own the repository, domain, hosting, database, authentication, email, storage, billing, and recovery access. A freelancer receives least-privilege access and must not remain the only person capable of recovering production.
