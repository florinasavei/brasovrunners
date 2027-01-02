<!-- PROJECT_BASELINE: BR-V6.52-2027-01-02 -->

# Brașov Runners — Agent and Engineering Guide

**Baseline `BR-V6.52-2027-01-02`** · versioned with the whole set · [changelog](./CHANGELOG.md)


> Canonical architecture, implementation, security, testing, deployment, CMS, registration, and AI-review rules for every developer or coding agent working in this repository.

**Status:** Authoritative technical baseline  
**Project:** Brașov Runners bilingual community, meetup, event, race-registration, and content platform  
**QA host / Production host:** see [`SETUP.md`](./SETUP.md) §26. Both applications run on
provider-assigned hostnames until the custom domain is bound at the end of M1.

---

## 0. Read this before changing the repository

Brașov Runners is a small local running club that organizes weekly meetups, larger community events, and running races or contests.

Build one maintainable Next.js modular monolith containing:

- Romanian and English public website;
- events and race-filtered listings;
- no-account participant registration by verified email;
- declaration acceptance;
- capacity holds and waiting-list promotion;
- participant self-unregistration by email;
- optional public runner profiles with social links;
- staff-only CMS/backoffice authentication;
- articles, static content, galleries, and media;
- transactional email and delivery history;
- private participant administration.

Do not turn this into a generic race platform, social network, generic CMS, microservice system, or infrastructure project.

The permanent release flow is:

```text
feat/*, fix/*, chore/*
            |
            v
           qa  ------------------> QA deployment
            |
            | reviewed release PR
            v
          main ------------------> Production deployment
```

There is no `develop` branch.

The frontend uses **Material UI**, not Tailwind or shadcn, so conventions remain close to Flyward while the visual identity remains specific to Brașov Runners.

Every backoffice list MUST be an `AdminTable` and MUST offer its row's verbs the same way: two
or more verbs go in `shared/ui/RowMenu` (the ⋮), a single verb stays a `ConfirmSubmitButton`,
and a verb that deletes, revokes or removes access MUST carry a confirmation wherever it lives
(`DECISIONS.md` §256). `tests/unit/staff/admin-lists.test.ts` enforces all three.

The anti-bot challenge (Turnstile) MUST be switchable from the backoffice, by an Administrator, without a deployment: `platform_settings.botCheck`, read by both public forms and both of their actions through `modules/registrations/bot-check.ts`, audited as `bot_check.changed` (`DECISIONS.md` §254). Switching it off MUST NOT touch the honeypot, the timing check or the per-address throttle, which are the defences that cost a visitor nothing (§19.4).

Staff authentication is for staff only. Participants do not receive application accounts or passwords.

AI reviewers may read and comment, but reviewer-only integrations must not push code, modify workflows, merge, deploy, or read secrets.

---

## 1. Documentation authority and synchronization

The repository has six synchronized root documents:

| Document | Authority |
| --- | --- |
| `README.md` | Entry point, commands, environment and branch summary |
| `BUSINESS.md` | Canonical non-technical business behavior |
| `SPECS.md` | Canonical scope, requirement IDs, priorities, acceptance criteria |
| `AGENTS.md` | Canonical technical and contributor rules |
| `SETUP.md` | Canonical repository/provider setup and operational bootstrap |
| `DECISIONS.md` | Historical planning rationale; context only, never overrides canonical current rules |

Order of authority:

1. Project owner's latest explicit instruction.
2. `BUSINESS.md` for business behavior.
3. `SPECS.md` for accepted scope and acceptance.
4. This file for implementation.
5. `SETUP.md` for current setup procedure.
6. `DECISIONS.md` for historical rationale only.
7. Implementation decisions recorded in `DECISIONS.md`.
8. Existing tests and repository conventions.
9. Current task plan.

A lasting change to registration behavior, email identity, roles, locales, branches, environments, CMS workflow, security boundary, canonical routes, or architecture must update all affected documents.

All six root documents must carry the same baseline marker as an HTML comment on their
first line:

```text
<!-- PROJECT_BASELINE: <current baseline> -->
```

The current value is the one in this file's first line. Bump it in all six documents in
the same commit. `scripts/docs-check.mjs` rejects a mismatch and rejects more than one
marker per document.

`yarn docs:check` must verify:

- identical baseline marker in all six files;
- required files exist;
- relative links resolve;
- business-rule IDs referenced in `SPECS.md` exist in `BUSINESS.md`;
- requirement IDs referenced anywhere in the repository exist in `SPECS.md`;
- every `BR-BUS-*` heading in `BUSINESS.md` is referenced by at least one requirement;
- every file under the root, `docs/`, `scripts/`, and `.github/` is linked from `README.md`, so the README index stays complete;
- the top heading of `CHANGELOG.md` equals the current baseline;
- every root document, `docs/PRACTICES.md`, and `docs/RUNBOOKS.md` show the baseline in visible text, not only in the marker;
- no hostname literal appears under `src/`, and the club's own hostname appears in no file except `SETUP.md` §26. Every other document writes `<domain>`. This holds for `docs/history/` too, which the requirement scan skips but this check does not.

Do not duplicate large sections when a short summary and link are sufficient.

### 1.5 Priority order when goals conflict

Most changes to this codebase will be made by an AI agent, prompted by someone who did not
write the original code. That is a design input, not a footnote.

When two goals conflict, the higher one wins:

1. correctness of trust-carrying rules: capacity, queue order, declaration acceptance, authorization, participant privacy;
2. legibility to a stranger with no context beyond the repository;
3. one rule implemented in exactly one place;
4. conventional patterns over novel ones;
5. tests as executable specification, named by requirement ID;
6. less code over less duplication; abstract on the third occurrence, not the second;
7. measured performance on paths that matter;
8. elegance.

**The owner's standing instruction, and it outranks everything below correctness: this site
stays fast, small and easy for the next person to work on.** Read it as a constraint on what
may be added, not as a note to optimize later. Concretely, and enforceable in review:

- nobody re-invents the wheel (the owner, 2026-12-28: «You can use packages man! Don't re-invent the
  wheel»). The platform first, then what is already installed, then a package that is maintained and
  free to use; what is generic — a map, a chart, a mask, a parser — is written by hand last, and the
  pull request says in a line which packages were looked at and why none fits. A dependency is still a
  cost: a library for one screen of the backoffice never reaches the header or the landing page;
- Server Components by default and client islands kept to what genuinely needs interactivity.
  A page that works with JavaScript disabled is the target, not the exception;
- no build-time cleverness, no code generation, no abstraction whose payoff is a future feature.
  The reader is an agent with no context and twenty minutes;
- assets are inspected before they are committed: a font, an image or an icon set that is larger
  than the page it decorates is rejected;
- speed is a property of the served page, so it is judged on a phone at 320px, not on a laptop.

Binding consequences:

- Every business rule that can be a pure function MUST be one, and time-dependent rules MUST take an injected clock rather than reading the wall clock internally.
- Code vocabulary MUST match `BUSINESS.md`: participant, registration, hold, waiting-list offer, declaration, confirmed. No synonyms.
- Tests MUST be named with the `BR-REQ-*` IDs they cover. `scripts/docs-check.mjs` enforces that referenced IDs exist.
- Errors raised on trust-carrying paths MUST name the rule they enforce.
- Barrel files, runtime dispatch tables in place of literals, metaprogramming, and inheritance beyond one level are rejected in review.

Practice guidance: [`docs/PRACTICES.md` § Code priorities](./docs/PRACTICES.md#code-priorities).

**A second standing instruction, of 2026-12-10** (the owner, of a backoffice step a release had left them: «fa tu asta pt
mine… tine minte!», `DECISIONS.md` §1102): **nothing is handed to the owner that a release can do itself.** A text the club's file
writes reaches the page by itself; a step a migration can take, it takes; the message to the owner names only what is truly the
club's — an approval, an account, a decision.

### 1.6 Versioning

The baseline `BR-V<major>.<minor>-<date>` versions the documentation. Bump the minor for any
rule, requirement, scope, structure, or process change; bump the major only when the product
changes generation. Every bump is one pull request with the whole change set, a
`CHANGELOG.md` entry whose heading equals the new marker, and an appended `DECISIONS.md`
section. Tag `main` with `baseline/<baseline>` on merge. Application code is versioned by
semver in `package.json` and tagged `v<semver>`; a code release records the baseline it
implements. Filenames inside the repository stay stable; `yarn release` produces the versioned
folder, archive, and standalone copies. Every document carries a visible baseline line under
its title. `README.md` § Versioning is the full policy.

### 1.4 Change-type matrix

A documentation change is never a single-file edit. It is the complete set of edits
across every affected document, in one pull request, with the baseline marker bumped in
the same commit. Find the row and edit every marked document.

| Change | README | BUSINESS | SPECS | AGENTS | SETUP | DECISIONS | MANIFEST |
| --- | --- | --- | --- | --- | --- | --- | --- |
| New or changed business rule | if summarized | yes | yes | if implementation changes | if a setup step changes | append | if headline |
| Registration state or transition | yes | yes | yes | §10.5 | §19 | append | no |
| New message type | no | BR-BUS-080 | yes | §16.3 | §21 | no | no |
| New token purpose | no | if participant-visible | yes | §12.8 | §17 | no | no |
| Data model field | no | if participant-visible | yes | §12.x | §16 | no | no |
| New route | no | if visitor-visible | yes | §9.2 | no | no | no |
| Role or permission | no | BR-BUS-060 | yes | §10.2, §13 | §15 | append | no |
| Timing constant | no | yes, in words | yes | §8 | §10 | no | no |
| Provider, hosting, or environment | yes | BR-BUS-101 | if acceptance changes | §3.1, §7 | §2, §3, §26 | append | yes |
| Branch or release flow | yes | BR-BUS-090 | no | §6 | §1, §27 | append | yes |
| Scope moved between milestones, or to or from unplanned | yes | §8 | §3, §6 | §2 | §29 | append | yes |

No rule may exist in exactly one document. A rule that appears in only one place is
either an orphan to be removed or a rule that belongs in a different file.

### 1.1 Normative words

**MUST**, **MUST NOT**, **SHOULD**, and **MAY** are normative.

### 1.2 No hallucinated implementation

Before using a framework, package, GitHub permission, provider API, or vendor plan:

1. inspect the installed version and lockfile;
2. inspect repository configuration;
3. check current official documentation;
4. implement only supported behavior;
5. record uncertainty instead of inventing an API or capability.

Never invent:

- package exports;
- provider-specific environment variables already defined by a library;
- GitHub permission names;
- vendor quotas/pricing;
- legal effect — and legal wording *presented as approved*: the platform ships complete
  texts as templates the club approves in `/admin/legal` (`DECISIONS.md` §95), with the
  club's own facts left as visible placeholders; only approval gives a text effect;
- traffic, registration, or conversion numbers;
- database fields without a requirement;
- commands absent from `package.json`.

### 1.3 No AI slop

Do not add:

- generic architecture essays inside source files;
- comments that merely restate code;
- placeholder interfaces or empty modules;
- speculative TODOs;
- `BaseService`, `GenericRepository`, or generic event-bus abstractions without repeated concrete need;
- duplicate helpers;
- unrelated refactoring;
- empty directory trees;
- wrappers that expose the same API as MUI without product value;
- public copy presented as approved when it is generated;
- tests that only mirror implementation details.

Prefer explicit feature functions, visible business rules, small modules, database constraints, and behavior-focused tests.

---

## 2. Product scope and milestones

The launchable product is **M1**. Later milestones are scheduled in the owner's order
(`DECISIONS.md` §13) and built in that order. `BUSINESS.md` §8 is the plain-language version.

| Milestone | Delivers |
| --- | --- |
| M1 — Launch | Foundation; staff auth and minimal backoffice; public event pages with exact free-place count and structured data; complete registration lifecycle including waiting list, offers, expiry, restart; outbox with capture adapter from the first registration and live Mailgun before real use; legal documents via runbook; production on the custom domain |
| M2 — Race features | Multi-distance race pages and registration UI; one bib number per race across its distances; results import and publishing with consent; backoffice completeness: state-aware resend, CSV export, staff-created registrations, exceptional promotion. Per-event bib assignment and the printed sheet moved to M1 on 2026-09-17 (BR-REQ-038-01, `DECISIONS.md` §65) |
| M3 — Announcements | Event updates with editorial approval; `EVENT_UPDATE_NOTICE` to active registrations |
| M4 — Runner profiles | Opt-in public profiles, social links, moderation |
| M5 — Mini CMS | Articles, static pages, galleries and media library, Author role in full |

Requirements for a milestone are written in `SPECS.md` when that milestone starts. Do not
implement a later milestone's behavior early.

**One deliberate exception, recorded rather than relabelled.** The event-editing slice of M5 —
BR-REQ-050-01, BR-REQ-051-01 and BR-REQ-051-02 as they apply to `event_translations`, plus the
roles of BR-REQ-060-01 — was built during M1, because the alternative was a developer editing
a seed file and re-running it every time the club changed a race. Articles, static pages,
galleries, the media library and the Tiptap body contract remain M5, and those requirements
keep their `Release: M5` field: the plan moved, the requirement did not (`DECISIONS.md` §25).

**The one permitted exception to "nothing for later".** M1 includes three structural
footprints for M2 because they are trivial now and painful on race week: the `races` table
and `events.race_id`, results consent fields on registrations, and a nullable
`registrations.bib_number`. Nothing else forward-looking is created: no deferred routes,
enum values, provider adapters, or abstractions.

### Not planned

Requires an owner decision recorded in `DECISIONS.md` before any of it is built:

- participant passwords or general participant login;
- payments, refunds, invoices;
- proxy/team/household/minor registration;
- configurable questions/forms;
- medical/emergency/identity-document data; birth year and gender, and therefore result categories;
- paper/offline declaration capture (a bounded form is proposed in `DECISIONS.md` §10);
- participant-record merges;
- race-day check-in, timing integration, leaderboards;
- points, badges, streaks, rankings;
- recurring-event engine;
- GPX/maps;
- Strava/Garmin OAuth, tokens, API synchronization, activity import — but for a member's own account, linked by them in the members' zone (`DECISIONS.md` §1172, §1175);
- searchable public runner directory;
- public attendance history;
- participant-uploaded profile photos;
- bulk race photo hosting;
- newsletters/marketing automation;
- scheduled publishing;
- content comments, full revision history, live collaboration;
- arbitrary page builder;
- public API;
- separate backend/microservices;
- stateful PR preview environments;
- write-capable AI review agents.

---

## 3. Accepted architecture and stack

### 3.1 Runtime stack

| Area | Decision |
| --- | --- |
| Framework | Next.js App Router |
| Language | TypeScript, strict mode |
| Package manager | Yarn 4 via Corepack, committed `yarn.lock`, exact version pins |
| Rendering | Server Components by default |
| UI | Material UI Core |
| Styling | Emotion, MUI theme, `sx`, limited CSS Modules |
| MUI/Next | Official `@mui/material-nextjs` integration matching installed versions |
| Editor | Tiptap open-source core |
| Editorial storage | Validated Tiptap JSON; no arbitrary HTML |
| PDF | `pdfkit`, pinned, server only, loaded by one module (`modules/legal-documents/pdf.ts`); text set in the site's Roboto from `src/theme/pdf/` (`DECISIONS.md` §63) |
| Internationalization | `next-intl` |
| Locales | `ro`, `en` |
| Default locale | `ro` |
| Formatting locales | `ro-RO`, `en-GB` |
| Default timezone | `Europe/Bucharest` |
| Validation | Zod at application boundaries |
| ORM | Drizzle ORM |
| Database | PostgreSQL 18 on Azure Database for PostgreSQL, a separate server for QA and for production (`docs/AZURE.md` Part 2); on Neon until December 2026 |
| Staff authentication | Auth.js with the Zitadel OAuth provider; `staff_users` is the server-side allowlist — an unknown Zitadel account is refused (§13.1, `DECISIONS.md` §26) |
| Participant access | Hashed, expiring, purpose-scoped email action tokens |
| Email | Mailgun behind adapter and PostgreSQL outbox |
| Storage | Behind one adapter (§17): pictures on Azure Blob Storage, every other file on Cloudflare R2 |
| Hosting | Azure App Service, one server per environment (`docs/AZURE.md` Part 3); Vercel, the host until December 2026, is the spare, one project per environment; no Vercel-only runtime API |
| Source control/CI | GitHub and GitHub Actions |
| Unit/integration | Vitest and real disposable PostgreSQL |
| Browser tests | Playwright |

Exact versions are controlled by the repository. Never silently upgrade a major version in unrelated work.

No paid MUI X or Tiptap cloud feature is required for V1.

### 3.2 Material UI rules

Use:

- `@mui/material`;
- `@mui/icons-material` when needed;
- `@emotion/react` and `@emotion/styled`;
- official App Router cache provider matching installed Next.js/MUI versions;
- `ThemeProvider`, `CssBaseline`, and `next/font` integration;
- theme tokens for palette, typography, spacing, breakpoints, shape, shadows, and component defaults.

Do not use Tailwind or shadcn.

Styling conventions:

- theme tokens instead of repeated literal colors;
- `sx` for small local rules;
- `styled`/reusable component for repeated patterns;
- CSS Modules when long-form typography or ordinary CSS is clearer;
- no brittle generated class selectors;
- no wrapper around every MUI component.

Public pages must look like a local running community, not a default MUI dashboard. Admin pages may be denser but remain simple.

### 3.3 High-level architecture

```text
                         GitHub repository
                                 |
                  +--------------+--------------+
                  |                             |
                  v                             v
              qa branch                    main branch
                  |                             |
                  v                             v
           Azure QA server             Azure production server
             QA host                        production host
                  |                             |
       +----------+----------+       +----------+----------+
       |          |          |       |          |          |
       v          v          v       v          v          v
  PostgreSQL     R2             PostgreSQL     R2
      QA          QA                PROD        PROD
                  |                             |
              Mailgun QA                  Mailgun PROD
```

Staff authentication runs through Auth.js and the Zitadel OAuth provider and is used only by staff; `staff_users` remains the server-side allowlist. Public participant actions are handled by this application's email-token boundary.

Local and test use local/disposable infrastructure and fake/capture adapters.

### 3.4 Architecture constraints

Do not add without a recorded decision in `DECISIONS.md` and a concrete requirement:

- microservices/Kubernetes/self-managed production server;
- separate .NET API;
- second frontend/repository;
- one app per locale;
- participant password authentication;
- custom staff identity provider;
- custom mail server;
- external generic CMS;
- direct browser database access;
- separate race aggregate;
- Redis/message broker/generic event bus;
- shared QA/production resources;
- generic repository abstraction over ordinary Drizzle queries;
- device fingerprinting or cross-account identity correlation.

Provider SDKs remain inside narrow infrastructure adapters.

---

## 4. Repository bootstrap and commands

### 4.1 Required root files

```text
README.md
BUSINESS.md
SPECS.md
AGENTS.md
SETUP.md
DECISIONS.md
package.json
yarn.lock
.env.example
.gitignore
.nvmrc pinned to the host's verified Node version
docker-compose.yml
```

### 4.2 Required scripts

The foundation must expose stable names:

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
yarn test:e2e
yarn check
yarn docs:check
yarn db:generate
yarn db:migrate
yarn db:seed
yarn db:reset:local
yarn deploy:build
```

Do not claim a command exists until it is in `package.json` and tested.

### 4.3 Local setup contract

```bash
yarn install --immutable
yarn setup
cp .env.example .env.local
docker compose up -d db
yarn db:migrate
yarn db:seed
yarn dev
```

`yarn setup` installs the tracked git hooks (§6.3). Run it once per clone.

Local setup must not require production/QA credentials.

---

## 5. Suggested source structure

```text
src/
  app/
    [locale]/
      (public)/
      (participant-actions)/
      admin/
    api/
      auth/
      webhooks/
      internal/jobs/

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
    client.ts
    schema/
    migrations/
    seeds/

  infrastructure/
    auth/
    email/
    storage/

  i18n/
  shared/
    config/
    errors/
    logging/
    security/
    seo/
    validation/

  theme/
```

Create directories only when they contain real code.

Dependency direction:

- pages/actions/route handlers orchestrate;
- application modules own use cases;
- domain functions own pure rules;
- Drizzle/provider calls stay in infrastructure/repository functions close to feature;
- domain code does not import React, Next.js, MUI, translation library, or provider SDK;
- Client Components do not import server-only modules;
- provider SDKs do not leak across modules;
- no generic `utils.ts` dumping ground.

---

## 6. Git workflow

### 6.1 Permanent branches

```text
qa
main
```

- `qa`: default branch, integrated release candidate, QA deployment.
- `main`: production branch and production deployment.

### 6.2 Short-lived branches

```text
feat/<what-it-carries>
fix/<what-it-carries>
chore/<what-it-carries>
hotfix/<what-it-carries>
```

Use lowercase kebab-case. Delete after merge. The name MUST say what the branch carries, and
a branch that gathers several changes names all of them (`feat/race-day-timing-raffle-results-presence`);
the branch a pull request comes from MUST NOT be a generated name such as `claude/quirky-ramanujan-…`
(a cloud session's given branch only carries the work until it goes up under its name,
`docs/DEVELOPMENT.md` § Coding from the phone) — the owner, 2026-11-19:
«numele branch-urilor trebuie să reflecte ce se află în ele» (`DECISIONS.md` §988). A batch keeps
its `batch/` prefix, which `yarn handoff` reads, and is named for what it gathers.

### 6.3 Normal flow

1. update local `qa` with fast-forward only;
2. branch from `qa`;
3. make focused changes;
4. run relevant checks;
5. push and open PR into `qa`;
6. CI/review/QA;
7. squash merge;
8. `qa` deploys automatically.

`qa` must remain releasable. Do not use it as an unreviewed scratch branch.

Step 4 is enforced locally, not left to memory. `yarn setup` sets `core.hooksPath` to the
tracked `.githooks`, whose `pre-commit` runs `yarn check` and blocks a failing commit. CI
runs the same `yarn check` — its static half (`yarn check:static`) on one runner and `yarn test`
on four shards (`--shard=i/4`, the union exactly the suite), the verdict reported as the one check
`docs-check` — so the two cannot drift as `check` grows (BR-REQ-090-02): what is split is the
runner, never the command. A change of screens alone (`scripts/screens-only.mjs`: words, colours,
layout, never registrations, emails, the database or the legal texts) passes the same `yarn check`
and the build before it merges, and its browser tests run on `main` after it is published (§1197).
Hooks need no dependency: husky and lint-staged are deliberately not installed (§1.5
priority 4 and 6). `--no-verify` exists for emergencies and does not bypass CI. The one
documented exception is the landing commit of a batch (`docs/DISPATCHER.md` § Land a batch):
every branch in it already passed the hook, it runs `yarn docs:check` first, and CI runs the
full `yarn check` on the batch pull request minutes later; every other commit keeps the hook (§504).

### 6.4 Production promotion

1. confirm QA acceptance;
2. open `qa -> main` release PR;
3. review complete diff and migration plan;
4. require production checks/approval;
5. merge with merge commit;
6. deploy production;
7. run smoke tests/monitor.

Do not squash the release PR; preserve ancestry.

### 6.5 Hotfix

```text
hotfix/* from main -> reviewed PR to main -> deploy -> main back into qa
```

No permanent divergence.

### 6.6 Protection

Both `qa` and `main`:

- block direct pushes/force pushes/deletion;
- require pull request and required CI;
- require resolved conversations;
- restrict bypass;
- require current branch before merge where practical.

`main` additionally accepts normal releases only from `qa`.

AI reviewer is not CODEOWNER and is never a required approval.

---

## 7. Environments and deployment

### 7.1 Named environments

```ts
type AppEnvironment = "local" | "test" | "qa" | "production";
```

`APP_ENV` is authoritative. `NODE_ENV` cannot distinguish QA from production.

| Environment | Database | Staff auth | Email | Storage | Data |
| --- | --- | --- | --- | --- | --- |
| local | Local PostgreSQL | Development switcher | Capture | Local/fake | Synthetic |
| test | Disposable PostgreSQL | Development switcher | Capture | Fake | Disposable |
| qa | Dedicated PostgreSQL server on Azure | Auth.js + Zitadel, live | Capture/allowlist | Dedicated R2 | Persistent synthetic |
| production | Dedicated PostgreSQL server on Azure | Auth.js + Zitadel through its own Zitadel application; `disabled` until it exists | Live once a sending domain is verified; capture until then | Dedicated R2 | Authorized real |

### 7.2 Provider modes

```ts
type StaffAuthMode = "dev-switcher" | "provider" | "disabled";
type EmailDeliveryMode = "capture" | "allowlist" | "live";
type StorageMode = "local" | "fake" | "r2";
```

Required combinations:

| APP_ENV | Auth | Email | Storage |
| --- | --- | --- | --- |
| local | dev-switcher | capture | local |
| test | dev-switcher | capture | fake |
| qa | provider (Zitadel) | capture or allowlist | r2 |
| production | provider (Zitadel), through its own application; disabled until it exists | live once a sending domain is verified; capture until then, which `/devs` reports as limited (BR-REQ-090-04) | r2 |

Startup rejects unsafe combinations.

### 7.3 Hosting applications

Recommended:

```text
brasov-runners-qa
  deployment branch: qa
  hostname: provider default until the custom domain is bound

brasov-runners-production
  deployment branch: main
  hostname: provider default until the custom domain is bound
```

The custom domain is bound at the end of M1. `SETUP.md` §26 holds the only hostname
table in the repository, and `docs/RUNBOOKS.md` § Domain binding is the binding procedure.
Binding must be a configuration and DNS change only.

The club may hold several domains over time (`DECISIONS.md` §55). Exactly one is canonical — it
is what `APP_BASE_URL` names — and every other hostname on the project, `www` included, is a
permanent redirect to it, set on the host and never in application code. `scripts/bind-domain.mjs`
does both halves, and switching which domain is canonical is that script run twice and a redeploy.
The function region is a project setting, not a repository one, and it drifted once — `iad1` while
every document said `fra1` — so `SETUP.md` §26 records how to read it back and how to set it.

Separate projects prevent environment-variable/deployment mixing. The host is an adapter, not part of the business/domain architecture. Since December 2026 it is Azure App Service, a server for each environment (`docs/AZURE.md` Part 3), and the two Vercel projects above are the spare. Azure runs Next's own packed server, Vercel builds the app into serverless functions, and neither runs `yarn start`, so the portability contract below is verified in CI, not by the host.

Hosting rules:

- root `package.json` and `yarn.lock` are required;
- `yarn build` must produce the production build;
- `yarn start` must start the application;
- runtime must honor `process.env.PORT`;
- pin a Node.js version the host currently supports, verified against the host's documentation on the day; do not assume an unverified future version;
- no Docker or infrastructure YAML is required for normal production startup;
- do not write durable business data to the application filesystem;
- use PostgreSQL for business state and R2 for durable media;
- do not introduce host-specific imports into domain modules;
- do not introduce Vercel-only runtime APIs, Edge-only assumptions, Vercel KV, or Vercel Blob;
- keep hosting migration possible without rewriting event, registration, CMS, participant, declaration, or notification modules.

The primary domain and normal DNS stay with the club's registrar. Cloudflare is still used for R2; the main-site DNS does not need to move to Cloudflare solely because R2 is used.

### 7.4 Database isolation

Production uses a separate database server/boundary from QA. QA never receives production clone or participant data.

Both databases are on Azure Database for PostgreSQL (`docs/AZURE.md` Part 2), QA's since 2026-12-17
and production's since 2026-12-24: a small server each, paid by the hour from the nonprofit grant,
with no ceiling of hours and nothing that sleeps. Production's is never stopped or resized without a
plan for a refusal. Neon held both until then. Its production project is locked and only holds the
old data, until that is deleted by 2027-01-07, and no site reads it.

What follows is about the Neon account and the panels that read it, which stay in the code for a
deployment that gives them a key. The account was on Launch from 2026-09-22 to 2026-12-24: usage-based with no
monthly minimum, $0.106 per CU-hour, $0.35 per GB-month of storage, and $0.20 per GB-month of
retained restore changes at the rates verified that day. These are dated operational facts, not
constants for business logic; re-check Neon before changing a budget or plan. Launch removes Free's
100-CU-hour suspension, so diagnostics MUST report cost and MUST NOT continue presenting 100
CU-hours or 0.5 GB as current ceilings (BR-REQ-090-07). The December 2026 review of that plan is
settled by the move: with no site on Neon nothing has to fit its Free plan, and the account is on it
since 2026-12-24. `docs/PLATFORM.md` holds the comparison and cost arithmetic.

Each deployed database contains environment marker:

```text
app_environment_metadata(environment, provisioned_at)
```

Startup/migrate/seed/reset verifies marker against `APP_ENV` and aborts on mismatch.

**Not yet implemented.** Nothing under `src/db` creates or reads this table (found 2026-09-16,
`DECISIONS.md` §55). The rule stands; the gap is named in `SETUP.md` §25 rather than ticked.

### 7.5 QA safeguards

QA:

- synthetic data only;
- `X-Robots-Tag: noindex, nofollow` and restrictive robots;
- no production canonical/sitemap URLs;
- visible QA badge in Admin;
- **a notice on every public page saying this is not the club's real site**, stated as "not
  production" rather than "qa" so a fifth environment gets it by default rather than being
  silently mistaken for the real thing. QA runs the same code, the same design and the same
  seeded events on a hostname nobody recognises: a visitor sent a link has no way to tell, and
  will register for a race on a system whose data the next seed deletes;
- captured/allowlisted email only;
- separate webhook/job secrets;
- no production storage/auth/database access;
- protected access where supported.

### 7.6 Migrations

- every schema change includes committed Drizzle migration;
- CI applies to disposable PostgreSQL;
- QA before production;
- production migration is explicit/gated/observable;
- no destructive migration from browser/startup;
- use expand/contract when app/schema overlap is possible;
- failed migration blocks deployment;
- rollback considers schema/data compatibility.

**The mechanism** (`DECISIONS.md` §31). None of the above says who runs a migration against a
deployed database, and for a while nothing did — a release went out carrying code whose migration
had not been applied, and every public page returned 500 while the health check reported the
database fine.

- `yarn db:migrate:env <local|qa|production>` (`scripts/db-migrate.mjs`) is the only supported
  way. It takes the environment as an argument rather than the connection string from the
  ambient shell, prints the target host with credentials masked and the exact pending
  migrations before applying anything, refuses production without `--yes`, and exits non-zero
  on failure.
- `.github/workflows/migrate.yml` runs it. QA applies automatically when a migration lands on
  `qa`; production applies when one lands on `main`, held for the environment's required
  reviewer (`workflow_dispatch` remains for repairs). It uses GitHub Environments rather than
  repository secrets specifically because a required reviewer is the "gated" half of this
  section and a repository secret cannot provide one. GitHub environment names are
  case-insensitive: the workflow's `production` is the `Production` environment Vercel's GitHub
  app created, and since 2026-09-16 it carries the required reviewer and a `main`-only deployment
  branch policy — a production migration can only be dispatched from `main`.
- `yarn smoke <base-url>` (`scripts/smoke.mjs`) turns `/api/health` into an exit code, and every
  deployment ends with it. "The build went green" and "the site works" are different statements.

**Ordering, and why expand/contract is not optional here.** A push to `qa` starts the Vercel
build and the migration at the same moment. Two mechanisms make the order irrelevant
(`DECISIONS.md` §62, after the one-file migration `0023` took QA down for the length of a build):

- **the build waits for the database.** `scripts/wait-for-migration.mjs` runs first in
  `yarn build` and, on a production deployment, polls the environment's database until the
  journal head the build was compiled against is applied. It applies nothing — "no migration
  from a build" stands — and a migration that never arrives fails the build, which leaves the
  previous deployment serving. New code therefore never runs against an old schema;
- **expand and contract never share a migration**, enforced by `yarn migrations:check` in
  `yarn check`. A migration that only **adds** (table, type, column, index, value, constraint,
  backfill) ships with the code that uses it. A migration that **drops, renames, changes a
  type or makes an existing column NOT NULL** ships in the release *after* the code stopped
  using the old shape, alone in its file, with a `-- contract:` line naming that release. Old
  code — still serving while the migration runs — therefore never loses what it reads.

`migrate.yml` runs on a push to `qa` unattended and on a push to `main` behind the
`production` environment's required reviewer; `workflow_dispatch` remains for repairs.

**Drift is detected, not assumed.** `next.config.ts` inlines the journal's head into the build,
and `/api/health` compares it with what the database records as applied: `behind` is reported as
`down` with a 503, because in that state the site is already failing. `select 1` succeeds against
a stale schema, which is why the database check alone was not enough.

### 7.7 Reset and seed

- deterministic/idempotent local/QA seeds;
- reset requires explicit environment marker and confirmation flag;
- production seed/reset prohibited;
- no real email/name/photo in fixtures.

---

## 8. Configuration

Read environment variables once in a server-only module and validate complete combinations with Zod.

Conceptual contract:

```text
APP_ENV
APP_BASE_URL
DATABASE_URL
STAFF_AUTH_MODE
PRODUCTION_SITE_URL
CLUB_FACEBOOK_URL
CLUB_INSTAGRAM_URL
CLUB_STRAVA_URL
CLUB_YOUTUBE_URL
Auth.js values required by the installed provider
EMAIL_DELIVERY_MODE
EMAIL_ALLOWLIST
MAILGUN_API_KEY
MAILGUN_DOMAIN
MAILGUN_WEBHOOK_SIGNING_KEY
R2_ENDPOINT
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET
R2_PUBLIC_BASE_URL
JOB_SECRET
```

Rules:

- `.env.example` contains names and safe descriptions, never values;
- `.env*` secrets ignored;
- no secrets under `NEXT_PUBLIC_`;
- no scattered `process.env` reads;
- no environment branching in domain logic;
- absolute URLs derive from validated `APP_BASE_URL` and route helpers;
- `APP_BASE_URL` is the single source of every absolute URL the application emits: email
  action links, canonical tags, `hreflang` alternates, `sitemap.xml`, `robots.txt`, Open
  Graph URLs, authentication callback URLs, and the Mailgun webhook URL;
- no hostname literal may appear anywhere under `src/`; `yarn check` fails on one. The sole
  exception is a vocabulary namespace defined by a published standard, such as the JSON-LD
  `@context` of `https://schema.org`: it is an identifier, identical in every environment,
  and deriving it from `APP_BASE_URL` would emit a context no consumer understands. The second
  exception (2026-09-18) is a third party's own fixed address that the application embeds or
  calls, named in `DECISIONS.md` and listed in `scripts/docs-check.mjs`: YouTube's no-cookie
  player host (§69) and Neon's API (§68). A provider whose address varies by account or region
  (Mailgun) stays in configuration; CDNs and anything the club could plausibly host are never
  exempt;
- cookies are host-only, with no `domain` attribute set, so a hostname change breaks nothing;
- CSP, CORS, and redirect allowlists read from configuration, never from a literal;
- the five `R2_*` variables are the photo bucket (§17, BR-REQ-054-01). `R2_ENDPOINT` is the
  bucket's S3 endpoint and `R2_PUBLIC_BASE_URL` where its objects are read — its `r2.dev`
  subdomain to start with — both configuration because neither hostname may be assembled in
  `src/`. All five or none: `STORAGE_MODE` derives `local` on a laptop, `fake` in tests,
  `r2` when the five exist and `unconfigured` otherwise, and a deployed environment in the
  last state boots, refuses uploads with a sentence and shows the task on `/admin/tasks`;
- production rejects localhost/non-production identifiers;
- QA rejects known production identifiers/live email;
- do not invent Auth.js provider variable names; use installed official contract;
- `PRODUCTION_SITE_URL` is the club's real site, which the "this is not the real site" banner
  links to (§7.5). It cannot derive from `APP_BASE_URL`, which is deliberately *this*
  environment's host. Set it in qa; unset elsewhere, the banner simply ends its sentence;
- `CLUB_FACEBOOK_URL`, `CLUB_INSTAGRAM_URL`, `CLUB_STRAVA_URL` and `CLUB_YOUTUBE_URL` are the club's own profiles,
  shown in the footer and emitted as the `sameAs` of the `SportsOrganization` structured data
  (BR-REQ-052-02); Facebook and Instagram are also the last two links of the organizers' message to
  an event's participants (`DECISIONS.md` §957). All optional, and **omitted entirely when unset** rather than emitted empty:
  an empty `sameAs` is a claim that the club has no profiles, and a guessed one misinforms a
  search engine. The map link on an event is not configuration at all any more: it is a link
  the organizer pastes into `events.map_url` (`DECISIONS.md` §61), stored and never assembled;
- `STAFF_AUTH_MODE` is `dev-switcher`, `provider`, or `disabled`. Unset, it derives: the
  switcher in local and test, `disabled` everywhere else. Stating `dev-switcher` outside local
  or test fails at startup, for the same reason live email does — a permissive deployment is
  noticed after someone has used it, and a process that will not boot is noticed in seconds.
  `provider` requires `AUTH_SECRET` and the Zitadel variables (§13.1, `DECISIONS.md` §26).

Business timing defaults belong in typed config/constants with tests:

```text
EMAIL_CONFIRMATION_TTL_HOURS = 48
DIRECT_DECLARATION_HOLD_MINUTES = 30
WAITLIST_OFFER_TTL_HOURS = 24
PARTICIPANT_ACTION_SESSION_MINUTES = 30
```

The thirty-minute direct hold applies inside an event's **participation window** and on an
event without one (`DECISIONS.md` §104). For an event further away than
`events.confirmation_opens_days_before` (default 7), a registration that clears email
verification keeps its place until `confirmation_deadline_days_before` the start (default 2):
the declaration — the confirmation of participation — is asked at once and again when the
window opens, and owed by the deadline, after which the ordinary hold expiry releases the
place. `registrations/domain/hold-deadlines.ts#confirmationWindow` is the one place that says
so; both numbers are the organizer's, per event, and zero switches the window off. A save
that changes the window (or the start) moves the holds the window gave — a whole number of
days before the start — to the new instant, never earlier than now plus the club's hold
minutes, under the event lock and in the save's transaction; the club's minutes and offers
stay (`registrations/window-holds.ts`, `DECISIONS.md` §665). The last call to sign for a hold
that ends at a deadline before the start goes «Termene» `lastCallHours` before that deadline.

All deadlines are capped by registration close and event start. Changing these defaults updates business/spec docs when behavior changes.

---

## 9. Internationalization and routes

### 9.1 Locales

```ts
type AppLocale = "ro" | "en";
```

One authoritative locale definition is imported by routing, validation, metadata, email, declarations, tests.

```text
src/i18n/
  routing.ts
  request.ts
  navigation.ts
  formats.ts
  locale.ts
messages/
  ro.json
  en.json
```

### 9.2 URL strategy

Always-visible locale prefix:

```text
/ro/...
/en/...
```

`/` redirects to saved valid locale or `/ro`. Explicit URL locale wins. Use top-level `[locale]` and `next-intl` helpers; never concatenate localized URLs manually.

Logical/public route mapping includes:

```text
/events                         /ro/evenimente              /en/events
/events/[slug]                  /ro/evenimente/[slug]       /en/events/[slug]
/events/[slug]/register         /ro/evenimente/[slug]/inscriere
                                /en/events/[slug]/register
/events/[slug]/tombola          /ro/evenimente/[slug]/tombola
                                /en/events/[slug]/raffle    (§984: a 404 while the raffle's gate is shut, §15.11)
/races                          /ro/curse                    /en/races
/news/[slug]                    /ro/noutati/[slug]           /en/news/[slug]
/gallery/[slug]                 /ro/galerie/[slug]           /en/gallery/[slug]
/statistics                     /ro/statistici               /en/statistics
                                (§1134: a 404 until the club publishes it under a privacy notice that names it)
/runners/[slug]                 /ro/alergatori/[slug]        /en/runners/[slug]
/legal/privacy                  /ro/confidentialitate        /en/privacy
/legal/terms                    /ro/termeni                  /en/terms
/admin/...                      /ro/admin/...                /en/admin/...
/sign-in                        /ro/autentificare            /en/sign-in
/preview/events/[id]            /ro/previzualizare/evenimente/[id]
                                /en/preview/events/[id]
```

Staff routes are localized like everything else but never appear in public navigation or the
sitemap, are disallowed in `robots.txt`, and are served with `X-Robots-Tag: noindex` and a
private, no-store cache policy.

`/devs` is one of them (BR-REQ-090-04): the same spelling in both locales, Administrator only,
and it reports what this deployment is *configured* to do — the mode of each subsystem, and for
each mode the variables it requires with whether each is set. It MUST NOT render a value. The
page maps `env` to booleans before anything else runs and `modules/diagnostics/configuration.ts`
receives only those, so there is no path from a secret to the markup rather than a convention
against printing one (§8, §14.5). `/api/health` stays the machine-readable answer about a
process that is already running; this is the answer about the configuration it started from. The site footer carried a "Staff" link until
`DECISIONS.md` §34; the way in is the build badge now — a double-click, or `Enter` when it has
focus, and inert where `STAFF_AUTH_MODE=disabled`. No user-visible string names the identity
provider: `signIn("zitadel", …)` is code, and the button says what it does. The preview renders the translation of the locale in its own
URL: previewing one language through another language's chrome shows the organizer a page that
does not exist.

The two legal routes render the current approved version of the corresponding legal
document and are linked from the footer in both locales.

Participant action/manage pages are localized but excluded from public navigation/sitemap/indexing.

Non-human routes are unprefixed:

```text
/api/locale                      the language switcher on a page addressed by a slug, an id or
                                 a token: resolves the current page into the other locale and
                                 redirects. Server-side because the two locales of an event
                                 have different slugs and only the database knows the pair
                                 (BR-REQ-040-01 criterion 5). A page whose address the route
                                 table fixes is linked directly (§1147)
/api/auth/...
/api/webhooks/mailgun
/api/internal/jobs/email-outbox
/api/internal/jobs/registration-maintenance
/api/health
/api/admin/registrations/export   the CSV (§15.10); Administrator only
/api/admin/legal/[id]/pdf         a legal document version as a PDF, one language per
                                 request (BR-REQ-053-03); Administrator only; a GET that
                                 writes the file into the response and nowhere else
/api/admin/events/[id]/bibs       the event's race numbers as a printable sheet, all or a
                                 range (BR-REQ-038-01); Administrator only; reads what the
                                 assign action wrote and writes nothing
/api/admin/gallery/[id]/photos    POST, one photo per request, multipart (BR-REQ-054-01);
                                 editorial roles; the bytes are checked whatever the client said
/api/media/[...key]               serves a stored photo in `local` and `fake` storage mode
                                 only; in `r2` mode a photo's address is Cloudflare's and this
                                 route is never linked
```

`/login` is an alias, not a route: the proxy redirects it to the sign-in path — unprefixed, so
next-intl negotiates the language exactly as it does for an unprefixed `/admin`
(`src/i18n/aliases.ts`). An alias never gets a page of its own, because two URLs rendering one
page is the duplicate-content problem canonical tags exist to solve.

The staff routes are `/sign-in`, `/admin`, `/admin/events/new`, `/admin/events/[id]`,
`/admin/staff`, `/admin/registrations`, `/admin/registrations/[id]` and `/preview/events/[id]`.
Every one is locale-prefixed, none is in public navigation or the sitemap, and all are disallowed
in `robots.txt`. A signed-out request to one is sent to sign-in where a sign-in exists and
answered 404 where `STAFF_AUTH_MODE=disabled`; signing in lands back in the backoffice.

### 9.3 Messages and content

- semantic keys, not English sentence keys;
- no hard-coded user-facing strings, with one bounded exception: the backoffice's enum labels
  (editorial status, transitions, staff roles, event status, registration mode, registration
  status) are Romanian constants in `modules/staff-identity/domain/staff-labels.ts`, typed
  `Record<Enum, string>` so a new enum value is a compile error. `DECISIONS.md` §35. Everything a
  visitor or a participant reads — including `Event.kind.*`, which both the public pages and the
  backoffice use — stays in both catalogues;
- CI checks key/interpolation parity;
- enum/error codes stay language-neutral;
- production missing-key fallback logs without PII;
- operational data and localized editorial data are separate;
- translation publication independent per locale;
- no Romanian editorial fallback on English URL.

### 9.4 Dates, units, legal content

- store `timestamptz`;
- format with selected locale/event timezone;
- store distance/elevation in meters;
- declaration/legal versions have localized content/version/effective date;
- AI may draft the platform's templates (`legal-documents/templates/`, `DECISIONS.md` §95)
  and format approved text; it never marks a text approved, and never fills in a club fact.

---

## 10. Core domain rules

### 10.1 Event

```ts
// What the event is. One seven-value `EventKind` until migration 0023 (DECISIONS.md §61);
// GEAR_TEST and EXTERNAL since migration 0044, and MEETUP is labelled "other event" (§121).
type EventType = "GROUP_RUN" | "RACE" | "HIKE" | "COFFEE" | "GEAR_TEST" | "MEETUP" | "EXTERNAL";
// What it is run on. Null on a coffee or a meetup.
type EventSurface = "ASPHALT" | "TRAIL" | "MIXED";

type EventStatus = "SCHEDULED" | "CANCELLED" | "COMPLETED";
type EditorialStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED";
type RegistrationMode = "NONE" | "INTERNAL" | "EXTERNAL";
```

Rules:

- race is an event type, not a separate registration system;
- the type and the surface are two questions, and the pace or the session shape is the title's
  job — a shoe-testing evening is `GEAR_TEST`, somebody else's race the club goes to is
  `EXTERNAL`, and `MEETUP` ("other event") is what fits neither. Adding a value to either
  enum is a migration (`ALTER TYPE … ADD VALUE`) plus a label in both catalogues; the
  exhaustiveness test in `tests/unit/i18n/messages.test.ts` fails until the label exists;
- one registration mode;
- external creates no local participant/registration;
- external provider is display label, not integration enum;
- capacity only internal;
- absent capacity means unlimited;
- absent open means after eligible publication;
- absent close means event start;
- cancelled/completed cannot accept registration;
- «Înscrieri publice deschise» (`events.public_registration_open`, on by default; `DECISIONS.md` §906) unticked:
  the public form and its emailed link for another person are refused on the server — off the caller's row
  and again under the event lock — whatever the window says, and the site shows no button; every staff
  door is untouched (the staff entry, the desk, «Trimite-i oferta», «Dă-i un loc», «Oferă-i un loc acum»,
  «Mută pe lista oficială», «Adaugă pe lista de așteptare», the invitations), and a registration already
  sent goes on. Set in the editor's «Perioada de înscriere» and beside «Locuri» by an Administrator, audited.
  While it is unticked the card, the event's page, its register page and its calendar entry say «Înscrierile
  pe site sunt închise momentan.» — or the club's own sentence for that event, «Mesaj cât înscrierile pe site
  sunt oprite» (`event_translations.paused_note`, plain text, at most 200 characters, both languages or neither,
  written under the tick; 2026-11-15, `DECISIONS.md` §948): the reader's language's own, never the other
  language's (§28), kept unread while the door is open. The emails keep the platform's sentence;
- requested locale translation must be published;
- internal event references approved declaration template version;
- an event may belong to a race (`race_id`); a race groups child events that share name,
  date, place, and description and differ by distance (`BUSINESS.md` BR-BUS-012);
- a participant may hold at most one active registration across the child events of one
  race; the capacity transaction enforces this alongside the per-event uniqueness.

### 10.2 Staff roles

Six roles, ordered, each a superset of the one before it (`DECISIONS.md` §103; the club
sees them as Voluntar, Redactor, Organizator, Tehnic, Administrator, Superadministrator —
`staff-labels.ts`):

```text
CONTRIBUTOR  the volunteer: the race-day desk — a person's raffle sign-up there included, the person having accepted its rules (§984) —, the finish line «Cronometrare» — a finish recorded, one's own press undone for ten minutes (`canRecordFinishes` = `canWorkTheDesk`, §986, §10.11) —, «Ziua cursei» → «Tombolă» read, a runner signed up there by the desk's door (`canReadRaffle` = `canWorkTheDesk`, §1014) — and the guide, nothing else
COPYWRITER   the words of any event and any page, at any status; submit a draft for review
MODERATOR    the organizer: read the events (no change to one, §542), the gallery; read the registrations, the export, the bibs — and tick the raffle on a registration, the one thing it changes there (`canSetRaffleMark`, §949), and keep the raffle on «Ziua cursei» → «Tombolă» — the sign-ups it records, «Șterge înscrierea», the organizers' exclusion and an elite line's raffle and «Prezent» ticks (`canTakeRaffleList`, §984), and «Confirmă pentru tombolă» on a volunteer not confirmed (§1028); the messages; enter, import and rank a race's results, press «Start» at the gun and read «Istoricul sosirilor» (`canEnterResults`, §808, §986)
DEV          + the configuration report (/devs). No participant data — and, by §289, not the list either
ADMIN        + every event (create, configure, publish, cancel, a series: `canEditEventFields`, §542), changing a registration, legal texts, emails, tasks, delete an event, make a race's results public (`canPublishResults`, §808)
SUPERADMIN   + staff administration: the list itself, and every role on it
```

`canEditTexts` (≥ COPYWRITER) is the line between writing and configuring; `isEditorial`
(≥ MODERATOR) the line between writing and deciding for pages and albums; an event's row and
its moves are `canEditEventFields` and `canTransitionEvent` (≥ ADMIN, and the Redactor's words
and submission, §542). Until §103 the lowest role drafted its
own texts and submitted them; the club asked for a role whose whole job is the words and for
volunteers who "can do just that" — the desk.

`modules/staff-identity/domain/roles.ts` is the single place this order is written. Every
capability is `atLeast(role, MINIMUM)` rather than a list of roles — with two named exceptions,
`MAY_EDIT_TEXTS` (§207: the organizer is not a redactor) and `MAY_READ_REGISTRATIONS` (§289:
DEV does not inherit the participant list) — which is what makes the
hierarchy a property rather than a convention: a role added later inherits correctly, and no
grant can be forgotten. `session.ts` imports that rank rather than keeping its own — it used to
keep a second copy, which is one rule in two places.

The boundary that carries the most weight is **DEV | ADMIN, and it is personal data**. Below it
is the club's own content and its own configuration; at and above it are the people who
registered. `/devs` therefore sits at DEV: it reports which variables are set and never a value,
so it can be given to somebody helping with the platform without also handing over the
participant list.

`canManageStaff` is SUPERADMIN and nothing else, and it defines the top: a role that could grant
itself a higher one makes every rule below it decorative. The lockout guards key on that same
role — the last SUPERADMIN can be neither demoted nor removed, by themselves or by anybody else.

**Permissions per person, beside the ladder (§687).** One person holds one role, and the roles
nest; a job that does not fit a rung — the first is running the members' shop without being an
Administrator — is a **grant**, a row in `staff_user_permissions` (person, permission, who gave
it, when). `STAFF_PERMISSIONS` in `roles.ts` names them; `shop.manage` («Gestionează magazinul»)
is the first, and a later one widens the table's CHECK in its own expand-only migration. A grant
is read only through named predicates — `canManageShop` (Administrator up by rank, or the
grant), `canReadShop` — which take a `StaffSubject` (a role, or the actor `{ role, permissions }`
the session hands out), so the page, the action, the route and the service ask the same question
of the same actor. Only a backoffice role below the rung that already implies it may hold one
(`canHoldPermission`): never a member (§524), never the Administrator or the Superadministrator,
who have it by rank. It is granted on «Echipa» by whoever manages that person's row
(`canGrantPermission` = `canManageMember` and `canHoldPermission`, §450), never on one's own row but
for «Antrenor» on a Superadministrator's (`canTakePermission`, §1173) — the one permission no rank
implies, since it says who really coaches: an Administrator opens the coach's side by `canCoach`
without it, and reads there what any coach reads, never what the people in another's plan wrote
(§1190); each change is one audit row,
and a role change drops every grant the new role may not hold, in the same transaction. A grant
is never a way to a member's or participant's address: the address columns stay the role's (§550's `canSeeShopMemberAddresses`).

MUST NOT: a capability written as a list of roles; a second copy of the rank; a screen that
gates on `canManageStaff` when what it actually needs is `canManageRegistrations` — the two were
one function until `BR-V1.19` and the registrations screens were reading the wrong one; a page,
action or service that reads a person's set of grants instead of a named predicate; a grant that
opens an address column.

### 10.3 Participant identity

Participant identity is one canonical email, not a password account.

Store:

- verified delivery email;
- normalized email;
- canonical email;
- canonicalization version;
- current default name/locale;
- verification timestamp.

Do not use public profile slug/social link/device/IP as identity.

The canonical email of a participant row is immutable; an Administrator may move a registration to another participant («Schimbă adresa», §15.11 verb 8), never overwrite or merge one. Admin may correct a participant name. A merge workflow requires an explicit scope decision and migration/audit design.

### 10.4 Email canonicalization

Implement one pure, versioned function. Pseudocode:

```ts
type CanonicalEmail = {
  deliveryEmail: string;
  normalizedEmail: string;
  canonicalEmail: string;
  inboxEmail: string; // canonical with Gmail dots removed — the delivery allowlist's key, nothing else's
  canonicalizationVersion: 2;
};

function canonicalizeEmail(input: string): CanonicalEmail {
  const trimmed = trimUnicodeWhitespace(input);
  const {local, domain} = parseSingleMailbox(trimmed);
  const normalizedDomain = normalizeDomainToAscii(domain).toLowerCase();
  const normalizedLocal = local.toLowerCase(); // deliberate product policy

  // gmail.com and googlemail.com are the same inbox
  const gmailDomains = new Set(["gmail.com", "googlemail.com"]);
  const isGmail = gmailDomains.has(normalizedDomain);
  const canonicalDomain = isGmail ? "gmail.com" : normalizedDomain;

  let canonicalLocal = normalizedLocal;

  if (isGmail) {
    canonicalLocal = canonicalLocal.split("+", 1)[0]; // the tag goes; the dots stay (v2)
  }

  return {
    deliveryEmail: trimmed,
    normalizedEmail: `${normalizedLocal}@${normalizedDomain}`,
    canonicalEmail: `${canonicalLocal}@${canonicalDomain}`,
    canonicalizationVersion: 2
  };
}
```

Rules:

- validate syntax before persistence/send;
- exactly one mailbox, no display-name input;
- preserve verified delivery spelling separately;
- lowercase all addresses for comparison by explicit product choice;
- remove the Gmail plus tag only for the exact domains `gmail.com` and `googlemail.com`;
  **keep Gmail dots** since version 2 (2026-09-18, `DECISIONS.md` §74 — version 1 removed
  them; migration `0030` re-canonicalized every stored row);
- collapse `googlemail.com` to `gmail.com` in the canonical value only; `normalizedEmail`
  and `deliveryEmail` keep the submitted domain;
- never remove dots/plus for custom domains;
- provider-specific rules are added only with documented behavior, new version, migration plan, and tests;
- unique DB constraint on canonical email;
- never log canonical/delivery email unnecessarily;
- do not claim this detects unrelated addresses owned by the same person.

### 10.5 Registration status

```ts
type RegistrationStatus =
  | "PENDING_EMAIL_CONFIRMATION"
  | "PENDING_DECLARATION"
  | "WAITLISTED"
  | "WAITLIST_OFFERED"
  | "CONFIRMED"
  | "CANCELLED"
  | "EXPIRED";
```

Core invariants:

1. one row per event/participant;
2. unique database constraint;
3. no place consumed before email confirmation — except an Administrator vouching for the address with «Dă-i un loc acum» (`DECISIONS.md` §637), audited by name, into a counted free place or, on a full race, one supplementary place the press adds, confirmed and audited (`DECISIONS.md` §642), the declaration still the participant's to sign; and except an Administrator vouching for the address at the entry itself with «Direct pe lista de așteptare» (`DECISIONS.md` §872), audited by name, the row then through the ordinary allocator in the entry's own transaction — the back of the waiting list when the event is full, a counted free place when one is free, never a place ahead of anyone, no supplementary place — unless «Oferă-i un loc acum» follows it in the same transaction with rule 6's «Trimite-i oferta» (`DECISIONS.md` §888) — the declaration still the participant's to sign;
4. declaration required before Confirmed;
5. Confirmed plus holds consume capacity: every `PENDING_DECLARATION` hold, and every unexpired `WAITLIST_OFFERED` hold — a declaration hold past its deadline is kept, and keeps its place, until a place is wanted for somebody waiting, or the event starts or is `COMPLETED` (`DECISIONS.md` §160) — a `CANCELLED` event's holds are left standing, like the rest of its queue (§331); one waiter releases one hold, the oldest deadline first, never the event's whole stock of kept places — and a registration on «Lista de invitați speciali» (the special guests list; `registrations.outside_capacity`, §643, §647) consumes none, in any state, so no hold of its is released for somebody waiting;
6. Pending email and Waitlisted do not occupy capacity, but eligible Waitlisted entries have allocation priority over later registrations — the one exception is rule 3's «Dă-i un loc acum», an Administrator's audited press into a counted free place or the one supplementary place it adds (§642), which moves nobody in the line — and «Oferă-i un loc acum» (§888), the vouched entry followed by «Trimite-i oferta» for that one person, which gives the newcomer the offer the Administrator may give anyone waiting (§615, §642);
7. no capacity-changing transaction may let a later registration bypass that queue;
8. cancellation is idempotent;
9. self-cancellation allowed before event start, with the participant's reason — one of three answers, and a short text for «Alt motiv» — at every door (`DECISIONS.md` §558);
10. email failure does not roll back committed state;
11. locale/legal/declaration acceptance are historical facts;
12. Admin corrections are explicit/audited;
13. no transition can exceed capacity.

Allowed transitions:

```text
PENDING_EMAIL_CONFIRMATION -> PENDING_DECLARATION
PENDING_EMAIL_CONFIRMATION -> WAITLISTED
PENDING_EMAIL_CONFIRMATION -> EXPIRED
PENDING_DECLARATION        -> CONFIRMED
PENDING_DECLARATION        -> WAITLISTED
PENDING_DECLARATION        -> CANCELLED
PENDING_DECLARATION        -> EXPIRED
WAITLISTED                 -> WAITLIST_OFFERED
WAITLISTED                 -> PENDING_DECLARATION
                              only when an Administrator puts the row on «Lista de invitați speciali» (§643, §647)
WAITLISTED                 -> CANCELLED
WAITLIST_OFFERED           -> CONFIRMED
WAITLIST_OFFERED           -> PENDING_DECLARATION
                              only when an Administrator puts the row on «Lista de invitați speciali» (§643, §647)
WAITLIST_OFFERED           -> CANCELLED
WAITLIST_OFFERED           -> EXPIRED
WAITLISTED                 -> EXPIRED
CONFIRMED                  -> CANCELLED

CANCELLED/EXPIRED          -> PENDING_EMAIL_CONFIRMATION
                              when rejoining is eligible and participant.email_verified_at IS NULL
CANCELLED/EXPIRED          -> PENDING_DECLARATION
                              when rejoining is eligible, participant is verified, and a place is allocated
CANCELLED/EXPIRED          -> WAITLISTED
                              when rejoining is eligible, participant is verified, and no place is available
```

A restart must run inside the same capacity transaction and queue allocator as a
first-time registration. It may never leapfrog an existing waiting list and may never
land directly on `CONFIRMED`.

`WAITLISTED -> EXPIRED` is performed by registration maintenance once a scheduled event has
started, with `expiry_reason = EVENT_STARTED`. No message is sent for it.

`PENDING_DECLARATION -> EXPIRED` with `expiry_reason = DECLARATION_HOLD_LAPSED` happens only
when the place is wanted, and to as many holds as are wanted: `wanted = waiting - free`
places, released oldest deadline first, or every hold once the event has started or is
`COMPLETED` (`DECISIONS.md` §160) — and, on a capped event with «Eliberează singur locurile nesemnate la
termen» ticked (`events.release_unsigned_at_deadline`, §914), once at the participation window's deadline
(when it is before the start): every hold that holds a counted place and is past its own deadline, whoever
waits, never a special guest's or one whose first email is still queued; the places go to nobody by
themselves («Locurile libere le dau doar eu» is ticked in the same transaction). The person whose hold is
released to somebody who wanted the place, or at that deadline, is emailed, once per lapsed hold
(`DECLARATION_HOLD_EXPIRED`, §638); a hold the start or a `COMPLETED` event releases is not. Otherwise the hold outlives its deadline and the declaration
is signed online, or on paper at the desk, at any time before the start; a row the start
expired is re-allocated by `confirmByStaff` rather than refused, so the desk still confirms
it while a place is free. `WAITLIST_OFFERED -> EXPIRED` happens at the offer's deadline
regardless — an offer is a promise to the queue.

A `CANCELLED` event's holds are left standing (§331), started or not: no declaration hold is
released, no lapsed offer is written as expired, no waiting-list entry is closed at the start
and nobody is offered a place. The registrations keep their status as the record of who had
entered, and a race put back on finds its queue where it left it. Every read still counts an
offer past its deadline as lapsed, so nothing is overbooked by the rows staying as they were.

`WAITLISTED -> PENDING_DECLARATION` is the one move out of the line that is not an offer, and
`WAITLIST_OFFERED -> PENDING_DECLARATION` the one way an offer ends other than signed, cancelled or
lapsed; both exist for one reason (§643): an Administrator puts a waiting runner, or one holding an
open offer, on «Lista de invitați speciali» (the special guests list; «Lista ascunsă» as §647 named it), which consumes no place, so the allocator gives them one at once — a
declaration to sign with the ordinary deadline and email. An offer kept as an offer would lapse at the
line's short deadline, as every offer does, and end the registration; the offer's queued email never
tried is withdrawn, and its link is replaced by the declaration's when that email leaves (§619). The
allocator guards both on the column (`fromStatuses` excludes `WAITLISTED` and `WAITLIST_OFFERED`
unless the row is outside), so a counted place still reaches the line only as an offer, and an offer
of one is signed, cancelled or lapses.

Any other transition requires explicit reviewed rule.

### 10.6 Capacity

For `capacity IS NOT NULL`:

```text
occupied =
  confirmed registrations
  + PENDING_DECLARATION holds (kept past their deadline while nobody waits — §160)
  + unexpired WAITLIST_OFFERED holds
  (each term: registrations NOT marked outside_capacity)
  + live invitations NOT sent outside_capacity, before their deadline (§647)

publicDirectAvailability =
  max((capacity - places kept for the club) - occupied - eligible WAITLISTED registrations, 0)
```

Rules:

- a registration on «Lista de invitați speciali» (the special guests list; `registrations.outside_capacity`, which keeps its
  name — §647 and the special guests' rename changed only the words) consumes no place, §643 — in no term of the formula, in any
  state; the one explicit exclusion, on that audited column only (`kind` stays in no condition,
  §12.6). Nobody is put on it while the event's «Folosește lista de invitați speciali» is off (§647; taking
  somebody off is always open), and the event's two public-count ticks change no term here: the
  special guests list never enters `occupied`, the places line or the free places. Such a row is given its place directly by the allocator whatever the counts, is never
  waitlisted and never offered anything, and no stale-hold sweep releases its hold for somebody
  waiting (it holds no counted place); it expires at the start like any hold — never an offer's
  lapse, because an open offer marked outside becomes that declaration hold at once (§10.5). Marking
  a row that holds a counted place releases it under the event lock and the ordinary refill follows;
  unmarking serves the line first and then needs `occupied < capacity` under the lock; a restart of a
  cancelled or expired row through the form clears the mark;
- while the door is shut — the site's public name answers «no such name» on two probes at least ten
  minutes apart, or no scheduler call arrives for longer than the pinger's own threshold — the
  maintenance job moves every hold, offer, reservation, invitation and link deadline that was running
  later by the time the door was shut: while a `dns` window is open, on every real run by the time
  since the run before (so none reads as lapsed, and the sweeps are held too); a `pings` window, seen
  once it is over, in one step and only what was running inside it (a deadline written after it ended
  is not moved; one written inside it by what was left of it), recorded once however many runs read
  it at once. Capped by «Termene» (`outageGraceMaxHours`; 0 switches the moving off,
  the windows are still recorded and announced) and as the allocator caps it, under the event lock,
  compare-and-set, each link's live token in lockstep, audited with no actor (`DECISIONS.md` §657,
  `registrations/outage-grace.ts`); this is the one move of an invitation's deadline while somebody
  waits. A claim whose deadline passed while the door was shut is revived only while its counted place
  is still free, counted again under the lock (`occupied ≤ capacity`): otherwise its deadline is put
  back, it lapses as it would have, it is audited (`registration.not_revived_for_outage`,
  `event.invitation_not_revived_for_outage`) and named to the Administrators — and so is a claim the
  allocator had already lapsed inside the window before the run (an offer or a declaration hold made
  `EXPIRED`, a family's reservation cleared, an invitation stamped expired, an address link ended),
  read under the same lock and left as it is (`lapsedBy: "allocator"`), never revived. The job never marks a
  row outside the places and never raises a capacity — a supplementary place needs an Administrator's
  confirmed press (§642), a row that consumes no place an Administrator's verb under the event's
  own switch (§643, §648) — so the Administrator re-seats them, if anybody does, with the verb the
  claim's state has now: «Trimite-i oferta» once the person is back on the waiting list (a lapsed
  offer, declaration hold or address link is `EXPIRED`: they register again first), «Dă-i un loc acum»
  for a family's address still unconfirmed, a new invitation for a guest; a family's cleared
  reservation is recognised by `registrations.reservation_lapsed_at` and judged by
  `reservation_lapsed_from` (the deadline that lapsed), which `expireStaleHolds` writes in the
  statement that clears it, never by `updated_at` nor by its sitting's `reserved_until`;
- an invitation by email (`event_invitations`, §647) holds one counted place from the send until it is
  accepted, withdrawn or its deadline passes — the deadline compared on every read, so the place is free
  the instant it passes — unless it was sent «Pe lista de invitați speciali» (`outside_capacity`). It is the club's choice, like a
  family's reservation (§543): **never released for somebody waiting before its deadline**, only at the
  deadline (the sweep stamps it and offers the place to the line) or at «Retrage» — and that deadline
  is never moved later while anyone eligible waits: «Retrimite» re-issues the link and the email and keeps
  it (the special guests list, holding no counted place, may be extended). **A place free for an
  invitation is one free after everyone eligible who waits** — `max(capacity - occupied - eligible
  WAITLISTED, 0)` (`invitationFreePlaces`), whatever «Oferte automate» says and whether the registration
  has closed: with offers off (§615) or after the close nobody is offered the free place on the send's
  way, yet it is still the waiting row's, never an invitation's. The line claims only the site's places (§914):
  with places kept for the club the rule is `max(capacity - occupied - min(waiting, max(capacity - K - occupied, 0)), 0)`,
  so a kept place nobody holds is an invitation's with no supplementary place while the public line waits. Each invitation that needs a counted
  place and finds none free in that sense — a full race, or anyone waiting — adds one supplementary place,
  under the rule of the bullet below, or the send is refused. At the
  acceptance the allocator seats the registration in the invitation's place while the invitation still
  counts, then marks it accepted, in one transaction: the count moves from the invitation to the
  declaration hold with no instant where the place is free; an invitation never takes a lapsed
  declaration hold's place (§160) — that runner may still sign. A registration of the invited address
  that reaches its place by another route — the public form's confirmation, a staff entry, the desk, a
  restart, «Dă-i un loc acum» — takes the invitation's place over in the same way and marks it accepted,
  so no place stays held in the name of somebody already seated;
- «Locurile libere le dau doar eu» (`events.free_places_by_offer_only`, off by default; `DECISIONS.md` §906): one
  condition in the allocator's opening (`placeForNewcomer`), on the entry's channel and never on `kind` — a
  **public** entry (the public form, its link for another person, a family's form, a restart through it, and
  the address confirmation of a row the public form wrote) joins the waiting list beside a free place, as when
  somebody waits (§615), or is refused like a full race when the line takes nobody (§348); every staff verb
  is as before. The formula is untouched: the switch only ever narrows who takes a free place, so it can never
  seat one too many. While it is on, nothing is offered by itself either, whatever `waitlist_auto_offer` says
  (`domain/waitlist.ts#offersOnItsOwn`, read by `fillAvailableSpots`' one gate): every free place is the staff's
  to give. On an uncapped event the switch changes nothing;
- «Locuri păstrate pentru club» (`events.places_kept_for_club`, K, 0 by default, at most the capacity; `DECISIONS.md` §914):
  a threshold on the same channel, never on `kind` and never a second formula (`domain/kept-places.ts`). A **public** entry
  takes a place only while fewer than `capacity − K` are taken, and the line's automatic offers fill places only up to
  `capacity − K`; every staff verb — the staff entry and the desk (still behind anybody waiting, §615/§872), «Trimite-i
  oferta», «Oferă-i un loc acum», «Dă-i un loc acum», «Mută pe lista oficială», «Dă-i un loc», an invitation — counts against
  the whole capacity, so a kept place is given with no supplementary place while one is free (§642's place only when nothing
  at all is free). A place freed while `capacity − K` or more are taken stays the club's, a public runner's cancellation
  included. The site announces `capacity − K` places and nothing public names the reserve. K can only lower the number a
  public entry and the automatic offers are compared with, so it can never seat one too many. On an uncapped event K is 0;
- the waiting list's limit (§348) is asked only of a registration that would stay in the line: «Oferă-i un loc
  acum», whose row is offered a place in the same transaction, is never refused by it, 0 included (§906);
  «Adaugă pe lista de așteptare» and «Mută pe lista oficială», which leave the person waiting, still are;
- «Anunță-mă când rămân N locuri» (`events.places_alert_at`, §906) is checked in the transaction of every
  allocator write (`allocateOrWaitlist`, `fillAvailableSpots`, a family's reservation, a send of invitations),
  under its lock: the Administrators are emailed once per crossing — down to N, then 0 — remembered in
  `places_alert_sent` and re-armed above N or by a save that changes N. It decides nothing about places;
- public count means places a new registrant can receive after active holds and existing waiting-list priority;
- every capacity-changing transaction expires stale holds and calls the queue allocator before giving a place to a later registration; a lapsed declaration hold is stale only as far as the queue wants its place — measured on the site's places for the line and a public newcomer (`capacity − K`, clamped at nought, so never more holds than people want places), never for a public newcomer while the club's kept places are in use, on the whole capacity for a staff newcomer (§914) — or once the event has started or is `COMPLETED` (`DECISIONS.md` §160) — a `CANCELLED` event's holds are left standing (§331) — and a registration that waits behind a kept hold is offered that place in the same transaction;
- «Eliberează singur locurile nesemnate la termen» (`events.release_unsigned_at_deadline`, off by default; `DECISIONS.md` §914): the first capacity-changing transaction at or after the participation window's deadline (strictly before the start) on a scheduled, capped event releases every counted declaration hold past its own deadline, whoever waits — not a special guest's, not one whose first email is queued, never an offer, a family's reservation or an invitation — writes the deadline it ran for (`events.unsigned_released_for`, no version bump) and ticks «Locurile libere le dau doar eu» (version + 1, audited `via: "deadline"`), so it offers and seats nobody; once per deadline, a moved deadline arms it again; a hold given or lapsing after it follows §160; it only moves holds to `EXPIRED` under the lock, so it adds no way past the capacity;
- event row lock or equivalent safe serialization protects capacity and FIFO allocation;
- public read may subtract eligible waiting entries as a conservative safeguard while maintenance is catching up, but it never mutates state;
- scheduled maintenance expires holds and allocates released places;
- increasing the site's places — a higher capacity, a cap lifted, or fewer places kept for the club — allocates the queue first, up to `capacity − K` (§147, §914);
- the capacity changes in four places only: the event editor's save, and an Administrator's
  press for one named person on a full event — «Trimite-i oferta» (also pressed as «Oferă-i un loc acum»,
  right after a vouched entry in its transaction, §888) or «Dă-i un loc acum» — which,
  when the dialog said so, its button named the added place and the form carried the capacity it
  named (`addPlace`, exactly the locked capacity + 1), adds exactly one supplementary place to that
  one event row under the event lock, in the transaction whose offer or place then occupies it,
  audited with who and for whom (`DECISIONS.md` §642) — never the allocator on its own, and never a
  press that did not confirm it: one made through the plain question on a race that filled since the
  page was read is refused (`SUPPLEMENTARY_PLACE_UNCONFIRMED`) and writes nothing; and a send of
  invitations (§647), which adds one place per invitation that finds none free, only when the form
  carried exactly the locked capacity plus that number (`invitationRaises`), each raise audited with
  the invitation it is for;
- decreasing capacity below occupied places is rejected, the refusal saying the places taken by kind (§914); the places kept
  for the club are never more than the capacity, refused naming the box (and the date of a series);
- every change of the capacity or of the places kept is written as an audit row in the save's own transaction —
  `event.capacity_changed` `{from, to, occupied, offered, via, reason?, version}` and `event.places_kept_changed`
  `{from, to, via, reason?, version}` — from the editor, a series, an import, a create, a duplicate and the dates a series
  makes (no actor), and the supplementary places' rows carry `version`, `occupied` and the offer's `via` (§914);
- no cached free count is a source of truth;
- no capacity or queue decision may depend on the maintenance job having run; every read
  and every capacity-changing transaction evaluates offer expiry against the current time, and
  a declaration hold by its status — the allocator is what releases one (§160);
- DB integration tests prove no overbooking and no queue leapfrogging.

### 10.7 Waiting list

- only capped/internal/full/open events;
- email confirmed before active waitlist;
- FIFO by `waitlisted_at`, then stable ID;
- existing eligible waiting entries always have priority over later direct registrations — on the site's places: a place kept for the club (§914) is the staff's to give, an invitation's included;
- one active registration per runner per participant/event (§389: a family on one address, up to the club's limit per address; the runner is keyed by `name_key`, `foldName` of `registered_name`);
- promotion creates `WAITLIST_OFFERED` and `hold_expires_at`;
- offer deadline: the club's offer window ("Termene", §377; 24 h by default), capped by close/start — an Administrator's chosen offer («Trimite-i oferta») by the start alone (§642);
- signing declaration confirms;
- decline/cancel/expiry releases hold;
- expiry leaves active queue; user may rejoin at end;
- default Admin action promotes next;
- exceptional selected promotion requires reason/audit;
- parallel workers use locking/constraints to prevent duplicate offer.

### 10.8 Declaration

V1 internal registration requires approved declaration version.

- immutable version after use;
- localized title/body;
- deterministic content SHA-256 over canonical serialized JSON;
- participant sees exact version;
- acceptance requires explicit checkbox + typed full name, which must be the declarant's own — the registered name, or the parent's or guardian's for a minor — compared after folding case, whitespace, diacritics, typographic punctuation and invisible characters, and refused otherwise before anything is recorded (`DECISIONS.md` §314);
- acceptance requires the registration to hold every answer the public form requires of that person (`registrations/missing-answers.ts`, read off the form's own schema) — a staff entry or a line of the internal list moved onto the official one holds a name and an address, so the declaration's page asks the rest above the signature and saves them as the person's own in the signature's transaction; `signDeclaration` refuses any signature while one is missing, naming them. Never filled in by default and never by staff for the person; after a confirmation the manage link completes them, the declaration untouched (`DECISIONS.md` §905). On a staff row, while no declaration is signed, the same page draws the name the club typed, prefilled, for the person to check and correct as on the form; it is saved in that same transaction, and the signature is checked against the name it leaves — never from the manage link, never on a public row, never under a signed declaration (`DECISIONS.md` §907);
- acceptance stores version/hash/locale/name/server timestamp;
- no raw IP/user-agent stored by default — the one exception is the trace of an **electronic** signature (§771, the owner, 2026-10-14): the caller's IP address and browser at the moment the typed name was posted (`declaration_acceptances.ip` / `user_agent`, and the same on a group run's declaration, on the volunteer agreement's and its guardian's acceptance, and on a raffle sign-up's acceptance of «Regulamentul tombolei», `event_raffle_entries`, §984), written only at an electronic acceptance (the race's email link, a group run's page, the volunteer's form or link, the guardian's link, the raffle's card on the manage link and its public form) — never with `PAPER`, nor at the desk or by the organizers, whatever the caller passes (`signature-trace.ts#traceColumns`) —, read from the request's headers by the action (`readSignatureTrace`, never a form box), kept as long as the row and deleted with it, printed small under the signature of the PDF, listed in «Toate datele unei persoane», and named in the privacy notice's template (the declaration's, the group run's and the volunteers' paragraphs);
- staff cannot sign on participant's behalf;
- do not label as qualified electronic signature;
- exact wording/effect approved by human/legal owner;
- a version that still holds a `<PLACEHOLDER>` — a club fact the environment did not give, or a club choice `club/legal.json` does not say — is never approved: `approveVersion` refuses it on the server (§884).

### 10.9 Public runner profile

- one profile per verified participant;
- private by default;
- manage through email action session;
- public fields: display name, short plain-text bio, slug, allowlisted social URLs;
- no email/registration/declaration/private fields;
- no participant-uploaded image in V1;
- Admin moderation/unpublish;
- excluded from the sitemap and from any directory, and served with `noindex, nofollow`;
- Strava is outbound link only, no API/token/activity sync.

**Built first, for the club's members (§1176):** «Profilul meu de alergător», `src/modules/runner-profile/`, at `/ro/alergatori/<address>`.
Where it says something else than the list above, it is what holds for that page:

- one per account that opens the members' zone, made by its owner's first save and kept to themselves until they choose: only them, the
  club's members, or anyone with the link. The Administrators do not read a page kept to oneself;
- on it, the account's name, with the picture its owner put beside it (§1196), and the races they ticked: those run, each with what they
  wrote of it — the time, the distance, the elevation, the pace, the kind, the personal best, their run's address on strava.com, the
  race's page — and one picture they uploaded, and those still ahead, what is wanted of one only by its own tick (§1183); and, by one
  tick of theirs, the last workouts they put in themselves and did, the day, the kind, the kilometres and the time alone (§1196). Never an
  email address, a registration, anything else of a workout, one still ahead, or a number read from their Strava account or their watch
  (§1172);
- a 404 for whoever may not read it; a visitor signed out at a page of the members' is asked to sign in, and not told whose it is;
- read at every request, never cached, never in the sitemap, `noindex, nofollow`, under a prefix `robots.txt` disallows;
- an Administrator stops it with a reason its owner reads and lets it go again, both audited;
- nothing of it is asked, kept or shown before the privacy notice in force names `{{runnerProfile}}` (BR-REQ-053-01), the picture beside
  the name before it names `{{memberPicture}}`, the workouts before `{{profileWorkouts}}`; hiding the page, clearing the tick and
  deleting a race or a picture work whatever the notice says.

Supported providers:

```ts
type SocialProvider =
  | "STRAVA"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TIKTOK"
  | "YOUTUBE"
  | "WEBSITE";
```

Validate HTTPS and provider host allowlist. Render safe external links with `rel="noopener noreferrer nofollow"`.

### 10.10 Public participant list

The event page MAY publish who is coming. It is a disclosure of personal data, and every rule
below exists because of that (BR-BUS-039, BR-REQ-039-01).

- `events.participant_list_visibility` is `HIDDEN` by default and MUST stay the default for
  every new and every duplicated event. A copy never inherits it: the decision was made about
  the people who entered the original;
- `NAMES` is refused unless `registration_mode = INTERNAL`, in the service and again as a CHECK.
  For `NONE` there is nobody to list; for `EXTERNAL` the entrants are another organizer's;
- the published set is exactly `status = CONFIRMED AND kind = 'REAL' AND list_opt_out = false AND NOT
  ((elite OR ambassador) AND elite_hidden_from_site)` (the last clause the Administrator's «Apare pe site» on an
  elite or an ambassador, which only hides, §910, §948), ordered by `confirmed_at` then `id`. The public list shows the display name and club of registrations that ticked «Vreau să apar»: the confirmed always. Only while the privacy notice in force names `{{participantListStates}}` in every language (`describesListStates`, §396) does it also show the pending (`PENDING_DECLARATION`, `WAITLIST_OFFERED`) and the waiting list, each with its state word and without a position. The waiting list shows only when the event's «Lista de așteptare e publică» (`events.waitlist_public`, off by default, stored true only beside `NAMES`; §628) is on as well — a narrowing on top of the notice's gates, never a way round them. How many wait is a separate switch, «Arată public câți așteaptă» (`events.waitlist_count_public`, on by default; §634): off, the card, the page and each waiting person's own page and email say no count of the line and no place in it; it hides a number, never a name, and opens nothing of the list. «Arată public numărătoarea» (`events.participant_count_public`, on by default; §648, §668) hides every number at once: off, «Cine vine» says only the names, and the event's public pages — the page, its card, hero, calendar and series card, the register page — say no number derived from its capacity or its registrations: no places line, no free places, no capacity, no room, no offered or waiting count; only whether places are left, the race is full, the waiting list is open or full, or places are given from it. The waiting count's switch sits under it in the editor (§669): off, each waiting person's own page, «Toate înscrierile mele», email and «Ce îi spui» say no count of the line and no place in it either, whatever «Arată public câți așteaptă» says (`waitlistCountShown`). It never shows `PENDING_EMAIL_CONFIRMATION`, `CANCELLED`, `EXPIRED` or `TEST` rows, and never the raw lifecycle state;
- the club column is free text the person typed, so it is shown by the event's `public_list_club`
  («Clubul pe lista publică», `DECISIONS.md` §753 and §756, amending §32/§143/§396): `members_only`
  (the default for every event, existing ones included) fills the cell with the club's own name
  (`CLUB_NAME`) for every registration whose typed club names the club (`namesTheClub`), whoever
  typed it — an account on «Echipa» is no condition (§756) — and every other cell is blank; the
  column is not drawn when no row holds a value. The typed text is turned into the club's name or
  into nothing before the row is cached or drawn, so it never reaches the page. Membership alone
  shows nothing: a member who typed nothing or another club gets a blank cell. `as_typed` is the
  list as it was; `hidden` draws no column. The backoffice, the exports, the desk and the bibs keep
  the typed club;
- `registrations.list_opt_out` is the participant's own answer, the opposite of the tick "I want
  to appear on the participants & results list" (`DECISIONS.md` §143, §570: one tick for the list
  and, once they are published, the results): no tick, no listing. Asked on the
  form of an event whose list is switched on (§85); switching a list on later means asking the
  people already registered, because a question nobody put to that person cannot be answered
  on their behalf;
- the person may also say it at the race-day desk, and a desk role records it (`DECISIONS.md` §1017, amending
  §143, §910 and §1004; the owner, 2026-11-20: «dacă cineva are semnul ăsta de „Anonim” trebuie să îl pot
  schimba în „Cu nume” la click, dar cu acordul lor»). The desk row's eye — «Anonim» / «Cu nume» — is a press
  for every role that works the desk (`canRecordListWishAtDesk`), asked first, naming the person — a minor's
  parent or guardian answers for them — and what follows. It writes the person's own `list_opt_out`, as their
  own doors do (`list-consent.ts#listChoiceColumns`), and, showing, on a registration under a notice older than
  the first that described the results while §879's question is put, the results' name their own page would
  record — one transaction, one `registration.list_consent_changed` row with the door `DESK` and the staff
  member who recorded it as the actor, never the name. Showing tells the person at once by email
  (`LIST_CONSENT_RECORDED`, carrying the `LIST_CONSENT` one-tap way back); hiding emails nobody. Never on a
  row that is over, on a closed desk, or while the address was never confirmed — the email would go where
  nobody vouched for it. A name the club hid stays hidden: the press changes the person's wish and nothing
  else. Otherwise no staff member ticks the list for a person;
- it MUST NOT be switched on until the approved privacy notice describes the disclosure. The
  sample notice carries the paragraph with the club's facts as placeholders (§29,
  `DECISIONS.md` §29);
- a race's published results (§810) follow the same rule with one exception: a runner the club typed
  by hand (no registration, so no tick) is named only while a staff member recorded on the line that
  the person agreed — for a minor, that the parent or guardian did — with the actor and the moment on
  the row and in the audit trail (`event_results.name_agreed_at`, `publicResultName`), and never when
  a confirmed registration holds the number: a registered runner's name follows their own tick, never
  a staff mark;
- a race's results may be ticked public before the race (§985, the owner, 2026-11-18: «public from the
  start»): «Clasament» says «Public de la start» with the start's day and hour, and nothing is shown
  before the event's start — the public read, the cached read, the section, the listing's chip and the
  page's hold all wait for `startsAt` (`results/domain/results-open.ts#resultsOnShow`,
  `resultsClockInstants`); from the start every stored row shows as it is saved, the «Publicat …» line
  naming the start (`domain/from-start.ts`). While the race runs — the start until its end, or six hours
  for a race saved without one (`domain/live-window.ts`) — `ResultsLiveRefresh` refreshes the open page
  every 30 seconds while the tab is visible and stops at the window's end, decided from the event's row
  alone (the tick as saved, `resultsTicked`), so a page opened before the first finish refreshes too,
  silently, and a page opened before the start carries it hidden and armed to the start, asking nothing
  until then (one timer, re-armed at most once a day): the one public island that asks the server again
  on a timer (§577), named in `tests/unit/config/idle-client.test.ts`. A
  refresh is a CDN request for an anonymous visitor at the bare address, but a full server render each
  time for a signed-in tab or an address with a query the page reads (the live twin, §549). Who is
  named does not change; «Clasament»
  says why a line is «Participant #…» from the same input (`domain/public-name-reason.ts`, one rule with
  `publicResultName`);
- a race's names leave its results with the public list's period, and the ranking stays on the page by
  race number alone (§1153, the owner, 2026-12-28): every row «Participant #bib», with no name, no Strava
  link and no «Comentariu public», whatever was ticked and whatever «Toate numele» says, until three
  years from the start — **only while** the privacy notice in force names `{{resultsByNumber}}` beside
  `{{results}}` in every language (`describesResultsByNumber`). Under any other notice the whole ranking
  closes with the list, as that notice says. One function decides it for the section, the chip, the read
  and the backoffice (`results/domain/results-open.ts#resultsShownAt`), and an answer cached before the
  closing loses its names when it is drawn after it (`withoutNames`);
- a race's elite runners (§910, the owner, 2026-11-04: per elite, «Apare în clasament» and «Apare pe
  site»): a registration marked «Elită» (§897) is named by its own tick and nothing else — the
  Administrator's «Apare pe site» on it only hides. Unticked (`registrations.elite_hidden_from_site`,
  read only while `elite` is true), the public list and the published results read the registration
  as one that did not tick: a «Participant (nume ascuns)» row while confirmed, no row while pending or
  waiting, «Participant #bib» in the results (`namedOnPublicList`, `tickedForTheSite`); ticked, nothing
  is overridden. A line of the race's elite list (§895) — a name to print, not a registration — is named
  under «Elitele cursei», below «Cine vine» and inside its gates, only while the event's list is on and
  only once the Administrator ticked its «Apare pe site» (`event_elite_entries.on_site`, off by default;
  the card says it is ticked only with the person's agreement, and asks first, naming them): the name
  and the number, nothing else (`listPublicEliteEntries`). «Apare în clasament» unticked
  (`event_elite_entries.in_results`, `registrations.elite_hidden_from_results`) runs the elite hors
  concours: out of the published results and of everybody's position, still on «Clasament», marked.
  A registration marked «Ambasador» (§948) — the club's own label, its bib as any other — has the same
  pair of ticks, in the same two columns, read while `elite` or `ambassador` is true: one pair whichever
  mark the registration wears, and a staff tick still only hides. The mark itself is on no public page;
- an event's volunteers (§821, amending §754) follow the same rule, with their own two ticks: the club's
  «Lista voluntarilor e publică pe pagina evenimentului» (`events.volunteers_list_public`, off by default)
  and each volunteer's «Vreau să apar pe lista publică a voluntarilor» (`event_volunteers.list_opt_in`).
  The page's card «Voluntarii» names only a CONFIRMED volunteer, an adult, whose tick was given under a
  privacy notice that already described `{{volunteersList}}` (`event_volunteers.list_opt_in_notice_version`,
  its own column: never the sign-up's consent record, `privacy_notice_version`); it shows the name and the
  role the organizers gave, never an address, a phone or a city, and counts everyone else («și încă N»). A
  volunteer under eighteen is counted and never named: the guardian's acceptance covers the agreement, not a
  disclosure, until the owner and counsel decide how a guardian consents to it. The rows go thirty days
  after the event, and the page with them. The club's tick travels with a copy and with the event's file
  because each volunteer ticks on the copy for themselves — the one place a copy inherits a public switch;
  `readPublicVolunteersList` selects the name, the tick's notice version, the age and the guardian's name
  (to keep a minor off) and nothing else;
- `tests/privacy/public-surface.test.ts` is where these are asserted. That file may be extended
  and MUST NOT be weakened.

### 10.11 The finish line: «Cronometrare»

A race's finishers are recorded at the line on «Cronometrare» (`/admin/checkin/cronometrare`, the third of «Ziua
cursei»'s tabs — «Prezența», «Clasament», «Cronometrare», «Tombolă», «Lucruri de adus», a row that scrolls on a phone —,
`DECISIONS.md` §986, in the place of §850's «Sosire», whose address now sends its reader on). The results
themselves are §808's: one row per race number, ranked from the live answers, published only by an Administrator.

- **Who.** Every staff role that works the desk records a finish and undoes its own press (`canRecordFinishes`, defined
  as `canWorkTheDesk`: the desk Volunteer included, never a member); «Start», «Clasament», its corrections, its deletes,
  its import and «Istoricul sosirilor» stay `canEnterResults`' (the Organizer and the Administrators). Asserted at the
  page, at each action's door and again in the service (BR-REQ-060-01). The page shows a number, a name and a time —
  what the desk already shows — never an address.
- **The gun.** `results.ts#gunOf` = `events.race_gun_at` (the «Start» an organizer pressed, `setRaceGun`) ?? the planned
  `race_starts_at` ?? `starts_at`, read by the results alone — the public page, the checkpoints' limits, the emails,
  iCal and the editor keep the planned times. «Start» may be pressed from three hours before the planned gun to six
  after (`RACE_GUN_WINDOW`), moved by a second press and taken off by «Anulează startul» only while no «Sosit» result is
  stored (`RACE_GUN_FIXED`); its moment is the tap when the server hears it at most ten seconds later (and at most five
  seconds ahead of its clock), else the server's own (`raceGunMoment`). A press is never doubled into a second «Start»:
  the button is busy while its press is on its way (`ui/RaceGunPress.tsx`), and the organizer's own «Start» heard again
  within ten seconds of theirs is answered with the gun as it stands, nothing written (`raceGunRepeats`, `?gun=repeat`).
  A «Start» moves only the gun its page saw: the form says it (`seenGunAtMs`, empty for none), and one whose page saw
  another than the gun stored — another organizer's press since — is refused (`RACE_GUN_CHANGED`), nothing written, the
  page drawn again saying who gave the start and when.
  Audited `event.race_gun_set` / `event.race_gun_cleared` with the instants alone; no email; no public cache.
- **The clock.** The islands stamp on the server's clock read through the phone's **wall clock** (`Date.now()`, which
  keeps time while the screen is locked — `performance.now()` does not on most phones) plus an offset measured over a
  round trip as NTP measures one: the clock's own question as the page wakes (`readFinishClockAction`, again every time
  it is shown, comes back from the browser's memory or finds its signal) and every answer, each carrying the server's
  instants at the arrival and at the answer (`domain/finish-line.ts#sampleOfRoundTrip`, `betterSample`;
  `ui/server-clock.ts`, kept on the phone for half a day). The page's own `now` is read after every read and only seeds
  it. **The clock's question carries the gun** (`results.ts#readFinishGun`, one query on the event's row behind
  `canRecordFinishes`, with who pressed «Start» and whether a «Sosit» is stored): «Start» is pressed on the organizer's
  phone, so a volunteer's page drawn before it learns of it from the next question — asked, besides, every thirty seconds
  while the page is shown and no finisher is stored on any phone (`FINISH_GUN_ASK_MS`, `gunFixed`), never after —, and
  the line counts from the newer of that gun and the last press's answer (`lineGun`): the gun's sentence above the clock,
  «De la start», «Cursa nu a pornit încă» and the paper times of waiting lines follow.
- **A press.** A number — typed, or an elite's button: a registration marked «Elită» with a number, or a line of the
  race's elite list, whose press writes a *typed* row with the line's name and number and nothing else of a person —
  stamped with the moment the island claims (`domain/finish-line.ts#finishStamp`: at least a second, at most the
  server's own time since the gun plus five seconds, within a day; a claim before the gun is refused as not started,
  never stamped with its arrival's time; the server's own time only for a claim ahead of its clock, or none), floored to
  the second; a press arriving more than a day and three hours after the gun is refused whatever it claims
  (`FINISH_ARRIVAL_GRACE_MS`). The island sends every press at once with its own id (`pressId`), keeps the unsent ones in
  that phone's `localStorage` for the event (every access in a `try`, the page working without it; every write reads the
  storage again first and the `storage` event brings another tab's writes in, so a second tab of the event writes over
  nothing; presses waiting under another event are named on the page, whose page alone sends them) and retries them in
  order — each the press of the account signed in when it was pressed, sent only from that account's page (the action
  answers `session` to another's), so the trail never names somebody who did not press. A press the server could not
  record (`failed`, logged) waits out a backoff while the ones after it go, and is tried again until the server answers
  it — never given up, a later press of its number waiting behind it; one whose request hangs, neither answered nor
  failed, is still awaited, and after ten seconds the line says the signal is weak (`FINISH_PRESS_SLOW_MS`); a site
  deployed under the page asks for a reload. **«⏱ Finish»** with the box empty keeps one moment a press, each account
  its own, each chip saying its age; the next number or elite takes the oldest — but a moment older than ten minutes
  (`KEPT_TIME_MAX_AGE_MS`, `staleKept`) is no bunch any more: it is dropped when the line is read or pressed, and one
  line says its time, to be written on paper. With anything typed in the box, «Finish» is the box's own press,
  exactly «Sosit»'s, and keeps no moment (`domain/finish-line.ts#finishPress`, §1027). A press the server answers
  recorded, and a moment kept, are said in the house's toast (`useToast`) for two and a half seconds — after the
  paint, polite, the newest in the place of the one shown (`FormNotice.lane`) and no tap landing on it
  (`passThrough`); a refusal, a duplicate, a press still waiting and a cancelled question toast nothing.
- **The same number twice.** The first stored wins and its row is never touched (`domain/finish-line.ts#pressMeets`). A
  retry — the same press sent again, known by its id in the trail's metadata (`results.ts#loadSavedPress`,
  `domain/finish-line.ts#savedPressOf`) — is answered as it was answered the first time and writes nothing, but a retry
  whose row is gone since (undone at the line, deleted on «Clasament») is refused `RESULT_PRESS_UNDONE`, «anulat între
  timp — vezi «Clasament»», never recorded again and never shown saved; only a press with no id (the plain form) is
  guessed a retry by the same actor at the same second. Any other press of a number already
  «Sosit» is a duplicate: answered with who stored it and when, and written to the trail as
  `event_result.finish_duplicate` (`{ bibNumber, gunTimeMs, storedGunTimeMs, storedStatus, storedResultId, finishLine:
  true, pressId }`, the actor the row's own column), never as a refusal. **A decision of «Clasament» stays** the same way: a row
  «Descalificat» whoever presses it, and an «Abandon» or a «Neprezentat» written after the moment the press claims — only
  one written before it (a runner written off by mistake) becomes «Sosit». The event row's lock (`FOR NO KEY UPDATE`)
  serializes two presses at once; the unique indexes stand behind it (`tests/concurrency/finish-line.test.ts`).
- **Undo.** «Anulează» deletes a row its viewer's press at the line wrote in the last ten minutes (its
  `event_result.created` carries `finishLine` and the row's `resultId`), that nobody changed since (`created_at` =
  `updated_at`, `updated_by_staff_user_id` the viewer) and whose number nobody pressed again since (no
  `event_result.finish_duplicate` names it: `domain/finish-line.ts#undoTrailOf`, `mayUndo`); it ranks again and audits
  `event_result.deleted` with `{ …, finishLine: true, undo: true }`. Anything else — a row typed or imported on
  «Clasament» included — is `RESULT_UNDO_NOT_ALLOWED`, «Clasament»'s, and the viewer's own line says why when the
  number was pressed again. `writeRanking` never touches `updated_at`, so a re-rank is no change.
- **The history.** «Istoricul sosirilor», a fold on «Clasament» (`finish-history.ts`), reads every write of the race's
  results from `audit_logs` joined to `staff_users` — presses, duplicates, undos, «Clasament»'s created, changed and
  deleted rows, «Start» — newest first, naming who («cont șters» for an account gone) and from where; the trail stores a
  number and never a runner's name, and the line adds the name the number belongs to today, read live. Each line of
  «Clasament» says who last wrote it («introdus de» / «modificat de», `event_results.updated_by_staff_user_id`).
- **A recorded time chosen (§1012).** Under a line's «Timp», «Timpi la sosire» lists the times the line recorded for its
  number since the last reset — the presses' `finishLine` rows, an undone press left out (`domain/recorded-times.ts`), one
  query of the trail —, and «Folosește» (`canEnterResults`, asked first) makes one the line's «Sosit» time
  (`results.ts#chooseRecordedFinishTime`): only a time the trail holds for that number, read in the transaction
  (`RESULT_TIME_NOT_RECORDED` otherwise); never on a «Descalificat» line — no block drawn, `RESULT_DISQUALIFIED` on the
  server (`mayChooseRecordedTime`), «Abandon» and «Neprezentat» keep it —; guarded by the chosen line's own fingerprint
  (`resultLineFingerprint`, posted in the button's value): CONFLICT only when that line changed since the page was drawn,
  never for another number's arrival or another line's save — the big save keeps the whole list's —; the chip time and the
  note untouched, every place ranked again from the live rows, one audit row with `chosenFromHistory: true`.

MUST NOT: a finish recorded by a member or a page that only hides the box; a second write to a row a duplicate found
(the first stays); a press turning «Descalificat», or a decision later than its moment, into «Sosit»; an undo that leaves
a runner another press recorded without a time; a press recorded under another account than the one that pressed it;
stamping on `performance.now()`; a claim before the gun stamped with its arrival's time; a retry written to the trail a
second time; a retry recording again a press whose row was undone or deleted since; a press given up for a passing server
error; a press doubled into a second «Start»; a page left counting from a gun «Start» moved; a kept moment older than ten
minutes given to a number; the public page, an email or iCal counting from the pressed gun; a runner's name in the trail.

---

## 11. Mini CMS

### 11.1 Boundary

Custom CMS inside application. No arbitrary route/layout/content-type creation.

It does create, duplicate and remove *events*, which is the one content type that exists: every
column of `events` an organizer owns is editable through it, so `src/db/seeds/pilot.ts` is no
longer how an event is configured. The legal-document selection an internal event carries is a
choice among approved versions and never an edit of one.

Supported:

- articles/announcements;
- event translations/SEO fields;
- fixed static page keys;
- gallery translations/image text;
- media selection/upload.

Legal documents (privacy notice, terms, event declaration) are Admin-controlled
versioned content, not ordinary Author content. The backoffice **writes** them and never
**rewrites** them (`DECISIONS.md` §46, BR-REQ-053-02): an Administrator drafts a version, reads
it, approves it, and from that moment its words are fixed. A correction is the next version.

What must never happen is an edit to a version a participant has accepted — their acceptance
row points at those words, and changing them would leave every signature describing text nobody
agreed to. That is asserted in one place, `legal-documents/service.ts#assertStillADraft`, which
refuses an approved version, one with an acceptance, and one an event points at. The repository
exports no update, delete or approve function at all, so there is no way to a bare UPDATE that
skips it.

The seed and the migration path both still exist for the cases that want them — sample text
outside production (`DECISIONS.md` §29) and a migration where one is preferred
(`docs/RUNBOOKS.md` § Legal document version).

### 11.2 Editorial workflow

```text
DRAFT -> IN_REVIEW -> PUBLISHED -> ARCHIVED
```

- Author: create/edit own draft, submit review.
- Editor/Admin: edit all, return to draft, publish, unpublish, archive.
- Author cannot publish/edit Published.
- Editor/Admin may edit live content after explicit warning.
- **publishing is per event, not per locale** (`DECISIONS.md` §28, superseding the per-locale
  rule this line used to state). `editorial_status` lives on `events`; both languages go live
  together and come down together.
- PUBLISHED requires a complete translation in every locale the site serves — every field a
  public page renders, present in each. The transition refuses otherwise and names the language
  and the fields; a CHECK asserts only what one row can see honestly, because the rule reads a
  set of rows.
- no scheduled publication/comments/full history/live collaboration.

### 11.3 Tiptap contract

Use open-source Tiptap core only.

Canonical body is JSON produced by allowlisted schema. Required nodes/marks:

- document/paragraph/text;
- headings;
- text alignment on a paragraph or a heading — `align`, one of `left`, `center`, `right` and
  nothing else, absent meaning `left` so every stored body is unchanged. `justify` is
  deliberately excluded: justified text in a 320-pixel column is rivers of white space. Built
  2026-09-21, `DECISIONS.md` §213;
- bold/italic;
- link;
- bullet/ordered list/list item;
- blockquote;
- image — a block, never inline, whose `src` is one of this site's own stored variants
  (`/api/admin/media` answers it; the schema refuses any other address), with `alt` (empty
  until written — never the file name), `caption` (rendered as `<figcaption>`), `width` and
  `height` (the variant's) and `widthPercent` (100, 75, 50 or 33 — the share of the text
  column on a wide screen; always the full width on a phone). Built 2026-09-18,
  `DECISIONS.md` §72, §73. An event's short description is a body of this schema too
  (`event_translations.excerpt_json`), its words derived into the plain `excerpt` on save.
- youtube — a block holding an eleven-character video id and a `caption`, nothing else: never
  an address, never an iframe. The renderer builds the `youtube-nocookie.com` embed from the
  id behind a closed `<details>`, as the event's own film (§69), so a reader's page fetches
  nothing from Google until pressed; the editor turns a pasted YouTube address into the id
  and keeps the address nowhere. Built 2026-09-19, `DECISIONS.md` §110.

Rules:

- validate JSON on server;
- reject unknown nodes/marks/attributes;
- no raw HTML node, scripts, iframes, arbitrary embeds;
- render server-side/static through same allowlisted schema;
- derive plain text for excerpt/search/reading time where needed;
- do not store arbitrary client-generated HTML as authority;
- no paid Tiptap Cloud/collaboration/comments/AI extension;
- editor integrated with MUI and accessible keyboard controls.

**Built, for standing pages** (`DECISIONS.md` §58). `modules/content/rich-text` holds the three
parts this section requires and they are separate on purpose: `domain/schema.ts` is the allowlist
and the only thing that decides what may be stored, `ui/RichText.tsx` renders through it on the
server — a node type it has no case for cannot reach a page whatever is stored — and
`ui/RichTextEditor.tsx` is the one client island, which switches off everything StarterKit ships
beyond the list above. Bodies written before it existed are read through the same module and need
no migration. **Events write it too since 2026-09-18** (`DECISIONS.md` §71): each language's
"full description" is the same editor and the same allowlist, rendered on the event page in the
short description's own slot, directly under the title — the summary stands there only while the
full description has no words (§187) — the day's schedule, what to bring, where to park — and validated as
`body` in `translationFieldsSchema` on the way in. Legal documents keep the
plain-text shape, because `content_sha256` is published under a version number and computed over
it (§12.5).

### 11.4 Fixed pages

```text
ABOUT
HOME_INTRO
COMMUNITY_INTRO
CONTACT_INFO
```

CMS cannot create routes. Privacy, terms, and declarations are legal documents under
§12.5 and are not fixed pages.

### 11.5 Preview/concurrency/slugs

- staff-authorized preview only;
- selected locale/current draft;
- noindex/no sitemap/no public cache;
- optimistic integer `version` required on save;
- stale save returns conflict;
- slug unique per locale/type;
- editable before first publication;
- stable afterward unless Admin exceptional redirect plan.

### 11.6 AI-assisted content

AI output stays Draft and human reviewed. Never invent results, quotes, sponsors, safety instructions, or legal text. No automatic publication.

### 11.7 What is per language, and what is not

An event has two kinds of field, and the split is "would a translator change this?" rather than
"which screen shows it" (`DECISIONS.md` §36):

- **Per language** (`event_translations`): title, slug, excerpt, `seo_title`, `seo_description`,
  and the M5 body. These are writing, and a translator changes every one of them.
- **One value for the whole event** (`events`): everything factual, including
  `location_name`, `location_address`, `difficulty` and `cost_type`. A street address is
  identical word for word in both languages, and the meeting point, the difficulty and the cost
  are one decision the club made once. Asking for them twice was asking the same question twice.

Two of those four are closed sets rather than typed words, since migration `0018`:
`difficulty` is `EASY|MODERATE|HARD` and `cost_type` is `FREE|PAID`. For a fact with three
possible answers, free text bought nothing and cost the reader their own language — so these two
render translated, and the consequence below applies only to the meeting point and the street
address, which are names and cannot be anything but the club's own words. `cost_type` states
**whether** an event charges and deliberately not how much: an amount is a number, a currency and
usually a deadline, and it becomes its own column the day the club runs an event that needs one.

The accepted consequence, and it is a real one: the two name fields render on the English page in
the club's own words, so `/en/events/...` shows "Parcul Tractorul". That is **not** a
cross-locale fallback — nothing is borrowing the other language's row — and BR-REQ-040-02 is
unchanged: a locale with no translation is still a 404 and still never shows the other language's
*text*. It is a single value the club wrote once, and `tests/e2e/event-pages.spec.ts` asserts it
stays that way so nobody splits the columns back apart by accident.

`location_name` is required by `content/events/fields.ts` on every save and by `transitionEvent`
before publication. The column is nullable only so it could be added to rows that predate it.

---

## 12. Minimum data model (M1, including the M2 footprints)

Use PostgreSQL UUID primary keys unless accepted repository convention differs. Physical names `snake_case`.

### 12.1 Staff users

```text
staff_users
- id uuid PK
- zitadel_subject text UNIQUE null   -- Zitadel's immutable subject claim; null until first sign-in
- email text UNIQUE NOT NULL         -- lowercased; the allowlist key
- display_name text NOT NULL
- preferred_locale ro|en NOT NULL DEFAULT ro
- role AUTHOR|EDITOR|ADMIN NOT NULL
- invited_at timestamptz NOT NULL
- first_signed_in_at timestamptz null
- picture_asset_id uuid null          -- the picture beside their name (§1196); no foreign key, `media/references.ts` keeps the file
- created_at timestamptz
- updated_at timestamptz
```

Checks:

- `email = lower(email)`;
- a subject and a first sign-in are present together or not at all.

No passwords/provider tokens — Zitadel holds credentials, this table holds only the subject
claim it issues once someone signs in.

The column is `zitadel_subject`: staff authentication is Auth.js with the Zitadel OAuth
provider, and this table is the server-side allowlist regardless of what Zitadel asserts
(§13.1, `DECISIONS.md` §26).

The row is the invitation. An Administrator adds a colleague by email and role before that
person has ever signed in; the first sign-in binds the provider's subject to the waiting row.
No row, no access, whatever a provider asserts. There is no invitation email until the club's
sending domain exists — inventing one is forbidden by §1.2.

### 12.2 Participants

```text
participants
- id uuid PK
- delivery_email text NOT NULL
- normalized_email text NOT NULL
- canonical_email text UNIQUE NOT NULL
- canonicalization_version integer NOT NULL
- default_name text NOT NULL
- preferred_locale ro|en NOT NULL DEFAULT ro
- email_verified_at timestamptz null
- created_at timestamptz
- updated_at timestamptz
```

Do not index/log email beyond operational need. Admin search requires protected normalized/canonical indexes.

### 12.3 Events and races

```text
races
- id uuid PK
- slug_key text
- starts_at timestamptz
- timezone text NOT NULL DEFAULT Europe/Bucharest
- latitude numeric null
- longitude numeric null
- cover_media_asset_id uuid null
- created_by_staff_user_id uuid
- updated_by_staff_user_id uuid
- created_at timestamptz
- updated_at timestamptz

race_translations
- id
- race_id
- locale
- editorial_status
- title
- slug
- summary
- body_json jsonb
- seo_title, seo_description
- published_at null
- version integer
UNIQUE(race_id, locale)

events
- id uuid PK
- race_id uuid null            -- M1 footprint for M2; null for events with no siblings
- type                         -- GROUP_RUN|RACE|HIKE|COFFEE|MEETUP; §10.1, DECISIONS.md §61
- surface null                 -- ASPHALT|TRAIL|MIXED; null means the club has not said, or it is not run
- event_status
- editorial_status             -- publication, for the whole event: both locales go live together
- published_at timestamptz null -- first publication; never cleared, so slugs stay stable
- version integer              -- optimistic concurrency for the event row
- starts_at timestamptz          -- when the event begins; for a race, the gathering
- race_starts_at timestamptz null -- the gun time, when it differs from the event start
- race_gun_at timestamptz null    -- «Start» as pressed on «Cronometrare» (§986, §10.11), and race_gun_by_staff_user_id beside it; read by the results alone
- ends_at timestamptz null
- timezone text NOT NULL DEFAULT Europe/Bucharest
- map_url text null              -- the meeting point on a map: the organizer's own link, stored not assembled
- route_url text null            -- BR-REQ-011-01 criterion 8; where the run goes, not where it starts
- featured boolean NOT NULL DEFAULT false
- distance_meters integer null
- elevation_gain_meters integer null
- location_name text null       -- §11.7; one value for both languages, required before publishing
- location_address text null    -- §11.7
- difficulty EASY|MODERATE|HARD null   -- §11.7; null means the club has not said
- cost_type FREE|PAID null            -- §11.7; whether it charges, never how much
- capacity integer null
- places_kept_for_club integer NOT NULL DEFAULT 0  -- §10.6, §914; «Locuri păstrate pentru club», 0 to the capacity, 0 uncapped
- release_unsigned_at_deadline boolean NOT NULL DEFAULT false  -- §10.6, §914; never copied by a duplicate, a series or a repeat
- unsigned_released_for timestamptz null  -- §914; the deadline the release last ran for; a memory, no version bump, never exported
- registration_mode
- registration_opens_at timestamptz null
- registration_closes_at timestamptz null
- declaration_document_id uuid null   -- references a legal_documents row with key EVENT_DECLARATION
- external_provider text null
- external_registration_url text null
- participant_list_visibility HIDDEN|NAMES NOT NULL DEFAULT HIDDEN  -- §10.10; a disclosure, off by default
- waitlist_public boolean NOT NULL DEFAULT false  -- §10.10; «Lista de așteptare e publică», true only beside NAMES
- waitlist_count_public boolean NOT NULL DEFAULT true  -- §10.10; «Arată public câți așteaptă», the line's count on public surfaces; under participant_count_public (§669)
- participant_count_public boolean NOT NULL DEFAULT true  -- §10.10; «Arată public numărătoarea», every public number of the event (§668)
- public_list_club members_only|as_typed|hidden NOT NULL DEFAULT members_only  -- §10.10; «Clubul pe lista publică», what the list's «Club» column says
- volunteer_choices_max integer null  -- §951, amending §761; «Cel mult câte roluri poate bifa o persoană» on the public volunteers' form; null is any number; never copied by a duplicate, a series, a repeat or the event's file
- cover_media_asset_id uuid null
- volunteer_plan_media_asset_id uuid null  -- §17, §952; the picture of «Planul voluntarilor»: no FK, as the cover has none; counted by media/references.ts; never public, never copied by a series, a repeat or a duplicate, never in the event's file; sent only in VOLUNTEER_POINT (§16.3), read through the plan
- created_by_staff_user_id uuid
- updated_by_staff_user_id uuid
- created_at timestamptz
- updated_at timestamptz
```

Checks:

- when `race_id` is set, the event's type is `RACE`;
- end after start;
- the race start is not before `starts_at` and not after `ends_at` where one exists;
- `map_url` is https or null. It is the meeting point on a map, pasted by the organizer from
  whatever map they were looking at, and it is stored rather than built, because §8 forbids a
  hostname literal under `src/` and exempts no provider. `latitude` and `longitude` sat beside
  it until migration `0023` and are gone (`DECISIONS.md` §61): two decimal numbers typed by hand
  to produce a link the organizer could paste in one move, and the `SportsEvent` block no longer
  emits `geo` — a pin guessed from a place name is worse than no pin;
- `route_url` is https or null, and is **not** `map_url`. Where to turn up and where the run
  goes are two questions an event usually answers with two pages, so they are two columns
  (`DECISIONS.md` §49). It is a link and never an uploaded file while media storage is deferred
  (§17), it renders as its own labelled fact on the event page and on no listing card — the
  card is already one link and an anchor inside an anchor is invalid HTML — and duplicating an
  event carries it, because last year's race is run on last year's route;
- at most one event carries `featured`, enforced by a partial unique index rather than by
  application code — two featured events would leave the landing page choosing one arbitrarily;
- a PUBLISHED event has a `published_at`. The rest of "publishable" — a complete translation in
  every locale — cannot be a CHECK, because it reads rows in another table, and is asserted in
  `modules/content/events/service.ts#transitionEvent`;
- non-negative distance/elevation;
- positive capacity;
- places kept for the club nought or more, and never more than a capacity (`events_places_kept_*`, §914);
- close not before open/not after start for internal;
- capacity/declaration internal only;
- approved declaration required internal;
- external HTTPS/provider fields external only;
- `participant_list_visibility = NAMES` only on an INTERNAL event;
- `volunteer_choices_max` is null or a whole number from 1 to 20 (`events_volunteer_choices_max_range`;
  `DECISIONS.md` §951, amending §761). §761 lets a person tick every role they would do under «Ce ești
  dispus(ă) să faci»; this is the most they may tick, per event, and null — the default — is any number.
  It limits the **public** volunteers' form alone, whichever door the post came through (the page, an
  invitation's link, a member's session): the roles' help line says it, and `submitVolunteer` refuses a
  post that ticks more distinct roles — `VALIDATION_ERROR` naming `roleIds`, judged on the post and the
  event's row alone, before the «full» pass and before the repeat is looked for, with nothing written or
  emailed. The organizers' own entry and «Modifică» (`changeVolunteer`) are not limited, nor are the
  roles they give, and setting it changes nobody already listed. Whoever may manage volunteers sets it,
  in the «Voluntari» card's own form (`canManageVolunteers`, asserted by the action and by
  `setVolunteerChoicesMax`), audited with the old and the new value and never moving the event's version.

Indexes:

```text
(event_status, starts_at)
(editorial_status, starts_at)
(type, starts_at)
(registration_mode, starts_at)
```

### 12.4 Event translations

```text
event_translations
- id
- event_id
- locale
- slug
- title
- excerpt
- body_json jsonb
- cover_alt_text null
- seo_title null
- seo_description null
- author_staff_user_id null
- reviewed_by_staff_user_id null
- version integer
- created_at
- updated_at

UNIQUE(event_id, locale)
UNIQUE(locale, slug)
CHECK title and slug are non-blank, not merely NOT NULL
```

`editorial_status` and `published_at` are deliberately absent: publication moved to `events`
(`DECISIONS.md` §28). `location_name`, `location_address`, `difficulty_label` and `cost_text` were
here and are gone (migration `0017`, §11.7, `DECISIONS.md` §36) — the last two have since become
the `difficulty` and `cost_type` enums on `events` (migration `0018`): they were the same fact entered
twice rather than a translation of it, so they live on `events`, and `location_name` was the
CHECK's third clause. The columns outlived the code that read them by one release, which is what
§7.6 requires — for that release a rollback had to find a schema the previous code could still run
against.

What stays here is the language's own text — title, slug, excerpt, the two SEO fields and the M5
body — its author, and its own `version` for the save guard.

### 12.5 Legal documents

One versioning mechanism serves the privacy notice, the terms, and the event
declaration. Acceptance evidence hashes the same way for all three.

```text
legal_documents
- id
- key PRIVACY_NOTICE|TERMS|EVENT_DECLARATION|EVENT_DECLARATION_ROAD|GROUP_RUN_DECLARATION_ASPHALT
      |GROUP_RUN_DECLARATION_TRAIL|VOLUNTEER_AGREEMENT|RAFFLE_RULES|STAFF_DATA_AGREEMENT
- version integer
- effective_at
- is_approved boolean
- content_sha256 text
- created_by_staff_user_id
- approved_by_staff_user_id null
- created_at

UNIQUE(key, version)

legal_document_translations
- id
- legal_document_id
- locale
- title
- body_json jsonb
- created_at

UNIQUE(legal_document_id, locale)
```

A version referenced by an acceptance is immutable. Exactly one approved version per key
is current at a given time, resolved by `effective_at`. The public legal routes render
the current approved version for the requested locale.

**«Regulamentul tombolei»** (`RAFFLE_RULES`, 2026-11-18, `DECISIONS.md` §984; added by a migration of its own, `0216`,
because PostgreSQL cannot use an enum value in the transaction that adds it) is what a person accepts to sign up for an
event's raffle «Cu înscriere separată» (§15.11): one text for every raffle, the platform's template in both languages
(`templates/raffle-rules.ts` — the organiser, who may take part, how to sign up, the draw, the prizes, the winners, the
data, withdrawal, disputes), the club's four facts as visible `<PLACEHOLDER>`s and the event's as merge fields filled at
the acceptance (`{{event}}`, `{{eventDate}}`, `{{eventLocation}}` and `{{raffleGroups}}`, the groups the event ticks).
Approved in `/admin/legal` like the volunteer agreement, its own group there; seeded outside production as a sample under
the not-approved banner (`yarn db:seed:legal` too), never in production. An acceptance keeps the version, the moment, the
language, `signedTextHash` over the text with its blanks filled and the blanks themselves (`event_raffle_entries`), and is
one more reliance on the version (`ON DELETE RESTRICT`, counted on the legal list). No door of the raffle's sign-up opens
until a version is in force in every language **and** the privacy notice in force names `{{raffle}}` in every language
(`describesRaffle`, `noticeDescribesRaffle`, the cached twins in `public-cache/reads.ts`); «Din oficiu» needs neither.

**«Angajament de confidențialitate și protecția datelor pentru echipă»** (`STAFF_DATA_AGREEMENT`, 2026-11-19, `DECISIONS.md`
§1006; its value and its acceptances' table in migration `0221`, which names the value nowhere else) is what every colleague
below the Administrator accepts — at every sign-in since §1026 (migration `0226`), and again for a new version — before the
backoffice answers them (§13.1): the platform's template in
both languages (`templates/team-agreement.ts` — the club's authority, GDPR art. 29 and 32(4); the data only for the role's
tasks; confidentiality during and after the role; no copies beyond the task; the printed lists; the session; incidents;
access withdrawn), the club's four facts as visible `<PLACEHOLDER>`s and no merge field. Approved in `/admin/legal` **on
its own** — never by the one press (`PLATFORM_APPROVAL_KEYS` leaves it out) nor by «Aprobă ciornele», which holds its
draft back even when «Regenerează din șabloane» made it with the others (`draftApprovalOutcome`'s `alone`) — and **never
seeded** on any environment (`NEVER_SEEDED_KEYS`): a version in force gates the whole team. Every acceptance is kept
(`staff_team_agreement_sign_in_acceptances`, one per account, version and sign-in, §1026) — the version, its hash, the
language, the name typed, `signedTextHash`, the moment, the IP address, the browser and **the sign-in it answers**
(`signed_in_at`); the rows of §1006's `staff_team_agreement_acceptances` (once per account and version) stay, written no more
and answering no sign-in. Both `RESTRICT` on the version, counted on the legal list; `CASCADE` with the account. Section 10
of the template says it is accepted at every sign-in; a version approved before §1026 keeps «la prima intrare» until the club
approves the regenerated draft.

Writing, and what may be undone (`DECISIONS.md` §46 and §53, BR-REQ-053-02):

- a version is a **draft** until approved, and only a draft may be rewritten;
- a draft that was **never approved** and that nothing references may be **deleted**, taking its
  translations with it (`ON DELETE cascade`). Nothing can have relied on it: no public page
  renders an unapproved version, and both a registration and an acceptance record whichever
  version was current;
- an **approved version is never edited**, whatever its reference counts say. Approval is the club
  publishing words as its own, and the record of what it published outlives whether anybody acted
  on it. Its **text is never destroyed while anything relies on it**: one nothing relies on may be
  deleted outright, its number retired (`DECISIONS.md` §203); «Șterge» on one a signature, an event
  or a registration relies on retires and hides it — off the list, withdrawn, never in force again
  — and keeps its row, its number and its words, which the acceptances, the signed PDF and the
  desk still read (§567). The version in force is never deleted;
- **approval is not withdrawn.** A declaration is bound to the participant at submission rather
  than at render — `registrations/service.ts` re-resolves the current version when the form is
  posted, and the form carries no version — so changing which version is current would let
  somebody sign text they never read. §53 has the sequence and the fix that would be required
  first;
- **reliance is wider than the two foreign keys.** `registrations.privacy_notice_version`,
  `results_consent_version` and `health_consent_version` are plain integers naming a
  `PRIVACY_NOTICE` version, with nothing for PostgreSQL to enforce. Any check that asks "does
  anything depend on this version" counts those too.

### 12.9 Standing pages

```text
pages
- id
- editorial_status DRAFT|IN_REVIEW|PUBLISHED|ARCHIVED   -- the *same* enum as events, not a copy
- published_at null            -- stamped once, on first publication; slug stability dates from it
- nav_order integer NOT NULL DEFAULT 0
- created_by_staff_user_id / updated_by_staff_user_id   -- ON DELETE SET NULL
- version integer NOT NULL DEFAULT 1                    -- optimistic concurrency, §11.5
- created_at / updated_at

page_translations
- id
- page_id uuid NOT NULL REFERENCES pages ON DELETE CASCADE
- locale
- slug / title                 -- both non-empty, by CHECK
- body_json jsonb null         -- the `legal_documents.body_json` shape: sections, headings, paragraphs
- seo_title / seo_description null
- author_staff_user_id null
- version integer NOT NULL DEFAULT 1

UNIQUE(page_id, locale)
UNIQUE(locale, slug)
```

Rules (BR-REQ-050-03, `DECISIONS.md` §51):

- **It is not the M5 content system.** No gallery, no media library, no cover image, and the
  body is the plain-text format `modules/legal-documents/domain/body-text.ts` converts — a blank
  line between paragraphs, `## ` for a heading. Tiptap stays M5; writing an About page must not
  decide that schema (§46 refused the same shortcut for a privacy notice).
- **The editorial enum, the transitions and the role predicates are `events`', reused.** "May
  this person publish" has one answer in this product, and a second copy of it is a second place
  for it to be wrong.
- **Publication is one state for the whole page**, and PUBLISHED is refused while any locale is
  incomplete — a page that renders in Romanian and 404s in English is what BR-REQ-040-02 exists
  to prevent (§11.2).
- **A slug is fixed once published** (§11.5), scoped per locale, and never scoped against
  `event_translations`: the two live under different path prefixes, so "contact" as both is two
  URLs rather than a collision.
- **A page may be deleted outright**, unlike an event, because nothing a participant owns hangs
  off one. Archiving remains the answer for a page that was real and is now over.

### 12.6 Registrations

```text
registrations
- id
- event_id
- participant_id
- status
- kind REAL|TEST NOT NULL DEFAULT REAL   -- a demonstration of the queue, never a person
- locale
- registered_name
- privacy_notice_version integer NOT NULL
- privacy_acknowledged_at timestamptz NOT NULL
- race_id uuid null                    -- denormalized from the event for the race-level uniqueness index
- source PUBLIC|STAFF NOT NULL DEFAULT PUBLIC   -- who put the row here (BR-REQ-037-05)
- created_by_staff_user_id uuid null           -- the organizer who entered it, ON DELETE SET NULL
- results_name_consent boolean NOT NULL
- results_consent_version integer NOT NULL
- list_opt_out boolean NOT NULL DEFAULT false  -- §10.10; "keep my name off the public start list"
- club_member_declared boolean NOT NULL DEFAULT false  -- BR-REQ-031-06; a claim, never verified
- bib_number integer null              -- BR-REQ-038-01; the race number: drawn when the registration is confirmed, in confirmation order from the event's first number (§548), unique per event (partial index), never reissued; kept, retired, by a cancelled row; per race across distances is M2
- provisional_bib_number integer null  -- retired by §548 (was §214's held number); nothing writes it, the maintenance job empties it once, a contract release drops it
  -- an event's volunteers are numbered V001, V002, … in a series of their own (§1023, amending §948): `event_volunteers.volunteer_number`, unique per event, drawn at the volunteer's «Confirmă» under the same event-row lock (`volunteers/volunteer-numbers.ts#drawVolunteerNumber`) — one above the highest the event ever gave, a cancelled row's or a deleted one's trail row included, so never reissued — and compared with no race number, elite line or spare: V001 and race number 1 are two people. The old series — `event_volunteers.bib_number` from `events.volunteer_bib_start` («Numerele voluntarilor încep de la», gone from the «Voluntari» card) — stays in the schema untouched until a contract release; nothing draws into it, and only the runners' draw still reads an old number as worn
- submitted_at
- email_confirmed_at null
- waitlisted_at null
- offer_created_at null
- hold_expires_at null
- confirmed_at null
- cancelled_at null
- expired_at null
- expiry_reason EMAIL_CONFIRMATION_LAPSED|DECLARATION_HOLD_LAPSED|WAITLIST_OFFER_LAPSED|EVENT_STARTED null
- cancellation_source PARTICIPANT|ADMIN null
- cancel_reason_kind INJURY_OR_ILLNESS|OTHER_PLANS|OTHER null   -- a participant's own cancellation, required at every self-cancellation door (DECISIONS.md §558); null on a staff cancellation
- cancel_reason text null            -- the words of «Alt motiv» (OTHER only), at most 200 characters; the audit row carries the kind alone
- created_at
- updated_at

UNIQUE(event_id, participant_id)
UNIQUE(race_id, participant_id) WHERE race_id IS NOT NULL AND status IN (active statuses)   -- one distance per race
INDEX(event_id, status)
INDEX(event_id, kind)
INDEX(participant_id, status)
INDEX(event_id, waitlisted_at, id)
INDEX(event_id, hold_expires_at)
```

`kind` exists so the waiting list can be exercised without ten real mailboxes, and it carries
three rules (`DECISIONS.md` §30):

- **A `TEST` registration is a real registration to the queue.** It goes through
  `modules/registrations/service.ts` like any other, occupies a place, expires on the same hold
  deadlines and is promoted by the same allocator. `kind` MUST NOT appear in any condition inside
  the allocator or the capacity formula of §10.6.
- **It is excluded from what the club counts and labelled where it is listed.** The CSV export
  omits `TEST` rows; every backoffice screen that lists a registration marks them.
- **It cannot exist when `APP_ENV=production`**, refused in the feature's own module and again at
  the insert. The synthetic participant's address is in `test.invalid` (RFC 2606), which can never
  receive mail: `kind` carries the meaning, and the domain is what makes a bug in email-mode
  selection harmless.

`club_member_declared` carries one rule of its own (BR-REQ-031-06, `DECISIONS.md` §48):

- **It is a claim and is never verified.** Nothing writes it from `staff_users` or any roster,
  and every surface that shows it alone says "declared". Since the members' zone gave the club's
  members accounts of their own (§524), the backoffice also says **verified** — derived when the
  screen or the export is drawn, never stored — when the participant's canonical address is the
  canonicalized address of a live account on «Echipa», whatever the tick (`DECISIONS.md` §662,
  `registrations/domain/membership.ts`). That reading is the account's, not the column's: it
  changes nothing here, ends the moment the account is removed, and grants nothing either.
- **It grants nothing, so it MUST NOT appear in any condition in the allocator or the capacity
  formula of §10.6** — the same rule `kind` carries, for a different reason: a self-ticked box
  that decided a price, a place or a queue position would decide it for anybody who ticked it.
  A member price, if the club ever wants one, needs a membership list and a decision recorded
  before it needs this column.
- **It decides one look, and only that** (`DECISIONS.md` §972): at an event whose bib design
  offers the members' race number, a registration with the tick, not marked «Elită», prints in
  the members' design — the same number, in the same order — by one rule,
  `registrations/member-bib.ts#PRINTS_MEMBER_BIB` (its TypeScript twin
  `domain/member-bib.ts#printsMemberBib`). No account and no second question decide it; an
  Administrator corrects a wrong tick with «Modifică datele».
- **`false` means "did not say" as often as it means "no",** so it is reported as a presence and
  never as a negative: the export prints "declared", "verified" or an empty cell, and the
  backoffice filter narrows to the members, declared or verified, and offers no way to select the rest.

### 12.7 Declaration acceptances

```text
declaration_acceptances
- id
- registration_id
- legal_document_id
- declaration_version
- content_sha256
- locale
- typed_name
- accepted_at
- created_at

INDEX(registration_id, accepted_at)
```

Registration confirmation references latest acceptance through relation/query; do not overwrite historical rows.

### 12.8 Email action tokens

```text
email_action_tokens
- id
- participant_id
- registration_id null
- purpose
- token_hash UNIQUE
- expires_at
- used_at null
- invalidated_at null
- created_at

INDEX(participant_id, purpose, expires_at)
INDEX(registration_id, purpose, expires_at)
```

Purpose values:

```text
VERIFY_REGISTRATION_EMAIL
COMPLETE_DECLARATION
MANAGE_REGISTRATION
WAITLIST_OFFER
MANAGE_PROFILE
```

Never store raw token. Minting a token supersedes the live one of the same registration and purpose (the partial unique index) — except `REGISTER_ANOTHER_PERSON`, whose links are never superseded: each stays live for its window (`DECISIONS.md` §420). `ACCEPT_INVITATION` (§647) is scoped to an invitation (`invitation_id`) rather than a registration, which does not exist yet: a resend supersedes the invitation's earlier link, never another invitation's, and whether the press may still register is the invitation's own state, asked under the event lock.

A token is only ever sent to the participant: the club's copies of their messages are separate club-copy rows with no token minted, no action link, no QR and no attachment (`DECISIONS.md` §320).

### 12.9 Public profiles

```text
participant_profiles
- id
- participant_id UNIQUE
- slug UNIQUE
- public_display_name
- bio text null
- is_public boolean DEFAULT false
- published_at null
- moderated_at null
- moderation_reason null
- version integer
- created_at
- updated_at

participant_social_links
- id
- participant_profile_id
- provider
- url
- sort_order
- created_at
- updated_at

UNIQUE(participant_profile_id, provider)
```

A member's own page (§1176) is built, and has a row of its own; the races on it are `member_races`, with how each went:

```text
member_profiles
- staff_user_id PRIMARY KEY, gone with the account
- address UNIQUE
- shown_to nobody | members | anyone DEFAULT nobody
- workouts_shown_at null               -- their tick for the last workouts on it (§1196)
- stopped_at null, stopped_reason null (both or neither)
- created_at
- updated_at
```

### 12.10 CMS content

```text
articles
- id
- author_staff_user_id
- cover_media_asset_id null
- created_at
- updated_at

article_translations
- id
- article_id
- locale
- slug
- title
- excerpt
- body_json jsonb
- cover_alt_text null
- seo_title null
- seo_description null
- editorial_status
- reviewed_by_staff_user_id null
- published_at null
- version integer
- created_at
- updated_at

UNIQUE(article_id, locale)
UNIQUE(locale, slug)

content_pages
content_page_translations

gallery_albums                 -- built (BR-REQ-054-01): editorial_status, published_at, event_id null,
                               --   taken_on, cover_media_asset_id null, version
gallery_album_translations     -- built: slug, title, description; UNIQUE(album_id, locale), UNIQUE(locale, slug)
media_assets                   -- built: key_prefix (opaque, unique), original_filename, width, height,
                               --   byte_size of the web variant; objects are <env>/<prefix>/{web,thumb}.webp
gallery_items                  -- built: album_id, media_asset_id, position; UNIQUE(album_id, media_asset_id)
gallery_item_translations      -- M5: captions per photo
```

Use the same translation/editorial/version patterns.

### 12.11 Email outbox

```text
email_outbox
- id
- participant_id null
- registration_id null
- message_type
- locale
- recipient_email
- payload_json
- idempotency_key UNIQUE
- requested_by_staff_user_id null   who pressed: every staff press's rows (the press scope, below), and a service's own
- is_manual_resend boolean DEFAULT false
- cause null                   what queued it: a staff press's or a job's closed token (notifications/domain/press-causes.ts)
- press_id null                one id per press or job run: every row that press queued carries it
- status PENDING|PROCESSING|SENT|FAILED|BOUNCED|COMPLAINED
- attempt_count
- next_attempt_at null
- locked_at null
- provider_message_id null
- last_error null
- created_at
- sent_at null
- delivered_at null            Mailgun's `delivered` for the row's own recipient; set once
- rejected_at null             the refusal's own instant (the event's, or the send's)
- rejection_cause null         why: domain/rejection-cause.ts, stored, never recomputed
- provider_code null           «550 5.1.1», or Mailgun's own «605»
- provider_detail null         the receiving server's words, redacted, ≤ 200 characters
- later_delivered_at null      on a refused participant's message: the address took a later one
- resolved_at null             on a refused participant's message: it, or one that carries it, arrived (or left, for the account's refusal)
- retried_at null, retried_via null   it, or one that carries it, left again, and by which road

INDEX(status, next_attempt_at, created_at)
INDEX(registration_id, created_at)
INDEX(provider_message_id) WHERE provider_message_id IS NOT NULL
INDEX(participant_id)
INDEX(press_id) WHERE press_id IS NOT NULL
```

**What queued a row.** Every staff press that can queue an email runs its whole body inside its email press scope
(`notifications/press.ts#inEmailPress`, `AsyncLocalStorage`), and so do the two job routes and the drains that do
the outbox job's work after a response; `enqueueEmail`, the club's copies and the relay stamp each row with the
scope's `cause`, its `press_id` and its actor as `requested_by_staff_user_id` (a requester the service names wins).
A public flow opens no scope: its rows carry none. The scope labels rows and never decides whether or when one
leaves. «Setări» → «Emailuri» → «Emailuri azi» (`notifications/journal.ts`) lists the day's rows by press, with
the names, for the Administrator and the Superadministrator alone — as are one person's emails: the «Emailuri» fold
on a registration's and a volunteer's page (`notifications/email-history.ts`) and the «Emailuri» column of the
registrations and «Voluntari» lists (`notifications/email-summaries.ts`: each person's three newest and their count,
one query a page, the type, the state and its times and never the payload's words or an address), each reader
refusing every other role; `tests/unit/shared/emailing-presses.test.ts`
holds every emailing press to its scope, and `tests/e2e/email-journal.spec.ts` runs one through Next itself.

**What a press's toast says it sent.** `shared/feedback/flash.ts#flashOutcome` (and `withPressMail`, for a press that
answers with its notice) reads the press's rows back by `press_id` once its transaction committed
(`notifications/press-receipt.ts`, the pure `domain/press-receipt.ts`) and adds the toast's mail line: what left (the
type's words), how many — the person, the club's mailboxes, other people, test addresses — and when, by the queue's
own `departureOf`. Tokens, counts and instants travel in the flash cookie, never a name or an address; a press that
queued nothing adds nothing, so an emailing press's `Feedback.toast` sentence says its act alone — never «pus la
coadă», «pleacă acum» or «primește un email» — and the mail line (`shared/feedback/mail-line.ts`, words
`Feedback.mail`) is the one place that says what left and when.

**What a press says before it is pressed.** Every element that posts an emailing press names its email first: its
question's email line comes from one builder, `shared/feedback/confirm-words.ts` — `mail({ to, type, or, test,
confirms, also })`, `mailCount` (counted from the ticks or the typed lines at the press), `noMail` — which names the
person (or the count and whom) and the email by its words in «Emailuri», counts the club's mailboxes as one quiet line
exactly as the enqueue does (`shared/feedback/club-copies-request.ts`) and derives the road (§841) from the email
itself, so no page pairs an email with another's road. The presses that come quickly one after another or sit inside a
data-entry form — a volunteer's role buttons and form, the test registrations, the typed-name erase, the editor's boxes
whose change sends at the job's pass — say it in a `shared/feedback/MailLine.tsx` beside the button, the same words,
no click. `tests/unit/shared/emailing-presses.test.ts` follows every posting of every emailing press, handed-down props
included, and fails one that says nothing.

**«… și trimite emailul» / «… fără email»** (`DECISIONS.md` §912, §976). A press whose person's email may sensibly stay
unsent lets the reader choose at every press: in its question, two answers in place of the one confirm — the contained
«{action} și trimite emailul» and the outlined «{action} fără email» (`ConfirmSpec.emailOptOut`, worded by the builder's
`optOut`, plural for a counted press; Enter answers neither; the form carries a hidden `sendEmail` drawn `on`, and the
answer pressed writes `on` or `off` into it) — or, beside a button that asks nothing, a box «Trimite emailul», ticked by
default (`MailLine`'s `optOut`: the box, then a hidden `off` under the same name). One parser reads it, `shared/forms/send-email.ts#sendEmailOf` — no value,
or `on` among them, sends — and the action hands it to its service as an explicit `sendEmail` option that reaches the
enqueue of the person's own message alone: false queues that row and so none of its club copies, never the offer to the
next in line, the declaration's archive, a notice to the club or a refusal's ground (`REFUSAL_NEEDS_EMAIL` refuses the
club's refusal without its email). The press's own audit row says `emailSkipped: true`; the two presses with no row of
their own write one when skipped — `staff.invitation_not_sent` and `event.new_event_alert_skipped` (the publication
answered «… fără anunț» marks the event seen with a `newsletter_sends` row of no recipients, in the publication's
transaction). The editor's window box (`sendEmail.window`) keeps back only a deadline moved later under the move's own key
(`registrations/window-holds.ts#windowEmailSkippable`): a move that is the job's own last call or ask still goes. The
presses are exactly `OPT_OUT_PRESSES` in `tests/unit/shared/emailing-presses.test.ts`, which fails any other action that
reads the box — never a resend, an offer, a declaration to sign or the copy of a document the person signed.

Each deliberate resend gets a new row/idempotency key. Every message type names whom it is written
for — the participant, the club's own mailboxes, the staff or the public
(`notifications/domain/email-audience.ts`) — and only a participant's own message, with their id on
it and not a club copy, says anything about their address: «Email respins», the registration's email
state (`registrations/email-state.ts`) and the automatic re-send's refusal read those alone
(`DECISIONS.md` §670). A message answers a refusal of what it carries
(`notifications/domain/content-cover.ts`: the confirmation carries the race number and the signed
declaration, the reminder the race number, and the confirmation, the reminder and the declaration
request the event's details, which a refused «Detalii actualizate» was to tell) — only a refusal of a
message queued no later than it was sent: what a message carries is read when it is rendered, at its
send (`sent_at`), not when it was queued — written on the refused row when it is sent or delivered so it
outlives the 90-day sweep of `SENT` rows; and an owed or unsent refusal asks somebody to act only
while the registration it was for still needs what was refused — what the page can send again for its
status now, and what that carries; «Detalii actualizate» while the event is ahead, and the cancellation
while it is cancelled and its start ahead, both until the registration is checked in, both for a phone
call, no press sending them
(`stillNeededMessageTypes`, `callInstead`) — an address that refuses the club's mail always does.
**Once the event has ended** (`ends_at`, else the end of its start day in its own time zone) nothing of
its registrations asks anybody to act — no line on the list, filter, export «Yes», «Ce îi spui» line or desk
chip; race day still does — and the registration's history keeps every row.

The screens say the state by its cause and by who reads it, from one pure module
(`registrations/ui/rejected-email-words.ts`, `DECISIONS.md` §671): one line under the name on the list
(a link to the registration's «Emailuri», only while somebody must act), the same line and a to-do under
the address — the Administrator told the press that clears it, the Organizer to ask for it, both to phone
where no press helps — and «Emailuri» on the registration's page, every email newest first, the club's by
role and never by address; the desk one chip, «Fără QR pe email — caută după nume», for the QR
confirmation alone; the first sentence of every resend's question says what the last refusal means for it.
The club's own mailboxes that refuse its emails are on «Setări → Emailuri» (under
`canReadRegistrations`) and on «Sarcini», beside a red row when Mailgun's «Delivered» events do not
arrive and a row per race whose participants have an email that asks for something.

### 12.12 Audit/environment

```text
audit_logs
- id
- actor_staff_user_id null
- participant_id null
- action
- entity_type
- entity_id null
- metadata_json
- created_at

app_environment_metadata
- singleton_key
- environment
- provisioned_at

job_runs
- id
- job_name
- started_at
- finished_at null
- items_processed integer
- error_count integer
- last_error text null

INDEX(job_name, started_at)
```

`job_runs` exists so a stalled scheduler is visible. The health check reports degraded
when the last successful run of a job is older than its agreed threshold, and when the outbox
holds a message deferred by the provider's allowance, overdue, or failed
(`notifications/health.ts`). A send to many (§16.1, steps 1–6: the cancellation, «Detalii actualizate», the reminder,
the organizers' message, the thank-you, «s-au deschis înscrierile») is not overdue for waiting past its turn: it waits behind
the registrations' own messages and drains at the queue's pace; a stopped scheduler is the job check's to report, and a
provider's refusal, pause or stop on such a row is counted by the other buckets as on any row. Every status but `ok` is an HTTP 503 (`DECISIONS.md` §98): the
external monitor's failure notification is how the club hears that email has stopped, and it
must not go through email.

Do not put email body, raw token, declaration body, or full participant export in audit metadata.

`audit_logs` is written by exactly one module — `modules/audit/repository.ts`, called from
`modules/registrations/admin-service.ts` — and is insert-only: nothing updates or deletes a row.
One kind of row may be deleted by hand (2026-11-15, `DECISIONS.md` §948; the owner, of a list for sponsors downloaded
by mistake: «vreau să pot șterge (hard delete) și faza asta»): a list's own row, `registrations.sponsor_list_exported`,
by an Administrator's «Șterge» on «Liste date sponsorilor» (`registrations/sponsor-register.ts#deleteSponsorListRecord`,
asserted at the action and in the service; the Organizer, who may take the list, may not). The statement names that
action and entity type beside the id, so no other row of the trail can go that way, and one row is written in its
place — `registrations.sponsor_list_record_deleted`, the list's moment, count and file, never whom it named or held.
It is for a list that reached nobody: the dialog says so, since for a list that was given the register is what the
notice promises a person who asks.
Three actions exist: `registration.created_by_staff`, `registration.name_corrected` and
`registration.cancelled_by_staff`. The action is a closed union in code rather than free text, so
a typo cannot produce a row nothing will ever find. The row is written immediately after the
change rather than inside its transaction, because each change runs through the registration
allocator, which owns the transaction around the event-row lock (§10.6); reaching into it would
mean a second write path into `registrations`, which §15 exists to prevent. The bounded
consequence: a crash between the two loses an audit row, and never invents one.

### 12.13 Deferred tables

Do not add participant auth/password/account-provider tables, questions, medical/emergency/minor data, teams, bibs, check-ins, results, leaderboards, points, badges, GPX, Strava tokens/activities (a member's own links have theirs: `DECISIONS.md` §1172, §1175), content comments, collaboration sessions.

---

## 13. Staff authentication and participant action sessions

### 13.1 Staff authentication

Use Auth.js, with the Zitadel OAuth provider and `staff_users` as the server-side allowlist
(`DECISIONS.md` §26 — this reverses §24, which was never shipped to anyone). An unknown
Zitadel account is refused before a session is ever issued, whatever token it presents: the
allowlist is asserted in the `signIn` callback, not merely in what the interface renders. Do
not hand-roll OIDC, token exchange, session or logout — Auth.js does all three.

Verify the installed and current official documentation for callback paths, environment
variable names, session strategy, logout and claims before writing any of it. Both sign-in
methods a volunteer might use (password, passwordless) are configured in Zitadel's own login
policy, never in this application.

`STAFF_AUTH_MODE=provider` is the real thing; `disabled` is the safe default for an environment
nobody has turned it on for yet — every guarded call asks who is signing the request and gets
nobody, so the backoffice answers 404 rather than being hidden. Standing up the Zitadel tenant
itself is an account-creation task (`SETUP.md`), not application code.

The ID token **must** carry `email` and `email_verified`; the gate has nothing to match
otherwise and refuses an account that is otherwise perfectly valid. On Zitadel that is one
checkbox per application, and it is off by default — `docs/RUNBOOKS.md` § Staff sign-in records
the symptom, because on screen it is indistinguishable from an uninvited address, deliberately
(§19.4). A refusal logs which of four reasons it was, naming nobody (§14.5).

The provider's free tier permits **one identity administrator and no custom domain**. The second
is cosmetic and was declined at US$100/month (`docs/PLATFORM.md`); the first is a succession risk
against BR-BUS-101 and is recorded rather than solved.

Local/test may provide a development-only seeded staff switcher:

- unavailable in QA/production, refused at startup by `STAFF_AUTH_MODE` (§8);
- server guarded;
- synthetic identities, marked as such in the data;
- same authorization helpers as the real thing.

After Zitadel sign-in:

1. read the immutable subject claim (`account.providerAccountId`);
2. require a verified email (`profile.email_verified`);
3. find the `staff_users` row by subject, or by the invited email address on a first sign-in,
   and bind the subject to it. Never create a row for an address nobody invited;
4. update safe email/display name;
5. preserve local role/preference.

Never provision public participants through staff authentication.

Server helpers:

```text
getCurrentStaffUser()
requireStaff()
requireStaffRole("AUTHOR" | "EDITOR" | "ADMIN")
```

The session's staff user carries its grants (§10.2, §687): `findStaffUserById` reads the row and
its `staff_user_permissions` in one query, on every request, so a withdrawn grant stops at the
next request exactly as a changed role does; the development switcher takes the same path.
`requireStaffCapability(predicate)` hands the predicate that actor, never its role alone, and an
actor read without its grants holds none — a forgotten read refuses, it never opens.

**The team's undertaking is asserted in `requireStaff` (`DECISIONS.md` §1006), at every sign-in (§1026).** While an approved
version of `STAFF_DATA_AGREEMENT` is in force (§12.5), a colleague `mustAcceptTeamAgreement` names — every backoffice role
below `ADMIN` — whose session has not accepted *that* version is answered by nothing of the backoffice. **The session carries
the moment it was signed in**: Auth.js's `jwt` callback writes `signedInAt` (milliseconds) when Zitadel hands it `account` —
at a sign-in, and only then (`staffTokenAt`) — and keeps it as the token is refreshed; nothing a browser posts as an update
writes it; the development sign-in writes the same moment beside its id (`DEV_STAFF_SIGNED_IN_COOKIE`) and sign-out drops
both. The undertaking is owed unless the account accepted the version in force at or after that moment, or a row of the
per-sign-in record names that very sign-in (`teamAgreementOwedThisSession`, one query): the press and the sign-in read
their moments on whichever servers took them, and a row stored a little before the sign-in it names still answers it —
compared by the moments alone, the gate would ask again and every next press would meet the unique key, writing nothing,
until sign-out.
A session signed in before §1026 carries no moment: it owes the version unless the account accepted it at a sign-in at
all — every row of that record was written since §1026, so it is asked once and not again until its next sign-in; no
token is rewritten and nobody is signed out. A page being drawn
(the proxy's `x-br-path`, no `next-action` header) is sent to `/admin/acord?returnTo=<the page>`, a same-site path only; a Server
Action and a route handler are refused with `FORBIDDEN`, the reason saying to accept the undertaking. The staff preview
asks the same through `assertTeamAgreementAccepted`. The admin and `/devs` layouts ask `teamAgreementOwedFor` and only
draw the shell bare while it is owed: **a layout never redirects for it** — the client router keeps a layout's redirect
with the layout and replays it on every navigation beneath it, `/admin/acord` included (a loop the end-to-end run met from
the sign-in), and Next tells neither a layout nor the proxy whether a page is drawn for the router. The page's own
`requireStaff` sends the reader, a page being fetched afresh on every navigation. Only `/admin/acord` and its action ask
`requireStaffBeforeTeamAgreement()` — the staff session before the undertaking —, and sign-out asks nothing. No version in
force, no gate; a new version is asked at the next request, in the same session. The database is asked once per request,
keyed by the account, its role and the session's moment (`outstandingThisRequest`); the session itself is read once per
render (`sessionThisRequest`).

### 13.2 Email action tokens

Generate with cryptographically secure random bytes, minimum 32 bytes, base64url encode. Store SHA-256 hash only.

Token requirements:

- one purpose;
- one participant;
- optional one registration;
- explicit expiry;
- invalidation/used timestamp;
- no PII encoded;
- no JWT unless reviewed concrete reason;
- safe constant-time hash comparison where applicable;
- rate-limited validation attempts.

GET must be read-only. Preferred flow:

1. email link opens GET token page;
2. server validates enough to display safe context but does not consume/change state;
3. participant submits explicit POST — the one exception is an answer that changes no state, place or deadline (the
   «Da, vin» link page, `rsvp/ui/AutoConfirm.tsx`; «Vin» at `#reconfirm` on the manage page,
   `registrations/ui/ReconfirmOnArrival.tsx`): there the page's own island submits that same POST once, while the page is
   shown and not prerendered, and without scripts the button stays and is the press;
4. server consumes token or exchanges it for a short-lived, purpose-limited HTTP-only action session;
5. redirect to clean URL without token;
6. subsequent allowed actions use restricted session;
7. session expires quickly and cannot access staff/admin APIs.

Email scanners fetching GET cannot confirm/cancel/promote.

Token pages:

- `noindex`;
- `Referrer-Policy: no-referrer`;
- no third-party analytics/scripts;
- tokens redacted from logs/errors/traces;
- generic invalid/expired response with resend path.

Two refusals say more, by the same argument — each is reachable only by an exact match on the token's hash, so it tells the holder nothing the email in their hand did not: a spent link says where the registration stands (`DECISIONS.md` §202), and a link superseded by a newer one of the same purpose and scope (`superseded_by_token_id`) says a newer email has the working link, when it was sent, and to look in Spam and Promotions (§619), while every other refusal — an unknown token, another endpoint's, one revoked for cause, an expired one — keeps the one generic response.

### 13.3 Participant action authorization

Do not treat action session as general login.

Scope examples:

```text
registration:<registrationId>:verify
registration:<registrationId>:complete
registration:<registrationId>:manage
profile:<participantId>:manage
```

Every participant mutation verifies scope, participant/registration binding, expiry, current state, and CSRF/origin as applicable.

---

## 14. Application conventions

### 14.1 Server and client

- Server Components by default;
- narrow client boundaries for MUI interactivity/Tiptap;
- no provider/database secret in Client Component;
- route handlers for callbacks/webhooks/jobs/token exchange/downloads;
- Server Actions may handle same-app forms when security/caching behavior is understood;
- keep handlers thin, call application services.

**A React element is never passed as a prop from a Server Component to a Client Component.**
Children are fine; a prop is not. React serialises the element, and past a certain tree depth
delivers it as a lazy reference with no `props` — so a client component that reads
`control.props` throws, and the page answers 500 the day the tree grows (`DECISIONS.md` §60:
the registration form, and every page that wrote `control={<Checkbox />}`). Make the element on
the client side of the boundary — `shared/ui/CheckboxField` is the pattern — or pass children.

- The rule is enforced by `tests/unit/shared/server-element-props.test.ts` in `yarn check` (§370).
- The third instance was `Stack`'s `divider` in `AdminSkeleton`: `Stack` clones its divider, and in development the Flight client can deliver an element as a lazy wrapper — a 500 under `next dev` on every backoffice list.
- One allowance, verified against MUI's source: `Alert`'s `action`, which MUI renders as a child (§370).

### 14.2 Validation

Use Zod or repository standard for:

- form/query/route parameters;
- locale;
- email and social URL;
- action-token input;
- Tiptap JSON;
- webhook payload/signature metadata;
- environment config;
- JSON payloads.

Prefer inferred types from schemas/Drizzle. Avoid `any`; use `unknown` and narrow.

### 14.3 Errors

Stable domain error codes, translated at boundary:

```text
UNAUTHENTICATED
FORBIDDEN
NOT_FOUND
VALIDATION_ERROR
CONFLICT
TOKEN_INVALID
TOKEN_EXPIRED
EMAIL_CONFIRMATION_REQUIRED
DECLARATION_REQUIRED
REGISTRATION_NOT_OPEN
REGISTRATION_CLOSED
EVENT_FULL
WAITLIST_NOT_AVAILABLE
OFFER_EXPIRED
HOLD_EXPIRED
DUPLICATE_REGISTRATION
PROFILE_NOT_PUBLIC
INTERNAL_ERROR
```

Never expose SQL/stack/provider secret/token.

**Error boundaries** (`DECISIONS.md` §52). Two, and they are not interchangeable:

- `app/[locale]/error.tsx` has the locale, the theme and the catalogue, and handles everything
  below the layout. It shows Next's own `error.digest` — already logged beside the stack, so a
  report can name it — and never the message or the stack, which carry SQL and sometimes an
  address (§14.5). It offers `reset()`, because a cold start is the failure a retry fixes.
- `app/global-error.tsx` replaces the whole document for a failure in the root layout itself. It
  has no translator and no theme — replacing the layout replaces the provider — so its strings
  are hard-coded in both languages and its styles are inline. That is the one permitted exception
  to §11.3.

Neither boundary may read a database, fetch, or import anything that can throw. An error page
that throws is the one failure with no recovery left.

**A boundary is a net, not a guarantee.** `error.tsx` is a Client Component by Next's design, so
a server-side throw renders nothing until hydration and a visitor with JavaScript disabled sees a
blank page — measured, not assumed. Where a route must degrade rather than disappear, catch the
failure at the data read and render a reduced page, as `SiteHeader#navigationPages` does.

### 14.4 Naming and imports

- database `snake_case`;
- TypeScript `camelCase`/`PascalCase`;
- feature naming follows domain language;
- import through module public APIs where useful;
- no deep cross-feature imports without need;
- no barrel files that create cycles.

### 14.5 Logging and caching

Logs may contain environment, request correlation, entity IDs, safe status/error code.

Never log:

- raw action token;
- email body;
- declaration body/signature;
- session/provider token;
- unnecessary email/name;
- webhook secret/signature;
- export contents.

Public editorial pages may cache. Never shared-public cache:

- Admin/CMS;
- participant action pages;
- registration state/capacity mutation result;
- participant/profile management;
- declarations/acceptance;
- private email history.

Free-place display may use short request-time data with deliberate invalidation, but submission always rechecks transactionally.

---

## 15. Critical workflows

### 15.1 Registration submission

1. resolve event by localized slug to stable ID;
2. validate published locale, status, internal mode, window;
3. validate name/email/locale, the acknowledged privacy-notice version, and the public-results
   choice with its wording version, all against the current approved versions; reject a
   submission missing any of them;
4. canonicalize email;
5. begin transaction;
6. upsert/find participant by canonical email without overwriting verified identity silently;
7. load existing `(event, participant)` registration;
8. if active, keep current state and determine correct resend/recovery;
9. if Cancelled/Expired and rejoin eligible, restart at the step matching the
   participant's verification state: Pending email when `email_verified_at IS NULL`,
   otherwise run the capacity transaction and land on Pending declaration or Waitlisted;
   never restore Confirmed directly and never bypass an existing queue;
10. otherwise create Pending email registration;
11. create fresh verification token hash and invalidate previous active verification tokens;
12. insert verify-email outbox item;
13. commit;
14. return generic “check your email” response.

No place consumed.

A rejection at step 3 carries **field names and never field values** back to the form, because
the answer travels in a URL that every proxy in between logs (§14.5). The names are matched
against the form's own list on the way back in — the parameter is a string anybody can type —
and the page is entered at the error summary rather than at the top (§18.2). Nothing past step
3 is ever reported that way: from canonicalization onward the response is the generic one
whatever the address turns out to mean, honeypot and throttle included.

**The two anti-bot checks are the exception, since §194 and — for the honeypot — §217.**

The invariant, stated first because it is the reason: **nothing may show the "check your email"
screen unless a message was actually queued.** Telling somebody to wait for an email that was
never sent is the worst answer this form can give; they wait, they give up, and the club never
learns they tried. It cost a real participant once (§194) and a second time while §217 was being
written, on production, which still ran the older code.

So neither verdict is answered with silence. The three-second floor is a *guess* about a person
and was wrong about somebody with autofill; the honeypot is tripped by a machine and, rarely, by
a password manager or an accessibility tool that does not know the field is hidden. Both now
refuse with the **same** field marker and the same sentence, so a script learns only "refused"
and still has to wait out the timer — which is all a timing check ever bought — while the form
comes back with every answer in it and offers the contact form if a second press also fails.
Both verdicts are logged by event and reason, never by address.

### 15.2 Email confirmation

On explicit POST with valid token/action session:

1. begin transaction;
2. lock registration/event;
3. verify current state/registration window;
4. mark participant/registration email confirmed;
5. expire stale holds for event;
6. allocate any currently free places to older eligible waiting entries first;
7. calculate direct availability after occupied holds and waiting-list priority;
8. if capacity unlimited or a direct place remains, transition to Pending declaration and set hold expiry;
9. otherwise transition to Waitlisted/set FIFO timestamp;
10. consume token;
11. insert state-appropriate outbox if needed;
12. commit;
13. show declaration page or waiting-list result.

### 15.3 Declaration signing

1. verify action session/registration/state;
2. load the current approved declaration version and hash;
3. validate the checkbox, the typed name (the declarant's own, §314 — refused before any hold expiry or allocation), and that the posted document id and content hash are
   the current version's — a signature against any other text is refused with CONFLICT inside
   the transaction, so the token is not spent and the participant re-reads the current text
   (BR-REQ-033-02 criterion 6, `DECISIONS.md` §57);
4. begin transaction and lock event/registration, and refuse a non-`SCHEDULED` event on the
   locked row's own status — a declaration link now lives until the start (§160), so a race
   called off in between must not still be signed into;
5. expire stale holds (a lapsed declaration hold is stale only as far as the queue wants its
   place, or once the event has started, §160; a cancelled event was refused at step 4, and its
   holds are left standing, §331) — and when this sweep is the window deadline's own release (§914)
   and it released this very hold, return without re-allocating or signing, so the release commits
   and the answer is the same whichever transaction reached the deadline first; a signature before
   the deadline keeps its place;
6. verify current hold still active — a hold past its deadline that nothing wants is;
7. if expired, allocate older eligible waiting entries first, then renew the hold only if direct capacity remains; otherwise move this participant to Waitlisted at the queue tail and stop;
8. insert immutable acceptance;
9. transition Confirmed, clear hold;
10. create registration-confirmed outbox with manage/cancel token;
11. consume/rotate completion token;
12. commit;
13. invalidate public capacity data.

### 15.4 Public free-place query

- load event capacity/mode/state;
- count Confirmed;
- count unexpired Pending declaration and Waitlist offered holds;
- count eligible Waitlisted entries for allocation priority;
- return `max((capacity - K) - occupied - eligibleWaitlisted, 0)` for a capped event, K the places kept for the club (§914), and the announced capacity `capacity - K` beside it;
- exclude pending email confirmations;
- do not mutate queue state from the public GET;
- do not persist mutable counter as sole source of truth;
- use indexes and transaction recheck.

### 15.5 Self-unregistration

1. GET displays safe state only;
2. explicit POST verifies management token/session;
3. begin transaction, lock event/registration;
4. if already Cancelled, return idempotent result;
5. verify before event start;
6. set Cancelled/source Participant/clear hold;
7. insert cancellation outbox;
8. call transactional `fillAvailableSpots(eventId)`;
9. consume/rotate token;
10. commit;
11. invalidate capacity data.

### 15.6 Fill available spots

Within an event-locked transaction, called by cancellation, hold expiry, capacity increase, and before later direct allocation:

1. expire stale holds;
2. compute available places — the site's room, `capacity − K − occupied`, never a place kept for the club (§914);
3. while place available and eligible Waitlisted exists (bounded):
   - select oldest `WAITLISTED` row using safe lock (`FOR UPDATE SKIP LOCKED` or equivalent);
   - transition to `WAITLIST_OFFERED`;
   - set offer/hold deadline;
   - create offer token and outbox;
   - decrement local available count;
4. commit without calling Mailgun.

For unlimited events there is no waitlist promotion — nothing is ever waitlisted against one. The one exception is the moment a cap is lifted in the editor (`DECISIONS.md` §147): whoever was waiting under the old number is offered a place then, by this same procedure, the waiting count standing in for the available places. A capacity raised in the editor runs this inside the save's transaction, after the guarded update has locked the row, and the save reports the offers made.

### 15.7 Offer accept/decline/expiry

Accept:

- validate offer/session/deadline;
- display declaration;
- atomic acceptance -> Confirmed as declaration workflow.

Decline/cancel:

- transition Cancelled, release hold, queue message, fill available spots.

Scheduled expiry:

- lock expired offered registrations;
- transition Expired with reason;
- release hold;
- queue expiry email;
- fill available spots.

Rejoin:

- participant uses valid manage flow while window open;
- transition to Waitlisted with new timestamp at queue end.

### 15.8 Admin resend

1. Admin authorization;
2. load registration/participant/current state/delivery history;
3. derive allowed message type from state;
4. refuse meaningless/unsafe resend;
5. rate-limit;
6. create/rotate token if needed;
7. insert new outbox row marked manual resend and actor;
8. audit;
9. commit.

Resend never changes state or marks declaration accepted. `EVENT_REMINDER` may be resent by
hand while the registration is CONFIRMED and the event has not started (§81).

### 15.9 Profile management

Steps 1–2 are built as "my registrations" (BR-REQ-036-04, `DECISIONS.md` §77): the
`MANAGE_PROFILE` token lists a participant's active registrations at
`/inscrieri/ale-mele/<token>` and offers "I am here" and cancel on each; the M4 profile will
share the purpose. Steps 3–8 remain M4. A member's own page (§10.9, §1176) is managed signed in, in the members' zone, and takes
none of these steps.

1. participant requests link with generic response;
2. if verified participant exists, create manage-profile token/outbox;
3. token exchanges to short-lived profile-scoped action session;
4. validate display name/bio/social URLs;
5. optimistic save;
6. explicit publish/unpublish;
7. Admin moderation may unpublish with reason;
8. public route queries only `is_public=true` and never joins private registrations/email.

### 15.10 CSV export

- Admin only;
- validate filters;
- query necessary fields;
- neutralize values starting `=`, `+`, `-`, `@`;
- authorized short-lived response;
- audit;
- no public storage/log body.

«Lista pentru tombolă» (§948, `volunteers/raffle-list.ts`, `/api/admin/events/[id]/raffle`) is one more such file, for
one event: everybody who wears a number there — a confirmed registration with a race number, a confirmed volunteer
with their V number (since 2026-11-20, `DECISIONS.md` §1023: «V001», drawn by itself at the confirmation, so every confirmed
volunteer has one) — the race numbers first, then the V numbers, as four columns: the number as the raffle writes it (a race
number as the event writes it, §735; a volunteer's «V001»), the name, «Alergător», «Elită» or «Voluntar»,
and «Prezent» — «Da» or «Nu»: whether the runner was checked in — at the desk, or by «Am ajuns» from their own link — and,
since 2026-11-18 (`DECISIONS.md` §983), whether
the organizers ticked the volunteer «Prezent» on the «Voluntari» list (§15.11), where the cell was empty before (§949:
the raffle is among who is there, and the club filters by it; a column rather than a condition, so a desk that did not
check everybody in never empties the file). Beside it, never in place of it, a second file: **«Lista pentru tombolă —
doar prezenții»** (`?present=1`, named `tombola-prezenti-<day>.csv`) — the same people by the same rules, of whom only
the runners checked in (at the desk, or by «Am ajuns» from their own link), the volunteers ticked «Prezent» and the lines
of the race's elite list ticked «Prezent» on «Ziua cursei» → «Tombolă», in the same four columns: the organizers' explicit
second download, on the registrations list beside the whole file and, with one event chosen that holds a raffle, on
the «Voluntari» list's toolbar with it. Never a test registration, a registration or a volunteer without a number, a cancelled
person, or anybody an organizer took out («Participă la tombolă» unticked, §15.11), and nothing else
of a person. Taken by whoever reads the registrations and works the volunteers (the Organizer and the Administrators),
asserted in the route and the service; recorded as `event.raffle_list_exported` with the counts and which of the
two files it was (`onlyPresent`), never a name.

**«Descarcă pentru random.org»** and **«Descarcă pentru random.org — doar prezenții»** (2026-11-20, `DECISIONS.md` §1023;
`?format=random-org`, with or without `present=1`) stand beside the two CSVs wherever they are: the same people, in the same
order, as a plain-text file (`text/plain; charset=utf-8`, no BOM) of **one number per line** as the raffle writes it, each
line ended CRLF — no header, no name, no blank line — named `tombola-<day>-random-org.txt` / `tombola-prezenti-<day>-random-org.txt`,
to paste into random.org's List Randomizer. Numbers alone because random.org is a third party the privacy notice does not
name: the winner is looked up by number in the CSV or on «Tombolă». A line of the elite list nobody numbered cannot be
written without its name and is left out; «Tombolă» says how many. The same roles, asserted the same way, and the same
audit row, whose `format` says which (`csv` or `random-org`).

Since 2026-11-18 (`DECISIONS.md` §984) who is on both files is one answer, the one every raffle screen reads too
(`volunteers/domain/raffle.ts#raffleParticipation`, through `raffle-roster.ts#readRaffleRosterRows`): of the groups the
event ticks in «Cine poate participa» — «Alergătorii» (a confirmed real registration with a race number, not marked
«Elită»; an ambassador runs as a runner), «Elitele» (a registration marked «Elită», and a line of the race's elite list,
§895, which takes part by name: its number when it has one, else an empty number cell, the numberless lines after the
numbered ones, by name) and «Voluntarii» (a confirmed volunteer with a number — since 2026-11-20, `DECISIONS.md` §1028, also one
the organizers confirmed for the raffle alone, «Confirmă pentru tombolă», §15.11) — everybody not taken out and, on an event
«Cu înscriere separată», only those who signed up (§15.11). The third column says «Alergător», «Elită» or «Voluntar» — a
registration marked «Elită» is «Elită» too — and a line's «Prezent» is the organizers' tick on «Ziua cursei» → «Tombolă»;
the trail row carries the three groups' counts and whether the event asked a sign-up (`signUp`). «Din oficiu» with every
group ticked — the default — is the file as it was, the elite list's lines added.

### 15.11 Staff-entered registration and administrative corrections

The administrative changes to a registration, and there is no other (BR-REQ-037-03,
BR-REQ-037-05):

1. **Entering one.** `createRegistrationByStaff` calls the same `submitRegistration` the public
   form calls, with `source = STAFF` and the organizer's id. Identical allocator, identical
   event-row lock, identical position in the queue, identical `PENDING_EMAIL_CONFIRMATION`
   start. The participant receives the ordinary verification email and signs the declaration
   from their own link — completing there first the answers the public form requires and the
   entry left out (§10.8, `DECISIONS.md` §905): nothing here can reach CONFIRMED, because §10.8
   says nobody signs a declaration for somebody else. The organizer must confirm on the form that they are relaying
   a request; the service refuses the whole registration without it.
2. **Correcting the answers the person typed (2026-10-02, `DECISIONS.md` §645, widening the
   name-only correction).** «Datele înscrierii» → «Modifică datele»: an Administrator
   (`canManageRegistrations`; the Organizer reads the answers and changes nothing, §289) corrects
   or overwrites any answer from the allowlist in `registrations/answers.ts` — the two names (the
   name of record follows them, with §389's rule), the list name, the birth date, the sex, the
   citizenship, the country, the city, the phone, the emergency contact, the guardian, the club
   and the member tick, the socials, the T-shirt — each met by the form's own Zod rule and the
   form's cross-field rules, the socials judged as the minors' sweep judges them: a row written
   before the eighteenth birthday keeps none; the guardian judged as the form judges it, on that
   one day too, both for owing and for allowing one: a row written while the person was a minor
   must name a guardian, though the person is an adult today, only such a row may, and a birth
   date corrected to an adult's clears it before a declaration — once one is signed, a birth date that would add or drop the guardian is refused. `editRegistrationAnswersByStaff`, under the event lock, writes only
   the changed columns and one `registration.answer_corrected` `{ field, from, to }` row per
   column (`registration.name_corrected` for the name of record); no state, no place, no email;
   any status, a TEST row like a real one. A key outside the allowlist is refused by name. **Three
   kinds stay the person's:** the address (the identity, §10.4 — changed only by §15.11 verb 8
   «Schimbă adresa», never here; no participant merge, BR-REQ-037-03 criterion 2),
   the consents (staff only withdraw them, §322) and the declaration with its statements (§10.8)
   — once one is signed, the guardian it names too, since the signed text reads its declarant from
   that answer. A corrected value leaves the trail when the data does: the erase, the emergency
   contact's seven days, a withdrawal of the socials and the minors' socials sweep.
   The member-tick sweep «Bife de membru fără cont de membru» is this correction per row, after a
   preview of the ticked addresses that match no live `staff_users` account through the
   canonicalizer, in one transaction with one `registrations.member_ticks_cleared` row.
3. **Cancelling.** The same `unregister` a participant's own link uses, with
   `cancellation_source = ADMIN`, so the place is released inside the locked transaction and
   offered to the front of the waiting list (§15.5, §15.6). A status §10.5 gives no edge to
   CANCELLED from — `PENDING_EMAIL_CONFIRMATION` — is refused with a sentence rather than a bare
   conflict; such a row holds no place and lapses on its own after the club's email-link window (§377; 48 hours by default, written on the row as `email_link_expires_at`).

4. **Erasing.** Administrator only, and not the same thing as cancelling. Cancelling keeps the
   row — the name, the address, the signed declaration — which is right for a runner who
   withdraws and is exactly wrong for one who asks to be removed. This rule previously said
   "there is no delete", and that made "we cannot delete you" the club's only possible answer
   to an erasure request, which is not an answer it may give (`DECISIONS.md` §44).

   The order is fixed and each step is load-bearing: release the place through the ordinary
   allocator first, so the queue behaves as it does for any withdrawal; write the `audit_logs`
   row second, while the registration still exists to be described; delete the declaration
   acceptance and the registration last, in one transaction. Tokens and outbox rows cascade at
   the database. No message is sent — a deletion is not a notification, and the person who
   asked for it does not want one.

   The audit row records who, when, why, and the status it was in, and **never the name or the
   address**: those are what the deletion exists to remove. It survives because
   `audit_logs.entity_id` carries no foreign key (§12.12), which is the whole reason it does
   not.

5. **The desk (2026-09-18, BR-REQ-037-07, BR-REQ-037-08, `DECISIONS.md` §67).** Race morning
   has people at a table whose email never arrived, whose QR is on a dead phone, or who never
   registered. Every one of them is standing in front of a member of staff, which is the one
   situation in which "verify the address" is answered by looking up. So the desk has a way
   through every step — and none of them is a way around the allocator:
   - **Confirm at the desk.** `confirmByStaff` takes a registration from any pending state
     through the ordinary allocator under the event lock: CONFIRMED when a place is free,
     WAITLISTED when the event is full. The address is *vouched for*
     (`email_confirmed_by_staff_user_id`), not verified: the participant's own
     `email_verified_at` stays unset. The declaration is signed **by the participant, on a
     printed copy of the approved version**, and staff record that: a `declaration_acceptances`
     row with `method = PAPER` and `attested_by_staff_user_id`, same version, same hash, same
     shape as an email-link acceptance. §10.8 still holds — nobody signs for somebody else; what
     changed is the evidence, not the signer. No approved declaration, no confirmation.
   - **The fast track on entry.** `createRegistrationByStaff` with `fastTrack` skips the
     verification email and confirms in the same request; it ignores the public window (the
     desk decides) and nothing else — a cancelled event and a non-local mode still refuse.
     The entry itself — «Adaugă pe cineva» on the desk, the staff entry it opens and that entry's
     action and service — is the Organizer's, the Administrator's and the Superadministrator's since
     `DECISIONS.md` §1025 (`canEnterAtDesk`, written as `canReadRegistrations`): the desk's Volunteer,
     the Redactor and Tehnic read, in the button's place, that an organizer adds somebody who is not on
     the list; for them the page is the 404 an unknown page gets and the action and the service refuse
     (FORBIDDEN, the boxes kept, nothing written). From the desk the entry's «Numărul dat acum» holds the
     lowest free spare (§444), and the desk's line of free spares carries an «i» that says how a spare is
     given, in the words of the reader's role.
   - **A place ahead of the queue.** `promoteFromWaitlistByStaff` is the exceptional promotion
     of §2, only into a place that is free under the lock; "full" is refused with a sentence.
   - **The address vouched for remotely** (`DECISIONS.md` §637). «Dă-i un loc acum» on a
     `PENDING_EMAIL_CONFIRMATION` row, the Administrator's alone (`canManageRegistrations`):
     `givePlaceNowByStaff` writes the desk's vouching (`email_confirmed_by_staff_user_id`), spends
     the row's verification link, and gives the place ahead of the waiting list under the event
     lock — a counted free place, or on a full race one supplementary place added as «Trimite-i
     oferta» adds it (`event.capacity_raised_for_place_now`, §642); a row on «Lista de invitați speciali» needs
     none (§643) — as `PENDING_DECLARATION` with the
     ordinary declaration email. Audited (`registration.address_vouched_by_staff`) under the
     Administrator's id. The participant still signs their own declaration, online or on paper.
   - **The address vouched for at the entry** («Direct pe lista de așteptare», `DECISIONS.md` §872).
     The staff entry's second tick, the Administrator's alone (`canManageRegistrations`, asserted by
     `createRegistrationByStaff`; ignored under the fast track, which vouches and confirms on paper by
     itself): `submitRegistration` with `addressVouched` writes the desk's vouching
     (`email_confirmed_by_staff_user_id`, never the participant's own `email_verified_at`) and sends the
     new row through the one allocator in the entry's own transaction, under the same event lock — the
     back of the waiting list when the event is full, `PENDING_DECLARATION` when a counted place is free
     (never a place ahead of anyone, never a supplementary one), with the outcome's ordinary email
     (`WAITLIST_JOINED`, or `COMPLETE_DECLARATION` starting the hold) and no verification email. The hold
     waits as «Dă-i un loc acum»'s does (`computeVouchedPlaceExpiry`, capped by the start alone); the
     public window is not consulted, as at the desk, but after the start the entry is refused
     (`VOUCHED_ENTRY_AFTER_START`): a remote act, so only the desk takes a person then, as §637 rules; a
     full line refuses the whole entry (§348) and nothing is written. Audited (`registration.address_vouched_on_entry`) under the Administrator's id, beside
     `registration.created_by_staff`. The participant still signs their own declaration, online or on paper.
     The same entry in one press: «Adaugă pe lista de așteptare» (`addToWaitlistAction`, `WaitlistAddForm`)
     under the queue's line on the event's page and as its own panel, «Lista oficială de așteptare», on the
     event's registrations list — a name, an address, an optional internal note (§777) and the relay tick, the
     tick posted as ticked, the emails in the backoffice's language; the full form stays one link away.
   - **From the internal list, and with a place at once** (`DECISIONS.md` §888). On every line of «Lista
     internă (doar notițe)» (§854) — notes, nobody registered, told or holding a place — the Administrator
     (`canManageRegistrations`; the Organizer keeps the list's add, note and delete, and the full form's
     prefill and note carry are the Administrator's too) has two one-press verbs. **«Mută pe lista oficială»**
     (`moveReserveEntryAction` → `moveReserveEntryToWaitlist`) is the entry above fed from the line, through
     `enterOnWaitlistByStaff`: the event row locked, then the line, then the vouched entry through the one
     allocator, the line's note onto the registration (§777) and the line deleted (`event_reserve.moved`), all
     in one transaction — any refusal writes nothing and the line stays. The address is the line's, or, for a
     line with none, the one typed beside the buttons; the dialog names it and asks for the relay tick itself
     (`ConfirmSpec.tick`: a hidden input the confirm fills). **«Oferă-i un loc acum»** — on the line, and as the
     second button of «Adaugă pe lista de așteptare» — is the same entry followed, in its transaction, by
     «Trimite-i oferta» below for a row the allocator left `WAITLISTED`: a counted free place, or the one
     supplementary place its dialog named (`addPlace`), else `SUPPLEMENTARY_PLACE_UNCONFIRMED` and nothing is
     written; the waiting-list email the entry queued is withdrawn unsent in that transaction, so the person gets
     one email, the offer. A row the allocator gave a place keeps it. After the start both are refused
     (`VOUCHED_ENTRY_AFTER_START`). The person still signs their own declaration, from the email.
     A third verb on the line, the Administrator's too, enters nobody: **«Mută pe lista de elită»**
     (`moveReserveEntryToEliteAction` → `moveReserveEntryToElite`, `DECISIONS.md` §903) writes the line's name
     onto the race's elite list (§895) — printed on a bib where the number goes; no participant, place, queue,
     email or declaration, so no address is asked and §10.8 stays whole — and deletes the line, in one
     transaction under the event row's lock (the one `addEliteEntry` takes). The name is stored as the elite
     list stores one (`parseEliteEntry`; longer than `ELITE_NAME_MAX`, refused and nothing written), with no
     number and without the note. Audited `event_elite.added` and `event_reserve.moved`, ids only.
     A fourth, the Administrator's too, for a person the club has no address for (a partners' guest):
     **«Pe adresa mea, invitat special»** (`moveReserveEntryToOwnAddressAction` → `moveReserveEntryToOwnAddress`;
     the decision «A line of the internal list on the Administrator's own address, as a special guest») is the
     vouched entry above fed from the line, on **the pressing Administrator's own address** — `staff_users.email`
     read by the actor's id, through the canonicalizer, never an address the form posts — and put on «Lista de
     invitați speciali» (verb 6) **before** the allocator runs (`RegistrationOrigin.outsideCapacityVia`): the
     formula's one existing exclusion seats it `PENDING_DECLARATION` outside the announced places, with the vouched
     hold's deadline, whatever the counts — never a counted place, never the waiting list, never refused by its
     limit, no «Ești pe lista de așteptare», no verification email, the ordinary declaration email to that address.
     One transaction under the event row's lock: `HIDDEN_LIST_OFF` while the event's «Folosește lista de invitați
     speciali» is off and `VOUCHED_ENTRY_AFTER_START`, both before anything is written; the name rule of several
     people on one address (`ALREADY_ON_ADDRESS`, `ADDRESS_AT_CAP`) under that lock; the note carried and the line
     deleted. Asked first, with the relay tick. The declaration stays the person's own — from the link the
     Administrator forwards, or on paper at the start — and an address-less registration is still refused (§903).
     Audited as each verb writes it (`registration.created_by_staff`, `registration.outside_capacity_changed`,
     `event_reserve.moved`), each tagged `via: "ownAddressGuest"`, ids only.
   - **An offer to a named person** («Trimite-i oferta», `offerPlaceToByStaff`, `DECISIONS.md`
     §615, §642). Administrator only (`canManageRegistrations`). The ordinary offer and its email
     to the waiting-list entry the Administrator picks, at any moment before the start — after the
     close too, its deadline then capped by the start alone. When no place is free it adds exactly
     one supplementary place (`capacity + 1` on that one event row, never a series' other dates),
     under the event lock, in the transaction that makes the offer, audited as
     `event.capacity_raised_for_offer` with who and for whom; the offer occupies that place before
     the queue is filled. The dialog says so before the press and its button names the added place
     («Adaugă un loc și trimite oferta»), and the form posts the capacity it named; the server adds
     the place only for that confirmation, so a raise is never silent — a press through the plain
     question on a race that filled since the page was read is refused
     (`SUPPLEMENTARY_PLACE_UNCONFIRMED`), nothing written. It confirms nothing: the runner signs from
     the email. The desk's «Dă-i un loc» still needs a free place (§589).
   - **A number by hand** (BR-REQ-038-01 criterion 7) — or one of the desk's free spares, «Dă-i un
     BIB gol» (`giveSpareBibByStaff`, §989), the one way a printed number changes: the old number
     retired as a replaced one is, replacing it the Administrator's; the lowest free spare is also what the
     confirmation gives a registration whose invitation was sent «La confirmare primește un BIB gol» (verb 7,
     §992) — and **check-in** (`checked_in_at`, by
     whom or by the participant from their own link). The code the QR encodes is
     `registrations.checkin_code`: an identifier, stored in clear, that confers nothing — the
     page it opens is behind staff sign-in.
   - **The person's spoken wish to appear by name** (`DECISIONS.md` §1017, amending §143, §910, §1004;
     §10.10). The row's eye — «Anonim» / «Cu nume» — is a press for every desk role
     (`canRecordListWishAtDesk`): «Anonim» → «Cu nume» when the person standing there says they want
     their name on the public list and in the results, «Cu nume» → «Anonim» when they ask to be taken
     off. Asked first, naming the person (a minor's parent or guardian answers for them) and what follows,
     «Anulează» focused; the form posts the wish, never a flip. `desk-list-wish.ts#recordListWishAtDesk`
     writes the person's own `list_opt_out` as their own doors do and, showing under an older notice while
     §879's question is put, the results' name their own page would record — one transaction, the row
     locked, one `registration.list_consent_changed` row: the door `DESK`, the staff member as the actor,
     never the name. Showing emails the person at once (`LIST_CONSENT_RECORDED`, the `LIST_CONSENT` one-tap
     way back, §16.3); hiding emails nobody. Refused, nothing written, on a row that is over
     (`LIST_WISH_OVER`), an address never confirmed (`LIST_WISH_ADDRESS_UNCONFIRMED`: «Confirmă pe hârtie»
     first) and a closed desk (`LIST_WISH_DESK_CLOSED`). A name the club hid (§910) stays hidden. It is the
     person's wish, recorded as theirs: no staff member decides it, and nothing else of the registration moves.
   - **Who.** Every desk verb is open to every staff role (`canWorkTheDesk`): a volunteer with
     a phone is a CONTRIBUTOR and the desk is their whole backoffice — a person's raffle sign-up at the
     desk included (§984, the person having accepted its rules), and taking a runner off the raffle or
     putting them back there, asked first and audited with who (§1020), and the finish line «Cronometrare»
     beside it (`canRecordFinishes`, §10.11) — every one but the entry of a walk-in, the Organizer's and
     the Administrators' since §1025 (`canEnterAtDesk`, above; the desk's other roles call one of them). The desk shows a name, a state and a number, never an address. **The list, the export and the race numbers are the
     Organizer's too since §289** (`canReadRegistrations`, a set that excludes DEV); cancel,
     erase, rename, resend, the printing mark, the elite mark (§897) and the ambassador mark (§948) stay
     Administrator-only (`canManageRegistrations`). Each verb is audited under the volunteer's own id.
   - **One thing the Organizer writes, and it is not the registration (§777).** An internal note on a
     registration («Note interne», `registration_notes`): the Organizer, the Administrator and the
     Superadministrator read and write them (`canKeepRegistrationNotes`, the same set as
     `canReadRegistrations`, asserted in `notes.ts`); Tehnic and the volunteer get neither the card nor an
     action that answers. The Organizer still changes nothing *on the registration* — no state, place, number
     or answer — and deletes only their own note (an Administrator, any). A note is personal data: erased
     with its registration (`ON DELETE CASCADE`), listed in «Toate datele unei persoane» (art. 15), never on the
     desk, in an export, on the public list or in an email, and the trail names who and when, never the words.

6. **«Lista de invitați speciali» (2026-10-02, §643; named «Lista ascunsă», drawn as a radio and given
   the event's switch by §647; renamed «Lista de invitați speciali», and explained on every screen that shows it, by §649 on 2026-10-03).** The Administrator (`canManageRegistrations`; the Organizer reads the chip, the pill and
   the radio, disabled, and changes nothing) puts a registration on the special guests list or takes it off,
   on its own page — for organizers, pacemakers and invited runners, who run without taking one of
   the announced places — only while the event's «Folosește lista de invitați speciali» is on (taking off always;
   the refusal names the switch). `setOutsideCapacityByStaff`, under the event lock, after the stale holds expire
   and the line is served (`fillAvailableSpots`, as `placeForNewcomer`, so an unmarking takes only a
   place nobody in line is owed): marking a row that holds a counted place frees it
   (`fillAvailableSpots` offers it on «Da», keeps it free on «Nu»), a confirmed row or a declaration
   hold keeping its state, number and emails; marking a `WAITLISTED` row, or a `WAITLIST_OFFERED` one
   (the review of 2026-10-02: an offer would lapse at its short deadline), seats it now through the
   allocator — a declaration hold with the ordinary deadline and its email, an offer's queued email
   never tried withdrawn and its link replaced by the declaration's (§619); marking a row waiting for
   its address applies when the address is confirmed; unmarking a row that would then hold a counted place
   is refused while none is free (§589's sentence). An ended row's flag is read, never changed, and a
   restart of it through the form clears it (the club marks the new cycle again if it wants). Audited
   as `registration.outside_capacity_changed` with `from` and `to`. One more door puts a row on it: «Pe adresa
   mea, invitat special» on a line of the internal list (verb 5, above) marks the new row in the entry's own
   transaction before the allocator runs, under the same switch and lock, audited the same with `via`.

7. **Invitations by email (2026-10-02, §647).** The Administrator (`canManageRegistrations`; the
   Organizer reads the section and is offered no verb) invites named people to one event from its
   registrations list: members picked from the members' zone (read from the account) or a name and an
   address typed, one per line. `inviteToEventByStaff`, under the event lock, in one transaction for the
   whole list: the line served first, every address canonicalized (§10.4), a person already registered
   or already invited refused by name with nothing written; each invitation holds a counted place until
   its deadline (`min(now + days, start)`, §10.6 — the public close is not asked) unless sent «Pe lista de invitați speciali»
   — which only an event whose «Folosește lista de invitați speciali» is on accepts, read under the lock and refused
   otherwise with `HIDDEN_LIST_OFF` before anything is written, as verb 6's radio — and where no
   place is free after everyone eligible who waits — a full race, or anyone on the waiting list, offers
   on or off, before or after the close — adds one supplementary place only on the press that named the
   capacity: an invitation never takes a counted free place ahead of anyone waiting. **It creates no
   registration**: the person registers themselves, from the `EVENT_INVITATION` email's link
   (`ACCEPT_INVITATION`, §12.8 — hashed, single use, GET only reads) — the form prefilled with the name
   and the address, locked, every consent and the declaration theirs. The press proves the inbox (no
   verification email) and seats the registration in the invitation's place through the one allocator.
   A registration of the invited address that reaches its place by another route takes the invitation
   over in the same transaction (`event.invitation_accepted` with `adopted`).
   «La confirmare primește un BIB gol» (2026-11-19, §992; the owner: «când invit pe cineva, trebuie să pot să-i dau unul
   dintre locurile de rezervă» — «Ambele»), unticked by default and drawn only while the event has desk spares (§444) —
   refused otherwise under the lock (`INVITATION_NO_SPARES`), nothing written — stores `event_invitations.blank_bib`; the
   confirmation of the registration the invitation became, by whichever path (the person's own signature, the desk's paper,
   a registration that took the invitation over), gives it the lowest spare free at that moment instead of the allocator's
   draw, read and written under the event row's lock the confirmation holds and marked printed (`bib_printed_at`, a spare is
   on paper); none free then, the ordinary draw — never a runner without a number. A number handed with the paper at the
   desk wins over the tick; a test registration wears none (§12.6). Audited on the registration, under the Administrator who
   sent the invitation: `registration.invitation_blank_bib_given` or `registration.invitation_blank_bib_missed`, the number
   and the ids.
   «Retrimite» mints a new link (the old one superseded, §619) and moves the deadline only when days
   are posted and the result is later — the page offers them as the list «La retrimitere», resting on
   «Termenul rămâne», each other line the day and hour its press stores: the days are counted from the
   moment the page was drawn (`countedFrom`), never from one still to come — **and never, for an
   invitation that holds a counted place, while
   anyone eligible waits** (`countEligibleWaitlisted > 0` under the lock): the waiting row queued behind
   that deadline, and moving it would keep a counted place ahead of them at every resend without the
   confirmed supplementary place a send would need. Then the link and the email are re-issued and the
   deadline kept; the dialog says so before the press (no list is drawn), the toast after it
   (`invitationResentKept`), the audit row carries `keptForWaiting`. One «Pe lista de invitați speciali» may be
   extended whoever waits;
   «Retrage» ends it and the place goes to the line. «Șterge» (2026-11-14, `DECISIONS.md` §948; the owner:
   «am o invitație retrasă, vreau să o pot șterge!») deletes an invitation that ended unaccepted — withdrawn,
   or past its deadline, the event's sweep run first for one the job has not stamped — with its link, where
   the retention job would have taken it thirty days later; it refuses one still open, which holds a place and
   is withdrawn first, and one that became a registration (`INVITATION_NOT_ENDED`). Audited as
   `event.invitation_sent`, `event.invitation_resent`, `event.invitation_withdrawn`, `event.invitation_expired`,
   `event.invitation_accepted`, `event.invitation_deleted` and `event.capacity_raised_for_invitation`, by the
   invitation's id, never a name or an address.
8. **Moving a registration to another address (2026-11-11, «Schimbă adresa»; the owner: «aparent nu
   pot modifica mailul unei persoane???», choosing «Orice adresă, oricând»).** The Administrator
   (`canManageRegistrations`, asserted by the action, `admin-service.ts#changeRegistrationAddress` and
   `service.ts#changeRegistrationAddressByStaff`; the Organizer reads the address and gets no form), on the
   registration's own card «Adresa de email», one registration per press, in any state and at any time. Under
   the event lock, in one transaction: `registrations.participant_id` is re-pointed to the participant of the
   new canonical address — an existing one reused unchanged, its name and language untouched, a missing one
   created; no participant row is rewritten or merged (§10.4) — and `address_changed_at` /
   `address_changed_by_staff_user_id` record it. State, place, waiting position and race number do not move;
   the allocator is asked nothing. Every live action link of the registration is revoked for cause (never
   superseded, so never «a newer email exists»), and every registration-scoped token is bound to the
   registration's current participant at read and at spend (`action-tokens/repository.ts`), as a spent
   invitation link speaks of its registration only while it is on the invitation's participant; the old
   address's queued participant mail for the row is withdrawn — the event's own news, which carries no
   link, re-addressed instead — and the renderer withdraws a retry rather than mint a link for the old
   address. A confirmed row gets a new check-in code, and its declaration's copy to the new address masks
   the identity document until that address is confirmed by its own link. «Vreau să primesc oferte
   și beneficii» is withdrawn, as staff withdraws it. Both addresses are told — `REGISTRATION_ADDRESS_REMOVED`
   to the old one (never naming the new one, the contact page to object, queued whatever its refusals say)
   and `REGISTRATION_ADDRESS_ADDED` to the new — and the new one gets the state's own message, with a fresh
   email-link window for a row still waiting for its address; a running hold or offer keeps its deadline,
   or a day from the move when less remains, capped by the start and never for a counted place while
   anybody waits. A cancelled or lapsed row, or an event that is over, gets the two notices alone. Refused
   with nothing written: an invalid or unchanged address (a provider's variant included), the same runner
   already on the target at the event in any state or at another event of the race, the target at the
   club's limit per address, a family form waiting on the row, an open invitation of the target to the
   event, an erased row. Nobody vouches or signs in the same press: a declaration signed afterwards is the
   person's, from the new address's own link — which signs but confirms no address — and the trail shows
   it as signed after a staff address change. Audited as `registration.address_changed_by_staff` with ids and counts, never an address.

Every one of the eight writes an `audit_logs` row (§12.12). MUST NOT: a second write path into
`registrations`, a staff-signed declaration (a paper one is the participant's, recorded), a
confirmation that bypasses the allocator or the approved declaration, a staff-entered row that is
allocated ahead of anybody already waiting, or a delete that skips the allocator and strands the
place it held.

What sits beside the eight and is none of them: «Ce îi spui» on the registration's page (§654) — the
sentences a staff member tells a person who asks where their registration stands, in the
registration's language — reads nothing beyond the page's own query and stores nothing:
no audit row, no address, no link (only the expiry of the one the state waits on), shown alike to
every role that reads the page and never at the desk.

Beside the eight too, and a write that governs none of what they do: **the elite mark** («Marchează ca elită» /
«Nu mai e elită» on the list's «⋮», 2026-11-03, `DECISIONS.md` §897). The Administrator's (`canManageRegistrations`,
asserted by `setRegistrationEliteAction` and `elite-mark.ts`; the Organizer reads the «Elită» chip, Tehnic nothing), at
any time and in any state, audited (`registration.elite_marked` / `registration.elite_unmarked`, the new value only). The
same mark may be put on from the start (§917): the staff entry's «Elită» tick — the full form in each of its ways and the
one-press «Adaugă pe lista de așteptare» — marks the registration in the entry's own transaction, and an invitation sent
with «Elită» (`event_invitations.elite`, per send) marks the registration it becomes, by its link or by the route that
takes it over, in that transaction, the trail naming the Administrator who sent it; both through
`elite-mark.ts#writeRegistrationEliteMark`, the trail adding `via: "entry"` or `via: "invitation"`. Any other role posting
the entry's tick is refused before anything is written. Internal: no email, form or page the person reads says it. It
changes only how the registration's bib prints — an elite bib, the name where the number goes (§895): the person's
**first name alone** (§948, `bib-elite.ts#eliteBibName`; the registered name only for a row that keeps no first name),
where a line of the race's elite list prints what the club typed — and never the
state, the place, the race number, a count, the queue or the outbox: no allocator call and no email, like the printing
mark (§264). On a marked registration the same Administrator has two ticks (§910; on the list's «⋮», the registration's
page and the elite card, asserted by `setRegistrationEliteTickAction`, `setRegisteredEliteTickAction` and
`elite-mark.ts#setRegistrationEliteTick`): «Apare în clasament» — unticked, the result runs hors concours, out of the
published results and of everybody's position — and «Apare pe site» — unticked, the site reads the person as one who did
not tick «Vreau să apar» (§10.10). Both only ever hide: ticked, the person's own ticks decide, and nothing a staff member
ticks can show anybody. Audited (`registration.elite_in_results` / `_out_of_results` / `_on_site` / `_off_site`, the new
value only); no state, place, number, count or email moves; the Organizer reads them, Tehnic nothing.

Beside it, **the ambassador mark** («Marchează ca ambasador» / «Nu mai e ambasador» on the list's «⋮», and the one-press
«Nu mai e ambasador» on the «Ambasadori» panel, 2026-11-14, `DECISIONS.md` §948; the owner: «pe lângă Elite, adaugă și
categoria de „Ambasadori" ca să putem decide pe cine premiem și pe cine nu»). The Administrator's
(`canManageRegistrations`, asserted by `setRegistrationAmbassadorAction` and `ambassador-mark.ts`; the Organizer reads the
«Ambasador» chip and the panel, Tehnic nothing), at any time and in any state, audited (`registration.ambassador_marked` /
`registration.ambassador_unmarked`, the new value only). A label and nothing else: the bib prints as any other, and no
state, place, race number, count, queue or email moves — no allocator call and no outbox row. The backoffice says it on the
list, the registration's page, «Clasament» and «Premii»; no public page, email, desk screen, bib, registrations export or
list given to sponsors does (`ambassador-never-leaves.test.ts`) — the person's own data («Toate datele unei persoane», the
answer to an access request) holds it, with every other column of their registration. A marked registration has the elite's two ticks — the same pair, the same two columns
— which count while the registration is marked «Elită» or «Ambasador» and are refused on one that wears neither
(`ELITE_NOT_MARKED`).

Beside the elite mark, and like it an internal label that changes nothing else: **«De la parteneri»** (2026-11-11, the
decision «De la parteneri»), the name of the partner or sponsor through whom a person came — one nullable `partner_name`
on a registration, a line of «Lista internă (doar notițe)» and an invitation, a name present meaning «de la parteneri».
Set by the tick «E de la parteneri» with its box «Numele partenerului sau sponsorului» (a tick without a name is refused
at the box; unticking clears it): on a line — at the add and in its own fold — by the Organizer and above, as the line's
add and note; at an invitation's send, one name for the whole press, by the Administrator; on a registration's page and
from its row on the registrations list (a select of the event's partners and a box, a typed name winning; one event
chosen) by the Administrator alone (`canManageRegistrations`, asserted by `setRegistrationPartnerAction`,
`setRegistrationPartnerFromListAction` and `partner-mark.ts#setRegistrationPartner`; the Organizer reads the name). It
travels with the person: every move of a line that makes a registration carries it in the move's transaction, «Mută pe
lista de elită» drops it, and an invitation's name is written where its «Elită» is honoured — at the link's press and at
an adoption — through `partner-mark.ts#writeRegistrationPartnerName`. Audited (`registration.partner_set`, whether a name
is now present and, carried, `via`; `event_reserve.partner_saved` on a line) — never the name. Read by the registrations
list (its column «Partener», sorted by it, and the filter «De la parteneri» — any partner or one of the event's), the
registration's page, the internal list, «Invitații», the registrations' Excel and CSV («Partener», before the notes) and
«Toate datele unei persoane»; never by a public page, an email, the desk, the file
given to sponsors, the allocator or the capacity formula (`tests/unit/registrations/partner-never-leaves.test.ts`). No
state, place, count, email or declaration moves.

Beside those two, and like them a mark that changes nothing else: **«Participă la tombolă»** (2026-11-16, `DECISIONS.md`
§949; the owner: «o bifă importantă, și coloană peste tot de „participă la tombolă" și o setare per eveniment cum ar fi
„avem tombolă" dar doar în backoffice vizibil»). An event that holds a raffle says so in its editor («Avem tombolă»,
`events.has_raffle`, off by default, one edition's own: no series edit, copy or event file carries it, and no public
column reads it) — ticked by an Administrator, whose save the event's is (§10.2, `canEditEventFields`); the Organizer
reads it. On such an event the registrations list — one event chosen — has a column «Tombolă»: one boolean
`in_raffle` on a registration, **on by default**, unticked or ticked again by whoever reads the registrations — the
Organizer and the Administrators, by the tick's own predicate (`roles.ts#canSetRaffleMark`, `DECISIONS.md` §953: the
readers' set, written as `canReadRegistrations` so the two move together, and named apart so the reading predicate
authorizes no write; asserted by `setRegistrationRaffleAction` and `raffle-mark.ts#setRegistrationInRaffle`; the owner:
«doar adminul și organizatorul pot bifa și vedea asta») — at any
time and in any state, audited (`registration.raffle_included` / `registration.raffle_excluded`, the new value only).
At the race-day desk the same mark has a door of its own since §1020, every desk role's, asked first and audited with the
desk's door beside the new value (DESK, below).
**It is the one thing the Organizer changes on a registration** (§289 gave the Organizer the list to read and nothing on
it to change): the raffle is the organizers' own to run, and the tick moves nothing a registration owns. Beside it the
raffle's own rows, not the registration's: the sign-ups the Organizer records, «Șterge înscrierea» and an elite line's
ticks, on «Ziua cursei» → «Tombolă» (§984, below). The «Voluntari» list has the same tick on a volunteer
(`event_volunteers.in_raffle`), pressed by whoever works the volunteers (`canManageVolunteers`) and audited as every
edit of a person's boxes. A tick decides one thing: whether the person's number is written on «Lista pentru tombolă»
(§15.10), which also says, beside each person, whether they were there — a runner checked in at the desk or by «Am
ajuns» from their own link, a volunteer ticked «Prezent» (below). Read by those two lists, that file, «Toate datele unei persoane» and the raffle's one answer
below, which the «Tombolă» tab, the person's pages and the desk (its list and its view of a person) put into words; never
by a public page, an email, another export, the allocator or the capacity formula (`tests/unit/registrations/raffle-never-leaves.test.ts`). No state, place, number, email or
declaration moves, and the person is not told.

**A raffle with a sign-up of its own** (2026-11-18, `DECISIONS.md` §984; the owner: «Dar pentru tombolă trebuie să am o
înscriere separată» — «Practic oamenii trebuie să își treacă numărul de concurs și numele, dar trebuie să am și o bifă de
„voluntar”» — «trebuie să bifez acolo cine se poate înscrie: doar alergătorii și elitele și voluntarii» — «vreau să văd în
dreptul fiecărei persoane dacă participă la tombolă»). Beside «Avem tombolă», in the editor (the Administrator's save,
§542; one edition's own, as `has_raffle`: no series edit, copy or event file carries them, and no public query reads them but
the gate below): **«Cine poate participa»** — «Alergătorii», «Elitele», «Voluntarii» (`events.raffle_runners`,
`raffle_elites`, `raffle_volunteers`, each on by default) —, **«Cum»** — «Din oficiu», everybody of the ticked groups, the
file as it was, or «Cu înscriere separată» (`events.raffle_sign_up`, off by default): only those who signed up — and
**«Înscrierile la tombolă sunt deschise»** (`events.raffle_sign_up_open`, off by default; unticked at the draw). The groups
decide in both modes. A line of the race's elite list takes part like a person: «Participă la tombolă» and «Prezent» of its
own (`event_elite_entries.in_raffle`, on by default; `present`, off by default — the desk checks no line in), both ticked on
the «Tombolă» tab by the Organizer and the Administrators (`canTakeRaffleList`), audited by the line's id.

*Who takes part* is one pure function (`volunteers/domain/raffle.ts#raffleParticipation`), and every file, count, list
column, page, the desk and the tab read it: `in`, or the first thing that keeps the person out — `groupNotAllowed`,
`notConfirmed`, `noNumber`, `takenOut`, `notSignedUp` (the last only «Cu înscriere separată»). *The gate* is one pure rule
(`raffleSignUpClosedFor`): a raffle, the sign-up mode, the sign-ups open, a published, scheduled race not ended (its end,
else the next midnight after its start day on its own clock), «Regulamentul tombolei» in force and the privacy notice in
force naming `{{raffle}}`, both in every language (§12.5), and the person's group ticked. Shut, no door is drawn and every
action refuses, writing nothing. *The store* is `event_raffle_entries`: one row per person per event — exactly one of a
registration, a volunteer or a line of the elite list, each `ON DELETE CASCADE` like the event —, the door (`method` LINK,
FORM, DESK, STAFF), the rules' acceptance (version, moment, language, `signedTextHash` over the text with its blanks filled,
the blanks), the name typed on the form, the IP address and browser of an electronic door, the staff member who recorded a
desk's or the organizers' one (`SET NULL`) and the notice's version; deleted thirty days after the event's start by the
maintenance sweep (`jobs/retention.ts`, step `event-raffle-entries`), listed in «Toate datele unei persoane», audited as
`event_raffle.entry_created` / `entry_withdrawn` with the door and the group — never a name.

*The doors*, while the gate is open: **LINK** — a «Tombola» card on the person's own «Gestionează înscrierea» for a confirmed
real registration with a number of a ticked group: the rules in a fold, «Am citit și accept Regulamentul tombolei»,
«Particip la tombolă»; once in, «Nu mai particip»; POST only, the link read and never spent, another adult on the address
taken out from it but never signed up (§547, §421). **FORM** — the event's own page `/events/[slug]/tombola`, linked from
the event page by one calm link while the gate is open: «Numărul de concurs», «Numele», «Sunt voluntar» while the volunteers
may, the rules and the tick, the notice's line; the honeypot, the timing check, Turnstile when its keys are set and two
throttles (§19.4). The number names a confirmed real registration of a ticked group (or, with «Sunt voluntar», a confirmed
volunteer) whose registered name holds every word typed — both folded: case, diacritics, punctuation, spaces; at least two
words unless the name has one (`typedNameMatches`); anything else is one neutral sentence that says neither which half was
wrong nor whether the number exists, and a person in already reads the thank-you again. **DESK** — inside every row of the
desk's list (where a search by name or number, or a typed code, lands; one read for the rows shown) and on the view of a
scanned person: «Tombolă: participă / nu participă» and why, to every desk role, in both modes — a person taken out reading
«nu participă — scos de la tombolă» to every desk role since §1020, the desk taking people out too — and «Înscrie la tombolă» in
the open sign-up mode for a person not taken out (the «Tombolă» tab keeps its own), the person having accepted the rules on paper or aloud, coming back where it was pressed.
Under the same line, since §1020 (amending §949 and §953 for the desk), every desk role (`roles.ts#canSetRaffleMarkAtDesk`, written
as `canWorkTheDesk`; never a member) takes a registration that takes part off the raffle — «Scoate de la tombolă» — or puts one
taken out back — «Pune înapoi la tombolă» —, asked first (the question names the person and the race number, «Anulează» focused,
nobody emailed), through `raffle-mark.ts#setRegistrationInRaffleAtDesk`: the same mark in one statement, only for a real
registration of an event that holds a raffle (else `RAFFLE_NOT_ELIGIBLE` / `RAFFLE_NOT_HELD`, nothing written), a second press
writing nothing, otherwise one audit row with the staff member and `door: "desk"` — read back by «Ziua cursei» → «Jurnal» («a
scos de la tombolă» / «a pus înapoi la tombolă», filtered and counted per account) and by the registration's timeline («· la
masă»). A registration marked «Elită» is a desk row like any other; a line of the elite list and a volunteer are not at the desk
and keep the organizers' ticks; «Cine poate participa» still takes a whole group out; a row the desk draws read-only (§82) offers
no press. **STAFF** — the organizers' «Înscrie» on
a volunteer's page and on the tab, a line of the elite list's only door. Nobody is emailed at any door, at a withdrawal or at
«Șterge înscrierea», and no public cache is expired: no public page reads a sign-up
(`tests/unit/volunteers/raffle-entries-never-leave.test.ts`).

**«Confirmă pentru tombolă»** (2026-11-20, `DECISIONS.md` §1028, amending §984 and §1023; the owner, the day before the race, of a
volunteer of seventeen whose parents' volunteering agreement was still missing: «vreau să pot să o confirm și pe [ea] pentru tombolă,
chiar și fără acordul părinților»). The Organizer and the Administrators (`canTakeRaffleList`, asserted by
`checkin/tombola/actions.ts#raffleConfirmVolunteerAction` and again by `volunteers/raffle-confirmation.ts#confirmVolunteerForRaffle`;
the desk's Voluntar, the Redactor and Tehnic are drawn no button and refused FORBIDDEN) confirm a volunteer who is «Înscris» — not
confirmed, not cancelled — **for the raffle alone**, on the person's row of the «Tombolă» tab and on their own page, while the event's
raffle takes its volunteers and the person is not taken out (and, «Cu înscriere separată», while the gate takes volunteers:
`domain/raffle.ts#raffleConfirmationOffered`). Asked first by the house's dialog, which names the person and says nobody is emailed.
**A minor** — under eighteen on the event's day, the age «Acordul părintelui lipsește» is decided by (`isVolunteerMinor`) — is
confirmed only with the way the parent or guardian agreed chosen on the row («telefonic», «la fața locului», «în scris») and the
dialog's box «Părintele sau tutorele a fost de acord să participe la tombolă» ticked; the service refuses without either
(`RAFFLE_GUARDIAN_MISSING`, naming what is missing, `raffleGuardianRecord`), the approved «Regulamentul tombolei» saying «Un
participant minor se înscrie cu acordul părintelui sau al tutorelui său.»; an adult is asked nothing. One transaction under the
event row's lock (the V numbers' serialization point, §1023): the person's V number drawn when they have none — `drawVolunteerNumber`,
the draw «Confirmă» makes; a later «Confirmă» keeps it, a number is never reissued —, the row marked
(`event_volunteers.raffle_confirmed_at`, `raffle_confirmed_by_staff_user_id` `SET NULL`, and for a minor `raffle_guardian_agreed`
with `raffle_guardian_way`, both or neither by the table's CHECKs; migration `0227_volunteer_raffle_confirmation`, expand only),
and «Cu înscriere separată» the person signed up by the organizers' own door (STAFF, the row's «A acceptat regulamentul» required,
`raffle-entries.ts#signUpConfirmedVolunteerInTransaction`); one audit row of its own, `volunteer.raffle_confirmed` — the staff
member the actor, whether a minor, the way, the number, never a name — read by «Ziua cursei» → «Jurnal» («a confirmat pentru
tombolă», with «acordul părintelui: telefonic» for a minor; filtered and counted per account). **It is not the volunteer's state**:
the person stays «Înscris», their volunteering agreement and the parent's link exactly as they were, and «Confirmă» as a volunteer
still waits for the parent's volunteering agreement (§768). The one answer reads it (`raffleConfirmed`, `volunteerConfirmedForRaffle`:
never a cancelled volunteer; a minor's only with the parent's agreement recorded): the tab and its counts — whose row says «Da ·
confirmat doar pentru tombolă», with the parent's way —, the «Voluntari» list's «Tombolă» column, the volunteer's page, both files,
the files for random.org, the public form's «Sunt voluntar» and «Toate datele unei persoane». «Scoate» still takes the person out.
Nobody is told.

*Beside each person*: the registrations list's and the «Voluntari» list's «Tombolă» column (one event chosen that holds a
raffle) says «Da», or «Nu» with the reason in a few words, under the organizers' tick; a registration's page and a
volunteer's page say it in one line. **«Ziua cursei» → «Tombolă»** (`/admin/checkin/tombola`, every desk role's since
§1014 — `canReadRaffle` = `canWorkTheDesk`, a 404 to a member —, drawn among the tabs only for an event that holds a raffle)
has the settings in one line, the counts by group and how many of them were there, the filters «Toți», «Participă», «Nu
participă», «Doar prezenții», everybody of the three groups in one table — number, name, group, «Participă» with the reason,
how and when they signed up, «Prezent» —, the organizers' «Înscrie», «Scoate» / «Pune înapoi», «Șterge înscrierea» (asked
first) and a line's «Prezent», both files, and prints without its controls. A desk role that is not an organizer reads the
same table, counts and filters with words of its own above them, but not how and when anybody signed up, nor the reason
«scos de organizatori» (a plain «Nu»; the desk's own line says «scos de la tombolă» since §1020, with its press), and gets one press: the desk's «Înscrie la tombolă» on a registration
that may still sign up and was not taken out, the person having accepted the rules on paper or aloud (DESK, its recorder);
the organizers' presses, the way to the editor and both files stay `canTakeRaffleList`', and the file's route refuses
anybody else. Never an address, an email or a telephone: the roster carries none. The draw itself is the club's, outside the
site.

Beside that tick, and like it a mark that changes nothing else: **«Prezent»** on a volunteer (2026-11-18, `DECISIONS.md`
§983; the owner, three days before the race: «La voluntari trebuie să trec prezent/absent ca să pot face tombola doar
pentru cei prezenți»). One boolean on the person's row (`event_volunteers.present`, false by default — unticked is absent,
and there is no third state), ticked or cleared by one press on the «Voluntari» list's row — the column «Prezent», right
before «Are kit» — or beside the name on the person's page, by whoever works the volunteers (`canManageVolunteers`,
asserted by `setVolunteerPresentAction` and again by `volunteers.ts#changeVolunteer`, kind `setPresent`), for a person in
any state, as «Are kit» is, and audited as every edit of a person's boxes (`volunteer.edited`: the box's name and the new
value, never a name). The list's strip says «Prezenți: N» and «Absenți: K» beside «Cu kit» — always, a nought too — over
the event's and the search's «Înscris» and «Confirmat» (a cancelled person is neither present nor missing), each a pill
that filters the list to those people (`present=yes|no`), combined with the list's other filters as «Cu kit» is: with
«Doar membrii» or a state chosen it lists the ones that filter keeps too, fewer than the figure. The mark decides one thing: a volunteer's «Prezent» on «Lista pentru tombolă», and who of
them is on its present-only twin (§15.10). Read by that list, the person's page, that file, «Transformă în voluntar»
(below), «Toate datele unei persoane» and «Ziua cursei» → «Tombolă», which says it in words beside whether the person takes
part — every desk role's tab since §1014, the tick and its press staying the list's; never by a public page, an email, a badge,
the desk — which checks runners in, never a volunteer — the public volunteers' list or the allocator, and not by «Planul voluntarilor», the event editor's
card or the volunteers' Excel and CSV until a change of their own (`tests/unit/volunteers/presence-never-leaves.test.ts`).
No state, role, point, number, tick or email moves, no public cache is expired, and the person is not told.

The «Voluntari» list keeps one more thing of the organizers' own on a volunteer, and it is words rather than a tick:
**«Decizie pentru ziua cursei»** (2026-11-16, `DECISIONS.md` §954; the owner, of that list: «si la voluntar trebuie sa am
si decizie pt ziua cursei»). One nullable line on the person's row (`event_volunteers.race_day_decision`, one paragraph,
at most 300 characters, held by a CHECK): what the organizers decided for that person on race day — «vine la 8:00 la
start», «rezervă» — replaced when they change their mind. It is not a note (`event_volunteer_notes`, a dated thread with
its authors), not the state and not the person's answer. Written, changed or — by an empty box — cleared by whoever
works the volunteers (`canManageVolunteers`, asserted by `setVolunteerDecisionAction` and again by
`volunteers.ts#changeVolunteer`, kind `setDecision`), for a person in any state, a cancelled one included («nu mai vine»
is a decision), and audited as every edit of a person's boxes (`volunteer.edited`: the box's name and whether a decision
stands after it, never the words). Read by that list (the column «Decizie ziua cursei», with the row's dialog), the
person's page (an open card in the organizers' part, with the same form), the event card's row of the person and «Toate
datele unei persoane»; never by a public page, an email, a badge, the desk, the public volunteers' list or the raffle's
file — and not by the volunteers' Excel and CSV or «Planul voluntarilor» until a change of their own
(`tests/unit/volunteers/decision-never-leaves.test.ts`). No state, role, point, number, tick or email moves, no public
cache is expired, and the person is not told.

The organizers' **«Note interne»** on a volunteer (`event_volunteer_notes`, amending §754's single line;
`volunteers/volunteer-notes.ts`) are that dated thread: read, added and — since 2026-11-17 (`DECISIONS.md` §964; the
owner: «lasă-mă să editez și nota internă») — changed by whoever works the volunteers (`canManageVolunteers`), a note
being changed or deleted only by its author or by an Administrator (`canManageRegistrations`; one rule for both verbs,
`mayChangeNote`). A change reads the words as the add does (the same limit, `NOTE_EMPTY`, `NOTE_TOO_LONG`), writes them
and `updated_at` and never the note's moment or author, and the same words write nothing; each verb is audited
(`volunteer.note_added` / `volunteer.note_edited` / `volunteer.note_deleted`) with the volunteer's id and never the
words, and no earlier words are kept anywhere. The «Voluntari» list says the newest notes' words alone, with no day or
hour — the person's page keeps both, and the author — and «Modifică nota» changes the newest one from its row; the
person's page has «Modifică» beside «Șterge» on each note the reader may change. No email, no public cache tag, nothing
else of the person moves. A registration's notes (§777) keep their add and delete: they are not changed.

Beside the eight too, and made of them rather than a ninth: **«Transformă în voluntar»** on a registration's page and
**«Transformă în alergător»** on a volunteer's (2026-11-15, `DECISIONS.md` §948; the owner: «aș vrea să pot să „transform"
un alergător în voluntar și invers»; `volunteers/transform.ts`). The Administrator's (`canManageRegistrations`, asserted
by `turnRunnerIntoVolunteerAction` / `turnVolunteerIntoRunnerAction` and again by the service and by every verb under
it; the Organizer, who works the volunteers, is offered neither). A volunteer is still not a registration: each press is
the two presses an Administrator would make by hand, in one transaction under the event row's lock, so the person is
never on both lists or on neither —

- **a runner turned volunteer** is cancelled by verb 2 (`cancelRegistrationByStaff`: the allocator, the place offered to
  the front of the waiting list, the cancellation's own audit row with the page's reason) and entered on the event's
  volunteers by the volunteers' hand entry (`changeVolunteer`, `add`) with the role the Administrator chose, then
  confirmed. The entry carries the registered name, the address, the telephone number and the language; the date of
  birth, sex, city, club-member tick and shirt size only while the privacy notice in force names the volunteers' answers
  (§765); never a place on a public list. Refused with nothing written: a registration that cannot be cancelled (§10.5),
  a test one, a person under eighteen on the event's day (`RUNNER_TO_VOLUNTEER_MINOR`: a minor volunteers with a parent's
  agreement, which the hand entry asks), a role that is not the event's, an address already on the event's volunteers.
  The person's two emails — «Înscriere anulată» and «Rolul tău de voluntar» — go together or, answered «… fără email»,
  not at all; the next in line's offer always goes;
- **a volunteer turned runner** is entered by the official waiting list's own entry (`enterOnWaitlistByStaff`, §872: the
  relay tick, the address vouched for, the one allocator — a counted free place or the back of the line, never ahead of
  anyone — that state's ordinary email, the declaration the person's own to sign) under the two names the Administrator
  checked, in the language the volunteer's row holds, and the volunteer is cancelled by the volunteers' own verb, keeping
  the row and its roles. Refused with nothing written: every refusal of that entry (after the start, the line full, the
  person already on the address), a cancelled volunteer, one with no address (`VOLUNTEER_TO_RUNNER_NEEDS_ADDRESS`).
  Nothing the person told the organizers as a volunteer is copied onto the registration.

A number never moves with the person: the runner's stays retired with the cancelled registration and the volunteer's V
number (§1023) with the cancelled row; each list draws its own — a runner turned volunteer the next V number at the
confirmation, a volunteer turned runner a race number when confirmed. One audit row ties the two (`registration.became_volunteer`,
`volunteer.became_runner`), ids only, beside each verb's own.

**«Participă la tombolă» does move with the person** (2026-11-16, `DECISIONS.md` §953, amending §948 and §949):
somebody an organizer took out of the event's raffle is out of it on the other list too — the
new row would otherwise start in, the column's default, and a press that was about something else would put the person
back on «Lista pentru tombolă». Each way through the tick's own writer, in the transform's transaction and with that
writer's audit row: the volunteers' `setRaffle` for a runner who was out; `raffle-mark.ts#setRegistrationInRaffle` for
the registration the entry wrote, which takes the volunteer's tick whichever it is — the entry may restart a
registration of that person cancelled earlier, and that row keeps what it once held. Neither the allocator nor the staff
entry reads the column (`raffle-never-leaves.test.ts`), which is why the transform says it and not the entry. Nobody is
told, and nothing else of either row moves but «Prezent» and a raffle sign-up (below).

**«Prezent» moves one way** (2026-11-18, `DECISIONS.md` §983): a runner the desk had checked in is there, so «Transformă
în voluntar» ticks the new volunteer «Prezent» — through the volunteers' own `setPresent`, in the transform's transaction
and with that writer's audit row — and a press about something else never drops a person who is there from «Lista pentru
tombolă — doar prezenții». «Transformă în alergător» carries nothing: checking a runner in is the desk's verb, with its
own conditions (a confirmed registration, at an event neither over nor cancelled), and the entry makes a registration
that waits or holds a place.

**A raffle sign-up moves both ways** (2026-11-18, `DECISIONS.md` §984): where the event's raffle asks a sign-up of its own,
the person's sign-up — the same `event_raffle_entries` row, its door and its acceptance of the same rules for the same
event — moves to the row the person becomes, in the transform's transaction (`raffle-entries.ts#moveRaffleEntry`), its id
in the transform's own trail row (`raffleEntryId`). Otherwise the cancelled row would keep it and the new one read «nu s-a
înscris»: a press about something else would drop a person who signed up. A registration the entry restarted that holds a
sign-up already keeps its own, and the other stays with its cancelled row until the sweep.

---

## 16. Email

### 16.1 Outbox

Registration/database state is authoritative when Mailgun fails.

Worker:

- small batches;
- safe claim/lock;
- bounded backoff/max attempts;
- sanitized errors;
- at-least-once assumption;
- state-aware idempotency;
- deliberate manual resend gets new identity;
- Admin retry;
- no Redis.

PostgreSQL `FOR UPDATE SKIP LOCKED` may be used when supported by implementation.

**The order of the claim** (`DECISIONS.md` «Cere reconfirmarea», `notifications/outbox.ts`): on each road, each step
oldest first and in the room the steps before it left — (0) a registration's own messages, every type that is neither a
send to many nor bulk, and an Administrator's manual resend (`is_manual_resend`) of any type, which is that runner's own
message; (1) `EVENT_CANCELLED`; (2) `EVENT_UPDATE_NOTICE`; (3) `EVENT_REMINDER`; (4) `ORGANIZER_MESSAGE`; (5)
`EVENT_THANKS`; (6) `REGISTRATION_OPENED`; (7) the bulk ones (`BULK_MESSAGE_TYPES`, §445) under their cap. Steps 1–6 are
`domain/bulk.ts#SEND_TO_MANY_MESSAGE_TYPES`: one message per registration (or per address that asked) queued by one press
or one job, about two hundred at a time, the most urgent first — a race called off, then a moved start, the reminder, the
organizers' words, the thank-you after the race, and the announcement to people not yet registered; a club copy rides
with its type. The same order for a press's own rows and in the batch handed to the worker. So a send of two hundred never
stands in front of a verification or an offer queued after it. **No reserve**: the sends to many get no cap, no hold and
no mark; `/api/health`, the queue panel and the public «emailurile întârzie» never call one late for waiting its turn —
the deferred, paused-late, stopped-late, retrying-late and failed counts still catch it — while a manual resend of one is
judged as the person's own. While Mailgun is stopped and «Gmail preia când Mailgun se oprește» carries (§622), Gmail
carries what it always carried, in this same order: the registrations' own first. **The bulk hold never carries a stop
mark into the future**: a due row the newsletter's hold moves to the reset loses Mailgun's pause or allowance mark (its
stop has ended; a stop in force is `platform_settings.mailgunStop`), which before closed Mailgun's whole road until the
next reset. «Trimite acum» (§540), the batch size, the pinger, the hourly pace and the newsletter's reserve are unchanged.

### 16.2 Job endpoints

```text
POST /api/internal/jobs/email-outbox
POST /api/internal/jobs/registration-maintenance
```

Require verified scheduler identity or a scoped `JOB_SECRET`. Job correctness MUST NOT depend on an in-memory timer staying alive. A minimal external scheduler may call these endpoints; persisted PostgreSQL state remains authoritative and jobs are idempotent/restart-safe.

Registration maintenance:

- expire pending email tokens/registrations where policy applies;
- expire declaration holds — only as many as the queue wants places for, oldest deadline
  first, or all of them on an event that has started (`DECISIONS.md` §160); a lapsed hold
  nothing wants is kept, and its event is not even selected — except the window deadline's own
  release (§914): an event whose armed deadline has come is selected with **no** «somebody waits»
  condition (`deadlineReleaseDueSql`), runs it once (its memory column), and `next-work` wakes the job
  at that deadline;
- select scheduled events only: a `COMPLETED` event is over (§82), and a `CANCELLED` one is
  left as it was cancelled (§331) — no hold or offer expired, no waiting list closed, no place
  offered, nothing mailed;
- expire waiting-list offers;
- queue the reminder two days before an event, and with it the declaration once more to
  whoever still owes a signature (`DECISIONS.md` §160) — except a place held until a
  participation window's deadline before the start, whose last call goes «Termene»
  `lastCallHours` (48 by default; 0 = none) before that deadline, once per deadline instant
  (`registration:<id>:sign-reminder:<deadline>`, `DECISIONS.md` §665);
- queue the verification email once more (`DECISIONS.md` §653): the address link, the club's hours
  after the last one left («Termene» `verificationRetryHours`, 20 by default), to a
  `PENDING_EMAIL_CONFIRMATION` registration of a scheduled event whose link still has an hour — while
  fewer than one plus `verificationRetries` (1 by default; 0 switches it off) verification emails
  count for the address and the event — every one that left, and every one the job re-sent whatever
  became of it, the person's «Retrimite» and a staff resend included (`registration:<id>:verify-retry:<n>`); one per address and event, at most 50 a run oldest
  first, none while the outbox is behind (§623) or an email for them waits to leave, never to an address
  whose refusal still stands on any of the participant's own messages, for any event — a complaint, or a
  refusal with nothing delivered to the address since; not the club's own mailboxes' refusals, not the
  club's Mailgun account refused at the send, and not a newsletter's: §653's «…for any event or a
  newsletter» loses its newsletter, which the code never read (a newsletter row carries no participant,
  and its audience is the public's) (`DECISIONS.md` §670); no deadline moves and the allocator is
  not called;
- close remaining waiting-list entries for events that have started, with
  `expiry_reason = EVENT_STARTED`;
- call fill available spots;
- bounded/idempotent/observable;
- record a `job_runs` row for every invocation;
- prune the rows whose purpose is spent (`DECISIONS.md` §45): `job_runs` past 30 days,
  `rate_limit_buckets` past 1 day, spent or long-expired `email_action_tokens` past 30 days, and
  `SENT` `email_outbox` rows past 90 days. Last in the run and in its own `try`/`catch`, because
  expiring a hold is the duty and tidying is not, and a failed sweep MUST NOT fail the run.
  `registrations`, `participants`, `declaration_acceptances`, `audit_logs` and `events` are
  never swept: how long the club keeps a runner's entry is a policy question for the club, and
  erasing one person is §15.11's own action.

The maintenance job is a delivery and liveness mechanism, not a correctness mechanism.
Capacity and queue correctness come from transaction-time expiry evaluation (§10.6). The
job exists to send expiry messages, promote the queue on an otherwise idle event, and
retry the outbox.

Invocation has three layers, and on a serverless host none of them is a process:

- **after the request that made the work** (2026-09-18, `DECISIONS.md` §68): `enqueueEmail`
  schedules one drain of the outbox with `after()`, run once the response has gone out. Not
  an interval — one shot, per request, for that request's message — so a verification link is
  in the participant's inbox in seconds rather than at the next tick. Silent in `test` and
  outside a request; a failure leaves the row PENDING for the next layer;
- primary: an external scheduler posting to the job endpoints with `JOB_SECRET`, **every
  fifteen minutes by day and hourly at night**, club time (`jobs/quiet-hours.ts`: quiet from
  23:00 to 07:00 `Europe/Bucharest`). It was five around the clock: five keeps a Neon compute
  awake, which on Launch turns idle time into about 180 CU-hours, or $19.08 per project in a
  30-day month at the rate verified 2026-09-22 (§68 and §280 have the arithmetic). The site MAY be slower at night — a cold start on the
  first request after an idle hour — and MUST NOT be slower by day for the same reason. This
  deploys to serverless functions (§7), which have no persistent process for an in-process
  interval to live in;
- backstop: a second, independent caller on the same endpoints, because the jobs are
  idempotent and two callers cost one wasted query while one caller that stops costs a
  participant their place in the queue.

`jobStalenessThresholdMs(now)` is twice the cadence in force plus five minutes — 35 by day,
125 at night — so the scheduler reads `ok` on `/api/health` at either cadence and `stale` when
it has actually missed a run.

**A scheduler that fires late is a promptness failure, never a correctness one**, and the
distinction decides how much to spend on it. Expiry is evaluated against `now` on every read
(§10.6), so a two-hour gap releases a place two hours late — it does not release it to the
wrong person. What a late run delays is the *message*: the offer email the next runner is
already entitled to. Choose the primary caller on that basis, and measure it with
`/api/health` rather than with the scheduler's own dashboard: `stale` there is the only report
that reflects what the application actually saw.

The scheduler is named in `SETUP.md` §26, which also records what GitHub Actions' `schedule`
trigger measured on this repository. Changing it must not change business logic.

### 16.3 Message types

```text
VERIFY_REGISTRATION_EMAIL
COMPLETE_DECLARATION
WAITLIST_JOINED
WAITLIST_SPOT_OFFER
REGISTRATION_CONFIRMED
REGISTRATION_CANCELLED
WAITLIST_OFFER_EXPIRED
REGISTRATION_MANAGE_LINK
PROFILE_MANAGE_LINK
REGISTRATION_STATE_NOTICE
EVENT_REMINDER
EVENT_THANKS
DECLARATION_SIGNED
DECLARATION_ARCHIVE
BIB_ASSIGNED
STAFF_INVITATION
REGISTRATION_OPENED
CLUB_CONFIRMATION_NOTICE
EVENT_UPDATE_NOTICE
EVENT_CANCELLED
DECLARATION_HOLD_EXPIRED
EVENT_INVITATION
PLACES_ALERT
UNSIGNED_RELEASED
REGISTRATION_ADDRESS_REMOVED
REGISTRATION_ADDRESS_ADDED
VOLUNTEER_POINT
LIST_CONSENT_RECORDED
```

`LIST_CONSENT_RECORDED` (§1017; the desk's eye, §10.10, §15.11 verb 5) is queued by
`registrations/desk-list-wish.ts#recordListWishAtDesk` alone — at a desk role's press, in its transaction, once
per recorded wish (`registration:<id>:list-consent-recorded:<audit row>`), to the registration's own address in
its language, and only when the press recorded the wish to appear by name: «La masa de ridicare a numerelor ai
cerut să apari cu numele pe lista participanților și în clasament» (for a minor, to the parent or guardian, naming
the child). Its one button is the public list's own switch, a `LIST_CONSENT` link minted at the send — the
confirmation's second token, superseding the older one (§12.8) — with the platform's sentence above it, whoever
rewrote the words. The renderer withdraws it, and the club's copy beside it, when the name is off the list again
by then or the registration is over or erased. Classed with the confirmations: their road, the participant's own
mail, a club copy as every participant message has. No «Nu mai pot ajunge»: it is about the name, sent to
somebody standing at the desk.

`VOLUNTEER_POINT` (§956; «Trimite fiecăruia punctul lui» on «Planul voluntarilor», §17) is queued by
`volunteers/point-mail.ts#sendVolunteerPoints` alone — at an organizer's press (`canManageVolunteers`, asked by
the action and again by the service), in that press's transaction, under the event row's lock: one message for
each volunteer of the event who stands at one of its points, is not cancelled and has an address, in the
language of their own row. A point is any point of the plan (§961, `volunteers/plan-points.ts#listPlanPoints`):
one of the event's «Puncte pe traseu», one the organizers typed by hand, or one at the start–finish — counted,
told and «already told» alike. A person at the start–finish is told the place with no number and no kilometre
(«Ești la start–finish: …»); a point that has coordinates is said with them and «Deschide pe hartă», in the
HTML and in the text; who «already knows their point» does not change when a point's name, kilometre, kind or
coordinates do, so «Trimite din nou tuturor» is how a place typed later is sent — its «Notă pentru voluntari» is
the one thing of a point that does (below, §1011). Never by placing, moving or taking a person off; never by a
job; never to another event's people. The payload holds ids and the telling (`eventId`, `volunteerId`,
`checkpointId`, `round`: 1 for the person's first message, one more for each later one) and the key is exactly
that, `volunteer-point:<volunteer>:<point>:<round>`.

**The outbox's own rows are the memory of who was told** — no column, no table. A person «already knows the
point they stand at» when the newest of their rows still waits to leave (PENDING, PROCESSING) and names that
point at the address their row holds now, or else when the newest of their rows that reached them (SENT,
COMPLAINED) does and left (`sent_at`, else `created_at`) at or after the moment the point's «Notă pentru
voluntari» last changed. Anything else is not told: no row; a row **withdrawn** at the send, which the outbox
deletes; a row that **failed** or **bounced**; a message that named another point or went to an address
corrected since; a message that reached them before the point's note last changed, which carried the note as it
was. A press writes only to those not told; «Trimite din nou tuturor» writes to everybody at a point with an
address, each with their next round. An older round still waiting when a newer one is queued — or a failed one
put back in the queue — is withdrawn at the send, so pressing again while a message waits makes one message, not
two. The send reads the person's rows without a lock, so this holds for a row that has not started to render:
one the outbox was already sending when «din nou tuturor» committed the newer round is not called back, and both
leave — a known edge, left as it is, since each was asked for by a press. The limit of this memory is the
outbox's retention (ninety days): a point told earlier than that is told again by the next press.

**A changed note is told again** (§1011, amending §1009, and §961's rule above for this one field of a point). The
moment is the point's own, `event_checkpoints.volunteer_note_changed_at`, stamped by
`volunteers/plan-points.ts#changePlanPoint` in the save's own transaction when — and only when — the note's words
change after the service's trimming: written, changed in either language, or taken off. A save that leaves them as
they were stamps nothing, and a name, a kilometre, the kind or coordinates changed never un-tell anybody; a note
written before the column has no moment and un-tells nobody. A message still waiting (PENDING, PROCESSING) still
tells, whenever the note changed: it is drawn as it leaves and says the note as it is then. So the next ordinary
press writes to the people of that point told before the change, each with their next round, and to nobody else
for it — another point's people stay told, and «Trimite din nou tuturor» is not needed. The rule is one pure
function, `point-mail.ts#tellingOf` (`alreadyTold` is its «told»); `readVolunteerPointMail`, the plan page's one
reader of the question's numbers, counts per point the people to be told again, which «Pe puncte» says under the
point's note (§17). The note's edge, known and left as it is like the one above: a message drawn a moment before
the save and taken by the provider a moment after it says the old note and counts as told — `sent_at` is the one
moment the outbox keeps of a send, and a column for the moment a message is drawn would close it.

Everything the message says is read at the send: the event and its day, the point's number in the route's
order, its name, its kilometre and its note, the roles given and what they ask in the sentence the role's own
message uses (nothing about roles when none is given), the contact person of the roles' category (§774), the
plan's pictures — each shown once and linked to the whole of it in both halves — and its links (`DECISIONS.md`
§978) when the plan has some, and the
event's page. It names no other volunteer and no telephone number but that contact's. The renderer withdraws
it for a person cancelled or deleted, with no address or another address, at no point or at another point than
the one queued (moved, taken off, the point deleted), and for an older round that still waited when a newer one
was queued. Classed as `VOLUNTEER_ROLE_ASSIGNED` is: the confirmations' road, a person of the public, no club
copy, no token and no button; the club may rewrite its words (`{eventTitle}`), and the point, the roles and the
picture stay the platform's own lines around them.

`REGISTRATION_ADDRESS_REMOVED` and `REGISTRATION_ADDRESS_ADDED` («Schimbă adresa», §15.11 verb 8) are queued
by `service.ts#changeRegistrationAddressByStaff`, in the move's own transaction, once each
(`registration:<id>:address-changed:<old|new>:<instant>`), in the registration's language: the first to the
old address, its participant's — the organizers changed the address, its links no longer work, the contact
page to object, never the new address — queued whatever that address's refusals say; the second to the new
address, that it now receives the registration's messages and whether the next step follows. Neither carries
a token. The renderer withdraws every other participant message of the registration whose participant is no
longer the registration's; the first is the one it lets through, unless the registration was moved back to
that address since.

`UNSIGNED_RELEASED` (§914) is queued by `unsigned-release.ts#completeDeadlineRelease`, in the transaction
of the window deadline's own release, to the `PLACES_ALERT` audience (every Administrator and
Superadministrator with an address, in their own language) — only when the release freed a hold or left
one unsigned — once per deadline and person (`unsigned-released:<event>:<deadline>:<staff>`): the counts in
the payload, no participant, no token; its one button opens the event's registrations. The
`DECLARATION_HOLD_EXPIRED` that release queues carries the deadline and is copied to no club address:
this summary is the club's copy.

`PLACES_ALERT` (§906) is queued by `places-alert.ts#watchPlacesAlert`, in the transaction of the
allocator write that crossed an event's «Anunță-mă când rămân N locuri», to every Administrator and
Superadministrator with an address, in their own language: the event's id and the counts in the
payload, no participant, no token; its one button opens the event's registrations. Once per crossing
(`events.places_alert_sent`), forgotten when the free places climb back above N and by any save that
changes N — never by a save that keeps it; never by a job of its own.

`DECLARATION_HOLD_EXPIRED` (§638) is queued by `expireStaleHolds` in the transaction that
releases a lapsed declaration hold to somebody who wanted the place (§10.5), whatever path ran it,
once per lapsed hold (`registration:<id>:hold-lapsed:<deadline>`: a restarted registration whose
new hold lapses too is told again, and an older message still queued is withdrawn). It says the deadline that passed, whether
the place went to the waiting list, and what the person can do now, read at send time: join the
waiting list, register again, or nothing online — the desk gives free places on the day. The site's
door is read as the card reads it (§906): «Înscrieri publice deschise» unticked says the site's registrations
are closed for now — the platform's sentence, never the event's own note (§948) — and «Locurile libere le dau doar eu» sends a public entry to the line beside free places, or
— with a line that takes nobody — says the places left are the organizers'; neither has a button, both
«scrie-ne». No token, no «Nu mai pot ajunge»: the registration is over. Not for a hold the start
releases, not for a cancelled event (§331), and never for a lapsed waiting-list offer, which stays silent.

`EVENT_INVITATION` (§647) is queued by an Administrator's send of invitations, and again by
«Retrimite» (`invitation:<id>:sent:<instant>`, `…:resent:<instant>`), to an address before any
registration exists: its payload is the invitation's id alone. Rendered by its own path
(`notifications/invitation-render.ts`): the `ACCEPT_INVITATION` link minted then (§12.8), the event,
its start and until when the place is kept, «Acceptă invitația». Withdrawn at the send when the
invitation is no longer open or the event is over or cancelled. On the links' road; not a
participant's message — no club copy, no «Nu mai pot ajunge» — with a privacy line of its own.

`EVENT_UPDATE_NOTICE` and `EVENT_CANCELLED` are never automatic (§331): the first goes only
when an organizer ticks "Anunță participanții despre schimbare" on a save that moved the place,
the start or the programme, put a cancelled event back on, or carries a note; the second when a
save cancels the event and "tell them" is left ticked, with the reason the organizer typed. Both
go to every active registration of that event (`PENDING_DECLARATION`, `WAITLIST_OFFERED`,
`CONFIRMED`, `WAITLISTED`) in its own language, are queued in the save's transaction and
audited with the count, never who. `EVENT_CANCELLED` carries no token; `EVENT_UPDATE_NOTICE`
carries one, minted at send time behind «Nu mai pot ajunge» (below).

**«Nu mai pot ajunge» / "I can't make it any more" is on every message about a live
registration** (`DECISIONS.md` §558, `notifications/domain/cannot-come.ts`): the address to
confirm, the declaration to sign, the waiting list and its offer, the confirmation, the number,
the reminder, the organizer's update notice and message, the manage link, the signed
declaration and the family sitting's message. A full-width button under the action (the
reminder's only one) to a cancel that asks why and then asks first. **It lands on the
registration's own manage page, one tap**: the message's own `MANAGE_REGISTRATION` token where it
mints one; a family's own «Toate înscrierile mele» on the two messages that list several people
(the family's one confirmation, the family sitting's message); on every other message a manage
token minted at send time, which supersedes the older manage link as every newer one does
(BR-REQ-036-02 criterion 5) — the newest email's link is the live one, and its page carries the
QR, self check-in and the list's switch the older one did. Never on the family link's kept-form shape (its «Nu înscriu această persoană» sits
there), never after the fact (the cancellations,
the thank-you), never on a club copy (`DECISIONS.md` §320), never to an address that is not the
registration's, never once the event has started or will not run.

**«Vin» / "I'm coming" is on the organizer's message only when its send ticked «Cere reconfirmarea»**
(`DECISIONS.md` «Cere reconfirmarea», `notifications/domain/cannot-come.ts#reconfirmApplies`): beside «Nu mai pot
ajunge», on the same token, to the same manage page at `#reconfirm`, for a confirmed, pending-declaration or waiting
registration of an event still ahead. The flag that draws it is the row's, not the send's: only the outbox rows whose
registration the send wrote an ask for carry `askReconfirm` in their payload, so an offer accepted while the send drains
gets «Nu mai pot ajunge» and no «Vin». **One press counts:** the page's GET asks and writes nothing, and opened at
`#reconfirm` in a browser it presses its own «Da, vin la cursă» once (`registrations/ui/ReconfirmOnArrival.tsx`, the
«Da, vin» link page's pattern) — without JavaScript the button stays and works, and a scanner that runs no scripts counts
nobody. The press is a POST that records the first moment in `registration_reconfirmations` (one row per registration
asked, per send) — the manage token read through the reader bound to the registration's current participant, never
spent, and a second press keeps the first moment. A registration has re-confirmed when any of its asks is answered — the
list's chip, its filter, the export and every «Mesaje trimise» row read that one rule. Answering is optional: nothing
reads the answer but the backoffice and the person's own manage page — no state, place, hold, deadline, allocator or
capacity term — and nobody is cancelled for not answering. After the answer the page still says what is owed: for a
registration owing the declaration «Mai ai de semnat declarația: fără ea înscrierea nu e confirmată.» (and the waiting
list's line for a waiting entry) is drawn before the press, during it and after it, above «Am notat că vii…». While the
automatic POST is in flight the button wears its pending label («Notăm că vii…»). The answer's page replaces the page that
pressed in the history (`redirect(…, RedirectType.replace)`), so Back never mounts the island again.

**The organizer's message carries a runner's race number, QR and desk code only when its send ticked «Trimite și
numărul de concurs și codul QR»** (`DECISIONS.md` §943, `notifications/domain/organizer-message.ts#organizerQrApplies`;
off by default): under the organizers' words, the confirmation's own block — the number and the code on the band, then
the QR with whose it is — once per message. The flag is the row's, as «Vin»'s is: `sendQr` in the payload of exactly
the outbox rows whose registration is CONFIRMED when the send queues them, a flag and never a code; the renderer reads
the code off the registration when the email leaves and asks the state again, so a runner who cancelled since reads
the words alone, a registration confirmed after the send gets none in that message, and everybody else's email is
byte for byte what it was. Never on the club's one copy of the send (§320, §419), never at an address that is not the
registration's own, and `{checkinCode}` stays refused in the organizers' own words. The send's audit row says the tick
and in how many confirmed registrations' emails, real and test apart; «Mesaje trimise» reads it. Nothing in a state, a
place, a deadline, the allocator or the capacity formula reads the flag, and the desk's «Fără QR pe email» does not
count this message (`DESK_CODE_MESSAGE_TYPES` is by type).

**The organizer's message goes to people ticked by name only when its send chose «Doar anumiți participanți, pe care îi
aleg din listă»** (`DECISIONS.md` §945, `notifications/domain/organizer-message.ts#CHOSEN_AUDIENCE`): a fifth choice of
«Cui îi trimiți» beside the four groups, and not a group — for a trial of a message before everybody gets it, or a word
to a few. The composer lists the event's active registrations by name with their state, and nothing else of a person: no
address, no number. The send reaches exactly the ticked that are this event's and in a state `ALL_ACTIVE` holds when it
queues them, matched under the event's lock among the rows the widest group reads, so the choice narrows that group and
never widens it: a tick on a cancelled, lapsed or unconfirmed-address registration, on another event's or on nobody
writes to nobody, and a press that leaves nobody is refused on the list (`NO_CHOSEN_RECIPIENTS`). Everything else is the
group's send — one row per registration in its language, `askReconfirm` and `sendQr` each on its own rows, the club's
one copy with the count of real people reached, a second press that queues nothing — and its audit row says the choice
(`audience: "CHOSEN"`) and the counts, never who was ticked. After such a send, and after no other, the page comes back
with the send's own id (`?kept=`) and puts its words and its two ticks back in the boxes — the words from the send's own
outbox rows, the ticks from its audit row (`readKeptMessage`) — so the same message goes to everybody without being
typed twice; a send to a group still leaves the boxes empty (§364).

**Every send of the organizer's message is confirmed by the number of recipients, typed** (`DECISIONS.md` §945,
`notifications/domain/organizer-message.ts#typedCountMatches`; the owner: «si vreau extra extra confirmare»): right above
«Trimite mesajul» the composer says again who the message goes to — the group's short name and its number, or the people
ticked by name — and asks for that number at «Scrie la câți trimiți». `sendParticipantMessage` requires it
(`confirmCount`) and compares it, under the event's lock, with the real registrations it is about to write to, test
registrations left out (§12.6). Any other number, nothing typed and a caller that passed none queue and audit nothing
(`miscounted`), and the form is refused on that box (`MESSAGE_COUNT_MISMATCH`) with the number there is now. It is asked
after what refuses a send anyway — the role, the words, the event, a form already sent, an empty group — and before the
allowance is asked or a row is written. The box is never handed back after a refusal (`NEVER_KEPT`): it is typed again,
and the question still follows it. It is the bulk erase's guard (§287), for a message that cannot be taken back.

`EVENT_REMINDER` goes from the maintenance job to every CONFIRMED registration of a SCHEDULED
event before its start — the club's reminder lead or the event's own (§377; 48 hours by default) — once per registration (`registration:<id>:reminder`), with
the facts line, the QR and the manage link; never to a waiting-list entry, never for a
cancelled or completed event (`DECISIONS.md` §81). `EVENT_THANKS` is sent by an organizer,
once per event, to everyone checked in, with an optional link; never automatically, audited
with the event and the count (§82). Every message carries the facts line where it has an
event — date, time, meeting point in bold, then the map and the Strava event — and the
footer "reply to this email with questions" when `EMAIL_REPLY_TO` is set.

**The words of any message may be rewritten by the club** (`DECISIONS.md` §247): the subject
and the paragraphs, per message type and per language, on `/admin/emails`, by a Redactor or
above (`canEditTexts`, §103), stored in `platform_settings.emailCopy` and audited one message
at a time. Everything else stays in code and MUST NOT become editable: the greeting, the facts
line, the action button and the token behind it, the QR, the attachments, the links under the
button, the sign-off and the layout — they carry tokens, files and addresses rather than words
(§12.8, §14.5). The words may name a closed set of fields, written `{participantName}`; a
placeholder outside that set, and any URL, is refused when it is saved rather than reaching a
participant as literal braces. The sentence the platform adds *around* a body — "you were
already registered" (§235) — is a statement about the registration and survives a rewrite.

`REGISTRATION_STATE_NOTICE` is the Admin resend for a cancelled or expired registration.
It states the current status and, when rejoining is eligible, links to the ordinary
public event registration page. It carries no scoped token and creates none.

`STAFF_INVITATION` is the one message with no participant: queued in the transaction that
adds a colleague on Echipa (`staff:<id>:invitation:<time>`), to the staff address, in the
colleague's language — who added them, as what, the sign-in page as the action. No token:
the sign-in page asserts who they are. Sent again from the row until they first sign in
(`DECISIONS.md` §141). Answered «Adaugă fără invitație» the colleague is added and
nothing is queued — nor is Zitadel asked; «Retrimite invitația» later sends the invitation and
makes the Zitadel account when it is missing (`DECISIONS.md` §912). Its body, and
`MEMBER_INVITATION`'s, says the sign-in as numbered steps by `signInSteps` in the payload —
Zitadel's email first when the press asks Zitadel for the account, the person's own account
otherwise — and when the press asks Zitadel the row waits (`next_attempt_at` held ahead)
until the action has Zitadel's answer and lets it go, so it never leaves before Zitadel was
asked (`DECISIONS.md` §1000). When that answer means Zitadel's own email is on its way (an
account made, or found without a password), the row is due a fixed gap after the answer,
`INVITATION_GAP_MS` — ninety seconds — and the press sends it itself: its drain after the
response waits once, inside the same `after()`, until the rows it let go are due, then sends
exactly those, whatever «Când pleacă emailurile» says (a members' press waits once, for the
last). Every claim honours `next_attempt_at`, so no other drain, «Trimite acum» or the pinger
sends it earlier; a function stopped mid-wait leaves it PENDING and due, for the outbox job's
next pass. The hold — the bound for a press that never reached the release — is the staff
page's `maxDuration` plus the gap, so it never lets a row go before its gap would have. A
refusal, `ready` or no key waits for nothing (`DECISIONS.md` §1021).

`CLUB_CONFIRMATION_NOTICE` is the club's own: queued in the transaction that confirms a real
registration, one row per address the club named under "anunță-ne când cineva confirmă" on
`/admin/emails` (`registration:<id>:club-confirmed:<address>:<time>`), in Romanian, carrying
the runner's name, the event and the race number. No token, no QR, no check-in code and no
attachment: none of it means anything in a club mailbox, and a manage token there would be a
secret handed to the wrong person (§12.8). Never for a test registration (§12.6), and nothing
at all when the club has named nobody (`DECISIONS.md` §245).

The club's copy of a signed declaration keeps its own type, `DECLARATION_ARCHIVE`, and since
`DECISIONS.md` §244 its recipient is a setting rather than `DECLARATIONS_ARCHIVE_TO`: one "to"
plus a `Cc` and a `Bcc` list, edited by an Administrator on `/admin/emails`, with the variable
as the fallback for a deployment that has not named one. The copies ride in the row's payload,
so a list edited later cannot redirect a message already queued, and outside production every
copy faces the allowlist on its own (`infrastructure/email/delivery.ts`).

`REGISTRATION_OPENED` is the other message with no participant: from the maintenance job,
the run that first sees an event's window open, to every address left in "Anunță-mă" on
its page while the window was ahead (`registration_interests`, one row per event and
canonical identity), once (`interest:<id>:opened`), the row deleted in the same transaction
— the address is kept for nothing else. The event's id rides in the payload; the facts line
and the ordinary registration page as the action; no token. Never for an event that will
not open on the site — cancelled, started, moved to another form — whose rows go with no
message (`DECISIONS.md` §146). While «Înscrieri publice deschise» is unticked (§906) an open
window announces nothing and the rows are kept; the first run after it is ticked again, the
dates still open, tells them (the registrations page's tick wakes the job).

Complete Romanian/English HTML and text templates. Locale/timezone-aware dates and localized URLs. No fragile sentence fragments.

### 16.4 Modes

- capture: local/test;
- capture or allowlist: QA; the allowlist may be the single entry `*`, which authorizes every
  recipient (`DECISIONS.md` §163) — the mode stays `allowlist`, so the subject keeps its `[QA]`
  mark and production is unaffected;
- live: production.

QA subject visibly marked. Startup rejects unsafe combination.

**The contact form is the one message that does not go through the outbox** (BR-REQ-070-04,
`DECISIONS.md` §149). It is a visitor's correspondence to the club, not transactional mail:
no participant row depends on it, it carries no token, and the visitor is standing there to
read a failure. It leaves over SMTP through the club's own mailbox account
(`infrastructure/email/smtp-adapter.ts`, `CONTACT_SMTP_*`), outside `EMAIL_DELIVERY_MODE`
and its allowance, is never retried and never stored; local and test capture it in memory
and open no socket, and QA marks its subject like the outbox marks every other. Nothing
else may take this route — every message to a participant is an outbox row.

**Who receives it is the club's, not the deployment's** (`DECISIONS.md` §164). The "to" and
"cc" and, since §293, "bcc" lists live in `platform_settings.contactRecipients`, edited by an Administrator on
`/admin/emails`; `CONTACT_FORM_TO` is only the fallback, read when the setting names nobody,
and there is no `CONTACT_FORM_CC`. The order is setting → environment → the form is off, and
`CONTACT_FORM_MODE` therefore answers for the transport alone. The account it sends *from*
stays in the environment and only there: `CONTACT_SMTP_USER` and `CONTACT_SMTP_PASSWORD`
never move into a table the backoffice can read (§14.5), and no screen shows the password.

### 16.5 Webhooks

- verify Mailgun signature;
- reject stale/malformed;
- idempotent;
- update sent/delivered/bounced/complained/failed metadata;
- suppress repeated send where provider indicates permanent failure;
- no body/secrets/action token in logs.

What the webhook does with an event (`DECISIONS.md` §670; `api/webhooks/mailgun/route.ts`,
`notifications/mailgun-event.ts`, `applyMailgunEvent`, `notifications/delivery-facts.ts`):

- **an event tagged for another deployment** (`env:<APP_ENV>`, which the adapter puts on every
  message) is answered without touching the database — QA and production share the sending domain
  and its webhooks; an untagged event is everyone's;
- **the row** is found by the provider's message id, else by the row's own idempotency key the
  message carried (`v:idempotency_key`), and only a row that left;
- **the recipient** is compared with the row's, as spelled for delivery (`normalizedEmail`, never
  identity): an event for a copy on the envelope of the club's archive copy leaves the row alone,
  logged with the row id only, never an address; a participant's message has no copies, so a
  respelling still lands; a `delivered` event that names nobody changes nothing;
- **`delivered`** sets `delivered_at` once and never moves the status; **a permanent failure** is
  `BOUNCED` with its instant (Mailgun's `timestamp`, never later than now), its cause, code and
  words, keeping `delivered_at` (a delayed bounce); **`complained`** is `COMPLAINED` and a later
  bounce never overwrites it; a temporary failure changes nothing;
- **the provider's words are redacted before anything stores them** (`infrastructure/email/redact.ts`:
  any address, the recipient's local part quoted alone, an IP, a token-length run, then cut to 200
  characters); only the delivery status's code and words are kept — never the MX host, the sending IP,
  a geolocation or a client;
- **a participant's own message settles their earlier refusals**, under the participant's advisory
  lock and the same whatever order the events arrive in: a later delivery to the address says it
  works again (`later_delivered_at`, never on a complaint or the account's refusal), and only the
  same message, or one that carries it (the confirmation for a race number or a signed declaration,
  `domain/content-cover.ts`), sent no earlier than the refused one was queued and delivered later ends
  a refusal (`resolved_at`) — the render instant, `sent_at`, is what the message carries: a confirmation
  sent before a race number was refused never answers it, however late it is delivered, and one queued
  before it but held by the schedule or the allowance and sent after it does;
  such a message leaving again marks it (`retried_at`, `retried_via`), and ends a refusal of the club's
  account — the send asks first, in one round trip, whether there is anything to mark, and takes the
  lock only then, or when the participant's lock is held. A refusal committed between the probe's
  snapshot and its lock test goes unmarked: until the covering delivery ends it, or on the Gmail road
  never (until the next covering send).
- **retries**: Mailgun retries a webhook it could not deliver for about eight hours (5 and 10 and
  15 minutes, then 1, 2 and 4 hours), but — by its documentation's own wording — not the delivery
  notification: a `delivered` event lost to a 5xx or a cold start is never replayed, and the refusal
  it would have cleared stays until it, or a message that carries it, is delivered again. Whether a retry carries a
  fresh signature `timestamp` is not documented; if it does not, a retry later than the signature's
  fifteen minutes (`mailgun-webhook.ts`) is refused — kept as it is, an owner's question (`DECISIONS.md` §670).

---

## 17. Media and storage

Narrow adapter:

```text
put object
read metadata
create public/signed URL
delete object
```

Rules:

- separate QA/production buckets/credentials;
- local/test fake/filesystem;
- opaque keys;
- original filename metadata only;
- validate MIME/extension/signature/size/dimensions;
- raster JPEG/PNG/WebP initially;
- reject SVG unless separately sanitized;
- correct orientation/strip unnecessary EXIF/location;
- serve web-suitable variants;
- reference check before delete;
- orphan cleanup;
- every picture is kept in the club's container on Azure, or in Cloudflare's bucket where the environment has no container (§1186);
  its place is read from its key alone (§1142);
- public profile participant upload deferred.

Both built 2026-09-18 (`modules/media/references.ts`, `DECISIONS.md` §73): one SQL predicate
says whether a `media_assets` row is referenced — a gallery item, an album cover, a page body,
an event body or excerpt, **drafts included** — and it is the same predicate for the sweep,
the pictures page (`/admin/gallery/pictures`, every picture and where it is used) and the
manual delete, which is refused while anything references the picture. The sweep rides last
on the registration-maintenance job, in its own try/catch: it advances
`media_assets.last_referenced_at` while a reference exists and deletes — row first, with the
reference re-checked in the same statement, then the two objects — whatever nothing has
referenced for seven days and is at least seven days old. `/devs` reports the figures.

Built for the gallery (BR-REQ-054-01, `DECISIONS.md` §66): `modules/media/storage.ts` is the
adapter — `put`, `delete`, `publicUrl`; metadata is the row's — over R2's S3 API, a local
directory, or memory, by `STORAGE_MODE`; `modules/media/images.ts` is the validation and the
two WebP variants, with `sharp` (already installed by Next) rotating and stripping. Keys are
`<env>/<opaque prefix>/<variant>.webp`, so two environments can share one bucket. The original
file is not kept: the browser shrinks it before upload and the server re-encodes what arrives.

One file that is not a picture (§718): the GPX of an event's «Traseul», uploaded through
`/api/admin/route-gpx`, checked for what it is (an XML document whose root is `<gpx>`, at most
4 MB) and kept as given under `<env>/route-gpx/<uuid>/<name>.gpx`. `put` takes an optional
`contentDisposition`, which R2 stores so the file downloads under its name; `/api/media` gives the
same header in the local and fake modes. It is no `media_assets` row, so the sweep never sees it;
the event's save deletes it once no event row names its key.

**The club's private photographs** («Galerie» → «Poze private», §1145) are the one place where the original file is kept, whole and with
what the camera wrote in it: `modules/media/private-photos.ts`, in an Azure container of its own that is open to nobody but the site's
identity (`infra/pictures.bicep` with `private`), never in the bucket or the container the public pictures are read from. A file leaves it
only through `/api/admin/private-photos`, which asks `canKeepPrivatePhotos` (the Administrators) on every request; no public page, email or
link names one. It has no table and no `media_assets` row, so no reference check and no sweep sees it: Azure's list is what is there.

**«Planul voluntarilor» and its picture** (2026-11-16, `DECISIONS.md` §952; the owner, with a picture of Saturday's
route and its volunteers' points numbered on it: «trebui sa pot incarca si planul voluntarilor pe traseu in genul
[pozei] si sa ii pot distribui din aplicatie, sa stie exact unde si cum»). The plan
(`/admin/events/[id]/plan-voluntari`, `modules/volunteers/plan.ts`; the decision of the same day that added it) is one
event's points, each with the volunteers who stand at it (`event_volunteers.checkpoint_id`) — the organizers' own, for
whoever works the volunteers (`canManageVolunteers`: the Organizer and the Administrators), built and printed on its
page. Its pictures and links are the plan as the organizers drew it — the map with the points on it, a Google My Maps
map of their own — and live with the plan («Poze și hărți», `DECISIONS.md` §978, amending §952's one picture; the owner,
2026-11-18: «Poza planului trebuie sa fie mai sus, si sa pot pune mai multe poze, si link-uri»):

- **The points are of two kinds, and the plan has points of its own** (`DECISIONS.md` §961; the owner, 2026-11-17:
  «După ce încarc acea poză cu harta de voluntari vreau să pot defini punctele de mână, să pun nume punct și la ce km e
  și coordonate punct» — «Practic voluntarii sunt de 2 tipuri: start-finish și pe traseu»). A point of the plan is **on
  the route** — a kilometre and a number in the route's order — or **at the start–finish** — neither. The route's
  points are the event's public «Puncte pe traseu» (§757, kept in the editor) and the ones the organizers type by hand
  on the plan's page; a start–finish point is always the plan's own. They share the editor's table
  (`event_checkpoints.plan_only`, `start_finish`; migration `0211`), so a person's kind is where they stand and no
  second reference has to be kept in step. Any point, the editor's too, may say where it is (`latitude`, `longitude`,
  typed on the plan's page as a maps application copies them, `event-checkpoints/domain/coordinates.ts`).
  - **Nothing public changes, by construction.** `event-checkpoints/checkpoints.ts` — which the event's page, the
    chart, the preview, the race number, the editor's card, the event's file and a copy all read through — reads,
    updates and deletes only the rows that are not the plan's own, and its `Checkpoint` has no field for the kind or
    the coordinates; the race number's stamp in SQL leaves the same rows out. So a save, an import and a copy never
    touch, delete, renumber or carry a point of the plan or a coordinate, and the editor's thirty counts the editor's
    points alone. A new reader of the table goes through that file or is a reviewed edit of
    `tests/unit/volunteers/plan-points-never-leave.test.ts`; `tests/integration/events/plan-points-stay-private.test.ts`
    holds what each public reader returns.
  - **One reader, one order, one number.** `volunteers/plan-points.ts#listPlanPoints` lists every point of the event —
    the start–finish points first, as they were added, with no number; then the route by kilometre, at one kilometre
    the editor's first, numbered from 1. The plan's page, the «Voluntari» list's «Punct» and the email read it and
    nothing else, so a point is «3» everywhere or nowhere. `changePlanPoint` in the same file is the three verbs —
    `add`, `edit` (all of a plan's own point, its kind included; of an editor's point the coordinates alone), `remove`
    (a plan's own point only; its people stand at no point again) — asked of `canManageVolunteers` before anything is
    read, under the event row's lock, forty of the plan's own at most, each change one audit row
    (`volunteer_plan.point_added`, `point_changed`, `point_removed`: the point before and after and a count, never a
    person), a press that changes nothing writing nothing. None of it emails anybody or expires a public cache tag.
  - **The page** groups the points under «Start–finish» and «Pe traseu», on the screen and on the paper, adds them in
    «Punctele planului» under the plan (a kept form: a refusal names its box and keeps what was typed) — each with
    its «Notă pentru voluntari» in both languages when it has one, which «Modifică punctul» also gives later
    (§1009, §1011) —, and folds each point open onto «Modifică punctul» and «Șterge punctul», which asks first.
    «Modifică punctul» is a kept form too (§1011, amending §953 for it), one a point (`ActionForm`, its boxes' ids
    prefixed `plan-point-edit-<id>`): a refused edit comes back as that form's own state — its sentence first,
    naming its box; every box as typed, the note's two included; the point's fold open, without scripts as well
    (`shared/ui/disclosure.ts#REFUSAL_UNFOLDED_SX`, §336) — and a save that goes through comes back to the point,
    open, in its view, with its toast. Only a refused «Șterge punctul» lands at the page's alert with its code. A
    point with coordinates says them, with «Deschide pe hartă» — Google Maps' own address, a link only (`mapUrlOf`;
    the host is listed in `scripts/docs-check.mjs`).
  - **The email** tells a person at the start–finish their place with no number and no kilometre, and adds the numbers
    and the map's link for a point that has coordinates; for a route point without them not a word changed (§16.3).

- **Twelve pictures and twelve links an event, in their own two tables** (`db/schema/volunteer-plan.ts`, migration
  `0213`): `event_volunteer_plan_pictures` — a stored picture by a real foreign key, once a plan, in its order — and
  `event_volunteer_plan_links` — an `https:` or `http:` address written whole (at most 2 000 characters, read by the
  platform's own parser; never `javascript:`, `data:` or `mailto:`) and an optional label of at most 120, one for both
  languages as a plan point's name is. Each new one goes last; there is no reordering (remove and add again). Both cascade
  from the event. The migration copied each event's one picture of §952 in; that column
  (`events.volunteer_plan_media_asset_id`) is written by nobody now and counted by the reference check until a later
  contract release drops it.
- **The guards are the cover's and the gallery's:** `media/references.ts` counts the pictures' table (and the old
  column), so the sweep never takes a plan's picture and the pictures page's delete is refused; the read joins the store,
  so a picture deleted by hand takes its row with it; and the write refuses an id that names no stored picture, or a
  film's poster (§485).
- **The pictures page names the plan, not the event** (reference kind `volunteerPlan`): the picture is on the plan's
  page and nowhere in the event's editor, so the line links to the plan — in words alone for a role the plan is a 404
  for — and no «Din galerie» counts it among an event's pictures (`media/picker.ts`).
- **Added and taken off where the plan is.** A picture through the backoffice's one upload (`/api/admin/media`,
  `media/ui/upload-picture.ts`, the quality beside it as beside every upload) by an island that is handed strings and
  names only (`volunteers/ui/PlanPictureUpload.tsx`) and then sends the page's own form; a link through a kept form
  (`ActionForm`: a refusal names its box and keeps what was typed). `addPlanPictureAction`, `removePlanPictureAction`,
  `addPlanLinkAction` and `removePlanLinkAction` ask the capability at their door
  (`requireStaffCapability(canManageVolunteers)`), and `plan.ts` asks it again before anything is read, holds the
  event's row, refuses a thirteenth picture or link with its sentence, and audits one row a change —
  `event.volunteer_plan_picture_added` / `_removed` (the stored picture's id) and `event.volunteer_plan_link_added` /
  `_removed` (the link's id), never an address or a label. A press that changes nothing writes nothing; the event's
  `version` does not move. «Șterge poza» and «Șterge linkul» ask first. A picture taken off is not deleted by the press:
  used nowhere, it is the sweep's after its week, as everywhere.
- **The first fold of the page, open when it holds something** («Poze și hărți», under the intro and above the views):
  the pictures in a grid — two or three a row on a laptop, one on a phone, each no taller than 360 pixels, a press
  opening the whole of one in a new tab —, the links each in bold opening in a new tab, its host in grey. Printed after
  the rest of the plan (`order` in the page's flex column, so the view's plan is still the first thing after the title):
  each picture in one piece, never taller than a sheet, each link its label and its whole address as text, the controls
  left off the paper. Not embedded: a map in an iframe would need the content-security policy opened to its host.
  `readVolunteerPlan` returns `pictures` (the whole picture and a display size — `fullUrl`, `displayUrl`, the ladder's
  `srcSet` — at the store's public addresses) and `links` beside the points, and the email reads the same, alone, from
  the same file (`readVolunteerPlanMaps`).
- **One edition's, and the organizers'.** No public query and no public cache reads the tables or the column, and neither
  a series' scope, a repeat, a duplicate nor the event's file carries them: it is this date's plan, and a file read on
  another environment would name another bucket's objects. They leave by one road, the email below, which reads them
  through the plan (`plan.ts#readVolunteerPlanMaps`, called by `point-mail.ts` alone) — so no file of the emails names
  a table, and `tests/unit/volunteers/plan-picture-never-leaves.test.ts` holds the list of files that may name the
  tables or the column; a new reader is a reviewed edit of that list. As for every stored picture, the object itself is
  public behind an unguessable key (§66), and the pictures page shows it to the roles that read that page.
- **«Fără punct» is a fold too** (`DECISIONS.md` §978, amending §949 and §974; the owner, 2026-11-18: «aici eu vreau sa
  pot asigna voluntari la punct direct de aici»): last in both views, closed until a press made in it, its closed line
  how many stand at no point, printed open. Each person's line carries, while the plan has a point, a native select of
  the plan's points — «Pe traseu» numbered with its kilometre, then «La start–finish» — and «Pune», which posts the same
  `placeVolunteerAction` as «Pune aici» (`at=unplaced`) and comes back to that fold, open.
- **«Trimite fiecăruia punctul lui»** (`DECISIONS.md` §956; the second half of the owner's sentence — and, asked how,
  «Email din site, la apăsarea ta»). One press on the plan's page emails each placed volunteer their own point, what
  they do there and the plan's picture: `VOLUNTEER_POINT`, whose rule — who is written to, how the outbox's own rows
  remember who was told, what is withdrawn at the send — is §16.3 (`modules/volunteers/point-mail.ts`). The page states
  the four numbers the service counts (`readVolunteerPointMail`, its one reader of them since §1011: who is written to,
  who already knows their point, who stands at a point with no address, who stands at none) beside the button and
  again in the question the button asks, with the email line the one builder words; and from the same read, under a
  point's note on «Pe puncte», never on paper, how many of its people were told it before the note last changed and
  are written to again by the next ordinary press (§16.3). «Trimite din nou tuturor» is a box in that question while
  somebody already knows their point (`ConfirmSpec.option`: the dialog's one optional box — unticked whenever a
  question opens, never waited for, written `on` into the form's hidden field only when ticked and confirmed) and the
  button itself once everybody does; with nobody to write to there is no button, and the service refuses with the reason
  (`VOLUNTEER_POINTS_NOBODY`, `VOLUNTEER_POINTS_ALL_TOLD`). `sendVolunteerPointsAction` is an email press
  (`volunteers.sendPoints`, §12.11) that asks the capability at its door; the service asks again before anything is
  read and audits one row a press, `event.volunteer_points_sent` — the counts and whether «din nou tuturor», never a
  person. **Placing, moving or taking a person off emails nobody**, and the point reaches no other email, no public
  page, no badge and no file of the volunteers: `tests/unit/volunteers/plan-never-leaves.test.ts` lists the files
  that may name it — the email's four among them — and holds the renderer and the template to that one message type.

---

## 18. SEO, accessibility, performance

### 18.1 SEO

Published editorial pages require localized unique title/description, self-referencing canonical, hreflang for published equivalents plus `x-default` to Romanian, Open Graph with locale and alternate, semantic headings, server-rendered content, internal links, alt text, and applicable JSON-LD.

Required JSON-LD, server-rendered, one block per entity:

- `SportsOrganization` on the homepage and About page, with a stable `@id` and `sameAs` for official profiles;
- `SportsEvent` on event pages, with `startDate`/`endDate` carrying the event timezone offset, `eventStatus` (`EventCancelled` retained for cancelled events), `eventAttendanceMode`, `location`, `organizer` referencing the club `@id`, `offers`, and for capped events `maximumAttendeeCapacity` and `remainingAttendeeCapacity`;
- `Article` on news pages with `datePublished` and `dateModified`;
- `BreadcrumbList` on detail pages.

`remainingAttendeeCapacity` MUST come from the same computation as the visible free-place count (§10.6). No separate cached number. Structured data MUST NOT contain participant names, emails, registration lists, or declaration data.

Production sitemap includes published editorial pages only.

Exclude/noindex:

- QA;
- Admin/CMS;
- auth callbacks/jobs/webhooks;
- participant action/manage pages;
- declaration pages;
- previews/drafts;
- public runner profiles in V1.

Never place action token in canonical/Open Graph/analytics.

### 18.4 Machine readability and AI crawlers

Public pages MUST render their content in the server HTML response. A fact that exists only
after client hydration, or only behind a tab, accordion, or modal interaction, is not
considered published for retrieval purposes.

Facts that matter (dates, times, meeting points, distances, cost, availability, cancellation)
MUST appear in body text, not only inside styled components.

`robots.txt` distinguishes retrieval and search crawlers from training crawlers. Retrieval
agents are allowed so the club appears in AI answers. The training-crawler policy is an owner
decision recorded in `BUSINESS.md` §9 and `DECISIONS.md`. Regardless of that decision, the
paths excluded in §18.1 stay disallowed for every agent, which is a privacy rule.

Crawler user-agent names MUST be verified against each provider's current documentation
before being written into `robots.txt`, per §1.2, and re-verified quarterly. Do not implement
them from memory.

Serving different content to a crawler than to a person is forbidden.

Practice guidance: [`docs/PRACTICES.md` § SEO](./docs/PRACTICES.md#seo) and
[`docs/PRACTICES.md` § AIO](./docs/PRACTICES.md#aio).

### 18.5 Mobile-first

The phone is the design target; larger layouts derive from it (`BUSINESS.md` BR-BUS-041).

- Base styles are phone styles. In MUI, the unprefixed or `xs` value is the phone; `md` and
  above add. A component written desktop-first and patched for `xs` is rejected in review.
- No horizontal scrolling at any width. Tables that cannot fit render as cards below `md`.
- No hover-only affordance. Anything shown on hover is reachable by tap or present in the page.
- Touch targets in participant journeys are at least 44 by 44 CSS pixels; never below 24.
- Registration, declaration, and offer pages keep the primary action reachable without
  scrolling back, and show any deadline in the first screen. A deadline is an absolute local
  time in the event's timezone, never a countdown alone, and it is read from the registration
  row rather than from the token that opened the page.
- The public registration form is **one page, not a wizard** (`DECISIONS.md` §47). A field a
  submission is refused without is present as the page loads; optional *data* is collapsed
  behind a native `<details>` whose summary names what is inside; a **consent is never
  collapsed**, because BR-REQ-072-01 and BR-REQ-039-01 require the choice to be presented and a
  question behind a summary nobody opens has not been put to them.
- Form fields carry correct `type`, `inputmode`, `autocomplete`, and `autocapitalize`.
  `autocomplete` is `off` where the answer is deliberately not the person filling the form in:
  an emergency contact, and the typed name that signs a declaration.
- Dialogs scroll internally and preserve entered data across rotation; prefer a page.
- Email templates are single column with one primary button and its URL printed below it.
- The backoffice registration list and detail work on a phone; the rest of the backoffice
  may be desktop-comfortable.
- Playwright runs a mobile viewport project for every registration journey.

Practice guidance: [`docs/PRACTICES.md` § Mobile-first](./docs/PRACTICES.md#mobile-first).

### 18.2 Accessibility

Target WCAG 2.2 AA:

- semantic HTML;
- labels/instructions;
- keyboard/focus;
- contrast;
- state not color only;
- live-region feedback;
- reduced motion;
- adequate tap targets;
- test MUI dialogs/menus/forms/Tiptap;
- declaration/offer deadline readable mobile;
- translated labels do not clip;
- **a server-side rejection is entered at the error, not at the top of the page.** The redirect
  carries a URL fragment naming a focusable summary, the summary links each rejected field to
  that field's own anchor, and the field carries its own message through `aria-describedby`.
  A fragment and `tabindex="-1"` are the whole mechanism, so it works with JavaScript off;
- **every page in a participant journey opens with an `h1`,** including the one that only
  reports an outcome. A document whose sole content is an alert gives a screen reader nothing
  to navigate to and leaves "what happened" out of the outline.

### 18.3 Performance

- Server Components;
- narrow client islands;
- every kilobyte on the critical path is argued for; the header and the landing page are the
  two surfaces every visitor pays for (§1.5, the owner's standing instruction);
- motion on a public page is CSS, from `theme/motion.ts`, behind `prefers-reduced-motion`
  (§18.2) and, for hover effects, `hover: hover`. A transition component (`Fade`, `Grow`,
  `Collapse`) is a client island and is argued for like any other; a `loading.tsx` skeleton
  may not sit above a `notFound()` (`DECISIONS.md` §54);
- responsive images;
- limited third-party scripts;
- indexed queries/server pagination;
- no full participant dataset to client;
- no external social embeds; a third party's film only behind a press, as a native `<details>`
  that loads nothing until opened; a route map from Strava or Garmin Connect is drawn open
  (§739: the chosen tab's frame loads with the page, a hidden tab's frame waits until its tab is
  chosen; since §1141 Strava's frame asks Strava for nothing until the reader is within a screen of
  it) and the privacy notice names both providers as seeing the visitor's IP address; never the
  provider's script (§61, §69, §718, §739);
- measure before optimizing;
- capacity correctness over cache cleverness;
- Core Web Vitals targets at p75 mobile: LCP 2.5 s, INP 200 ms, CLS 0.1;
- editorial content may be cached; the free-place count never is.

Practice guidance: [`docs/PRACTICES.md` § Performance](./docs/PRACTICES.md#performance) and
[`docs/PRACTICES.md` § Accessibility](./docs/PRACTICES.md#accessibility).

---

## 19. Security and privacy

### 19.1 Baseline

- HTTPS QA/production;
- secure Auth.js session/cookies;
- exact OIDC redirects;
- server authorization;
- hashed/expiring scoped action tokens;
- GET email links never mutate;
- CSRF/origin protection;
- validation at boundaries;
- upload/webhook verification;
- least privilege/separate secrets;
- no production data in tests/screenshots;
- tested security headers/CSP;
- backups/restore test.

### 19.2 Personal data

V1 normally stores:

- participant name/email/locale;
- canonical duplicate identity;
- registration state/timestamps;
- declaration acceptance evidence;
- transactional email state;
- optional explicitly public profile fields;
- staff identity/role.

Do not collect phone, birth date, emergency contact, health, address, ID document, device fingerprint, raw IP history without approved requirement/privacy review.

### 19.3 Privacy operations

Before launch humans approve/document:

- legal basis/text;
- declaration wording/effect;
- retention;
- access/correction/export;
- deletion/anonymization;
- historical registration/declaration handling;
- public profile takedown;
- photo removal;
- responsible contact.

### 19.4 Abuse and rate limiting

Protect:

- registration submission;
- management/profile link request;
- token validation;
- Admin resend;
- uploads/auth-adjacent routes.

Use platform-native or small database-backed throttle. Do not add Redis solely for V1. Avoid persisting raw IP longer than necessary; never use IP/device as participant identity.

The key is stored, so it MUST be something the application already holds about the action, never
an IP or a device. One key per surface, and each names what is actually being defended:

| Surface | Key | What it stops |
| --- | --- | --- |
| Registration submission | the canonical email identity (§10.4) | one person flooding one mailbox; `+tag` variants are one allowance |
| Admin resend | the registration id | two organizers, or one loop, filling a participant's inbox |
| Token validation | the presented token's **hash**, never the secret | one email link hammered in a retry loop. Not enumeration: a 32-byte secret is not guessed |
| Management/profile link request | the canonical email identity (§10.4) | one address typed repeatedly into a form nobody has to prove they own — a mailbox flood aimed at **somebody else's** inbox. Built: `/registrations/resend` takes an address and answers identically whatever it finds, generically as §15.1 requires, so it cannot be used to discover who is registered. The profile half is still unbuilt (M4). Since §675 both link forms (`/registrations/resend` and «Înscrierile mele», `/registrations/mine`) also carry the honeypot, the timing check and Turnstile, answered with the form's silence: a spam-looking post counts nothing and looks nothing up; only a token Cloudflare rejected comes back, with the refusal line and never the address in the URL |
| The raffle's public form (`DECISIONS.md` §984) | the number typed at the event, hashed with the scope (five an hour), and, apart, the event (a thousand an hour) | a script trying names for one number, or numbers at one event. The form takes no address, so the person defended is the number's; it answers one neutral sentence whatever it finds, and «limited» says only to try again later or ask at the desk |
| Job endpoints (auth-adjacent) | the job name | a leaked `JOB_SECRET` draining the outbox without limit. Counted only *after* the secret verifies, so an anonymous flood cannot lock the scheduler out |
| Uploads | not built; media storage is deferred (§17) | — |

A refusal MUST NOT tell the caller which defence it tripped where the surface already answers
generically: registration submission returns its usual generic response (§15.1) and token
validation returns the one invalid-or-expired answer of §13.2.

### 19.5 Public profile safety

- plain-text bio or tightly controlled schema;
- HTTPS/host-validated links;
- no arbitrary embed/HTML;
- no email/registration history;
- Admin moderation;
- direct URL/noindex;
- report/takedown operational path before launch.

---

## 20. Testing

### 20.1 Strategy

- unit: pure rules/normalization/transitions;
- integration: PostgreSQL constraints/transactions/concurrency;
- component: non-trivial UI/editor;
- Playwright: critical journeys;
- QA contract tests: providers.

Avoid large snapshot suites.

### 20.2 Unit tests

Cover:

- email canonicalization: case, whitespace, Gmail dots kept (v2), Gmail plus, non-Gmail preservation;
- event/registration windows;
- state transition matrix;
- free-place calculation;
- hold/offer deadline capping;
- waitlist FIFO selection;
- declaration hash/version validation;
- social URL/provider validation;
- action token expiry/purpose/scope;
- role permissions;
- CMS transition/Tiptap schema validation;
- i18n route/fallback;
- environment/email-mode validation;
- CSV formula neutralization.

### 20.3 Integration tests

Real disposable PostgreSQL/migrations:

- unique participant canonical email;
- unique event/participant registration;
- duplicate plus-tagged Gmail reuses identity; a dotted spelling is its own (v2);
- concurrent capacity confirmation never overbooks;
- an older active waitlist is never bypassed by a later email confirmation;
- public direct-availability respects queued demand;
- expired hold frees capacity;
- cancellation promotes exactly next waiting participant;
- parallel promotion cannot duplicate spot/participant;
- declaration acceptance + confirmation atomic;
- registration/outbox atomic rollback;
- resend creates new outbox/token without state change;
- action token hash/single-use/invalidation;
- profile public query excludes private fields;
- locale publication/slug uniqueness;
- CMS stale-version rejection. This one needs two real connections: PGlite is single-connection,
  so a green test there proves only that the SQL parses. `yarn test:concurrency`;
- environment marker/seeds/audit.

### 20.4 E2E

Local E2E uses mock staff auth/captured email and test helper to extract action links.

Core journeys:

1. Romanian/English homepage/event discovery.
2. See free-place count.
3. Submit registration without login.
4. Open verify link via GET and assert no state change.
5. Confirm via POST.
6. Sign declaration and become Confirmed.
7. Confirmation email contains management link.
8. Plus-tagged Gmail attempt does not create duplicate (a dotted spelling does, by design since v2).
9. Unregister via explicit confirmation and release place.
10. Full event joins Waitlisted.
11. Cancellation creates Waiting-list offer.
12. Offered participant signs declaration and confirms.
13. Offer decline/expiry promotes next.
14. Admin resends current required email.
15. Unauthorized non-Admin cannot access participant data.
16. Participant requests profile link, publishes profile/social links.
17. Public profile excludes email/registrations and is noindex.
18. Admin unpublishes profile.
19. Author creates/submits draft; Editor publishes locales independently.
20. Drafts/actions/Admin absent from sitemap.
21. QA noindex behavior.

### 20.5 QA provider checks

- real staff login/logout, once the sign-in method exists (§13.1);
- Mailgun allowlisted delivery/webhook;
- R2 upload/read/delete;
- outbox scheduler/retry;
- registration maintenance scheduler;
- bilingual templates;
- token URL does not leak in logs/analytics;
- MUI SSR/hydration;
- AI reviewer permission audit if enabled.

External provider availability must not block every PR.

### 20.6 Translation validation

Fail CI for key/interpolation mismatch, invalid JSON, unsupported locale, missing legal/declaration translation required by event, untranslated required enum presentation.

---

## 21. Continuous integration

Today `.github/workflows/docs-check.yml` runs on PRs/pushes to `qa`/`main`. It invokes
`yarn check`, the same command `.githooks/pre-commit` runs — as its two halves, `yarn check:static`
in the `checks` job and `yarn test` in four `unit` shards, whose joint verdict is the check
`docs-check` (2026-10-20: one four-core runner took thirty minutes over 16 000 tests while the e2e
shards were long done). Keep it that way: CI and the hook must never name different commands, or a
change can pass locally and fail in CI (BR-REQ-090-02); a shard is a slice of the same command. The workflow is renamed to `ci.yml` when the full pipeline below replaces
it; until then its check name stays stable for branch protection.

Typical order once the application exists:

```text
checkout
setup pinned Node
yarn install --immutable
yarn format:check
yarn lint
yarn typecheck
yarn docs:check
yarn test:unit
start disposable PostgreSQL
yarn db:migrate
yarn test:integration
yarn build
```

Playwright may run in same/parallel job after build depending runtime.

Rules:

- lockfile install only;
- every CI step a developer can run locally belongs inside `yarn check`, so the hook and CI stay one command (CI may cut that command into runners — `check:static` and sharded `test` — never into other commands);
- least-privilege workflow token;
- no production secrets on PR jobs;
- no untrusted fork code with privileged secrets;
- migrations tested;
- required checks named stably;
- failures block merge;
- never claim checks passed when not run.

Production deployment build must verify branch/environment marker before migration/release.

---

## 22. Read-only AI reviewers

### 22.1 Scope and security objective

This section governs **repository-connected AI integrations**: any GitHub App, workflow,
or bot that authenticates to the repository. It does not govern a local AI coding tool
operated by a human developer, which works on a short-lived branch under that
developer's own credentials and whose output goes through the normal pull-request review
like any other commit. Agent-assisted development is expected; the human author owns
every commit.

Allow Claude/Codex/other reviewer to inspect code, PRs, checks, and logs while preventing repository/deployment mutation. The AI review job is read-only; optional PR comments use a separate trusted relay.

### 22.2 Allowed

- repository contents/history read;
- PR diff/discussion read;
- Actions/checks/status/log read;
- ephemeral test execution with read-only checkout;
- workflow summary or review artifact output;
- textual patch suggestion.

A separate trusted relay MAY post validated non-binding comments. Do not give the AI review job PR write permission.

### 22.3 Forbidden

- contents/workflows/actions/deployments write;
- pushes/tags/branches;
- PR creation/merge/approval/close;
- workflow dispatch/rerun/cancel;
- repository settings/secrets/environments;
- production provider access;
- unsupervised commits by a repository-authenticated integration.

### 22.4 GitHub permission model

Prefer custom GitHub App or dedicated workflow with minimum permissions.

Conceptual GitHub App:

```text
Metadata: read
Contents: read
Pull requests: read
Actions: read
Checks: read
Commit statuses: read
Pull requests or Issues: write only if comments are required
```

Do not grant Contents write, Workflows write, Actions write, Deployments write, Administration write, Secrets access.

Conceptual AI review job:

```yaml
permissions:
  contents: read
  pull-requests: read
  actions: read
  checks: read
  statuses: read
```

Optional comments use a separate relay job/app with only the minimum PR-comment permission. The relay does not check out or execute untrusted PR code, receives a bounded validated review artifact, and has no contents/workflows/actions/deployments write permission.

Pin third-party actions to immutable commit SHA after review. Do not expose secrets to untrusted PR code. AI is not CODEOWNER/required approval.

### 22.5 Review quality

Reviewer must:

- cite file/line;
- distinguish defect/security/risk/suggestion/question;
- explain consequence and smallest fix;
- avoid invented APIs;
- avoid style churn;
- not repeat CI output as insight;
- flag uncertain findings as uncertain.

Human owns merge/release.

---

## 23. Seed data

Deterministic local/QA seeds:

Staff:

- Author;
- Editor;
- Admin.

Participants:

- normal verified participant;
- dotted Gmail canonical duplicate fixture;
- tagged Gmail canonical duplicate fixture;
- `googlemail.com` canonical duplicate fixture;
- private public-profile candidate;
- published profile with safe social links.

Events:

- Romanian-only/bilingual;
- no-registration meetup;
- internal unlimited;
- internal open with places;
- full with waitlist;
- active declaration hold;
- waiting-list offer;
- external;
- cancelled/completed/draft.

Registrations:

- Pending email;
- Pending declaration;
- Waitlisted;
- Waitlist offered;
- Confirmed;
- Cancelled;
- Expired.

Content/outbox:

- CMS Draft/In review/Published;
- approved legal document versions in both locales for all three keys;
- outbox Pending/Sent/Failed/Bounced.

Use reserved example domains/fictional names. Never production.

---

## 24. Operations and ownership

Before launch:

- structured logs/monitoring;
- uptime;
- failed outbox visibility;
- registration transition/promotion failure alerting;
- backup/restore test;
- media cleanup;
- QA reset runbook;
- release/rollback/incident runbooks;
- registration/waitlist/email support runbook;
- public profile takedown process;
- provider ownership/recovery documented.

Health endpoint:

```text
GET /api/health
```

No secrets/schema/PII.

Brașov Runners owns the domain/DNS, Azure, Vercel, GitHub, Neon, Mailgun, Cloudflare R2, password manager, billing/recovery. Freelancer least privilege, not sole recovery owner.

---

## 25. Documentation and decision records

There is one decision record: `DECISIONS.md`. It holds the planning history (§1 to §5), the
baseline decisions (§6 onward), and every lasting implementation decision made after code
exists. Do not create a separate ADR directory; two decision systems drift apart.

Append a numbered section for a lasting "why" decision: adding a dependency, changing a
boundary in §3.4, choosing a provider, or deliberately declining something an implementer
might later "fix". Use the shape Title, Status, Date, Context, Decision, Consequences,
Alternatives. Never rewrite an earlier section; supersede it with a new one that says so.

Operational procedures live in `docs/RUNBOOKS.md`; practice guidance in `docs/PRACTICES.md`.
Keep the README concise and do not duplicate a guide into it.

Meaningful PR description:

- problem/scope/non-scope;
- business/spec IDs;
- implementation/state transitions;
- migration;
- i18n;
- security/privacy/token impact;
- email/capacity/waitlist impact;
- tests/screenshots;
- QA steps/rollback.

---

## 26. Implementation roadmap

Ordered by the owner's priorities (`DECISIONS.md` §12 and §13). `SETUP.md` §29 holds the
pull-request breakdown. Each milestone ends with its own slice of the launch checklist in
`docs/PRACTICES.md` § Launch checklist, and a milestone is not done until it is on production.

### M1 — Launch: event page and registration

- Phase 1.0 Foundation: repository, `qa`/`main` protection, CI, `docs:check`, Next.js, MUI, theme, i18n shell, PostgreSQL, Drizzle, migrations, environment validation, seeds.
- Phase 1.1 Walking skeleton (`DECISIONS.md` §7): one seeded event, registration form, capture-mode email, placeholder declaration, `CONFIRMED` reached, deployed to QA, clicked through by a person.
- Phase 1.2 Staff auth and minimal backoffice: Auth.js with the `staff_users` allowlist, roles, staff administration, create/edit/publish an event, list registrations, one registration's timeline. Event editing, roles and the workflow shipped early (`DECISIONS.md` §25); the sign-in method itself waits on the sending domain.
- Phase 1.3 Event pages: localized public list and detail, exact free-place count, structured data, sitemap, robots, canonical/hreflang. Race grouping in the schema and a grouped page when `race_id` is present; no multi-distance registration UI yet.
- Phase 1.4 Registration lifecycle: identity and tokens, privacy acknowledgment, results consent capture, legal documents via runbook, confirmation, holds, declaration acceptance, confirmed, unregistration, concurrency tests.
- Phase 1.5 Waiting list: FIFO, offers, expiry, restart, queue closure at event start, maintenance job, `job_runs`, scheduler.
- Phase 1.6 Live email: Mailgun, templates in both locales, modes, webhooks, delivery history. Requires the domain (`DECISIONS.md` §6.10).
- Phase 1.7 Launch gate: domain binding, approved legal documents loaded, backups, monitoring, `docs/PRACTICES.md` § Launch checklist for these surfaces, one real registration on production.

### M2 — Race features

- Multi-distance race page and registration UI on the M1 schema; one-distance-per-race rule surfaced to the participant.
- Bib batch assignment with per-distance ranges, uniqueness per race, override, audit, CSV/PDF export.
- Results import keyed by bib with per-row status, validation against confirmed registrations, per-distance publication through the editorial workflow, anonymous entries for declined consent, republish for corrections.
- Backoffice completeness: state-aware resend, participant CSV export, staff-created registrations (`DECISIONS.md` §10.1), exceptional promotion with reason.
- Requirements written at milestone start.

### M3 — Announcements

- `event_updates` with localized bodies through Draft/In review/Published.
- `EVENT_UPDATE_NOTICE`, explicit action, Editor/Admin, one outbox row per active registration in its locale, audited.
- The transactional-versus-marketing line written into `BUSINESS.md` BR-BUS-080.

### M4 — Runner profiles

- Opt-in profile, manage link, allowlisted social links, publish/unpublish, moderation extended to Editor, `noindex`, privacy tests.

### M5 — Mini CMS

- Tiptap editor beyond event descriptions, articles, static pages, galleries, media library on R2, preview, concurrency, Author role in full.

## 27. Contributor operating contract

### Before work

1. Read relevant root docs.
2. Inspect repository/package scripts/nearby patterns/migrations/tests.
3. Identify business/spec IDs.
4. Confirm the task is inside the current milestone and names its BR-REQ IDs.
5. Identify affected locales, environments, roles, data/privacy, email, capacity/waitlist, migrations.
6. State short plan and observable acceptance.

### During work

- smallest coherent change;
- preserve modular monolith;
- keep rules out of presentation/routes;
- validate untrusted input;
- server-authorize;
- transactions/constraints for related writes;
- update both locales;
- add behavior tests;
- use synthetic data;
- no unrelated refactor/speculative V2.

### Forbidden shortcuts

- participant password/account because email flow seems harder;
- use email string directly without canonicalizer;
- rely only on UI duplicate check;
- count capacity outside transaction;
- mutate on GET token link;
- store raw token;
- sign declaration for participant;
- call Mailgun inside DB transaction;
- enable live email outside production;
- use production data/credentials for test;
- authorize only by hidden UI;
- manually edit production schema;
- invent provider/package API;
- claim unrun checks passed.

### Before completion

1. run applicable format/lint/typecheck/docs/tests/build;
2. inspect diff/unrelated change;
3. verify no secret/token/PII/debug/temp file;
4. verify locales;
5. verify state transition/capacity/token behavior;
6. summarize behavior, migrations, tests, QA, limitations;
7. append to `DECISIONS.md` when a lasting decision changed.

Do not let multiple agents edit same branch/worktree simultaneously.

---

## 28. Freelancer handover

A new maintainer receives:

- organization-owned access, least privilege;
- local setup/run commands;
- branch/release flow;
- QA credentials through password manager;
- architecture/data model/decision records;
- migration/backup/restore runbooks;
- registrar/Azure/Vercel/Mailgun/R2/Neon ownership map;
- registration/waitlist/declaration/email support runbook;
- known limitations/deferred scope;
- current incident contacts.

Offboarding removes GitHub/Vercel/provider/password-manager access and rotates any shared secret.

---

## 29. Explicit owner approval required

Do not silently decide/implement:

- final branding/copy;
- legal/privacy/terms/declaration substance;
- claim of qualified electronic signature;
- retention/deletion/historical declaration policy;
- participant medical/minor/ID data;
- payments;
- different hold/offer durations;
- public searchable runner directory/indexing;
- profile photos;
- Strava/Garmin API/OAuth, beyond a member's own link (`DECISIONS.md` §1172, §1175);
- results/leaderboards/gamification points;
- newsletter/marketing;
- new locale;
- external CMS/separate backend/provider replacement;
- reduced QA/production isolation;
- write-capable AI reviewer.

Record an approved lasting change in `DECISIONS.md` with the implementation.

---

## 30. Definition of done

A task is complete only when applicable conditions hold:

- requested behavior works end to end;
- business/spec IDs satisfied;
- invariants enforced server-side and database where appropriate;
- input/locale/config/token validated;
- staff authorization or participant action scope enforced;
- no email-link GET mutation;
- errors safe/localized/observable;
- migrations reviewed;
- important behavior/concurrency tested;
- Romanian/English handled;
- capacity/waitlist/public count consistent;
- declaration version/evidence preserved;
- resend does not duplicate/bypass state;
- public profile exposes only allowed fields;
- QA cannot access production/send live email;
- private data/tokens absent from UI/log/cache/analytics/export;
- `DECISIONS.md` or `docs/RUNBOOKS.md` updated;
- no deferred feature accidentally added;
- format/lint/typecheck/docs/tests/build pass or skipped/failure reported honestly.

Final repository rule:

> Build the smallest production-worthy version of the requested behavior inside one bilingual modular monolith, with staff-only authentication, verified-email participant actions, explicit registration state transitions, transaction-safe capacity and waiting lists, versioned declarations, private data by default, and enough tests that the next freelancer can change it confidently.
