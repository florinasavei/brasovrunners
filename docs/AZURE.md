# Moving to Azure: the plan (2026-11-08)

**Status (2026-12-24): both sites and both databases are on Azure. The sites answer from it since 2026-12-23, QA's, and since
2026-12-24 at 07:41, the club's own (Part 3); the databases since 2026-12-17, QA's, and since 2026-12-24 at 12:14, production's (Part 2
§ Production's move). Neon's production project is locked and only holds the old data, until it is deleted by 7 January 2027.
Vercel, on its free plan since the same morning, is the spare, and has switched both copies off until 23 January 2027
(Part 3 § The seat).** Decided 2026-12-09 and 2026-12-17: the owner
chose code and QA resources for three
pieces: email, the database and member sign-in. The providers of that time were to stay as the backup (§ The owner's decisions,
2026-12-09): Mailgun and Vercel do, Neon does not. On 2026-12-17 he added a second copy of the site on Azure beside Vercel (Part 3) and a kept
record of the grant's balance (Part 6), and asked when the database moves (§ The owner's decisions,
2026-12-17). Four paid resources exist: QA's database server, which QA's site has read since that day
(§ Access, What exists; Part 2 § QA's move), production's, made on 2026-12-23 and read by the live site since the 24th, and an App Service plan
for each, QA's since 2026-12-22 and production's since 2026-12-23 (Part 3). Written for the owner, who decides, and for the session that
carries it out. The facts below were read from the providers' own pages on 2026-11-08 and the prices again on
2026-12-09 (§ Sources); a price or a limit is re-read before anyone relies on it. Where this plan and
`docs/PLATFORM.md` disagree, PLATFORM records what runs and this records what is proposed.

The goal is the owner's: **pay less**. On 2026-11-08 the platform cost about $66 a month: Mailgun Foundation at $35,
one Vercel Pro seat at $20 and Neon Launch at about $11 for both databases. Mailgun is Free since December 2026, Vercel
and Neon since the 24th, so what is left on the card is Neon's last bill, for December (PLATFORM § Cost). The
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
never types a password or the emailed code. **The sign-in lasts 24 hours.** A guest's one-time-code session
expires after a day (Microsoft's page, § Sources), and the CLI refused on 2026-12-09 and again on 2026-12-17
with «The refresh token has expired due to inactivity»; then `az login` again. An earlier version of this
paragraph said about 90 days, which is wrong for this kind of account. No service principal exists yet. When
something unattended needs one (a CI job, a migration), it gets the Contributor role on this subscription
alone, and its secret goes only to `.env.local`, the Vercel project and the GitHub environment. The first one
planned was to read the grant's balance: the live site does, with the identity it already had (Part 6). Before the first paid resource, the budget alert in Part 2,
step 1.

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
`bvr-monthly` is 150 a month in the billing currency (60 since 2026-12-23, Part 6), emailing the working account at 50%, 80% and 100%
spent and at 100% forecast. Nothing that costs money is created yet.

**What exists (2026-12-17).** One paid resource, in `rg-brasovrunners-qa`: QA's Azure Database for PostgreSQL
flexible server, **in North Europe** (Dublin), because every nearer region refused this subscription (Part 2
§ What the first copy taught). Burstable B1ms, PostgreSQL 18.7 as on Neon, 32 GB with autogrow, 14 days of
backups, no high availability, public access with TLS required, the four tags. On it: the database
`brasovrunners`, owned by the application role, holding a copy of QA's data taken and compared that day.
**QA's site reads it since 2026-12-17, 11:53 UTC** (Part 2 § QA's move); Neon's QA project is kept, idle, as
the way back. Its names and passwords are in `.env.local` only: `AZURE_PG_QA_SERVER`, `AZURE_PG_QA_LOCATION`,
`AZURE_PG_QA_ADMIN_USER`, `AZURE_PG_QA_ADMIN_PASSWORD`, `AZURE_PG_QA_APP_USER`, `AZURE_PG_QA_APP_PASSWORD` and
the application's address as `DATABASE_URL_QA_AZURE`. `DATABASE_URL_QA` now means the database QA uses, and
Neon's address is kept as `DATABASE_URL_QA_NEON`. B1ms is €0.0164 an hour there, about €12 a month plus
storage, from the grant.

## The owner's decisions (2026-12-17)

The owner asked «when can I move the DB to azure in order to decrease costs?», and then: «what do we do about
vercel? I mean I wanna keep both vercel and azure stuff, like azure functions, app services, create the docs
and plans for azure migration, also we need to keep good track of usage credits». Three answers, each with its
part below. The decisions of 2026-12-09 stand; this section's «Next, in order» replaces theirs.

**1. The database moves when its gates pass. No date is in the way, and no code is missing but one variable.**

| Step | Who | Earliest |
| --- | --- | --- |
| Sign in to Azure again (§ Access: the sign-in lasts 24 hours) | the owner, one browser sign-in | day 0 |
| The pool variable onto `qa`, default unchanged (commit `7e9135a29` on PR #873's branch) | the session | day 0 |
| QA's server (B1ms), QA's data moved, QA's variables (Part 2) | the session, inside the owner's sign-in | day 0 or 1 |
| The club approves a privacy notice naming Microsoft in `/admin/legal` (§ Gates, 2) | the club | starts now, beside the rest |
| A week of real use on QA | everyone | day 8 |
| Production's move, at 03:00 Romania time (Part 2 § Moving the data) | the session, on the owner's word that night | day 8, or the approval if later |
| Neon to its Free plan, as the nightly standby | the owner, in Neon's console | after the first nightly copy is proven |

Signed in on 2026-12-17, production's database is on Azure **no earlier than 2026-12-26**, and on any night
after that. **It moved on 2026-12-24**, at midday, on the owner's word (Part 2 § Production's move). Neon bills what was used, so there is no month's end to catch: each day moved earlier saves that
day. **What it saves:** the card stops paying Neon, about $9.40 a month at November's pace. **What it costs:**
about €17.20 a month from the grant for production, and the same again if QA moves too. So the move takes
money off the card and puts a larger sum on the grant, which is what the grant is for and which does not
roll over. The larger saving on the card is Mailgun's $35 (Part 1).

**Done the same day, once the owner had signed in.** QA's server was created, in North Europe: Germany West
Central and West Europe refuse this subscription, and France Central, Italy North and Sweden Central refused
the small server. QA's data was copied into it and compared: 71 tables and 1,217 rows, every table's count
equal, as are the indexes, constraints, enum types, sequences and the migration journal's last row. The pool
variable shipped that day (BR-V5.83) and **QA's site was moved to the Azure database at 11:53 UTC** (Part 2
§ QA's move): the week of real use counts from there. **Still open:** the balance was not read (Part 6), and
**production's region is the owner's decision** (Part 2 § What the first copy taught).

**2. Both hosts.** Vercel goes on serving the club's domain, untouched. A complete second copy of the site
runs on **Azure App Service**, beside the database, ready to take the domain (Part 3). Azure Functions has no
work the application needs today; its one candidate is the jobs' clock (Part 3).

**3. The grant's balance is read, recorded and warned about** (Part 6). Today it is read by hand in the portal,
and nobody is told when it runs low.

**What this adds to the cost table below** (Retail Prices API, EUR, Germany West Central, read 2026-12-17):

| Item | Today | After |
| --- | --- | --- |
| Azure App Service, Linux Basic B1: €0.0164 an hour; a plan for QA's copy, since 2026-12-22, and one for production's, since 2026-12-23 | — | about €24, from the grant |
| Azure Functions, Consumption: the first 400,000 GB-seconds and 1,000,000 executions a month are free | — | €0 |
| A read-only identity and a weekly reading of the balance | — | €0 |
| Azure Application Insights and its Log Analytics workspace, the site's visits (Part 7, 2026-12-22): the first 5 GB taken in a month are free and 90 days are kept free; each environment's workspace stops taking in at its daily cap, 0.023 GB on QA, and the site passes on only so many pages a minute | — | €0 |
| **Paid by card** | about $64 | about $20; $0 once Vercel's seat can end (Part 3 § The seat) |
| **Paid from the grant** | — | **about €57 a month, about €680 a year**: under half of the €1,744 balance |

**Since 2026-12-24 the card pays none of these any more** but what Neon was used until that day: Mailgun is Free, Vercel's seat ended
that morning (Part 3 § The seat), and no site reads Neon.

**Next, in order.** (1) The owner signs in (§ Access). (2) The same day: the first reading of the balance and
its expiry date into Part 6's table, the pool variable onto `qa`, QA's database on Azure. (3) The club starts
on the privacy notice. (4) A week on QA, with the email road and member sign-in joining as their code lands
(Parts 1 and 5). (5) ~~Production's database.~~ Done 2026-12-24. (6) The read-only identity, the weekly reading and the row on
`/admin/tasks` (Part 6). (7) ~~The second copy of the site on QA, then production's (Part 3).~~ Done, and both answer
their domains. (8) ~~After a month with both hosts, the decision on Vercel's seat.~~ The month was dropped on 2026-12-22, and the
seat ended on 2026-12-24 (Part 3).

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
     around the clock, past Free's hours. **Not so as of 2026-12-24:** that job is not built, so there is no standby, and
     production's old data goes after 14 days after all (Part 2 § Production's move).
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
| **Application email** | Mailgun **Free, $0**, since December 2026: 100 a day (Foundation, $35 a month, before it) | **Azure Communication Services Email**, over SMTP; Mailgun Free stays as the fallback road | About $0.25 per 1,000 messages, so roughly a dollar a month **even with no grant**. It sends 100 an hour by default, which can be raised, against Mailgun Free's 100 a day. It replaces every paid Mailgun month | QA first (2026-12-09 decision) |
| **Database** | **Azure Database for PostgreSQL, Burstable B1ms**, one server for each environment (Neon Launch, about $11 a month, before it) | Done, paid from the grant. A nightly standby on Neon Free was planned with it and is not built | Azure gives 7 to 35 days of point-in-time restore, is never suspended for hours used, and costs $0 cash inside the grant. Neon Free needed no migration but caps at 100 CU-hours per project and 6 hours of restore | QA's on 2026-12-17, production's on 2026-12-24 (Part 2) |
| **Hosting** | **Azure App Service**, one server for each environment (Vercel Pro, $20 a month, before it) | Done; Vercel stays as the spare, on its free plan | The owner keeps both. Vercel's free plan could not hold the two sites while they answered from it (PLATFORM § (c)) | QA's on 2026-12-23, the club's own on 2026-12-24 (Part 3) |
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
the database and about $1 for email. **Mitigation:** since 2026-12-25 the live site shows
the credit and the days it can be renewed on «Setări» → «Costuri», and writes to the administrators from the
first of them (Part 6); beside it, a budget alert on the subscription (Part 2, step 1). Email alone on Azure costs about a dollar a month, so a lapse there hardly
matters.

## Gates before any move

1. **The race is over.** Nothing here touches production before 22 November.
2. **The club approves a new privacy notice** naming Microsoft (Azure) as the email provider, for the
   database as the host and, for Part 3's copy of the site, as a host beside Vercel. The template names
   Mailgun and Neon (`legal-documents/templates/privacy-notice.ts`),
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

**Done: QA's on 2026-12-17 (§ QA's move), production's on 2026-12-24 (§ Production's move).** What comes before those two is the plan
they followed, kept for the next one.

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
- **Germany West Central and West Europe refuse this subscription** (measured 2026-12-17, § What the first
  copy taught): «Subscriptions are restricted from provisioning in this region». Microsoft's answer is a
  region access request, reviewed in 24 to 48 hours (§ Sources).
- **No migration creates an extension**, so nothing needs Azure's extension allow-list.

### Sizing

**B1ms for both QA and production, and the pool cut to 3 per instance.** Vercel's instances times 3 must
stay under 35. For a registration window, scale production up the way PLATFORM § «Registration day»
surges Neon: change it to B2s beforehand and back afterwards. Each change is a restart of a few minutes.
**Amended 2026-12-23: not production's server in Warsaw**, which is never resized without a plan for a refusal (§ «The same day, a
little later», below).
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
5. ~~Put the grant's renewal date on `/admin/tasks`.~~ It is on «Setări» → «Costuri», with emails, since 2026-12-25 (Part 6).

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
`yarn idle:measure` (Neon-only), and adapting `yarn db:sizes`, comes in a later PR. `yarn db:sizes` is
adapted (`DECISIONS.md` §1141): it reads `DATABASE_URL_<ENV>_AZURE` where `DATABASE_URL_<ENV>` is not set,
and says nothing of a compute to wake.

### Moving the data, per environment

The database is about 0.04 GB (PLATFORM § (a)), so dump and restore take a minute or two. The window is
for checking.

1. **Freeze.** (Corrected 2026-12-22.) Unticking «Înscrieri publice deschise» closes the public form alone: staff, the
   jobs and Mailgun's reports go on writing. Nor does taking the role's rights away stop anything on Neon, whose roles
   may write to all data whatever they are granted. What does is **a lock on every table** (`exclusive` mode), held by one
   session on Neon's direct address: pages are read and the dump is taken, and no write passes. Tried on QA's old
   database that day: 71 tables held, a write refused, a full dump in six seconds. Before it, no email may be half
   sent (`PROCESSING` in the outbox). A write that meets the lock waits on it, so the site must have left this database
   before the lock is let go. Any quiet hour after the jobs' run at :00 serves, and GitHub's backstop is switched off for it.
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
   from the next night a job copies Azure into it with the same dump and restore, direction reversed. **That job is not
   built.** Until it is, what stays on Neon never hears of a deletion, and the privacy notice promises that a backup outlives one by
   14 days at most: so the old data, and the move's dump files, are deleted within 14 days of the move: production's, moved on
   2026-12-24, by 2027-01-07. The Neon role's
   password is changed once the move is checked, before the lock is let go: the old deployments still hold it.

**Rollback:** inside the window, put Neon's URL back and redeploy, because Neon was not written to. After
the window Neon is no way back, since no copy goes to it: what was written meanwhile is on Azure alone, and the way back is Azure's own
restore, any moment of the last 14 days in a new server (`docs/RUNBOOKS.md` § Restoring production's database).

### What the first copy taught (2026-12-17)

QA's data was copied into a new server and compared, with QA still on Neon. Five things the steps above did
not say:

1. **The region is not ours to choose yet.** The capability list (`az postgres flexible-server list-skus`)
   marks Germany West Central and West Europe as restricted for this subscription. France Central (each of
   its three zones), Italy North and Sweden Central are listed as open and still refused B1ms at creation
   («SkuNotAvailable» in France Central). **North Europe accepted it.** So QA's server is in Dublin, farther
   from Vercel's Frankfurt functions than Neon is; how much each page pays for that is measured on QA once
   it runs there.
2. **Production's region: North Europe, with Vercel's functions moved to Dublin beside it** (decided
   2026-12-17, below). Three answers were open: ask Microsoft for Germany West Central, take North Europe
   with the functions in Dublin, or take North Europe and keep Frankfurt's functions. The owner left the
   choice to the session. § Production's region gives the reasons.
3. **A refused creation holds the server's name for minutes.** The next attempt under the same name fails
   with «already exists in location», whatever the region. Each attempt gets its own name.
4. **The database is created with Neon's locale, by SQL.** Neon's is the built-in provider with `C.UTF-8`;
   a database Azure creates by default sorts text by another rule, and names with diacritics would change
   order. So: `create database … template template0 encoding 'UTF8' locale_provider builtin builtin_locale
   'C.UTF-8' locale 'C.UTF-8'`, then on the database `default_text_search_config = 'pg_catalog.simple'` and
   `timezone = 'GMT'`, which are Neon's.
5. **The `public` schema is not the application role's.** On Azure it belongs to `azure_pg_admin`, and the
   restore stops at its first object with «permission denied for schema public». The administrator grants
   the role the schema and makes it the owner before the restore. The administrator also needs
   `grant <application role> to <administrator> with set true` before it can create a database owned by
   that role.

**What matched after the restore:** 71 tables and 1,217 rows, every table's count; 218 indexes, 1,104
constraints, 39 enum types, both sequences' last values, and the migration journal's 227 rows with the same
last one as the repository's newest migration. Every table is owned by the application role. The server
answers PostgreSQL 18.7, Neon's own version, with `max_connections` 50. The dump was taken with `pg_dump`
18.7 from the `postgres:18-alpine` image and deleted after the comparison.

### QA's move (2026-12-17)

Asked whether to move QA at once, the owner left the choice to the session. It took the one that can be undone
by a variable: QA only, that day. Production's steps above are unchanged.

**What was changed.**

- **QA's Vercel project:** `DATABASE_URL` is the Azure server's address (port 5432, `sslmode=require`, the
  application role); `DATABASE_POOL_MAX=3` is new; `NEON_API_KEY` and `NEON_PROJECT_ID` are **kept and
  retargeted to preview only**, which takes them off QA's deployment. This amends step 5's «remove the two
  Neon variables»: Vercel never shows a sensitive value again, and the way back needs both.
- **GitHub's `qa` environment:** the secret `DATABASE_URL`, which `migrate.yml` uses, is the same address.
- **One redeployment** of QA's latest build, 184 seconds.

**The order, with no freeze.** The variables first, since they change nothing until a deployment. Then a fresh
dump, restore and comparison (equal, as in the first copy). Then the redeployment at once. Three and a half
minutes passed between the copy and the new deployment answering; a row written to Neon in them would have
stayed behind, and no job was due. Production gets the freeze of § Moving the data, not this shortcut.

**What was seen afterwards.**

- `/api/health?deep=1`: `ok`, the database `ok`, the schema `ok` with its 227 migrations, both jobs `ok`.
  Neon's percentage is empty and the budget's level reads «unknown», as § The code said it would.
  `yarn smoke` passes.
- **The distance to Dublin does not show on that probe.** Five deep health answers took 1.18 to 1.23 seconds
  on Azure (and one of 3.4 on a cold instance), against 1.33 to 1.53 on Neon minutes earlier. It is a weak
  measure: the answer does more than query, and on Neon it also asked Neon's API. Real pages are timed
  during the week.
- **Fifteen connections from five instances** after that burst: three each, as set. The server takes 35.

**Not done, on purpose.** Neon's QA project is not on the Free plan and gets no nightly copy: it is QA. The
pinger's monitors are unchanged. `/devs` on QA shows no Neon panel while the two variables are off.

**The way back.** Put `DATABASE_URL_QA_NEON` back as QA's `DATABASE_URL` and in the `qa` environment's
secret, retarget the two Neon variables to production, redeploy. Rows written on Azure since the move are
dumped and restored the other way first, or given up: it is QA.

### Production's region (decided 2026-12-17; amended 2026-12-22)

**Amended: beside the site, in Warsaw.** The decision below was for a site that stays on Vercel. It is to answer from
Azure instead, in Warsaw (Part 3), 38 ms from a database in Dublin, and each question of a registration pays that
while it holds the event's lock. So production's server is asked for in **Poland Central**, B1ms at €0.0181 an hour,
about €13 a month, and €4 for its 32 GB. Azure lists it as open there and accepts the template, which it also did for the regions that then
refused (§ What the first copy taught, 1), so only the creation tells. If it refuses, North Europe stands. The
privacy notice's template names both places (§1127), so one approval covers either.

**2026-12-23: Warsaw had no room for it that morning** («RegionalAllocationFailed»), and nothing was made or billed. Azure still
lists the size as open there, and in Austria, Sweden and Italy, which the notice does not name. QA shows what Dublin would
cost: from Warsaw its backoffice, a page of many questions in a row, takes 1.6 to 10 seconds, where production's on
Vercel, beside its database, takes 0.7 to 4 for the same pages and 13 for the slowest. The place is settled with the owner before the move.

**The same day, a little later, it was given there**, and production's server stands in Warsaw. Then two practice servers were refused in the hour
after («RegionalAllocationFailed», «CapacityNotAvailable»), while Dublin made one in five minutes. **So production's server is never stopped and never resized**
without a plan for a refusal: a stopped one is started again only if there is room. A restart keeps its place. And a restore, which makes a new
server, may be refused as well: then the club's own copy of the data goes to a server in Dublin (`infra/README.md`, `param databaseLocation`).

**North Europe for the database, and Vercel's function region `dub1` (Dublin) beside it**, set on the
production project the night of production's move, with its new `DATABASE_URL`. Until then production's
functions stay in `fra1` next to Neon.

- **Every query pays the distance between the functions and the database; a visitor pays it once.**
  Frankfurt's functions against a Dublin database add about 25 milliseconds to each round trip, and a
  registration or a backoffice page makes several in a row. Dublin's functions against a Dublin database
  make that about one; a visitor in Romania waits about 20 milliseconds more for a page that is not
  cached, once. Cached pages and static files come from Vercel's network wherever the functions run.
- **The request to Microsoft was not filed.** Microsoft documents a region-access request for this service
  only through the portal: its API's quota formats list no PostgreSQL (§ Sources), and a guessed ticket
  was not sent. With the functions moved, Frankfurt would buy nothing.
- **Both places are in the EU**, and the privacy notice changes at the move in any case: it names
  Frankfurt for the database and the functions today, and it names no Microsoft. The new version says
  Dublin, Ireland, for both and names Microsoft as the database's host (§ Gates, 2).
- **Vercel's `dub1` is AWS `eu-west-1`**, Dublin (Vercel's region list, § Sources).
- **Undo:** the production project's region back to `fra1`; it takes effect at the next deployment.

**QA rehearses it.** QA's functions ran in `iad1`, Washington, since the project was created: SETUP §26
records that drift and asked for `fra1`. So QA's timings in § QA's move measured Washington against
Dublin, and said nothing about production. Since the afternoon of 2026-12-17, QA's project is set to `dub1`,
beside its database; the setting takes effect at QA's next deployment, and the week's timings count from
there.

**What the week watches.** (Each settled by a check, not by more days: § What was settled on 2026-12-22.) The
first migration to land on `qa`, which is the first real use of the secret.
Connections against the server's 35. The server's CPU credits. An email leaving through the outbox, a
registration from the form to the desk, the backoffice's lists. How long real pages take.

**What was settled on 2026-12-22**, when the owner asked «can't we speed up the process?»: the 26th was caution, five
quiet days on QA had shown what days can show, and the rest is a check of minutes.

- **GitHub's migration job reaches the Azure database.** Run by hand on `qa` with nothing to apply: green. A
  migration that changes something is still to land.
- **Connections:** 26 at most in a day, against 35, with both hosts attached and every page read twice for the
  comparison. **Processor credits** rose to their ceiling and stayed. Four emails left through the outbox on the first day.
- **The copy in Warsaw reaches** Mailgun's European address, Gmail's mail server, Turnstile and the staff sign-in service.
- **The move itself** was practised with production's backup of that day: 71 tables, 6,920 rows, 218 indexes and 1,104
  constraints, two seconds, equal by every row's content and not only by its count. A changed row is found and named.

### Production's move, 24 December 2026

Two days before the earliest date set above, and at midday, on the owner's word: «why not move the DB today?». By then the steps of
§ Moving the data had been practised twice, and the site had answered from Warsaw, beside the new server, since the morning. The
times are Brașov's.

1. **12:13:33, saving stops.** One session on Neon's direct address locked every table, all 71, in `exclusive` mode: pages went on being read, and a
   save waited. With the lock held, a check that no email was half sent (`PROCESSING` in the outbox): none was.
2. **The copy**, in about 40 seconds, by dump and restore, then the comparison: 71 tables, 6,744 rows, 218 indexes and 1,104 constraints, the
   same on both sides.
3. **12:14:23, the one setting:** the live site's `DATABASE_URL`. Azure started the site afresh beside the old one, as at a release, and about a hundred
   seconds later it read and saved on the new database.
4. **Both jobs were run on it before anything was locked behind it.** They saved there at 12:18, the deep health answered `ok`, and every page and the
   staff sign-in were checked as after a release.
5. **12:19:34, the old password was changed, under the lock**, and Neon refused it at both of its addresses; two seconds later the lock was let go. The
   order matters: a save that waits on a lock goes through when the lock goes, so any still waiting would have landed in Neon, where nobody
   looks for it any more (seen on QA's old database on 22 December). None was waiting.
6. **GitHub's address for the migrations** was changed next, and a run of `migrate.yml` on `main` answered «Already up to date».

**What visitors met.** Saving was closed for about two and a half minutes. Of 1,768 pages asked from the lock on, none failed, and one
took 8.6 seconds, while the site changed over. The pages are as quick as before: 49–73 ms for a kept one, 172–351 for one made each time.

**What holds from now on:**

- **That server is never stopped and never resized** (§ Production's region): Warsaw had no room for another, and one that lets go of its place may not
  get it back. A restart keeps the place.
- **What was written since the move is on Azure alone**, so Neon's old address is no way back. The way back is Azure's own restore, any moment of the last
  14 days in a new server (`docs/RUNBOOKS.md` § Restoring production's database).
- **Neon's production project only holds the old data**, locked, until the owner has it deleted, with the move's dump files, by 7 January 2027: the
  privacy notice promises that no copy outlives a deletion by more than 14 days. The account is on its Free plan since that evening.
- **The spare on Vercel still has the old address** and cannot serve until it is given the new one (Part 3 § The seat).
- **The owner's PC keeps production's address as `DATABASE_URL_PRODUCTION_AZURE`, and under no other name** (`.env.local`; QA's is kept as
  `DATABASE_URL_QA_AZURE` and as `DATABASE_URL_QA`, above). `yarn db:sizes --env production` reads it, inside its one read-only transaction (`DECISIONS.md` §1141).
  `DATABASE_URL_PRODUCTION` is the name `yarn db:migrate:env production` reads, so it is never written there: production is migrated by the
  gated run of `migrate.yml` on `main` alone (`AGENTS.md` §7.6).

## Part 3: the site on Azure App Service, beside Vercel (2026-12-17; QA's copy since 2026-12-22)

Until 2026-12-17 this part read «hosting, only if Vercel Hobby does not fit» and prepared nothing. The owner
then decided to keep both: «I wanna keep both vercel and azure stuff, like azure functions, app services».
On 2026-12-22, over Vercel's bill: «when can I move to free?». The answer, that a month with both hosts came
first, got «why so long?????», and the question whether to start, «yas man! wtf are you waiting for???». So
that month is dropped and the aim is a date: **the site answers from Azure, and Vercel is on its free
plan, before the seat renews on 2027-01-28** (§ The seat).

**Where it stands (2026-12-24).** Azure answers every name: QA's since 2026-12-23 at 07:34, the club's `.com` and `www` since
2026-12-24 at 07:41, both sites checked page by page and every name with a certificate Azure renews by itself. Each reads its own database
on Azure too, production's since 12:14 that day (Part 2 § Production's move). Vercel answers none of the names: it is the spare, on its free plan since
the same morning, and has switched both copies off until 23 January 2027 (§ The seat). Neon is on its Free plan since that evening. Left, for
the owner: the old data there deleted by 7 January. The spare holds the new database's address since 2026-12-26.

**The order, made shorter on the evening of 2026-12-22** («can't we speed up the process?»), each step on the owner's word: QA's domain,
checked within the hour; production's copy, still reading Neon; production's domain and `www`; «Cancel Pro» before the
period ends; the database last. The site goes before the database because only the site holds the seat, no data moves
with it, and afterwards the database's move is one setting of one server, with the same setting as the way back.
Meanwhile each question a page asks travels from Warsaw to Frankfurt, about 23 ms by Microsoft's table: fine for the club's
ordinary days, so no race opens its registration in that state. It lasted from 07:41 to 12:14 on 2026-12-24.

### What Azure gives (read 2026-12-17 and 2026-12-22)

- **App Service on Linux, Basic B1:** €0.0164 an hour, about €12 a month, always running, the same price in
  every region read. One plan can run several apps, but **production's copy gets a plan of its own**, €12 a month more
  from the grant: with QA's copy alone the small server's memory stands at 80% and touches 85% at a release (read
  2026-12-22), and the second site and its releases would not fit. Nor can a release of QA's slow the club's site then.
- **Warsaw (Poland Central), because North Europe refuses.** The subscription's limit for a small App Service
  server is 0 in North Europe, Germany West Central, UK South, Switzerland North and Norway East, and a
  request for one in North Europe was refused the same minute («QuotaNotAvailableForResource»). It is 30 in
  Poland Central, West Europe, Sweden Central, Italy North and Austria East. Warsaw is the nearest of them to
  Brașov: 31–36 ms, against Dublin's 51.
- **A busier day costs a day.** Node answers on one processor, so a stronger one helps and a second does not:
  P0v3 is €0.0811 an hour, about €2 for the day registration opens, and the plan goes back to B1 the next day.
- **The Free tier (F1) cannot answer on the club's domain:** a custom domain needs the Shared tier at least
  and its free managed certificate needs Basic (Microsoft's tutorial, § Sources).
- **Node runs without a container:** `NODE|26`. So no Dockerfile and no image registry (Container Registry
  Basic would be €0.1519 a day, about €4.60 a month).
- **Container Apps stays the second option.** The subscription may have it in North Europe, but it is billed by
  use, needs the Dockerfile and a registry, and scaled to zero it makes the first visitor wait.
- **Azure Functions, Consumption:** the first 400,000 GB-seconds and 1,000,000 executions a month are free.

### Which host does what

| | Vercel | Azure App Service |
| --- | --- | --- |
| The club's domain | none of it since the records were turned, QA's on 2026-12-23, the `.com` and `www` on 2026-12-24: it waits as the way back | answers every name |
| A release | Vercel's Git integration, once Vercel builds again (§ The seat) | `.github/workflows/azure-site.yml` sends the same commit, after the release's migration |
| The database, the bucket, email | one set of variables; production's database address is still Neon's there, to be changed before the spare can serve | the same values, and the databases on Azure |
| The jobs' clock | runs no job while it waits: nobody calls it | the pinger and GitHub's backstop call each app's own address (`SETUP.md` §40); the calls moved with each domain (§ Turning a domain, 5) |
| Previews, `/devs`' Vercel readers | as today | none; `/devs` says which host answered |

**Azure Functions: nothing in the application needs one.** The two jobs are HTTP endpoints an outside clock
calls (CLAUDE.md, Jobs). The one candidate is that clock: a timer function calling both endpoints with
`JOB_SECRET`, in place of the external pinger's job monitors, with GitHub's workflow still the backstop.
Whether its schedule can follow Romania's time, by day and by night, is checked before it is built. The
health monitors stay outside Azure: a monitor inside the thing it watches reports nothing when that is down.
The nightly copy into Neon (2026-12-09) needs `pg_dump`, which a function does not carry: it is a scheduled
GitHub Actions job.

### The code (`DECISIONS.md` §1127)

Vercel's build is unchanged: everything below answers only in the copy's own build, or only where Azure names
its site to the process.

| Where | What |
| --- | --- |
| `next.config.ts` | `BUILD_STANDALONE=1` packs Next's own server with only the packages it uses: 118 MB, sent as 43. It also adds what Vercel's front sends by itself, two years of HTTPS, and `noindex` at any address but the club's |
| `src/proxy.ts` | the visitor's address as Azure saw it (below, 3) |
| `src/app/api/locale/route.ts` | the language switch sends a path without a host: a server of our own knows itself as `0.0.0.0` |
| `staff-identity/sign-in-address.ts` | for the same reason, Auth.js is told where the visitor is: at the club's address or at the server's own, never at any other (§1133) |
| `site-visits/reader.ts` | «Vizitatori» and «Statistici» read their figures with the identity the copy carries (Part 7) |
| `.github/workflows/azure-site.yml` | builds on Linux, sends, waits until this commit answers. Off until `AZURE_SITES` names the branch (`SETUP.md` §51) |
| `scripts/azure-start.sh` | how the copy starts: the packed site opened on the server's own disk |
| `scripts/wait-for-migration.mjs --ask <address>` | the workflow waits for the release's migration as Vercel's build does, with no database password: it asks the running copy |
| `scripts/warm.mjs <address>` | the workflow's last step, for production: every page of the sitemap opened once, so nobody waits for it to be made (below, 7) |
| The app's settings | the Vercel project's variables, and `AUTH_TRUST_HOST=true`, without which Auth.js trusts no host outside Vercel; not `AUTH_URL`, which would tie the sign-in to one address (`SETUP.md` §51, 3) |

### What QA's copy taught (2026-12-22)

1. **A release leaves no gap.** The previous release went on answering until the new one was ready, 2 minutes
   and 11 seconds after it was sent; asked every second meanwhile, none of 146 questions failed. A changed
   setting starts the site the same way. **`az webapp restart` does leave a gap, about a minute and a half:** to
   start the site afresh, change a setting or send the release again.
2. **A cookie of its own.** Azure's front put `ARRAffinity` on every answer, against the privacy notice's
   words. It is for several instances and there is one, so it is off: `--client-affinity-enabled false`.
3. **`x-forwarded-for` begins with the visitor's own words.** Azure keeps what the visitor sent and adds the
   address it saw at the end, with the port; Vercel writes the header whole. A signature keeps that address
   and the bot check sends it, so on Azure the proxy hands on the last entry, without the port.
4. **The site is not told when it is stopped.** An email still being sent after a response stays in the outbox
   for the next run, as when Vercel ends a function.
5. **The database belongs beside the site.** From Warsaw one round trip to Dublin takes 38 ms; side by side it
   is about one. A page makes several in a row, and a registration makes them while it holds the event's lock,
   so a busy opening would wait on the distance. Hence Part 2 § Production's region, amended.
6. **One small server is enough for the club's days.** 237 MB of memory; ready 14 seconds after its start; a kept
   page in 37–50 ms and 12–28 pages a second with twenty readers at once (the same build and the same size,
   measured in a container). Next loads every page at the start, so memory is steady rather than growing.
7. **The page cache starts empty at every start**, on purpose: Next forgets at a restart what had expired, and
   a page kept from before would be shown for up to a day. The start script opens the site afresh each time.
   Since §1147 the workflow's last step opens every page of the sitemap once after a release of production
   (`scripts/warm.mjs`): the first reader of each had waited 1.3 seconds at the middle and 4.2 at the most, and
   a kept page takes 0.15 (2026-12-27).

And on the day its domain was turned (2026-12-23):

8. **Nothing stands in front of the server.** Vercel's network kept an answer for as long as its header said, and Azure passes every
   question on. A kept page takes 61–164 ms (Vercel: 61–124), one made each time 245–565 (198–249), and whatever leaned
   on that network is made again for each visitor. Only the event's square picture did: 8 to 11 seconds each time. Since
   §1129 it is drawn once and kept by the site itself, as the link's picture already was.
9. **Pictures are what fills the memory.** Six drawn at once took the server from 300 MB to 780, and it has little over a gigabyte for
   everything. Since §1129 one is drawn at a time (`src/shared/drawn-in-turn.ts`), and `scripts/azure-start.sh` lets the
   allocator keep two pools instead of eight a processor: under 400 MB for the same pictures. Node's own heap limit does not help,
   because a picture is drawn outside it.
10. **Whoever is signed in stays signed in**, since both hosts have the same `AUTH_SECRET`. A form opened before the turn is refused
    after it, because each host seals its forms with its own key: nobody works in the backoffice while a domain is turned.
11. **A name just added to the app needs about five minutes** before Azure's front shows its certificate; until then it shows Azure's own.

And on the day the club's own domain was turned (2026-12-24, both records saved at 07:40):

12. **Nobody met an error.** Within half a minute of saving, the three public resolvers asked, Google's, Cloudflare's and Quad9's,
    all gave Azure. A watch asked the site through them every second for the minute and a half in which it happened: 546
    questions, none failed, none took over two seconds.
13. **The copy is started afresh before a turn**, because each host keeps its own drawn pages and neither hears of the other's
    changes (§ Turning a domain, 3). So it was, from 07:34 to 07:39: 90 of 91 questions were then answered word for word as on
    Vercel, the odd one being a redirect's own text, and after the turn 78 of 78 pages were the same on both.
14. **Azure's free certificates came the same quarter of an hour:** asked at 07:43, served on the `.com` by 07:48 and on `www` by
    07:51, good until 24 June 2027 and renewed by Azure. The uploaded one covered the minutes before.
15. **The deep health answered 503, «degraded», until the jobs had called a fresh host once.** It was `ok` from 07:44, when the four
    jobs had been moved; the ordinary run of 07:45 came to Azure by itself. The same after the morning's release, when the backstop read
    it six minutes in and mailed a false alarm; since §1132 a server that has just started counts the pinger's silence from its start.
16. **The plan's memory is the figure to watch:** 74–76% at rest before that start and 83–86% after it, the site itself taking
    361–421 MB. The processor stood at 89% during the start and at 12–37% after.
17. **A kept page is no slower than before:** 50–72 ms, against 56–101 from Vercel.

And on 28 December 2026:

18. **The live site's console is kept for a day** (§1155). Until then nothing of it was: an error was gone before anybody asked. It is the app's own
    file log, free (`infra/site.bicep`, `console`). One day because the privacy notice says the hosting's log is kept that long at most, and a failed
    query can print what somebody typed; to keep it longer, the notice changes first. To read it (§ Access for the account):
    `az webapp log download -g rg-brasovrunners-production -n app-brasovrunners-production --log-file site-log.zip`; the site's own words are in
    `LogFiles/*_default_docker.log`. The file can hold personal data: read it, then delete it.

### Still to settle on QA

1. ~~**An email leaves from the copy** as it does from Vercel.~~ Done: three left from it on 2026-12-23.
2. **A staff sign-in from the start.** The owner's open session went on working after the turn; signing out and in again
   is still to be tried.
3. **One instance only.** The page cache is on the instance's disk; a second instance needs a shared store.

### Turning a domain, and back

One DNS record moves a domain from Vercel to the copy, and the same record moves it back. Both hosts read the
same database, so no data moves and nothing is frozen (since 2026-12-24 at 12:14 production's spare has to be given the new address
first, § The seat). QA's was turned first, on 2026-12-23, and the club's `.com` and
`www` on 2026-12-24, at a quiet hour, on the owner's word that day.

1. **The certificate goes first, or nobody gets in.** Vercel has told every browser that visited to use HTTPS
   alone for two years, and Azure's free certificate can be issued only once the name already points at it. So
   beforehand: the `asuid` TXT record (the app's own verification id), the name added to the app, a
   certificate validated through DNS uploaded and bound. After the turn the free one replaces it and renews
   itself; the uploaded one does not. Done: one certificate for the three names, from Let's Encrypt, good until
   2027-03-23, and on each name, minutes after its turn, Azure's own free one (`SETUP.md` §51, 7).
2. **The record's lifetime is already 30 seconds** on every record (read 2026-12-22), so there is nothing to lower and no
   day to wait: a turn back is minutes. It is free of errors only while Vercel's own certificates are valid, to
   2027-02-15: Vercel renews them only for a name that points at it.
3. **The copy is started afresh** right before (what QA's copy taught, 1): the two hosts keep their own pages
   and neither hears of the other's changes. For the same reason nobody edits an event during the turn, and
   Vercel is redeployed if the record is turned back.
4. **The record is turned**, and `yarn smoke` asks the domain. **`www` is turned with it** (2026-12-22): the copy's own
   build sends it to the club's address as Vercel does (§1128), because Vercel's free plan may stop answering (§ The seat).
   Its name and certificate go on the app first, like the domain's. Until then its redirect to the
   `.com` is Vercel's (`SETUP.md` §26), and on Azure it would be a second site.
5. **The jobs are turned the same hour.** They do not follow the domain: cron-job.org's pings of that environment
   and GitHub's `PRODUCTION_APP_BASE_URL` or `QA_APP_BASE_URL` name a host's own address (`SETUP.md` §40). They
   get the app's `azurewebsites.net` one, with the same `JOB_SECRET`, and so does the health monitor that asks the
   host behind the name, or an outage on Azure would read as a dead name. Left on Vercel they would still run, but
   each host remembers by itself when the next job is due, so Vercel would not hear of a registration made on
   Azure: its reminder, or the place it frees, could wait until the next night. Turned back, they go back too. Production's
   were moved by 07:43 on 2026-12-24.

### The seat

After the database and email, Vercel's seat is the card's whole bill: $20 a month, renewed on the 28th. The
free plan stops a site that passes 4 processor hours a month, and the two sites used 6.8 in October, 7.5 in
November and 4.1 by 2026-12-22 (`docs/PLATFORM.md` § (c)), so they cannot be on it while they answer the
domains. **Nor for some weeks afterwards:** Vercel's forum says the free plan counts the thirty days before, whatever the
plan was then, and a team over the limit is paused, every address of it, usually for thirty days. So nothing the club
needs may be left there when the seat ends: not the domain, not `www`, not the jobs' addresses. **Since 2026-12-24 none of
them is.**

**The seat ended on 2026-12-24, about 10:43**, when the owner pressed «Cancel Pro»: on the spot, not at the period's end, so the $20 of
29 December are not paid. The thirty days before held 5.36 processor hours against the free 4, and by 11:45 Vercel had switched both
copies off. Every address of theirs answers 402, `DEPLOYMENT_DISABLED`, and every build fails with «Account is blocked.»: a red line on each pull
request, which none needs in order to merge. **They open again on 23 January 2027, at 11:01**, thirty days after
they were closed: Vercel's own date (`softBlock.unpauseAt` of the team, in its API). Its documentation names no earlier way back for free, and
says a paused free team does not come back by itself: then it is «Resume Project» on each project, or its support. Until then the way back to
Vercel costs a month of Pro, $20.

**The free Vercel stays, as a spare** (the owner, 2026-12-23: «I wanna use the free vercel as a back-up, you never know»). Both projects
stay connected to GitHub, so every release is built there too once Vercel builds again. It helps when Azure's web server is down and the
database is not; both hosts read the same database, so it does not help with the database's own trouble. **Production's project holds the
new database's address since 2026-12-26**, QA's since 2026-12-17. While a team is switched off Vercel changes a setting it already has, but refuses a new
one (402, `resource_creation_blocked`) and every build: so `DATABASE_POOL_MAX=3` on production's project, and one build of it, wait for that day.

Its terms allow the free plan for «personal or non-commercial use» (PLATFORM § 3): a waiting copy of a
non-profit club's site sells nothing.

## Part 4: the team stays on Zitadel; the members sign in at Entra External ID

Zitadel Free keeps the team: volunteers, organisers, administrators. Its limits are 100 daily active
users, one administrator and no custom domain (PLATFORM's table). Moving the team would change
`DECISIONS.md` §26, re-invite everybody and save nothing.

The club's **members** have their own door since `DECISIONS.md` §1160: an Entra External ID tenant, so the
backoffice's people and the members are two directories and Zitadel's 100 daily users are the team's
alone. External ID is free up to 50 000 monthly active users; members sign in by a one-time code sent to
their address, no password.

### The members' sign-in

**What exists (2026-12-30).** The external tenant `brasovrunnersmembri` (`brasovrunnersmembri.onmicrosoft.com`,
«Brasov Runners»: Azure refuses diacritics and dashes in a directory's name), made from the subscription into
`rg-brasovrunners-shared` by **`AZURE_ADMIN_USER`**, the club directory's own account, which Microsoft made its Global
Administrator. Data location Europe, country Romania, billed per monthly active user (free under 50 000). Its tenant
id is `AZURE_MEMBERS_TENANT_ID` in `.env.local`. One tenant serves both environments: in it, an application for
production and one for QA, each with its two redirect addresses and a secret that ends on 2028-12-29, and one user flow
for both, with the emailed code. The three values are in both sites' settings since that evening.

**`bvrmembri` (2026-11-30) is not it.** `AZURE_ADMIN_USER_2` made it, a guest who signs in with an emailed code, and
Microsoft made nobody its administrator: both club accounts are refused with `AADSTS50020` («does not exist in
tenant»), and no sign-in repairs that. Nothing uses it and it costs nothing. A new directory is made by
`AZURE_ADMIN_USER`, never by the guest.

**A directory is not ready the minute it is made.** Its sign-in page was complete on some of Microsoft's servers at once
and on the others within the half hour; until then those show an empty page with «Nu reușiți să vă accesați contul?».
Wait before looking for a mistake.

**The CLI, in its own profile** (the tenant is not the subscription's, so it gets a profile of its own):

```bash
export AZURE_CONFIG_DIR="$HOME/.azure-brasovrunners-members"
az config set core.enable_broker_on_windows=false core.login_experience_v2=off   # once
az login --tenant "$AZURE_MEMBERS_TENANT_ID" --allow-no-subscriptions            # as AZURE_ADMIN_USER, never the guest
```

**Per environment, once:**

1. An application registration, single tenant, two **Web** redirect URIs —
   `<APP_BASE_URL>/api/auth/callback/microsoft-entra-id` and the same path on the server's own `azurewebsites.net`
   address, where people sign in while the club's name does not answer (`staff-identity/sign-in-address.ts`) —, a
   client secret, and the optional ID-token claim `email`.
2. The sign-up and sign-in user flow with **Email one-time passcode**, linked to that application.
3. In the site's settings on Azure (Part 3), the three values: `AUTH_MICROSOFT_ENTRA_ID_ID` (the application id),
   `AUTH_MICROSOFT_ENTRA_ID_SECRET`, `AUTH_MICROSOFT_ENTRA_ID_ISSUER`
   (`https://<tenant name>.ciamlogin.com/<tenant id>/v2.0`: the name in the host, the id in the path). Saving them restarts the
   site. The tenant answers at its id's host too and signs as that one everywhere, so the site works out the issuer Auth.js
   compares from the id, and sends people to the host written here (`membersEntraOptions`, §1169). With the id in the host the
   emailed code works, but «Conectați-vă cu Google» ends in Microsoft's «Requests from this IP are not allowed».

**Google as a second way in (§1165), once for the tenant, done on 2026-12-30:** the project `brasovrunners-membri` in the
club's own Google account, free, apart from the one that reads Search Console. In it, a consent screen (External, published:
in «Testing» only the listed testers get in; no logo, which would ask for Google's verification) and an OAuth client of type
Web with [Entra's seven redirect addresses](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-google-federation-customers)
for this tenant; its id and secret are in the tenant (External Identities → All identity providers → Google), and Google is in
the user flow beside the one-time passcode. Google's page says «to continue to microsoftonline.com», the address it answers to.
It was added before the first member: a way in added later does not reach the accounts already made. **Facebook stays off**:
the site finds a member by address alone, and nothing says Facebook's is verified. The flow asks for no address of its own: one
typed by hand would not be proved.

**Asking to become a member (§1165).** With the notice in force naming `{{membershipRequests}}`, an address with no
account may sign in and send a request (`/zona-membri/cerere`); an Administrator answers it on «Echipa». Without it, Entra
admits only addresses the club added, and one whose request already waits: it reads that request and may take it back.

**It switches on only when the club approves the notice.** The privacy notice's template names who holds
the members' accounts as `{{membersSignIn}}`. Until the version in force names it in both languages,
members keep signing in at Zitadel, with the three values set or not; once it does, `/sign-in?to=members`
goes to Entra and Zitadel refuses a member. On production that is the club's press in `/admin/legal`
(«start from the platform's text»), after the values are set.

**Moving somebody between the doors** is the role on «Echipa» and «Retrimite invitația»: a member made a
colleague gets Zitadel's account; a colleague made a member gets the one-time-code steps.

## Part 5: member sign-in to Microsoft Entra External ID (2026-12-09)

Members (role `MEMBER`) sign in at an Entra External ID tenant with a one-time code by email; the team stays
on Zitadel (Part 4). A member is matched by address alone, so nothing migrates. The code is PR #876
(`feat/members-sign-in-entra`). It is off until the Entra values are set **and** the approved privacy notice
names `{{membersSignIn}}`, so a deployment changes nothing by itself. The directory, its two applications and the values
on both sites are done since 2026-12-30, Google as the second way in too (Part 4, § The members' sign-in), and QA's notice
names it. What is left: the club's approval of production's notice. Cost: €0 under 50,000 monthly active users (Retail
Prices API, 2026-12-09). Rollback: unset the values; members sign in at Zitadel as before.

## Part 6: the grant's balance, read and recorded (2026-12-17)

The owner: «we need to keep good track of usage credits». The grant is a credit on the billing profile,
spent before the card on file. Whatever it does not cover, or anything spent after it runs out or expires,
goes to the card with no outage to announce it. So the balance is the number to watch.

### Where the balance is

- **The portal:** Cost Management + Billing → the billing account → Billing → Payment methods → the «Azure
  credits» tab. It shows the balance and, per credit, its source, effective date, **expiration date**,
  original amount, balance and status. A reader of the billing profile can see it.
- **The API**, the same reading for a script:
  ```text
  GET https://management.azure.com/providers/Microsoft.Billing/billingAccounts/<billing account>/billingProfiles/<billing profile>/providers/Microsoft.Consumption/credits/balanceSummary?api-version=2023-05-01
  ```
  It answers `currentBalance`, `estimatedBalance`, `pendingEligibleCharges` and `expiredCredit`. The credit
  is kept in US dollars and billed in euros: the answer gives both and the month's exchange rate. The same
  address with `lots` in place of `credits/balanceSummary` answers each credit's source, original amount and
  **expiration date**. The subscription's `Microsoft.Billing/billingProperty/default` names the billing account
  and profile.
- **Spend by resource group** comes from Cost Management **on the billing profile**
  (`<billing profile>/providers/Microsoft.CostManagement/query`, grouped by `ResourceGroupName`). On
  2026-12-17 the same query on the subscription answered nothing, then «Too many requests» for half an hour,
  and the subscription's usage details had no rows for a month the billing profile had charged.

### What exists, and what was missing on 2026-12-17

Two budgets on the subscription watch a month's spend, not the balance: `bvr-monthly` emails at 50%, 80% and
100% of €150 and at 100% forecast (§ Access), and `50-per-motn` at 50% and 80% of €50. Missing:

- ~~**The account the CLI works as cannot see the balance.**~~ Done 2026-12-17: the owner made the working
  account **owner** of the billing profile, more than the reader the plan asked for. The CLI read the
  balance, the expiry date and the spend by resource group the same evening.
- ~~**Nobody reads the balance unattended.** The CLI's sign-in lasts 24 hours (§ Access), so each reading
  waits for the owner to sign in.~~ The live site does, since 2026-12-25 (§ Who reads it now).
- ~~**The credit's expiry date is recorded nowhere.**~~ **2027-11-04.** The grant is renewed only on that date
  or in the 30 days before it (§ The grant): **from 2027-10-05 to 2027-11-04**.
- ~~**The renewal is not a row on `/admin/tasks`**, although Part 2, step 5 asks for one.~~ It is on «Costuri», with emails.
- **Azure has no alert for a low balance**, so the site sends its own.

**What warns and what keeps, since 2026-12-23.** *The alerts*, `ag-brasovrunners`: an email to the subscription's owners when the
live site or its database stops, fails or fills up (eight figures, `infra/alerts.bicep`), and Microsoft's own notices: an
outage, a security matter, something to be done. *The budget*, `bvr-monthly`: €60 a month since that day, an email when the
month heads above it, passes it, or reaches 90; it warns and stops nothing. *The vault*, `kv-brasovrunners`, in Frankfurt: a
safe copy of the club's keys, which the owner fills with one line and from which they are put back by hand if a site has to be
made again (`infra/README.md`). Nothing reads it, because a reference Azure cannot resolve hands the site its own words in
place of the key.

### Who reads it now: the live site, since 2026-12-25

The owner: «la partea de costuri, vreau să văd în Azure exact cât mai am și vreau alerte ca lumea» (`DECISIONS.md` §1136). The live site
asks the three addresses above, as the identity it already carries for the visits (Part 7), which the owner made a **Billing profile reader** that
morning: no password, and no right to pay, buy or change anything. It asks for the balance, the credit with its last day, and what each day of this
month and the last cost by resource group; never for an invoice, a card, a name or an address, although the role would open them.

- **«Setări» → «Costuri»** begins with the answer, kept for an hour: what is left, this month so far and by its end, how long the credit lasts, and
  between which days it can be renewed.
- **Once a day**, at the first run of the maintenance job after 08:00 club time, it asks again, keeps each part as it was last read, and writes to every
  administrator when something goes to the card; when the renewal is possible, 30, 21, 14, 7, 3 and 1 days before the last day and on it; when less than
  three months are left; when a month heads above €60, the budget's own figure; and when a part has not been read for three days.

Setting it up, and taking it away: `SETUP.md` §52. What each email asks for: `docs/RUNBOOKS.md` § An email about the Azure credit.

### The resource groups (2026-12-17)

Every group in the subscription, what it holds and what it has cost. Since 2026-12-17 each carries the four
tags of § Access (`app`, `env`, `funded-by`, `managed-by`), so a cost query can also group by `app`. A new
group gets a row here the day it is made. What the first two hold, and QA's server in the third, is written as code, `infra/`, and
`yarn infra <environment>` says what differs (`infra/README.md`, `DECISIONS.md` §1130).

| Resource group | Region | What it holds | What it costs | Spent to 2026-12-17 |
| --- | --- | --- | --- | --- |
| `rg-brasovrunners-qa` | Germany West Central (the server: North Europe) | QA's database, `psql-brasovrunners-qa-northeurope`, B1ms, since 2026-12-17; the site's visits, `log-brasovrunners-qa` and `appi-brasovrunners-qa`, and who may read them, `id-brasovrunners-qa-visits`, since 2026-12-22 (Part 7); QA's copy of the site, `app-brasovrunners-qa`, since the same day (Part 3), on the shared plan below | about €16 a month: €12 by the hour plus 32 GB of storage (§ What exists); the visits €0, capped under the free 5 GB | €0 billed yet: a day's usage arrives the next day |
| `rg-brasovrunners-production` | Germany West Central (what it holds: Poland Central) | since 2026-12-23: the live site, `app-brasovrunners-production`, which answers the club's domain since 2026-12-24, on a server of its own, `asp-brasovrunners-production-polandcentral` (Part 3); its database server, `psql-brasovrunners-production-polandcentral`, which holds the live data since 2026-12-24 (Part 2); GitHub's identity for it; the alerts, `ag-brasovrunners`; the site's visits, `log-brasovrunners-production` and `appi-brasovrunners-production`, and who may read them, `id-brasovrunners-production-visits` (Part 7) | about €29 a month: the server €12, the database €17; the alerts and the visits €0 | €0 |
| `rg-brasovrunners-shared` | Germany West Central (the plan: Poland Central) | `brasovrunnersmembri`, the External ID directory for members' sign-in, since 2026-12-30 (Part 5), and `bvrmembri`, the one before it, which nothing uses; `asp-brasovrunners-polandcentral`, the App Service plan QA's copy of the site runs on, since 2026-12-22 (Part 3); `kv-brasovrunners`, a safe copy of the club's keys, since 2026-12-23, which nothing reads | the directories free up to 50,000 monthly users; the plan about €12 a month; the vault €0.03 for ten thousand questions | €0 |
| `rg-foto-ai-us` | East US 2 (the account: Sweden Central) | `bvr-foto-ai`, Azure AI Foundry, two image models (FLUX.1-Kontext-pro, FLUX.2-pro), the race photos' edits, outside the platform | per image only, nothing while idle | **€51.54** (November) |
| `rg-foto-ai` | West Europe | empty | — | €0 |
| `dashboards` | East US | the portal's «costs» dashboard | free | €0 |
| `azure-signup-rg` | East US | the account's free-services record, made by Microsoft at sign-up | free | €0 |

### The plan, smallest step first

1. ~~**The owner's one click, then the first reading.**~~ Done 2026-12-17: the readings are the rows below and
   the groups above.
2. ~~**A read-only identity:** a service principal with a reader role on the billing profile, its secret in `.env.local` and on GitHub.~~
   Done 2026-12-25 without a secret: the identity the live site already carries (§ Who reads it now).
3. ~~**A read-only script**, beside `yarn db:sizes`, and~~
4. ~~**a weekly run of it on GitHub Actions** that fails when the balance, the forecast or the renewal needs a person.~~ Not built: the site looks
   every morning and writes in plain words, where a failed run would only have said that it failed.
5. ~~**The row on `/admin/tasks` → «Costuri»**~~ Done 2026-12-25, as the first card of that page.
6. **Three rules for whoever creates a resource:** it carries the four tags; it has a line in the cost
   table of § The owner's decisions before it exists; a one-off run is a row below the same day.

### The grant's balance, measured

Each reading is dated and kept, the newest on top.

| Date | Balance | What was spent since the row below | Note |
| --- | --- | --- | --- |
| 2026-12-25 | **$1,940.81**, about €1,769.12 | $1.78: December's €1.62 so far, not invoiced yet | both sites and both databases on Azure since the day before; a full day costs €0.79. Read by hand; from the release with §1136 on, the live site reads it itself |
| 2026-12-22 | **$1,942.59**, unchanged | €0: no charge pending, both budgets at €0 | read before Application Insights was created (Part 7); QA's server has run for five days |
| 2026-12-17 | **$1,942.59**, about €1,770.74 at December's rate (0.9115) | €0 billed in December | the credit: «Azure non-profit sponsorship credit», €1,795.41 at the start, from 2026-11-04, **expires 2027-11-04**; its balance at the last closed invoice €1,743.88; QA's server, running since that morning, not billed yet |
| 2026-11-23 | €1,743.88 | €51.54 | one image-model run on Azure AI Foundry, outside the platform; amount due €0.00 |
| 2026-11-22 | €1,795.41 | — | the credit as first seen; no resources |

**What the plan spends:** about €57 a month once everything in § The owner's decisions (2026-12-17) runs, about €680 a year; about
€41 a month in the first year, while Azure gives one small database server for nothing. It gives 750 hours of one each month, which two servers
use up by the middle of it, so a month's second half costs more than its first, about €1.80 a day against €0.80. A balance of €1,771 covers that two and a half
times over, so the grant's risk is its renewal date, 2027-11-04, not its size.

## Part 7: the site's visits, in Application Insights (2026-12-22)

The owner: «cum să fac să văd și de unde vin vizitatorii, ce surse de trafic avem și câți am acum pe site?», then «lasă Vercel … acolo
avem Azure Analytics», «da, bagă! și să văd și pe site ca admin», and «hai mai întâi din QA», with nothing ever to be charged for it. So: the club's own
Application Insights, QA first, read back on «SEO» → «Vizitatori», and **nothing that can cost money**.

### What runs

| Piece | What it does |
| --- | --- |
| `site-visits/ui/VisitCounter.tsx` | on a public page, tells `/api/visits` the page's address and, on a visit's first page, where the reader came from. No cookie, nothing stored, no number for the reader |
| `src/app/api/visits/route.ts` | checks the message and passes it on **without the reader's IP address or browser**, after answering. No database, no cache. For a visit's first page it may send a second message, the towns' below |
| Application Insights, over a Log Analytics workspace | keeps it 90 days, in Ireland (North Europe) |
| `site-visits/reader.ts` | asks one question as «SEO» opens, on either tab, and keeps the answer two minutes; as a read-only identity with no password. For the public page «Statistici» (§1134), the same question at most once an hour, however many open it: the site keeps the answer (`cachedSiteVisits`) |

Microsoft's own browser library is not used: it writes cookies, gives each reader a number, weighs more than the page it would sit on, and
the lists the ad blockers use stop its address. Nothing is counted until the privacy notice in force names `{{siteVisits}}`, and no
total is shown to the public until it names `{{siteStatistics}}` too and an Administrator publishes «Statistici» (`SETUP.md` §50, step 6).

**The towns and the countries** (§1138), the card «Orașe și țări». Azure finds a place, free, from the reader's internet address and only as a message
arrives, so the address has to be sent: once a visit, in a message of its own, an event named `visit-place`, with nothing else in it — no page, no
source, no number, and the time cut to the hour. Azure keeps the town, the county and the country and writes `0.0.0.0` over the address, which it does
only while `DisableIpMasking` is `false` (`infra/visits.bicep`): **never turn that on**, the privacy notice promises it. No page of the site asks for
a town until the notice in force names `{{visitPlaces}}`. Azure notes by itself when each message arrived (`_TimeReceived`), so in its portal, never on the site, a
town could still be matched to a page. Tried on QA on 2026-12-25 with the addresses of public institutions in some twenty towns: every address was
deleted, and the names come without diacritics and the countries in English, which `site-visits/domain/places.ts` puts right. The place is where the
connection is registered: a server's is its data centre's, and a phone's can be another town.

**The two maps on that card** (§1155), Romania by county over the towns and the world by country in the fold «Pe țări», draw the same totals. The site draws
them itself, with no script and no map service: the outlines are two small files, `site-visits/maps/counties.json` and `site-visits/maps/countries.json`,
made once from Natural Earth (public domain: its 1:10m first-level divisions and its 1:50m countries) with fewer corners. București and Ilfov are one
place on the map, the city alone being too small on a phone to hold a number, and Crimea is drawn with Ukraine, where that source follows who holds it
today. Azure adds up the counties, because the list of towns stops at a hundred rows.

**Azure's own «Sessions»** (the resource → Usage → Sessions) counts visits too, since §1133. The message that begins a visit carries a random
number the server draws as it sends it and uses once, kept nowhere but in Azure, with that one message, for the 90 days. The reader's browser is
never told it, and a page opened inside a visit has none. Azure counts «no number» as one more session, so it shows one above «Vizitatori» whenever such a page was opened, and before §1133 it said
«1 sessions» whatever had happened. **«Users» there says 1 for good**: nobody is told apart from anybody. The figures to read are «Vizitatori»'s.

**«The site at a glance»** (since 2026-12-24; the resource → Workbooks) is one page in the portal with the visits, the speed, the errors, the memory
and the database of the live site, made by `infra/overview.bicep` for any environment that counts visits. It keeps nothing of its own: it draws the
page views above and Azure's own figures, and reading both is free. Change its file, `infra/overview.workbook.json`, not the page in the portal.

### What it costs: €0, and why it stays there

Read from the Retail Prices API on 2026-12-22 (EUR, North Europe) and from the monitoring price page (§ Sources):

- **Taking data in:** the first 5 GB a month are free for the whole billing account, then €2.5158 a GB. A page view measured
  **353 bytes**, before a visit's first one carried the number above, so 5 GB is about 14 million page views. The message a town is asked with
  measured **300 bytes**, at most one a visit.
- **The brake in Azure:** the workspace **stops taking data in at 0.023 GB a day**, the least Azure accepts (about 65,000 page views), and the
  Application Insights resource has the same cap of its own. **Production's cap is 0.05 GB** (about 140,000). With both full on every day
  of a month that is 2.26 GB, under half of the free 5.
- **That brake is not exact**, and Microsoft says so: what arrives while it closes is taken in, and billed past the free amount, all the same.
  So half of the free amount is left for it, and the site has **a second brake, before anything is sent**: one running copy of the server passes
  on at most 300 pages a minute (`VIEWS_A_MINUTE` in `/api/visits`), whatever a stranger sends it.
- **Keeping:** 90 days are free for these tables. **Asking questions:** free.
- **On Vercel** a counted page is one more function call: at the rates in `docs/PLATFORM.md`, an estimate of $0.25 for 100,000 pages, out of the
  $20 of usage the seat already includes.
- **Never create here:** alert rules, web tests, the Sentinel or commitment tiers, diagnostic settings that send other resources' logs to this
  workspace. Each is billed.
- **What Azure adds by itself**, within the hour: an action group named «Application Insights Smart Detection», the list of who would be told if an
  alert rule fired. No rule uses it and the price list has no entry for one, so it costs nothing and stays. Should a rule named «Failure
  Anomalies - …» appear beside it, Azure added that too, and the price page does not say what it costs: delete it, in Git Bash `MSYS_NO_PATHCONV=1 az resource delete --ids <its id>`.

### What exists: QA (2026-12-22), and production's the same (2026-12-23)

| Resource | In | Settings |
| --- | --- | --- |
| `log-brasovrunners-qa`, Log Analytics workspace | `rg-brasovrunners-qa`, North Europe | pay as you go, cap 0.023 GB a day, 30 days (90 for the page views and the towns) |
| `appi-brasovrunners-qa`, Application Insights | the same | over that workspace, cap 0.023 GB a day, IP addresses masked |
| `Application Insights Smart Detection`, action group | the same, global | made by Azure, used by nothing |

The first two, and the reader below, are made by `infra/visits.bicep`, for any environment whose file says `param visits = true`; production's cap is 0.05 GB
a day. A second cap, on Application Insights itself, is not something Bicep can write, with `0.05` for production; on the club's own profile and never the PC's default one (§ Access):

```bash
az rest --method put --url "https://management.azure.com<the component's id>/CurrentBillingFeatures?api-version=2015-05-01" \
  --body '{"CurrentBillingFeatures":["Basic"],"DataVolumeCap":{"Cap":0.023,"WarningThreshold":90,"StopSendNotificationWhenHitCap":true,"StopSendNotificationWhenHitThreshold":true}}'
```

### The reader: an identity with no password

A user-assigned managed identity, free, that Azure lets do **one** thing: read this one Application Insights resource (the role `Reader`, on that
resource and nowhere else). Production's reads the club's billing too since 2026-12-25 (Part 6), so it must never trust Vercel's statement: that would
open the invoices to the copy there. QA's trusts the statement Vercel signs for the project's production deployment, so there is no secret to keep,
leak or renew. Made for QA on 2026-12-22 and for production on 2026-12-23, each on the owner's word. The site on Azure (Part 3) carries its
identity itself and asks with it, with no statement from Vercel; production's trusts Azure alone, so on Vercel the live site counts nothing;
on Azure it counts since 2026-12-24 at 07:44. The steps and their values: `SETUP.md` §50.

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
  B2S, storage and backup; Entra External ID; read 2026-12-17: App Service Basic on Linux B1 and B2,
  Functions, Container Apps, Container Registry Basic): https://prices.azure.com/api/retail/prices

Read 2026-12-22 (Part 3):

- App Service, moving an active domain without a gap (the `asuid` record, the certificate first):
  https://learn.microsoft.com/en-us/azure/app-service/manage-custom-dns-migrate-domain
- App Service, certificates (the free one only after the name points at the app):
  https://learn.microsoft.com/en-us/azure/app-service/configure-ssl-certificate
- App Service, managed identities (what the site asks, and with which header):
  https://learn.microsoft.com/en-us/azure/app-service/overview-managed-identity
- App Service, deploying from GitHub Actions (the role `Website Contributor` on one app):
  https://learn.microsoft.com/en-us/azure/app-service/deploy-github-actions
- Next.js, the packed server, and running it oneself: https://nextjs.org/docs/app/api-reference/config/next-config-js/output and
  https://nextjs.org/docs/app/guides/self-hosting

Read 2026-12-22 (Part 7):

- Azure Monitor pricing (the free 5 GB a month per billing account, 90 days kept free for Application Insights, questions free):
  https://azure.microsoft.com/en-us/pricing/details/monitor/
- Azure Monitor, the daily cap (not exact, and what passes it is billed; of the two caps the lower one holds). The least it can be, 0.023 GB, is
  the `az` CLI's own help on `--quota`:
  https://learn.microsoft.com/en-us/azure/azure-monitor/logs/daily-cap
- Failure Anomalies, the alert rule Azure may add beside a new Application Insights resource, and how to delete it:
  https://learn.microsoft.com/en-us/azure/azure-monitor/alerts/proactive-failure-diagnostics
- Microsoft Products and Services Data Protection Addendum (Microsoft Ireland Operations Limited, the Standard Contractual Clauses, the EU-U.S.
  Data Privacy Framework): https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA
- Vercel, OIDC federation with Azure: https://vercel.com/docs/oidc/azure

Read 2026-12-17:

- Consumption REST API, «Credits - Get» (the balance summary of a billing profile):
  https://learn.microsoft.com/en-us/rest/api/consumption/credits/get
- Cost Management, the Azure credit balance of a Microsoft Customer Agreement (the portal's path, who can
  read it):
  https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/mca-check-azure-credits-balance
- Microsoft Entra External ID, email one-time passcode («User sessions expire after 24 hours»):
  https://learn.microsoft.com/en-us/entra/external-id/one-time-passcode
- Vercel, regions (`dub1` is `eu-west-1`, Dublin; `fra1` is `eu-central-1`, Frankfurt):
  https://vercel.com/docs/regions
- Support tickets, quota payloads (the services whose quota requests have an API format; no PostgreSQL):
  https://learn.microsoft.com/en-us/rest/api/support/quota-payload
- App Service, configure a Node.js app on Linux:
  https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs
- App Service, custom domain and managed certificate (the tiers each needs):
  https://learn.microsoft.com/en-us/azure/app-service/tutorial-secure-domain-certificate
- Container Apps, billing (the monthly free grant; scaled to zero):
  https://learn.microsoft.com/en-us/azure/container-apps/billing
- Azure Database for PostgreSQL, resolving capacity errors (a restricted region, «SkuNotAvailable»):
  https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/how-to-resolve-capacity-errors
- Azure Database for PostgreSQL, requesting a quota increase (the support request's fields; «24 to 48 hours»):
  https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/how-to-request-quota-increase
