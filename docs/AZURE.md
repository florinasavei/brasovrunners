# Moving to Azure: the plan (2026-11-08)

**Status (2026-12-09): decided, not yet provisioned.** The owner chose code and QA resources for three
pieces: email, the database and member sign-in. Today's providers stay as the backup (§ The owner's decisions,
2026-12-09). Nothing that costs money exists yet. Written for the owner, who decides, and for the session that
carries it out. The facts below were read from the providers' own pages on 2026-11-08 and the prices again on
2026-12-09 (§ Sources); a price or a limit is re-read before anyone relies on it. Where this plan and
`docs/PLATFORM.md` disagree, PLATFORM records what runs and this records what is proposed.

The goal is the owner's: **pay less**. Today the platform costs about $66 a month: Mailgun Foundation at $35,
one Vercel Pro seat at $20 and Neon Launch at about $11 for both databases (PLATFORM § Cost). The
Microsoft Nonprofits **Azure Grant** gives $2,000 of Azure credit a year (PLATFORM § Nonprofit offers).

## Access (2026-11-30)

The club's Azure is its own directory, the association's Microsoft Entra tenant, with one subscription on
the Azure Plan. The nonprofit credit is spent before the card on file. The values live in `.env.local` and
nowhere in this public repository; the app reads none of them.

| Variable | What it holds |
| --- | --- |
| `AZURE_TENANT` | the tenant's `*.onmicrosoft.com` domain, which `az login --tenant` takes |
| `AZURE_TENANT_ID` | the tenant's id |
| `AZURE_SUBSCRIPTION_ID` | the subscription every command names |
| `AZURE_ADMIN_USER` | **the default sign-in**: the tenant's own administrator account, on its `onmicrosoft.com` domain |
| `AZURE_ADMIN_USER_2` | **the account the CLI works as**: a guest invited from the club's own mail domain, Owner on the subscription |
| `AZURE_CONFIG_DIR` | the `az` CLI's profile folder that holds the club's sign-in alone |

**The CLI keeps the club in its own profile.** The development machine's default `az` profile may be signed
in to another organisation's tenant, and a command run there acts on that tenant. So every club command
runs with `AZURE_CONFIG_DIR` set to the club's folder and names the subscription:

```bash
export AZURE_CONFIG_DIR="$HOME/.azure-brasovrunners"
az config set core.enable_broker_on_windows=false   # once: sign in through the browser, not a Windows dialog
az login --tenant "$AZURE_TENANT"                   # once; sign in as AZURE_ADMIN_USER_2
az account set --subscription "$AZURE_SUBSCRIPTION_ID"
az group list --subscription "$AZURE_SUBSCRIPTION_ID" -o table
```

**The guest signs in through the tenant only.** `AZURE_ADMIN_USER_2` has no Microsoft account of its own, so
the general sign-in page answers «We couldn't find an account with that username». It signs in at
`https://portal.azure.com/<AZURE_TENANT>` or through `az login --tenant`, with a one-time code Microsoft emails
to it (Entra ID → External Identities → «Email one-time passcode» stays on). `az login` opens the browser and
the owner signs in; `--use-device-code` prints a code to type instead. An AI agent starts the command and
never types a password or the emailed code. The sign-in lasts until it goes unused for about 90 days; then
`az login` again. No service principal exists yet. When something unattended needs one (a CI job, a
migration), it gets the Contributor role on this subscription alone, and its secret goes only to
`.env.local`, the Vercel project and the GitHub environment. Before the first paid resource, the budget
alert in Part 2, step 1.

**What exists (2026-11-30).** Three resource groups in Germany West Central, beside the Neon and Vercel
regions, each tagged `app=brasovrunners`, `env=<name>`, `managed-by=az-cli`, `funded-by=azure-grant`:

| Resource group | Holds | `.env.local` |
| --- | --- | --- |
| `rg-brasovrunners-shared` | what both environments share: the email domain, logs, an image registry | `AZURE_RG_SHARED` |
| `rg-brasovrunners-qa` | QA's own resources | `AZURE_RG_QA` |
| `rg-brasovrunners-production` | production's own resources | `AZURE_RG_PRODUCTION` |

`AZURE_LOCATION` is `germanywestcentral`. The other groups in the subscription (`rg-foto-ai*`,
`dashboards`, `azure-signup-rg`) are not the platform's and nothing here touches them. The providers the
parts below need are registered: `Microsoft.App`, `Microsoft.OperationalInsights`,
`Microsoft.ContainerRegistry`, `Microsoft.Communication`, `Microsoft.DBforPostgreSQL`. The budget
`bvr-monthly` is 150 a month in the billing currency, emailing the working account at 50%, 80% and 100%
spent and at 100% forecast. Nothing that costs money is created yet.

## The owner's decisions (2026-12-09)

The owner asked to «prepare the azure migration» and chose **code and QA resources** for three pieces: email to
Azure Communication Services (Part 1), the database to Azure Database for PostgreSQL (Part 2) and member sign-in
to Microsoft Entra External ID (Part 5). Then, in the same conversation:

1. **First, every package and Node on its LTS.** «Before this i need to upgrade all packages and libraries to be
   on LTS, including Node version.» Done before any Azure work: Node 26 and current dependencies
   (`chore/node-26-lts-and-dependencies`), after the security update (`DECISIONS.md` §1091).
2. **«All this migration must work like a charm!»** Every piece ships switched off behind its own variables, runs
   on QA first for a week of real use, and rolls back by unsetting its variables and redeploying.
3. **«Keep using the current resources in parallel as a backup.»** Nothing is closed after the move:
   - **Neon** stays as a standby on its Free plan. A nightly job copies Azure into it (`pg_dump` and
     `pg_restore`, minutes a night, well inside Free's 100 CU-hours), so switching back is one variable. This
     replaces Part 2 step 7's «delete after 14 days». Logical replication was refused: it keeps Neon awake
     around the clock, past Free's hours.
   - **Mailgun** stays as a delivery road on its Free plan (100 a day), its DNS records kept beside Azure's. This
     replaces Part 1's «close Mailgun after a clean month». Gmail stays the spill road (§443).
   - **Vercel** stays the host and **Zitadel** the staff sign-in, unchanged.
4. **«I need to know the cost of it all».** Every plan carries the table below.

**What it costs, per month** (Azure prices from Microsoft's Retail Prices API, EUR, Germany West Central, read
2026-12-09; email from the 2026-11-08 pricing page):

| Item | Today | After the move, backups kept |
| --- | --- | --- |
| Vercel Pro | $20 | $20, unchanged |
| Neon | Launch, about $9.40 (November's pace) | $0: Free, the nightly standby |
| Mailgun | Foundation $35; Free planned from December (check the console) | $0: Free, the fallback road |
| Azure PostgreSQL, production: B1ms €0.0181 an hour plus 32 GB at €0.1249 a GB-month | — | about €17.20, from the grant |
| Azure PostgreSQL, QA: the same | — | about €17.20, from the grant; €0 if QA stays on Neon |
| Azure email: $0.00025 a message plus $0.00012 a MB | — | under €1, from the grant |
| Event Grid (delivery reports) | — | €0 within the first 100,000 operations a month |
| Entra External ID (members) | — | €0 under 50,000 active users a month |
| Zitadel (staff) | $0 | $0 |
| **Paid by card** | **about $64** | **about $20** |
| **Paid from the grant** | — | **about €35 a month, about €420 a year** |

Backups up to the provisioned storage cost nothing (€0.0939 a GB-month beyond it). A registration day on B2s
costs €1.74 for the day (€0.0726 an hour), €1.31 more than B1ms. If the grant lapses, the €35 goes to the card,
still under today's bill. The grant's balance was €1,744 on 2026-11-23.

**Where the code is.** The email road and the pool setting are on PR #873's branch (`ccr-c7029241-ihldht`,
commits `d00e8f86a` and `7e9135a29`), not on `qa`; the rest of #873 shipped on 2026-12-08 (§1088). Member sign-in
is PR #876 (`feat/members-sign-in-entra`).

**Next, in order.** (1) The owner signs in again: `az login --tenant` with the club's profile (§ Access); the
refresh token had expired on 2026-12-09. (2) The code onto `qa`, off. (3) QA's resources: a B1ms server, the
email service and its domain (the DNS records are asked about before anyone adds them) and the Entra
application. (4) Event Grid and QA's variables, once the code is on QA. (5) A week of use. (6) Production, after
the club approves a privacy notice naming Microsoft (§ Gates).

## In one screen

| Piece | Today | Proposed | Why | When |
| --- | --- | --- | --- | --- |
| **Application email** | Mailgun Foundation, $35 a month; Free from December: 100 a day | **Azure Communication Services Email**, over SMTP; Mailgun Free stays as the fallback road | About $0.25 per 1,000 messages, so roughly a dollar a month **even with no grant**. It sends 100 an hour by default, which can be raised, against Mailgun Free's 100 a day. It replaces every paid Mailgun month | QA first (2026-12-09 decision) |
| **Database** | Neon Launch, about $11 a month | **Azure Database for PostgreSQL, Burstable B1ms**; the grant is live (2026-11-22). Neon Free stays as the nightly standby | Azure gives 7 to 35 days of point-in-time restore, is never suspended for hours used, and costs $0 cash inside the grant. Neon Free needs no migration but caps at 100 CU-hours per project and 6 hours of restore | QA first (2026-12-09 decision) |
| **Hosting** | Vercel Pro, $20 a month | **Stays on Vercel** | PLATFORM § (c) already has the rule for returning to Hobby. Moving hosting is the biggest change on this list and saves nothing that rule does not | Only if Hobby does not fit (Part 3) |
| **Staff sign-in** | Zitadel Free, $0 | **Stays on Zitadel** | Microsoft Entra ID would also cost $0, but every staff member would have to be invited again and `DECISIONS.md` §26 would change, for no saving | Not planned (Part 4) |
| **Member sign-in** | Zitadel, an account per member beside the team's (§524) | **Microsoft Entra External ID**, a one-time code by email | $0 under 50,000 active users a month, and members leave Zitadel's free-tier limits to the team | QA first (Part 5) |

## The bill before the move, measured

The baseline any Azure month is compared against, copied from the providers' billing pages. Each snapshot
is dated and kept, never overwritten: a new one goes on top. «At this pace» is the amount so far, divided
by the days gone and multiplied by the period's days. The live figures are on «Setări» → «Costuri» →
«Luna aceasta».

### 2026-11-09

| Provider | Period | So far | At this pace, the whole period | What is billed |
| --- | --- | --- | --- | --- |
| **Vercel Pro** | the cycle, 21 days left (about 9 gone) | $3.97 of usage, inside the $20 included credit; on-demand $0 | about $13 of usage, still inside the credit | **$20**, the seat. Usage costs extra only above the $20 credit |
| **Neon Launch** | 1 Nov to 1 Dec | $2.60: compute 24.52 CU-hours $2.59, storage 0.02 GB-month $0.01 | about **$9.40**, about 89 CU-hours | the usage. Neon emails at $15 (its spending notification) |
| **Mailgun Foundation** | the month | not in this snapshot | | **$35**, from PLATFORM § Cost; Free from December |
| **Total** | | | | **about $64 a month** |

Vercel's $3.97, line by line: Build CPU Minutes $2.12, Function Storage $0.87, Fluid Active CPU $0.28,
Observability Events $0.23, ISR Writes $0.22, Fluid Provisioned Memory $0.09, Deployment Storage $0.09,
Fast Origin Transfer $0.05, Function Invocations $0.02, ISR Reads $0.01.

What this says for the plan: **more than half of Vercel's usage is building the site, not serving it.**
Builds would cost on Azure too (GitHub Actions minutes instead), which is one more reason Part 3 keeps
hosting on Vercel. The money to save is Mailgun's $35 (Part 1) and Neon's $9 to $11 (Part 2).

## The grant, and what a missed renewal really costs

From Microsoft's renewal page:

- The grant is **$2,000 a year** and **must be renewed every year**. Renewal is possible only on the expiry
  date or in the 30 days before it, and unused credit does not roll over.
- **If it is not renewed, nothing is switched off. Usage converts to pay-as-you-go** and is charged to the
  card on the billing profile; a card may be required at setup even inside the grant. Microsoft emails
  before the account converts.
- Renewal may be refused to an organisation that does not meet Microsoft 365 utilisation requirements. The
  club's team mail is on Google (PLATFORM § Nonprofit offers), so **ask about this when applying**.

So the risk is a bill, not an outage. With this plan's sizing the bill is about $20 to $35 a month for
the database and about $1 for email. **Mitigation:** the renewal date becomes a dated row on
`/admin/tasks` the day the grant is taken (PLATFORM already requires that), plus a budget alert on the
subscription (Part 2, step 1). Email alone on Azure costs about a dollar a month, so a lapse there hardly
matters.

## Gates before any move

1. **The race is over.** Nothing here touches production before 22 November.
2. **The club approves a new privacy notice** naming Microsoft (Azure) as the email provider and, for the
   database, as the host. The template names Mailgun and Neon (`legal-documents/templates/privacy-notice.ts`),
   and no legal text may be in force that the club did not approve (`AGENTS.md` §10.8, `DECISIONS.md` §29).
   Draft the new version, have the club approve it in `/admin/legal`, then switch.
3. **A `DECISIONS.md` section** records each move. The email move amends PLATFORM's «application mail is
   Mailgun's whatever the team uses». Each move also changes the stack table in `CLAUDE.md`.
4. **QA first, a week of real use, then production.**
5. **The database move only:** the grant is approved and its subscription exists.

## Part 1: application email to Azure Communication Services

### What Azure gives (read 2026-11-08)

- **Default limits on a custom domain, per subscription:** 30 emails a minute and 100 an hour. A support
  request raises them; it can take up to 72 hours and requires a failure rate under 1%. Microsoft advises
  ramping volume up over two to four weeks. An Azure-managed domain is capped at 10 an hour and cannot be
  raised, so a custom domain is required.
- **Limits are per subscription, so QA and production share them.**
- 50 recipients per message and 10 MB per request, attachments included. The signed-declaration PDF fits.
- **SMTP relay:** Microsoft's SMTP host on port 587 with STARTTLS. The username is an «SMTP Username»
  resource linked to a Microsoft Entra application, and the password is that application's client secret.
- **Price:** $0.00025 per email and $0.00012 per MB, which Microsoft calls illustrative.
- Microsoft's pages carry a banner about breaking changes and retirements in Communication Services.
  **Check that guide for Email** before starting.

**Why SMTP and not the REST API:** the calendar invitation (§672) must be a `text/calendar; method=REQUEST`
part inside `multipart/alternative`. Nodemailer already composes that for the Gmail road
(`calendar-mime.ts`, `gmail-adapter.ts`). Sending the same MIME over SMTP keeps it, and the REST API
builds its own body.

### The owner's clicks (Azure portal), about an hour

1. Create an **Email Communication Service** resource with its data location set to **Europe**.
2. Add the custom domain on the existing `mail.` subdomain. Azure asks for a verification TXT record,
   an SPF include and two DKIM CNAMEs. **Mailgun's records stay**: the DKIM selectors differ, and the SPF
   record lists both includes during the switch. Whether Azure's check accepts a merged SPF record is open
   question 2 below.
3. Create one **Communication Services** resource per environment (QA and production) and connect the
   domain to each.
4. Create one **Entra application** per environment, give it the «Communication and Email Service Owner»
   role on its resource, create a client secret, and add an **SMTP Username** linked to it.
5. Create one **Event Grid subscription** per environment for `EmailDeliveryReportReceived`. It points at
   that environment's `/api/webhooks/acs` with a long random key in the query string, because Event Grid
   does not sign webhooks the way Mailgun does.
6. Once the domain is verified, **file the quota increase**. Give the race-day peak as the reason.
7. Put the values on each Vercel project: the SMTP username, the secret and the webhook key.
   `.env.local` gets QA's.

### The code: one PR, medium-sized

The provider boundary was built for this. `src/infrastructure/email/adapter.ts` says a new provider is
«a new file next to `mailgun-adapter.ts` and one line in `createEmailSender`». In practice:

| Where | What |
| --- | --- |
| `src/infrastructure/email/acs-adapter.ts` (new) | Sends over `smtp-adapter.ts`'s `createSmtpConnection` with `calendar-mime.ts`'s `composeMime`, the Gmail road's pattern. It maps SMTP replies to `SendResult`: a 4xx or a 429-like refusal is `throttled` with `retryAfter`, a 5xx about the address is `permanent_failure`, and a 5xx about the account is `permanent_failure` with `notTheAddress` |
| `sender.ts` → `createEmailSenderForEnvironment` | Chooses this adapter when its variables are set |
| `adapter.ts` → `EmailTransportName` | Adds the new road beside `"mailgun" \| "gmail"`. If `email_outbox`'s transport column is a PostgreSQL enum, an expand-only migration adds the value (`AGENTS.md` §7.6) |
| `delivery.ts` | The road order (§443, §622): Azure first, Gmail as the spill, and Mailgun kept as a road until it is closed |
| `src/app/api/webhooks/acs/route.ts` (new) | Answers Event Grid's validation handshake, checks the key, and maps `Delivered` / `Bounced` / `Suppressed` / `Failed` / `FilteredSpam` / `Quarantined` onto the outbox row. It reuses `applyMailgunEvent`'s logic in `outbox.ts`, generalised to any provider. The `env:` tag (§670) is not needed, because each environment has its own resource and subscription |
| `notifications/domain/email-plan.ts`, `hourly-pace.ts` | Azure's 30 a minute and 100 an hour, or the raised quota, as a plan the outbox paces against. The «Setări» → «Emailuri» plan select gains it |
| `shared/config/env.ts` | `ACS_SMTP_USERNAME`, `ACS_SMTP_PASSWORD`, `ACS_WEBHOOK_KEY`: optional and validated together, the way the Mailgun variables are |
| Tests | Adapter classification, the webhook (handshake, wrong key, each status) and the env combinations |

About 140 files name Mailgun, most of them in Romanian screen text and comments. **This PR does not
rename them.** The screens keep working, and a wording sweep can come after Mailgun is closed.

### Switch-over and rollback

1. QA in `allowlist` mode: send every message type, including a declaration with its PDF and an
   invitation with its calendar part, and check that the delivery events land on the rows.
2. Production with Azure first and Mailgun still configured, for the two-to-four-week ramp. Mailgun can be
   on Free by then.
3. ~~After a clean month, close Mailgun and remove its DNS records.~~ Since 2026-12-09 Mailgun stays, on its
   Free plan, as the fallback road, and its records stay in the DNS (§ The owner's decisions).

**Rollback** at any point: unset the Azure variables and redeploy. The sender falls back to Mailgun, whose
records never left the DNS.

### Open questions to settle on QA

1. **Which id the delivery report carries for SMTP-sent mail.** The outbox must match the event to its
   row. If the report carries only Azure's own operation id and not the `Message-ID`, the adapter must use
   the REST API, with the calendar part as an attachment instead (§672 then needs a decision).
2. **Whether domain verification accepts an SPF record with both includes.** If not, verification and the
   Mailgun cut-off happen on the same day.

## Part 2: the database to Azure Database for PostgreSQL

### What Azure gives (read 2026-11-08)

- **Burstable B1ms:** 1 vCore and 2 GiB, about $15 a month in Germany West Central. That price comes from
  a third-party tracker, so read it in the pricing calculator. Storage starts at 32 GiB and can grow but
  never shrink.
- **35 user connections on B1ms** (50 minus 15 reserved); B2s has 414.
- **The built-in PgBouncer does not run on Burstable.** Today `DATABASE_URL` is Neon's pooled address,
  and PLATFORM § Connections relies on it. On Azure every pool connection is a real one.
- It never scales to zero and never suspends for hours used. A stopped server restarts by itself after
  seven days.
- **Point-in-time restore for 7 to 35 days**, into a new server. That new server does not get the
  original's firewall rules.
- At 95% storage the server becomes read-only; storage autogrow prevents that.
- Someone reported Burstable as unavailable in Germany West Central on some subscriptions. If the portal
  refuses it, use **West Europe**: a few milliseconds farther from Vercel's `fra1`.
- **No migration creates an extension**, so nothing needs Azure's extension allow-list.

### Sizing

**B1ms for both QA and production, and the pool cut to 3 per instance.** Vercel's instances times 3 must
stay under 35. For a registration window, scale production up the way PLATFORM § «Registration day»
surges Neon: change it to B2s beforehand and back afterwards. Each change is a restart of a few minutes.
`max_connections` keeps the value it was provisioned with, so set it by hand after each change (Microsoft's
limits page). Expected total: about $30 to $40 a month for both servers with storage, plus about $1 for
email. That is under a quarter of the grant.

### The owner's clicks (Azure portal)

1. In the grant's subscription, add a **budget** of $160 a month with alerts at 50%, 80% and 100%. That is
   the grant spread over twelve months, and it replaces the role Neon's CU-hour limits play today
   (SETUP §40).
2. Create a resource group in Germany West Central and one flexible server per environment with these
   values:
   - **PostgreSQL major version:** the same as Neon's (`select version()` on each project).
   - **Compute and storage:** B1ms, 32 GiB, storage autogrow on.
   - **Backups:** 14 days retention, not geo-redundant. **High availability:** off.
   - **Network:** public access with a firewall rule from 0.0.0.0 to 255.255.255.255, because Vercel has
     no fixed addresses. Neon is reachable from anywhere today too. `require_secure_transport` stays on.
   - **Credentials:** a generated admin password kept in the club's password manager.
3. Create the database and an **application role** that is not the admin. The app connects as that role.
4. Add Azure Monitor alerts on **storage percent above 80** and on **CPU credits remaining**. A Burstable
   server that runs out of CPU credits is slowed, not stopped.
5. Put the grant's renewal date on `/admin/tasks`.

### The code: one small PR

| Where | What |
| --- | --- |
| `src/db/client.ts` | The pool's `max: 10` becomes a variable (`DATABASE_POOL_MAX`, default 10 so Neon is unchanged), set to 3 on Azure. `statement_timeout` and `idle_in_transaction_session_timeout` stay |
| `shared/config/env.ts` | That variable |
| `.github/workflows/migrate.yml` | Its comment names Neon's direct URL. The secret becomes Azure's URL on port 5432 with `sslmode=require` |
| Docs | The `CLAUDE.md` stack table, PLATFORM (accounts, cost, limit 5, § Connections, § Idle cost), SETUP §33 and §40, the privacy template, a `DECISIONS.md` section and `CHANGELOG.md` |

**What goes quiet by itself:** every Neon reader (`/devs`, `/admin/tasks` → Costuri, the 80% warning on
`/api/health`, and the month's governor in `diagnostics/neon-budget.ts`) is keyed on `NEON_API_KEY`.
Without the key the governor reads «unknown», which behaves as a green month (`budget-level.ts`). So the
move removes `NEON_API_KEY` and `NEON_PROJECT_ID` and needs no code for this. Retiring the Neon panels and
`yarn idle:measure` (Neon-only), and adapting `yarn db:sizes`, comes in a later PR.

### Moving the data, per environment

The database is about 0.04 GB (PLATFORM § (a)), so dump and restore take a minute or two. The window is
for checking.

1. **Freeze.** For production, pick 03:00 Romania time. Pause the external pinger's monitors, and on every
   event open for registration untick «Înscrieri publice deschise» (§906).
2. **Dump** from Neon's *direct*, non-pooled URL, with a `pg_dump` at least as new as the server:
   ```text
   pg_dump --format=custom --no-owner --no-privileges --dbname "$NEON_DIRECT_URL" --file br.dump
   ```
3. **Restore** into Azure as the application role:
   ```text
   pg_restore --no-owner --no-privileges --exit-on-error --dbname "$AZURE_URL" br.dump
   ```
   Drizzle's migration journal travels with the data, so nothing is migrated again.
4. **Check:** `count(*)` matches on every table on both sides, and the journal's last row is the newest
   migration in `src/db/migrations/meta/_journal.json`.
5. **Switch:** set `DATABASE_URL` and `DATABASE_POOL_MAX=3` on the Vercel project and the migrate secret on
   the GitHub environment. Remove the two Neon variables, redeploy, then run `yarn smoke`.
6. **Unfreeze:** tick the events again and resume the monitors. Then walk through one registration, one
   email and the desk.
7. **Keep Neon as the standby** (2026-12-09, replacing «delete after 14 days»): move it to the Free plan, and
   from the next night a job copies Azure into it with the same dump and restore, direction reversed.

**Rollback:** inside the window, put Neon's URL back and redeploy, because Neon was not written to. After
the window, Neon holds last night's copy: put its URL back for an outage, or dump and restore the newest rows
from Azure first when Azure still answers.

## Part 3: hosting, only if Vercel Hobby does not fit

PLATFORM § (c) decides first: Hobby comes back after two months under 3 Active CPU-hours. Otherwise Pro
stays at $20. Two things would make Azure hosting worth its cost: Hobby not fitting, and the
non-commercial clause biting (the members' shop, sponsors' logos). Azure **Container Apps** would then run
Next.js's standalone build in Germany West Central, with the database on a private network instead of an
open firewall, all inside the grant.

That would cost more than the other parts:

- a Dockerfile and `output: "standalone"`;
- the ISR cache on one replica or a shared store;
- `sharp` in the image;
- a GitHub Actions deploy instead of Vercel's;
- `yarn ship`, `wait-for-migration.mjs` and the release workflows rewritten;
- no preview deployments;
- the Vercel readers on `/devs` retired.

**Not prepared now.** Revisit at the December review with the CPU numbers.

## Part 4: staff sign-in stays on Zitadel

Zitadel Free costs nothing and works. Its limits are 100 daily active users, one administrator and no
custom domain (PLATFORM's table). Microsoft Entra ID's free tier could replace it, but:

- it would change `DECISIONS.md` §26;
- it would re-invite every staff member;
- it would put sign-in behind a tenant tied to the grant;
- it saves nothing.

Reconsider only if Zitadel's single administrator or its missing custom domain becomes a real problem.

## Part 5: member sign-in to Microsoft Entra External ID (2026-12-09)

Members (role `MEMBER`) sign in at an Entra External ID tenant with a one-time code by email; the team stays
on Zitadel (Part 4). A member is matched by address alone, so nothing migrates. The code is PR #876
(`feat/members-sign-in-entra`). It is off until the Entra values are set **and** the approved privacy notice
names `{{membersSignIn}}`, so a deployment changes nothing by itself. The external tenant exists; QA needs its
application registration (redirect address on QA's domain) and the values on QA's Vercel project. Cost: €0
under 50,000 monthly active users (Retail Prices API, 2026-12-09). Rollback: unset the values; members sign in
at Zitadel as before.

## Sources (read 2026-11-08)

- Microsoft for Nonprofits, «Renew your Azure grant»:
  https://learn.microsoft.com/en-us/industry/nonprofit/microsoft-for-nonprofits/renew-azure-grant
- Azure Communication Services, service limits (Email):
  https://learn.microsoft.com/en-us/azure/communication-services/concepts/service-limits
- Azure Communication Services, SMTP authentication:
  https://learn.microsoft.com/en-us/azure/communication-services/quickstarts/email/send-email-smtp/smtp-authentication
- Azure Communication Services, email pricing:
  https://learn.microsoft.com/en-us/azure/communication-services/concepts/email-pricing
- Azure Database for PostgreSQL, limits:
  https://learn.microsoft.com/en-us/azure/postgresql/configure-maintain/concepts-limits
- Azure Database for PostgreSQL, PgBouncer:
  https://learn.microsoft.com/en-us/azure/postgresql/connectivity/concepts-pgbouncer
- B1ms price (third-party, indicative): https://www.bytebase.com/dbcost/azure-flexible/instance/B1ms/
- Neon plans (Free: 100 CU-hours and 1 GB per project, 6 hours of restore; page dated 2026-11-04):
  https://neon.com/docs/introduction/plans
- Azure Retail Prices API (read 2026-12-09, EUR, `germanywestcentral`: PostgreSQL Flexible Server B1MS,
  B2S, storage and backup; Entra External ID): https://prices.azure.com/api/retail/prices
