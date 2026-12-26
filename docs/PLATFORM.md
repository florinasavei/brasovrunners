<!-- Platform inventory. Operational fact, not authority. See the first section. -->

# Platform inventory

**Baseline `BR-V1.45-2026-09-22`** · versioned with the whole set · [changelog](../CHANGELOG.md)

Every account the platform runs on: which plan, what it holds, who can recover it, and **what
its limits stop the club from doing**. One page, so that "why can we not do X yet" has an answer
that is not an afternoon of clicking through five dashboards.

**This is fact, not authority.** A rule lives in `AGENTS.md`; the reasoning behind a provider
choice lives in `DECISIONS.md`; the procedure for changing one lives in `docs/RUNBOOKS.md`. This
page records what is true of the accounts right now. When it disagrees with reality, reality is
right and this page is stale — fix it here.

**Two rules it inherits.** The club's own hostname appears in no file except `SETUP.md` §26, so
this page writes `<domain>` and points there for the real one (`docs:check` enforces it). And no
secret, key, connection string or password is ever written here — this page names *where* a
credential lives, never the credential.

---

## Accounts and plans

Five accounts exist today: **Vercel, Neon, Mailgun, Zitadel and, since 2026-12-17, Microsoft Azure**, plus GitHub. Cloudflare R2 and
the domain registrar have no account yet. A row that says "not created" is a row somebody is
waiting on.

| Service | Plan / SKU | What it holds | Console | State |
| --- | --- | --- | --- | --- |
| **Vercel** | **Hobby, free**, since 2026-12-24, when the owner pressed «Cancel Pro» (§ (c) Vercel after December; `docs/AZURE.md` Part 3 § The seat); Pro, one seat, from 2026-09-30 until then, for the function quota before the race | Account exists. Both applications. One project per environment, function region `fra1` — QA's was `iad1` until read back on 2026-09-16 (`SETUP.md` §26) | vercel.com/dashboard | deployed on both projects since 2026-09-17; **the spare since 2026-12-24**: Azure answers QA's domain since 2026-12-23 and the club's own since 2026-12-24. **Vercel switched both copies off the same day** (402, `DEPLOYMENT_DISABLED`; builds fail with «Account is blocked.»), until 23 January 2027: the thirty days before had used more than the free plan gives. Production's project holds the new database's address since 2026-12-26; one setting and one build wait for that day |
| **Neon** | **Free** since 2026-12-24, by the owner's own press; Launch, usage-based, from 2026-09-22 until then. The pages read the plan from Neon's project row where a site has a key, and neither has one now; `platform_settings.neonPlan` is the fallback (`DECISIONS.md` §326). Capped 2026-09-23: production ≤ 1 CU and 100 CU-hours a month, QA 0.25 CU and 30 (`SETUP.md` §40) | **Nothing that a site reads.** Production's old data, locked since 2026-12-24, to be deleted by 2027-01-07; QA's old project, idle since 2026-12-17. PostgreSQL, Frankfurt | console.neon.tech | **Left by both databases for Azure**, QA's on 2026-12-17, production's on 2026-12-24 (`docs/AZURE.md` Part 2) |
| **Zitadel** | Free | Staff identity. `staff_users` is the allowlist; Zitadel never decides who may in | `brasov-runners-8iqx8c.eu1.zitadel.cloud/ui/console` | One instance, one project, one application per environment. QA live since 2026-09-04; production application created 2026-09-17. Own mail through Mailgun SMTP (`smtp.mailgun.org:587`, US sandbox, working 2026-09-05). Setup, traps and limits: `docs/RUNBOOKS.md` § Staff sign-in |
| **Mailgun** | **Free, $0**, since December 2026: a hundred emails a day for both sites (the owner, 2026-12-22). Foundation, $35 a month, from 2026-10-01 for the race, until then | Transactional email, the delivery webhook, and Zitadel's SMTP | app.mailgun.com | Created 2026-09-05; live on the verified `mail.` subdomain, EU region |
| **GitHub** | Free (public repository) | Code, Actions: `docs-check`, `migrate`, `scheduled-jobs` | github.com | Live, under the maintainer's personal account |
| **Domain registrar** | ROMARG, one `.com`, paid for two years | `<domain>` and its DNS, edited in ROMARG's Zone Editor — a `.com` first, a `.ro` a year later (`DECISIONS.md` §55) | ROMARG client area | **`.com` registered 2026-09-16, DNS live**, paid until 2028-09-16; the invoice amount is still to be recorded below. `.ro` not registered. `.com` registry wholesale $10.26/year, **$10.97 from 2026-11-01** (Verisign, checked 2026-09-16); the registrar charges more and adds VAT |
| **Team mail** | **Google Workspace for Nonprofits, Free plan** — granted 2026-11-03, no charges, 300 licences (a trial from 2026-11-02 until then); Google granted before Microsoft, so the mail stays on Google (the owner, 2026-11-02: whichever grants first) | Team mailboxes on `<domain>`, and a shared `contact@` — never application mail, which stays on a subdomain (`SETUP.md` §26, `DECISIONS.md` §56) | admin.google.com | **MX, SPF and DKIM on Google** (2026-11-02); the `mail.` subdomain is Mailgun's and is never touched. Microsoft, if it grants too, gets only its verification TXT. § Nonprofit offers below |
| **Microsoft Azure** | Azure Plan, paid from the Microsoft Nonprofits grant's credit before the card on file | **QA's database since 2026-12-17**: Azure Database for PostgreSQL flexible server, Burstable B1ms, PostgreSQL 18, North Europe (the nearer regions refuse the subscription). **QA's visits since 2026-12-22**: Application Insights, free and capped (`docs/AZURE.md` Part 7). **Both sites**: App Service, Linux Basic B1, Warsaw, about €12 a month each (Part 3); QA's domain is answered there since 2026-12-23, the club's own since 2026-12-24. **Production's database since 2026-12-24**, the same size and version, Warsaw, about €17 a month; both keep 14 days of point-in-time restore. Production's server is never stopped or resized: Warsaw may have no room for another. All written as code (`infra/README.md`) | the portal, through the club's own tenant (`docs/AZURE.md` § Access) | Both sites answer from it and read their databases there (`docs/AZURE.md` Parts 2 and 3). The grant's balance and the days it can be renewed: «Setări» → «Costuri» of the live site, with emails, since 2026-12-25 (`docs/AZURE.md` Part 6) |
| **Cloudflare R2** | *no account* | Media, when a non-developer needs to upload — the photo gallery the owner asked for on 2026-09-17 | — | **Not signed up.** Next: `SETUP.md` §32 is the ten-minute procedure. Free for the club's size (below), with one catch: Cloudflare asks for a **payment method on file to enable R2**, even on the free plan; nothing is charged inside the allowance |

Hostnames: `SETUP.md` §26, which is the only file allowed to name one.
Secrets: the settings of each site's app on Azure, and the same on its Vercel project, the spare (but for
production's `DATABASE_URL`, which is still the old one there); a safe copy in the club's key vault (`docs/AZURE.md` Part 6); the two GitHub Environments used by `migrate.yml`;
repository secrets for `scheduled-jobs.yml`. `SETUP.md` §26 lists which environment contributes what.

---

## Subscriptions, limits and cost — Neon re-checked 2026-09-22, both consoles read 2026-10-01

**How these were established, because it matters for how far to trust them.** Each vendor was
researched against its own pricing and documentation pages, then a second, independent pass tried
to *refute* every figure. That pass earned its place: it caught a fabricated quotation and several
tier-attribution errors in the first pass. What survived is below. Vendor pricing changes without
notice — **re-check before spending, and update the date in this heading when you do.**

### What each service gives away, and what the first upgrade costs

| Service | Plan in use | What it includes or costs | Next paid tier or trigger |
| --- | --- | --- | --- |
| **Mailgun** | **Free, $0** (the owner, 2026-12-22). Foundation from 2026-10-01 for the race ($35 a month, 50k emails). The platform is told the tier on «Setări» → «Emailuri» (§100): Free on both sites since 2026-12-23, and the outbox defers what passes Free's hundred a day | On Free: **100 emails/day.** Sandbox: 5 authorized recipients. 1 day log retention, 2 API keys, 1 inbound route. No monthly figure is published | **Basic $15/mo** — 10,000 emails/mo, **and no daily limit**. Then Foundation $35/mo (50k), Scale $90/mo (100k) |
| **Vercel** | **Hobby, $0, since 2026-12-24**, for the spare: both sites answer from Azure (§ (c) Vercel after December). Pro from 2026-09-30 until then, one seat, $20 a month with $20 of usage credit | On Hobby: 100 GB bandwidth, 1M function invocations, 1M edge requests, 100 deployments/day, 1 concurrent build, 300s max function duration | **Pro $20/month per developer seat.** Viewer seats free and unlimited. $20 usage credit included; overage uncapped by default |
| **Neon** | **Free, $0, since 2026-12-24**, because no site reads it any more. Launch, usage-based, from 2026-09-22 until then | On Launch: no monthly minimum; $0.106/CU-hour, $0.35/GB-month storage, $0.20/GB-month of changes retained for Instant Restore; 100 projects, 10 included branches/project, 500 GB public transfer, autoscale to 16 CU, scale-to-zero after 5 idle minutes | **Scale** when the club needs the 99.95% SLA or its additional security/compliance controls; not required by today's load |
| **Zitadel** | Free, $0 | **100 daily active users**, 5,000 management API requests, 1 instance, **1 administrator**, **0 custom domains**, 1 day audit trail | Paid tier — required for a custom domain and for more than one administrator |
| **GitHub Actions** | Free | **Unlimited on public repositories** — standard runners consume no minutes. Private: 2,000 min/month | Metered only for private repos or larger runners. Team $4/user/month |
| **`.com` domain** *(registered 2026-09-16)* | **none — this is the one line with no free plan** | — | **$10.97 per year** at the registry from 2026-11-01 ($10.26 until then) — Verisign's wholesale price, checked 2026-09-16; the club buys through a registrar, which adds its margin and Romania's 21% VAT and invoices in its own currency. The `.ro` that follows a year later is 12 EUR + VAT at ROTLD (checked 2026-09-07 on rotld.ro/prices), invoiced in lei |
| **Cloudflare R2** *(no account yet)* | Included allowance | 10 GB-month storage, 1M Class A ops, 10M Class B ops, **egress always $0** — which is why R2 and not S3: a gallery viewed a thousand times costs nothing extra. A club gallery of ~2,000 photos at ~500 KB after the thumbnails the site makes is ~1 GB, inside the allowance indefinitely. **A payment method must be on file to enable R2**; nothing is charged inside the allowance (checked 2026-09-17) | Usage-based: $0.015/GB-month storage, $4.50/M Class A (writes), $0.36/M Class B (reads) |

Running cost today (2026-12-24): the `.com` registration, paid until 2028-09-16, and **what Neon was used in December** ($7.42
for 69.9 CU-hours, by the 23rd), its last bill: no site reads it since the 24th, and it is Free, $0, since that evening.
Vercel is Free, $0, since the 24th, Mailgun is Free, $0, since December 2026, and Azure is paid by the grant. Neon's console showed 1.8
CU-hours and $0.19 in the Sep 22–Oct 1 partial period — and **$1.09 for 10.6 CU-hours after the
first 37 hours** (production 6.3, QA 4.3), measured 2026-09-23 on a day two people tested all day.
Both computes averaged 0.26 CU while awake: the money is time awake, and Launch's 5-minute
idle timeout cannot be lowered, so the lever is fewer wakes, not a smaller compute. Since that
night both projects carry a monthly limit (production 100 CU-hours ≈ $10.60, QA 30 ≈ $3.20) under
the organisation's $15 spending notification — `SETUP.md` §40. If 1.8 CU-hours is representative of one
day, 30 days is 54 CU-hours or about **$5.72 compute**, before storage and restore history. A
0.25 CU compute kept warm for all 720 hours of a 30-day month is **$19.08 per project**; two
always-warm projects would be $38.16. These are projections, not a fixed subscription or invoice.
The next separate cost is the domain's renewal in September 2028.

**Read from both consoles on 2026-10-01, the first day of Neon's October period (Oct 1 – Nov 1).**
Neon, organisation-wide: plan Launch, **1.28 compute hours and $0.14** charged so far — $0.14 of
the $15 spending notification, which Neon checks every 15 minutes. The page confirms the rates in
the table ($0.14 for 1.28 hours is the $0.106/CU-hour rounded; storage $0.35/GB-month; instant
restore $0.20/GB-month) and the plan's shape: free limits removed, autoscale to 16 CU, scale to
zero after 5 minutes, 100 projects, 10 branches and 500 GB of public transfer per project. Vercel,
the same morning, 28 days left in its cycle: **$0.29 of a $20 included credit and $0 on-demand
charges**, by line — build CPU minutes $0.21, Fluid Active CPU $0.02, observability events $0.02,
function storage $0.01, ISR writes $0.01, Fluid provisioned memory $0.01; function invocations,
fast origin transfer, CDN requests and deployment storage $0.00. Deployments are the spend;
serving the site is cents. The $20 credit is **Pro's**: the team moved to Pro on 2026-09-30 for the
function quota before the race, one seat at $20 a month, and went back to Hobby on 2026-12-24, once the site answered from Azure
(§ (c) Vercel after December; October used 6.78 Active CPU-hours against Hobby's 4, and going over on Hobby pauses the site for about 30 days) — the credit absorbs the usage, the seat is the bill.

**The review of December 2026 is settled by the move.** Both databases are on Azure since 2026-12-24
(`docs/AZURE.md` Part 2), so nothing of the club's has to fit Neon's Free plan any more, and the account is
on it since that evening.

**Which plan the pages read against is Neon's own answer, and the setting is the fallback**
(`DECISIONS.md` §326, correcting the premise below). The project row the pages already read names
the owning account's plan (`owner.subscription_type`); that wins. `platform_settings.neonPlan`
— `FREE` or `LAUNCH`, with a note and who/when, audited like the Mailgun plan (§100) — is set by
an Administrator on `/admin/tasks` → Costuri and is used only when the key is not set or Neon did
not answer. It was written believing that Neon's API tells the application the consumption and
never the plan; that was wrong, and on 2026-09-23 it left the pages printing Free a day after the
account moved to Launch. Absent, it reads as **Free**: a
fresh deployment has no reason to assume money, and the plan with the ceilings is the safe one to
be wrong about. On Free, `/devs` and the Neon row show the 100 CU-hours and the 0.5 GB as
ceilings, red past 80%, and "stops until next month"; on Launch they show no ceiling, the hours
as an **estimated** charge at the rates above, the storage at its GB-month rate, and the billing
period's end — estimated, because the API gives consumption and Neon's invoice adds the restore
history and rounds its own way. The December decision is therefore one select on that panel and
no deployment. Every rate and ceiling lives in `modules/diagnostics/domain/neon-plan.ts` with the
date it was checked (`NEON_PLANS_CHECKED_ON`), and nowhere else in code.

**This table, the limits below it and the bump order now render on `/admin/tasks`** for an
Administrator, as **one row per service** rather than three overlapping lists, with the email
headroom computed from what this deployment has actually sent today (BR-REQ-090-05). This
document stays the source: a figure changes here first, and
`modules/diagnostics/platform-plans.ts` quotes it. A club treasurer should never have to open a
repository to find out what the club may spend.

Three things about how that page treats these figures, decided in that file and recorded here so
they are not re-argued. Each row carries **its own** check date, because the domain price was
established two days after the rest and one shared date would have claimed a re-check that never
happened. The page **ages** the oldest of those dates rather than only printing it — fresh under
90 days, ageing to 270, too old to quote after that — so a year-old quotation stops being
asserted at full confidence. And amounts stay in **each vendor's own currency**, with no exchange
rate: none of them invoices in lei except the domain registry, which converts at the National
Bank's rate on the invoice date, so a leu figure printed here would be arithmetic no invoice ever
confirms. The page also separates a **fact** from a **question somebody owes an answer to** —
which registrar and what it actually cost, whether an event will ever charge, whether to buy a
month of Mailgun before a race — and lists, per service, the alternative that was researched and
not taken, so the club can see it is not locked in.

### The four that will actually bite this club

(Written while the sites ran on Vercel. Since 2026-12-24 what is said here about Vercel's Hobby concerns the spare alone.)

**1. Mailgun's 100 emails/day is the binding constraint on registration day.** This application
sends **six emails per completed registration** — verify the address, sign the declaration,
confirmed, the signed declaration as a PDF (`DECISIONS.md` §95), the reminder two days
before (§81), and the notice to the club that somebody confirmed (§245) — and a waitlisted
entrant costs two more. Every address the club names under "copie ascunsă la emailurile către
participanți" on `/admin/emails` adds one more per copied participant message — four per registration,
since the address-confirmation link is never copied — and `/admin/emails` and `/admin/tasks` count it. So the free plan supports roughly
**16 registrations per day**, and a race that
opens entries to a hundred people exceeds it before lunch. Basic at $15/mo removes the daily limit and includes 10,000/month. **Budget one month of
Basic per race, not a permanent subscription.**

**2. Vercel Hobby cannot run the scheduler, and fails loudly.** Hobby cron is limited to *once
per day*, and a more frequent expression **fails at deploy time**, not at runtime. This is the
documented reason `.github/workflows/scheduled-jobs.yml` exists. GitHub's own cron minimum is 5
minutes, so five minutes is the floor either way.

**3. Vercel Hobby cannot connect to a Git organization's repository.** "You can either switch to
an existing Team or create a new one." BR-BUS-101 requires the repository to move to a
club-owned organization — **doing that forces a paid Vercel plan**, or a move to the recorded
fallback. That is a dependency nobody had noticed between two things the club wants.

**4. Zitadel Free includes zero custom domains and one administrator.** Staff sign-in on the
club's own domain, and a second person able to administer identity, both need a paid tier. At
three to five staff the DAU cap (100) is irrelevant; these two are not.

**The price, re-checked on 2026-09-17 because the owner was about to act on it:** a custom domain
is Zitadel's **PRO tier, US$100/month**, and the Free tier includes none. That is roughly a
hundred times the club's entire running cost, for a hostname a volunteer reads for two seconds
while signing in. What it buys is cosmetic; what it costs is the largest line the club would
have. The alternatives, in the order they are worth considering: keep the provider's own
hostname (free, and nothing about access changes, because `staff_users` is what decides who may
sign in); or drop Zitadel for Auth.js against Google or Microsoft directly, which is free and
becomes natural if the nonprofit grant lands and the staff already have club accounts
(`DECISIONS.md` §56 tracks that application).

### Three more worth knowing

- **Exceeding a Hobby cap pauses the feature for 30 days and you cannot buy your way out.** Not a
  bill — an outage with a fixed sentence. Upgrade *before* the window, never during it.
- **Hobby's Active CPU (4 hours a month) is the cap the public site itself can reach.** On
  2026-09-28 the club was at 3 h 02 m, with 160 K function invocations for 153 K edge requests in
  30 days: every public page rendered per request (~68 ms of CPU each), for visitors and crawlers
  alike. Since §549 the public pages are static (ISR): Vercel's CDN answers a stranger's visit,
  and a function runs only on the first visit after a write that changed the page, after its
  clock turns (a door opening or closing, midnight, the forecast's hour), or after a day. What
  still runs per request, on purpose: the proxy (Vercel runs it before the cache — a few ms of
  locale resolution per page view), a filtered listing, a chosen month, `?lista=`, a signed-in
  event page, the contact and registration forms, the token pages, the sitemap (shared-cached an
  hour), the share picture (an hour), `/api/*` and the backoffice. Watch **Usage → Fluid Active
  CPU** on the Vercel dashboard the week after a release; `x-nextjs-cache: HIT` on a second
  `curl -sI` of a public page is the local proof (`docs/DEVELOPMENT.md` § Things that will catch
  you out).
- **Vercel Pro is per seat.** Three organizers who deploy is $60/month. Viewer seats are free and
  can see dashboards and deployments, so only people who actually deploy need a paid seat.

### The commercial clause, precisely — re-verified 2026-09-07

Read against the page itself rather than paraphrased, because the club is a **non-profit (ONG)**
and the obvious assumption — that this exempts it — is wrong.

Commercial usage is any deployment "used for the purpose of financial gain of **anyone** involved
in **any part of the production** of the project, including a paid employee or consultant writing
the code". The listed examples are: requesting or processing payment from visitors; **advertising
the sale of a product or service**; receiving payment to create, update or host the site;
affiliate linking as the site's primary purpose; and advertisements.

**The word "non-profit" does not appear anywhere in the guidelines.** Legal form is not the test.
Two things are:

- **Donations are explicitly carved out.** The page carries the note, verbatim: "Asking for
  Donations **does not** fall under commercial usage." A contribution the club presents as a
  donation is therefore fine on Hobby.
- **"Advertising the sale of a service" is not.** This is the sharp edge, and it is wider than
  "does the site take money" — which this one never does, having no payment integration at all.
  An event page stating a **mandatory entry fee** announces the sale of a service, whoever
  collects the money and by whatever means. A suggested donation does not.

A third trigger is independent of both and easy to overlook: **the day anybody is paid to build,
update or host this site, that alone is commercial usage** — the clause names a paid consultant
writing the code. For a club whose site is built by a professional developer, this is the more
likely trigger of the two.

Where a specific case is unclear, the guidelines ask you to contact Vercel support rather than
guess. If Hobby does stop applying, the choice is Pro or the fallback already recorded in
`DECISIONS.md` — Render Free in Frankfurt, which runs the literal `yarn start` contract and needs
no code change.

**Product consequence, not yet built:** `events.cost_type` is `FREE|PAID`, which cannot express
the distinction the clause turns on. If the club intends to ask for contributions and stay on
Hobby, the enum needs a third value — a donation is not a price. Recorded in `DECISIONS.md` §50.

## Limits that constrain the club, worst first

The point of this page. Each one is a thing the club cannot currently do, why, and what it would
cost to lift.

### 1. Production refuses every registration until the club's legal text is approved

Not a provider limit — the platform's own rule (BR-REQ-053-01), and the longest-lead item on the
whole list. Production is seeded with no legal documents at all and registration is refused while
no approved privacy notice exists. Sample text exists everywhere *except* production, deliberately
(`DECISIONS.md` §29).

**Lift:** the club, or its adviser, writes and approves the privacy notice, the terms and the
event declaration. Loaded by migration, per `docs/RUNBOOKS.md` § Legal document version. Nothing
technical is blocking; start it early, because it compresses less than anything else here.

### 2. A Mailgun sandbox reaches five people, and they must each accept first

Until a sending domain is verified, Mailgun sends only to **authorized recipients**, capped at
five, each of whom confirms by clicking a link. That caps a closed-group test at five testers.

Two sharp edges:

- **Capture mode is not a workaround on a deployed environment.** The capture adapter holds
  messages in memory and Vercel is serverless, so the process holding the confirmation link is
  gone before anyone could read it. A colleague who is not allowlisted registers and then simply
  never hears anything. Allowlist mode with a real provider is the only way somebody outside the
  code can complete a registration.
- **The two allowlists do not agree, on purpose.** This application compares *canonical*
  identities (`AGENTS.md` §10.4), so `ana.pop+qa@gmail.com` passes `EMAIL_ALLOWLIST`. Mailgun's
  authorized-recipient list is literal and will refuse that address unless it was authorized in
  exactly that spelling. Authorize what the tester will actually type.

**The sandbox is in Mailgun's US region, and a region is chosen per domain at creation.**
Proven rather than assumed on 2026-09-05: an SMTP AUTH probe with the sandbox's own credentials
answered `235` on `smtp.mailgun.org` and `535` on `smtp.eu.mailgun.org`. The console's EU badge
switches which region you are *looking at*; it does not move a domain. Two things follow. The
API base is `https://api.mailgun.net/v3` — the EU host rejects these credentials, and the adapter
maps that `401` to a **permanent** failure, so a misconfigured region silently kills every message
rather than retrying it. And message bodies, event logs and suppressions for anything sent
through this sandbox rest in the US, while the database rests in Frankfurt — acceptable for
colleagues testing QA, an owner decision to record before a real participant's address goes
through it. **The club's own sending domain should be created in the EU region**, which costs
nothing at creation and cannot be changed afterwards.

**Lift, without waiting for the club's domain:** verify **any** domain already owned — a
subdomain of a personal one is enough — as a Mailgun sending domain, and the cap disappears.
`MAILGUN_DOMAIN` is configuration; swapping it later for `<domain>` is one environment variable
and no code change. A `*.vercel.app` host cannot be verified, because its DNS is not the club's.

### 3. Vercel Hobby is non-commercial, and the club may not stay non-commercial

Vercel's terms allow Hobby for "personal or non-commercial use" (§ 4, read 2026-12-22; the fair-use page no longer
carries the section quoted below under «The commercial clause, precisely», which said that asking for donations is not
commercial and that advertising a sale is). A club site taking no money is a grey area. **The day the club charges
an entry fee, this stops being grey.** Since 2026-12-24 the site answers from Azure (`docs/AZURE.md` Part 3), and what is left on
Vercel is a copy nobody visits.

**Lift:** Vercel Pro, or the fallback already chosen and recorded — Render Free in Frankfurt,
which runs the literal `yarn start` contract and needs no code change, because BR-REQ-101-01
keeps the application portable and CI exercises that path.

### 4. The only scheduler fires about every two hours, not every five minutes

Serverless functions have no persistent process, so there is no in-process interval, and Hobby
cron fires once a day with hour-level jitter — useless for a 30-minute declaration hold. The only
thing that drains the outbox and expires holds is `.github/workflows/scheduled-jobs.yml`, asking
for `cron: */5` (`AGENTS.md` §16.2).

**Measured, not assumed (2026-09-05).** In the fifteen hours to 09:35Z the workflow fired **six**
times on its schedule — 18:32, 21:01, 23:00, 00:52, 05:18, 09:10 UTC — gaps of 1h52 to 3h52
against a five-minute cron. GitHub delays scheduled workflows under load, and what this
repository actually gets is roughly two hours. Two consequences, worst first:

- **A confirmation email can sit in the outbox for hours.** The participant registers and hears
  nothing until the next fire. Nothing is corrupted — hold expiry is evaluated inside every
  capacity transaction (`AGENTS.md` §10.6), so a late run delays a message rather than
  overbooking an event — but a closed-group test is unrunnable at this cadence, and so is a real
  one.
- **`/api/health` reports `degraded` nearly always**, because the 15-minute staleness threshold in
  `src/modules/jobs/health.ts` is three times tighter than the cadence actually delivered. The
  signal the missing alert below would watch is currently stuck on.

**Lift:** either an external HTTP cron service calling the same two endpoints — `SETUP.md` §26's
own third option, one free account, no code change — or draining the outbox on the request that
enqueued it (Next 16 `after()`), which is application code and a decision against §16.2. Not yet
decided; the owner picks.

**Three things confirmed on the way, so they are not rediscovered.** Scheduled workflows run only
from the **default branch**, which here is `qa` — that is why the schedule fires at all. Every
scheduled run before `QA_APP_BASE_URL` and `QA_JOB_SECRET` existed (created 2026-09-05T02:34Z) was a
**green skip**, which is exactly the failure `DECISIONS.md` §31 records, and the two runs straight
after it returned **401** until the Vercel project's own `JOB_SECRET` matched, at about 05:47Z — a
green tick is not evidence that a job ran. And GitHub documents that scheduled workflows are
disabled on repositories after a period of inactivity: still unconfirmed, still the case a club site
quiet for a season would trip. **Since `DECISIONS.md` §98 there is an alert on `degraded`:**
`/api/health` answers 503 for every status but `ok`, and a cron-job.org monitor on it with "notify
on failure" emails the club — from cron-job.org's own mail, which is the point, because the
commonest reason is that the club cannot send any. **Since `DECISIONS.md` §659 (2026-10-03), once
`CLAUDE.md` «Still owed» item 19 is done, the monitors come in pairs:** one on the public name and
one on the host's own address (`vercel.app`, or `azurewebsites.net` once on Azure), per environment — the public one red and the other
green is the name, both red is the site, unless both bodies carry a build and `domain.status` says
`urgent` or `expired`: from 30 days before the expiry that pair is the renewal — and the job pings
and this workflow's `*_APP_BASE_URL` secrets call that same address, so the jobs run while a
registrar holds the name (`SETUP.md` §40, `docs/RUNBOOKS.md` § The domain stops answering).

### 5. Neon Launch scales to zero and bills what stays awake

**No longer a limit of the club's: neither site reads Neon since 2026-12-24.** Azure's servers never sleep and are paid by the
hour, the same for a quiet day as for a busy one, so there is no cold start, no ceiling of hours and no suspension
(`docs/AZURE.md` Part 2). What follows is why the jobs, the monitors and the cache are as quiet as they are.

The first request after an idle period pays a cold start, which colleagues testing QA will feel
as a slow first page. Launch keeps the five-minute scale-to-zero option but removes Free's hard
100-CU-hour monthly suspension. The arithmetic still matters because every awake interval is now
billed: a job monitor every five minutes prevents sleep, 0.25 CU × 24 h = 6 CU-hours a day,
180 a month, or **$19.08 per project** at $0.106/CU-hour — QA had spent 74 CU-hours by the 18th
before the upgrade. So the monitors remain every fifteen minutes in production and hourly in QA,
the outbox drains itself after the request that filled it (`DECISIONS.md` §68), and `/devs`
reads the period when `NEON_API_KEY` is set (`SETUP.md` §33). What it reads the period *against*
follows the `neonPlan` setting above: Free's 100-hour denominator and 80% warning when the
setting says Free, an estimated charge at Launch's rates and no ceiling when it says Launch.
`/api/health` and the monitors never looked at Neon's hours, so nothing there warns at 80% on
either plan.

**A limit exists again since 2026-09-23** (`SETUP.md` §40): Launch has no ceiling of its own, but
each project now carries a monthly `compute_time_seconds` quota — production 100 CU-hours, QA 30 —
and Neon suspends a project that reaches it until the next period, exactly as Free did at 100. The
compute's size is capped too (production 1 CU, QA 0.25), which bounds a spike and changes nothing
on a normal day. What decides the bill is how often something wakes the database: the monitors at
:00/:15/:30/:45 and every anonymous page view were most of the first 37 hours.

The cold start is also the reason the pool sets no connection timeout: see the next section.

### Connections are not the ceiling, and a long query is — checked 2026-09-05

**On Azure since December 2026 there is no pooler in front, so every connection is a real one:** a B1ms server takes 35 (50, less 15
that Azure keeps). The live site is one process and opens ten at most (`DATABASE_POOL_MAX`, 10 when unset); an instance of the
spare on Vercel, three. An email comes when more than 28 are open for a quarter of an hour (`infra/alerts.bicep`). What
follows was counted on Neon, behind Vercel's many instances.

`db/client.ts` opens the pool with `max: 10`. The question that has to be answered before a
registration window opens is whether that number can exhaust the database under load, and the
answer is no — but not for the reason it looks like.

**`max: 10` is per warm function instance, not per deployment.** Vercel's own guidance is
explicit: "Define your pool globally, so multiple requests within the same instance can reuse
it", and the concurrency limit is per instance — under load Vercel adds instances, each with
its own pool. So the deployment's total is `10 × warm instances`, a number nobody sets.

**What sits on the other end.** `DATABASE_URL` points at Neon's *pooled* host (the one
containing `-pooler`), so every one of those connections lands on PgBouncer, not on PostgreSQL.

| Layer | Limit at the measured 0.25 and 2 CU compute sizes |
| --- | --- |
| PgBouncer client connections | **10,000** |
| Concurrent server transactions (`default_pool_size`, 90% of `max_connections`) | **93** at 0.25 CU |
| Direct connections, if the non-pooled host were ever used | 104 at 0.25 CU (97 usable), 839 at 2 CU |

**The arithmetic.** Saturating PgBouncer's client side needs 1,000 simultaneously warm
instances. Saturating the 93 concurrent transactions behind it needs 93 requests *executing a
statement at the same instant* — not 93 visitors, because a request that is rendering, waiting
on the network or idle between statements holds a client slot and no server slot. A club race
opening entries to a few hundred people over an hour does not approach either. **`max: 10`
stays.** Vercel names `max: 1` as the wrong correction: it does not lower the total and removes
concurrency inside the instance.

**So the risk is duration, not count** — one statement holding one connection. A Vercel function
may run 300 seconds, and one unbounded query would occupy a connection, and the invocation
budget, for all of it while everything behind it queues. `db/client.ts` now sets
`statement_timeout` to **10 seconds** and `idle_in_transaction_session_timeout` to **30**. The
first is enforced by PostgreSQL, so it holds even when the Node process is frozen or the request
was abandoned; the second covers what the first cannot see — a serverless instance killed
between two statements of an open transaction, leaving a capacity lock (§10.6) held by nobody.

**No connection timeout, deliberately.** Neon Launch scales to zero and the first request after an
idle period waits for the compute to wake. That wait is connection time, not statement time, so
`statement_timeout` does not touch it — and bounding it would make the guard itself the outage,
failing a visitor's first page load to enforce a deadline.

### 6. The repository is owned by a person, not the club

BR-BUS-101 requires the club to own the domain, hosting, repository, database, staff
authentication, email and media accounts, and that no single person be the only one able to
recover the platform. Today the repository is under the maintainer's personal GitHub account and
the transfer to a club-owned organization is still outstanding.

**Lift:** create the club organization, transfer the repository, and give a second person
recovery-capable access to every account in the table above.

---

## Registration day: surge on purpose, then come back down

The club's load is not a curve, it is a spike. A race opens and a few hundred people arrive in an
hour; the rest of the month is a handful of visitors a day. Paying for the spike all year is the
expensive mistake, and being throttled during the spike is the embarrassing one.

**Rate limiting is the first line, and it is free.** It is what stops one script, one retry loop
or one accidental double-submit from turning into the traffic that makes an upgrade necessary.
The current policy is on `/devs`, read from the code rather than restated. Raising a plan to
absorb load that a limit should have refused is paying for abuse.

### Before a registration window opens

- [ ] Read `/devs`. Everything blocked or limited there will be worse under load, not better.
- [ ] **Read the email-volume figure on `/devs`** and compare it with the number of people you
      expect. It does the arithmetic below for you — registrations today × 3 against the daily
      allowance, with what is left of today — so this check is now a glance rather than a
      dashboard visit. It turns red when the allowance is spent and amber when the projection
      exceeds what is left.
- [ ] Confirm the scheduled jobs actually ran in the last ten minutes. Under a spike the outbox
      is what delivers confirmations, and it runs about every two hours here (limit 4) — that is
      the single worst thing about a busy registration day, and it is not fixed by any upgrade in
      this table.
- [ ] Decide the capacity **before** opening, not during. A capacity raised mid-window reallocates
      the waiting list, which is correct and surprising.

### When the daily allowance runs out — decided, and it is not a bounce

This will happen: six messages per completed registration against 100 a day is 16
registrations, and a race opening entries to a hundred people crosses it before lunch (limit 1).
What happens then is now a decision rather than an accident. **Which plan the account is on is
a setting since `DECISIONS.md` §100** — `/admin/emails`, Administrator, audited — and every
figure on `/admin/tasks`, `/devs` and the outbox panel counts against that plan's ceiling over
its own period: a day on Free, a month on Basic and above. The month of Basic before a race is
therefore two clicks and no deploy: pay at Mailgun, set the plan; cancel, set it back.

**The messages wait, and go out when the allowance resets.** Mailgun refuses a send whose
allowance is spent, the adapter classifies that refusal as `throttled`, and the outbox leaves the
row `PENDING` and schedules the next attempt for **just after the next UTC midnight** rather than
applying its ordinary backoff. Nobody loses a confirmation; some people get theirs the next
morning.

**The defect this replaced is worth knowing, because the same shape will recur with the next
provider.** Mailgun refuses a spent allowance with the *same HTTP 400* it uses for a malformed
message — `Domain <domain> is not allowed to send: recipient limit exceeded` — and the adapter
mapped every 400 to a permanent failure. Permanent means `BOUNCED`, and `BOUNCED` is terminal:
the outbox never retries out of it. So on the club's busiest day, every message queued after the
cap would have been **discarded**, not delayed. Mapping alone was not enough either: the retry
schedule spends all six attempts in about an hour, so even a transient classification would have
marked a good message `FAILED` around ninety minutes later. It needed a third outcome with a
day-scale reset, which is what `throttled` is.

The statuses now, checked against Mailgun's own documentation on 2026-09-05 — whose table lists
only 400, 401, 403, 404, 429 and 500, so anything else here is observed rather than inferred:

| Status | Treated as | Why |
| --- | --- | --- |
| 401, 403 | permanent, **FAILED** (§622) | Bad credentials, or a sending domain that is not verified. Every retry fails identically; it is the account, not the address, so the row is `FAILED` and «Reîncearcă emailurile eșuate» sends it again once the key or the domain is fixed |
| 400 with limit wording | **throttled** | The allowance, not the message. Retry after the reset — or at once on Gmail's road while «Gmail preia când Mailgun se oprește» is on (§622) |
| 400 naming the address or the recipient | permanent, **BOUNCED** | Not a valid address, or a sandbox recipient who is not authorized. Waiting authorizes nobody |
| 400 otherwise | permanent, **FAILED** (§622) | A malformed message, an unverified or closed domain: the club's to fix, then «Reîncearcă emailurile eșuate» |
| 402, 420 | **throttled** | Undocumented by Mailgun. 420 is its own code for "not allowed to send: … limit exceeded"; 402 is a plan or payment refusal |
| 429 | **throttled, a pause** (§605) | The rate limit, hourly or the probation's. Due again at `Retry-After` (seconds or an HTTP date; at most a day) or in fifteen minutes; the attempt is given back, so no number of pauses FAILS a message. It was ordinary backoff and six attempts in an hour |
| 400 "not allowed to send" *and* probation wording | **throttled, a pause** (§605) | Mailgun's probation: domains limited to 100 messages an hour, the account "temporarily disabled". Fifteen minutes, attempt given back. The body's shape is anticipated from the notice, not yet observed |
| 404, 5xx, network | transient, **never FAILED** (§622) | Not clearly the caller's fault. Backoff of one to thirty-two minutes, then hourly for as long as it takes, the attempt count kept for the record; `/api/health`'s «overdue» (ninety minutes) is the alarm for a row that stays stuck |

**Transient is never the end of a message (§622).** Before it, a transient refusal reached
`FAILED` after six attempts, about an hour: an outage longer than that lost the confirmations queued
behind it. Now only a refusal *of the message* ends it — `FAILED` for the account's or the message's
own fault, `BOUNCED` for the address — and everything else waits.

**The fallback road (§622).** While Mailgun's road is stopped — a pause it asked for (a 429, the
probation), or its daily or monthly allowance spent — and «Setări» → «Emailuri» → «Prin ce pleacă
emailurile» → «Gmail preia când Mailgun se oprește» is on (the default wherever the club's Gmail is
configured) and the privacy notice in force names `{{gmailFallback}}` in every language (a participant's
name, links and signed PDF reach Google only under a notice that says so, §443), the outbox claims **every** group's due mail on Gmail's road, inside Gmail's own cap
(«Limita Gmail pe zi», at most 500 recipients in a rolling day, shared with the people who send from
that account by hand) and pace. The rows Mailgun held back leave at once; the `transport` column
records which road each row left on. The stop is recorded (`platform_settings.mailgunStop`) so the road
stays closed after the refused row itself has left by Gmail, and Mailgun's groups return to Mailgun on
their own when the pause ends or the reset comes. Off, under a notice that does not name it, or with
Gmail's cap spent, the rows wait as they always did, and the queue panel's header and «Sarcini» say so
with the remedy. A transient refusal retried hourly past six attempts (whatever its age) is counted as
overdue (`retryingLate`), so `/api/health?deep=1` answers 503 for it as it did when such a row was FAILED.

The patterns that move a 400 out of permanent are **narrow on purpose** and must stay narrow.
The daily allowance's is limit wording alone. The probation's (§605) is two parts that must both
match: "not allowed to send" *and* one of temporarily, account disabled, probation, too fast, rate
limit. "Not allowed to send" alone is also the sandbox's refusal and an unverified domain's, and a
bare "domain disabled" is a domain Mailgun closed for good: waiting fixes none of them, and
retrying those forever is exactly how a sending domain's reputation is spent. The trade-off: a
permanent closure worded "account disabled" would be paused, not bounced; only `/api/health`'s
paused-row rule (a row paused past the overdue allowance counts as overdue) flags it. `tests/unit/notifications/mailgun-classification.test.ts` asserts both directions.

**The upgrade this makes an informed choice rather than a panic.** One month of Mailgun Basic
($15) removes the daily limit entirely. Deferral means the club can decide that at leisure the
next morning instead of during the window — but a race whose confirmations arrive a day late is
still a bad race, so if `/devs` shows the projection above the remaining allowance, upgrade
**before** opening.

### What to bump, and in what order

| If | Bump | Back down |
| --- | --- | --- |
| A few hundred registrations expected | Nothing. This is well inside every free tier | — |
| Mailgun's monthly allowance is close | Mailgun tier, for that month | The month after |
| The site's own server is the bottleneck — its processor or its memory full | App Service, B1 to P0v3 for the day, about €2 (`docs/AZURE.md` Part 3 § What Azure gives) | The next day |
| The database is the bottleneck — slow pages, connection errors | Not during the window: production's server in Warsaw is never resized without a plan for a refusal (`docs/AZURE.md` Part 2 § Production's region), so a stronger one is decided days ahead | After the window closes |

Bump one thing, watch, bump the next. Two at once means never learning which one was binding.

### Coming back down

The point of a temporary bump is that it is temporary, and nothing will remind you. Put the
downgrade date in the same place as the upgrade — and record both in the cost table below, so
next year's registration window starts from what actually happened rather than from memory.

## Scheduled debt

Things already decided and owed, so they are not rediscovered.

| Owed | Why | Where it is recorded |
| --- | --- | --- |
| A decision on whether the backoffice stays bilingual or becomes Romanian-only | The owner raised it; the enum labels were the smaller half and are done | `DECISIONS.md` §35 |
| The approved privacy notice must describe the participant list before `NAMES` may be used | Publishing participants' names is a disclosure | `DECISIONS.md` §32 |
| No way to discard a registration whose address was never confirmed | §10.5 has no such transition; it lapses in 48 hours instead | `DECISIONS.md` §33 |
| ~~An alert on `/api/health` going `degraded`~~ | Done 2026-09-18: 503 on anything but `ok`, a cron-job.org monitor with failure notifications watches it | `DECISIONS.md` §98 |
| Rate limiting on the one surface with no route yet | §19.4 names five. Built: submission, admin resend, token validation, the job endpoints as the auth-adjacent one, and the participant's own link request — `/registrations/resend` landed in `BR-V1.22`, throttled on the canonical email identity. Only uploads remain, and media storage is deferred (`AGENTS.md` §17), so there is nothing yet to guard | `AGENTS.md` §19.4 |

---

## Idle cost — nothing runs while nobody visits (2026-09-30)

(Since 2026-12-24 neither site reads Neon and Vercel only holds the spare, so a wake costs nothing any more: Azure's servers are paid by
the hour, awake or not. The quiet stays, because the servers are small. `yarn idle:measure` reads Neon and Vercel, so it no longer
says anything about the live site.)

The owner, 2026-09-29: «dacă site-ul stă în idle nu vreau să consum nimic! nici Turnstile, nici
nimic!». The target: outside the daily maintenance window (04:00 in Brașov) an idle environment
wakes Neon **zero** times and invokes no function except the job pingers', which answer from the
data cache in a few milliseconds without the database. Work happens because a person did
something, or at 04:00.

**How to measure it** (read-only; run from the repository root, `.env.local` in place):

```text
yarn idle:measure --hours 24                          Neon's wakes over a day, this key's project
yarn idle:measure --hours 24 --neon-project <id>      another project (the key must be allowed on it)
yarn idle:measure --hours 1 --vercel-project <name>   plus the last hour of Vercel requests, by kind
```

1. Pick a quiet day (no release, nobody testing). Run the Neon line the next morning. Every wake
   is listed with its time in Brașov: `window` is 04:00–04:15, `pinger` a wake at a monitor's
   minute (:00–:03, :15, :30, :45) — the platform's own doing, and the number that must be zero —
   and `other` a person, a crawler or a deployment.
2. For Vercel, Hobby keeps one hour of request logs: run the Vercel line at a quiet hour. `job ping`
   and `health` are the monitors; `render` is a function that drew a page; `proxy (HIT)` is the
   locale proxy in front of a CDN hit; `scanner probe` is somebody guessing `/wp-admin` (see the
   firewall list in the decision).
3. The 30-day totals — Fluid Active CPU, function invocations, edge requests — are on Vercel →
   the project → Usage. Compare the same 30-day window a month apart; one day's change is lost in
   the month's visitors. Route-level CPU needs Observability Plus, which Hobby does not have, so no
   figure here attributes CPU to a route from an invocation count.

**Per provider, idle cost and cost per visit — before (measured 2026-09-29/30) and after.**

| Provider | Idle, before | Idle, after | Per visit |
| --- | --- | --- | --- |
| Neon, production | about 24 wakes a day from the monitors alone: each job's hourly safety run at :00 and the hourly health check at :02 (15.6 h measured: 49 wakes, 6.2 h awake, 12 of them at :00) — about 2 h awake, 0.5 CU-h, $0.06 a day | one wake a day, 04:00: both jobs' daily run and the deep health check at 04:02 inside it (≈7 min, $0.003) | a stranger: none (the pages are CDN copies; a miss reads the data cache). A registration, a desk action, a save: a wake, as it must |
| Neon, QA | jobs every two hours (its 120-minute interval) and health every six: about 12 wakes a day | one a day, 04:00 | as production |
| Vercel functions | the pings (production about 144 a day, QA about 36) answered from the cache; 22 health checks a day that each opened the database and asked Neon, Cloudflare and DeepL (cached) | the same pings, still cache-only; the hourly health is shallow (build and configuration, no request of its own); one deep check a day | a stranger's page: one proxy call (0.17–0.32 ms of CPU warm, measured on a production build) and a CDN copy, plus one proxy call per prefetched static link in view. A signed-in reader: no longer a twin render per event card in view (the prefetch is declined). An address with a key no page reads (`?foo=1`, `?page=2`): a CDN copy, no longer a render. Where the visits are counted (`SETUP.md` §50), one short call of `/api/visits` a page: no database, no cache |
| Vercel edge requests | an open public tab asked `/api/build-id` every minute (1 440 a day, CDN hits) | a public tab asks only when shown again; the backoffice every minute while visible | — |
| Cloudflare Turnstile | the script and a challenge on every view of the registration, contact and declaration pages and of an event page with the interest box; a siteverify probe from every health check (cached 15 min) | nothing until a person focuses, presses or types in a protected form; the probe only in the daily deep check and `/admin/tasks` | one challenge per form a person starts; siteverify on submit |
| DeepL, Neon's API | read by every health check (cached an hour and 15 minutes) | only by the deep check and the backoffice pages | — |
| Open-Meteo | none (fetched only inside a page's render, one entry per place and hour, §402, §549; never for an event whose «Vremea» is the club's own text or «Fără vreme») | unchanged | a render of a page that shows the forecast, once per hour per place |
| R2, Mailgun | none on a timer; the picture sweep ran on every hourly safety run | the sweep runs once a day | a photo upload; an email a person caused |
| GitHub Actions | `scheduled-jobs.yml` said every five minutes (GitHub ran it every three to five hours) | four times a day, as the backstop it is | — |

## When the name is gone — the deadlines' clock stops (2026-10-03)

On 2026-10-03 a registrar hold for the domain's contact verification took the club's name away from
about 11:04 to 18:24 UTC. The site, the backoffice, QA and the email subdomain could not be reached by
name, and both pingers (the external monitors and the GitHub backstop) call the public name, so no job
ran while every participant's deadline kept running. Since `DECISIONS.md` §657 the maintenance job's
first step, on every real run, is the outage grace (`registrations/outage-grace.ts`): detect, move,
then sweep.

- **The pings.** Every call of either job is remembered in the data cache, answered from the cache or
  run for real. A silence longer than the pinger's own threshold — twice the cadence plus five minutes,
  the number `/api/health` pages on (35 minutes by day on production, 125 at night) — is recorded as a
  `pings` window that is over: from the call that should have come to the first that did. Both jobs'
  calls must be missing together, and each job must have a call remembered before the silence, so one
  evicted cache slot opens nothing. A cache that has lost the last real run's own ping is not read at
  all; neither is a silence a real run of either job sits in. Only QA and production, which have a pinger, are judged this way. It cannot tell a dead
  pinger from a dead name, and takes the participant's side; the cap bounds it. The run does not read
  every five-minute slot since the last real run (after a quiet night that was some 650 cache reads):
  it walks one job's calls back along the pinger's cadence and reads every slot of both jobs only where
  a call is missing — about 125 reads after a quiet day. Two runs that read the same silence at once
  record it once (a unique index), so its deadlines move once.
- **The name.** The job resolves `APP_BASE_URL`'s host. One «no such name» is only a suspicion; a
  second one at least ten minutes later opens a `dns` window at the first probe's instant, and it stays
  open until the name answers again. A timeout or a failed resolver opens and closes nothing. **This
  signal works only while the job pings reach the platform by an address that does not hang on the
  public name** — the host's own address, `vercel.app` or `azurewebsites.net` (`SETUP.md` §40); a pinger that calls the
  public name cannot reach the job while the name is gone, and the window is then seen by the pings,
  once the name is back.

While a `dns` window is open every real run moves the running deadlines — address links, holds,
offers, invitations, family forms — later by the time since the run before, so nothing reads as
lapsed, and the sweeps are held as well; the job's plan keeps every ping running for real meanwhile,
until the window has given back the cap (then a real run would move nothing, so the ordinary quiet
holds and the next real run closes it), and confirms a first «no such name» ten minutes after it. A
`pings` window moves them once it is seen — only what was running inside it: it is seen at the first
real run after it, which can come hours after the pings came back, so a deadline written after its end
is not moved and one written inside it is moved by what was left of it. Either way the total is the window's length, capped by «Termene» → «Ceasul termenelor stă pe
loc…» (`outageGraceMaxHours`, 48 hours by default; 0 switches the moving off and the windows are still
recorded and announced) and by the event's close and start as the allocator caps it; a deadline that
passed before the window never moves. A claim whose deadline passed while the door was shut is revived
only while its counted place is still free: otherwise it lapses as it would have and the closed email
names the person, the event and the backoffice page. So is — the commoner case — a claim the platform
had already lapsed inside the window before the run saw it: every transaction that gives a place first
lapses what is past its deadline, so an offer or a declaration hold already `EXPIRED`, a family's
reservation already cleared, an invitation already stamped expired or an address link already ended is
read, left exactly as it is (never revived: the person's state and emails have moved on), audited as
not revived and named. The job seats nobody beyond the advertised places
— a supplementary place is an Administrator's confirmed press — and the email says, per kind, the verb
the claim's state has now: a lapsed offer, declaration hold or address link is `EXPIRED`, so the person
registers again (or the staff adds the registration) and «Trimite-i oferta» seats them once they wait;
a family's cleared reservation still waits for its address, which «Dă-i un loc acum» is for; an
expired invitation cannot be re-sent, so a new one goes to the same address. Each move is in the registration's history; the window, what it gave back and its counts are
the table `unreachable_windows`.

**Where it shows.** The Administrators get «Site-ul nu se găsește după nume» when a `dns` window opens
(on the club's road — Gmail by default, which does not hang on the club's domain) and «Ceasul
termenelor a stat pe loc» once any window is over, with what to check. `/api/health?deep=1` carries in
its `domain` block `host`, `resolves` (`true`, `false`, or `null` for no answer or not asked),
`checkedAt`, `unreachableSince` and `lastUnreachable` — instants only — and answers `degraded` while the
name is gone or a window is open; the shallow answer asks nobody. `/devs` → Stare shows what the name
answered at the maintenance job's last real run (kept beside its ping in the data cache; the page asks
nobody) and lists the last three windows, and «Sarcini» has the row «Site-ul de negăsit: ceasul
termenelor», red while a window is open, while a window's moves are stuck, and while the newest window
left a claim it did not revive that is not handled yet on an event that has not started — handled once
the person's own row left `EXPIRED` (registering again, through the form or «Adaugă înscrierea»,
restarts that same row), a new invitation went to the address, or the
family's reservation holds a place again or its address was confirmed and placed. No page and no action a
visitor waits on asks the name.

**What it does not do.** It cannot run a job nobody calls: while the name is gone the jobs run only
if a monitor calls the deployment's own address. Whatever the monitors call, the deadlines are moved
at the first real run after the name is back.

## Keeping Neon and Vercel light, long term (2026-10-16)

(Overtaken in December 2026 by the move to Azure, where neither the hours awake nor the processor hours below cost anything. Kept for
its numbers, and for (b) 2 and 3, the retention and the past events' data, which still wait for the owner's decision.)

The owner, 2026-10-16, with two screenshots: «cumva mă interesează să țin baza de date light long term»
(Neon, Launch, $6.10 for Oct 1–16 against a $15 spending alert) and «mă interesează să țin Vercel free
după decembrie» (Vercel, Pro, $14.25 of the $20 included credit with 13 days left in the cycle). This
section is the plan, written from numbers rather than from guesses. **This change measures and writes the
plan: it deletes nothing, adds no job and changes no setting.** Every lever below says what it saves, what
it costs and where it stands — **done** (already in the code or the settings), **proposed** (written down,
not done) or **the owner decides** (a period or a plan only the club can choose).

**Where the numbers are read now, and kept.** `/devs` → «Configurație» (the status panel) has two new cards:
«Mărimea bazei de date» (the database's size, the eight largest tables, what each table that grows gained in thirty
days, the registrations by state and by the age of their event) and «Vercel: consumul lunii» (the Usage
page's lines, read from Vercel's billing API, and the builds by project); the deployments line above them
now says how many of this project's deployments built, by branch, and no longer reads the build minutes against
the 6,000 a month the code once held (Vercel's current pages list no such Hobby allowance; `VERCEL_HOBBY_BUILD_MINUTES_PER_MONTH`
is marked unconfirmed and no screen reads it: since §880 «Costuri» too measures Hobby by Active CPU against its 4 hours, the reading this card shows). The card counts only the `Usage` charges: a credit, a
tax or an adjustment is never a service's consumption. `yarn db:sizes [--env qa|production]`
prints the first from a terminal with the very same queries. `/admin/tasks` carries one informational row,
«Retenția datelor: perioade de decis», that opens the first card. The Vercel card reads
`GET /v1/billing/charges` (Vercel's FOCUS charges: one object per day, service and project), which answered
for the club's team on 2026-10-16 with the same lines as the dashboard; whether the token a deployment holds
may call it is Vercel's answer, and when it refuses, the card says so and links the Usage page.

### (a) What was measured, and what it means

**Neon, the owner's console reading for Oct 1–16 (organisation-wide, both projects):** compute 57.43
CU-hours = $6.09, storage 0.04 GB-month = $0.01, **total $6.10**.

| Figure | Arithmetic | Meaning |
| --- | --- | --- |
| 57.43 CU-hours in 16 days | 3.6 CU-hours a day; at 0.25 CU (the floor) that is **about 14 hours awake a day**, both projects together | the compute is awake most of the day; the 04:00 window alone would be minutes |
| a month at that pace | about 108 CU-hours, **about $11.4** | under the $15 alert, over what an idle platform should cost |
| the two projects' limits | (100 + 30) CU-hours × $0.106 = **$13.78** | the worst case: a project at its limit is suspended until the next period (`SETUP.md` §40), so the bill cannot pass it |
| storage 0.04 GB-month | × $0.35 = **about 1.4 cents** | ten times the data would be 14 cents: **rows are not a cost lever; they are a privacy and tidiness one** |

**The first guess does not survive §334 and §577.** The brief for this plan assumed the 15-minute daytime
pings keep the database awake. Since §334 a ping with nothing due answers from Next's data cache and
opens no connection, and since §577 the safety run waits for the 04:00 window: an idle platform wakes
its database about once a day (`docs/PLATFORM.md` § Idle cost). So about 14 awake hours a day are
**people and deployments**, not pings. Which ones is not known from here: the console total is
organisation-wide and this change could not read either project's operations log. The next step is the
measurement, not a guess: `/devs` on each environment (its own month and its own pace), then
`yarn idle:measure --hours 24` on a quiet day, whose `other` wakes are the people and the deployments.

**Vercel, the club's billing lines, Sep 30 – Oct 15 (16 days; the calendar month so far is what the card
shows, the dashboard follows the billing cycle):**

| Line | Consumed | List price | Hobby's included allowance | 30-day pace |
| --- | --- | --- | --- | --- |
| Build CPU Minutes | 3,156 CPU-min (production 1,584 · QA 1,572) | $10.99 | builds on the Basic machine are included; Hobby has no build-minute charge | n/a |
| Fluid Active CPU | **3.66 CPU-hours** (production 2.70 · QA 0.95) | $0.62 | **4 CPU-hours** | **6.9 CPU-hours: 1.7 times the allowance** |
| Fluid Provisioned Memory | 16.8 GB-hours | $0.22 | 360 GB-hours | 31.6 (9%) |
| Function Invocations | 105,183 | $0.06 | 1,000,000 | 197,000 (20%) |
| Fast Origin Transfer | 1.58 GB | $0.10 | 10 GB | 3.0 GB (30%) |
| CDN Requests | 152,473 | $0.00 | 1,000,000 | 286,000 (29%) |
| Fast Data Transfer | 2.12 GB | $0.00 | 100 GB | 4.0 GB (4%) |
| Observability Events | 600,351 | $0.53 | not listed on Hobby's page | confirm on the Usage page after the downgrade |
| Function Storage | 149.7 GB | $0.50 | not listed | confirm |
| ISR Writes · ISR Reads | 70,190 · 34,648 | $0.34 · $0.02 | not listed | confirm |
| Deployment Storage | 15.5 GB | $0.05 | not listed | confirm |
| **Usage, all lines** | | **$13.43** (about $25 a month) | | the Pro seat is $20 with $20 of credit: **about $5 over the credit at this pace** |

The owner's screenshot ($11.66 for build minutes, $14.25 of $20) is the same month a day later. **The
decisive finding: on Hobby the builds cost nothing, and the figure that would stop the site is Active CPU** —
a Hobby team that exceeds an included allowance cannot use that feature for about 30 days, and Vercel may pause the team (below). At the October pace the club would pass
its four CPU-hours around the 18th of the month.

**What drives the Active CPU, as far as 15 days show.** A day without a build used about **0.09 CPU-hours
(about 2.7 a month: inside Hobby's four)**; every 100 build CPU-minutes in a day added about 0.07 CPU-hours
(a fit over Oct 1–15 with r ≈ 0.55 — release days and traffic travel together, so this is a hypothesis to
test, not a result). Release days are the peaks: Oct 1 alone was 0.76 CPU-hours, 15,572 ISR writes,
175,560 observability events and 34,482 invocations (a fifth to a third of the 16 days), and the quiet
days Oct 3–7 were 0.08–0.12 CPU-hours. A new deployment starts with an empty ISR cache and cold functions;
every release pays that twice, once per project.

### (b) Neon: three levers

**1. Time awake — the only lever that moves the bill.**

| Candidate waker | What it costs | Measured? | Status |
| --- | --- | --- | --- |
| a release's production build holds `scripts/wait-for-migration.mjs`: it opens the database and polls it every 15 seconds, up to 20 minutes, until the migration run is approved | at least one wake and five idle minutes per build (both projects build as «production» for their own branch), the whole wait when a migration is pending | no | proposed: read the wakes at release times with `yarn idle:measure`; fewer releases a day is the lever |
| staff and testers: every backoffice page reads the database; `/devs` also asks Neon | one wake per visit after five idle minutes | no | by design; the owner's testing days are most of it |
| crawlers and scanners on routes that render per request (§577: about two thirds of the wakes measured on 2026-09-29/30 were at random minutes, some at night) | one wake each | partly | proposed: the firewall rules §577 recommended and did not apply (deny `*.php`, `/wp-*`, `/.env`, `/.git`) |
| the jobs' pings | none when nothing is due (§334); one real run at 04:00 (§577) | yes | **done** |
| the hourly and six-hourly health monitors | none: the shallow check opens no database (§577) | yes | **done** |
| the month's governor (§447): at amber the jobs' floor is 60 minutes and the data cache's safety net doubles, at red 120 minutes, the health's answer is reused ten minutes and anonymous traffic is served from the cache only | slower jobs and emails, only while the month runs ahead | yes | **done** |
| the Administrator's «Cât de des verifică platforma» (on demand, 15, 30, 60 or 120 minutes) | a longer minimum between two real runs | yes | **done** |

**What the brief proposed and why it is not on the list.** «QA's pings from hourly to two or three hours»
and «a shorter production day window» would each save nothing today, because a ping with nothing due never
reached the database (§334) and the only scheduled look is the one at 04:00 (§577). The trade-off §447 names
stands, and is documented here: a slower cadence delays an email or a waiting list hand-over by up to the
interval and saves a wake only when something was due. Where a cadence does matter is the day work is due —
a registration window opening, a reminder: the governor already slows exactly that when the month runs
ahead.

**2. Rows that grow — a retention proposal, each row «proposed / the owner decides».** The sweep exists
and is wider than the brief assumed: `jobs/retention.ts` runs at 04:00 and deletes on the windows the privacy
notice's section 7 states (§322). **Shortening any window changes what the notice promised a runner, so a
shorter period needs the notice's template changed and a Romanian lawyer's reading first.**

| Data | In force today (code and notice) | Proposed | Reason, and what it saves | Status |
| --- | --- | --- | --- | --- |
| registration and signed declaration (with its notes and acceptance rows, which go with it) | deleted **3 years** after the event's start, the participant with their last registration (Codul civil art. 2517, §95) | keep the declaration 3 years; minimise (pseudonymise) the **registration row** earlier (see 3) | the declaration is the club's evidence for a claim; the registration's contact data is not | the owner decides |
| audit log (`audit_logs`, metadata only) | **3 years** | 24 months in full, then only action, entity and date until the 3 years | almost no bytes (the rows are small); the reason is that `metadata_json` can hold a name before and after and a reason an organizer typed, so compacting removes typed personal text from a table nobody reads again. It would be a **new `UPDATE` sweep on a table that is insert-only today**, the notice's section 7 would have to state it, and a lawyer decides whether the claim period covers staff actions at all | proposed |
| sent messages (`email_outbox`) | **90 days** after sending; a failed, bounced or complained row stays with its registration | keep 90 days; delete the failed ones 90 days after the event | the address in each row is personal data; bytes are negligible | proposed (the 90 days are done) |
| messages about nobody (an interest box, an invitation) | **90 days** after queueing, any status | as today | — | done |
| Mailgun's delivery events | **no table**: the webhook writes the state onto the outbox row (`email_outbox`) | nothing to prune | the brief expected a table; there is none | done |
| action tokens (`email_action_tokens`) | **30 days** after use, invalidation or expiry | 7 days | a hash and a link; 30 days answers «did my link work?» about a recent race, so the saving is tidiness only | the owner decides |
| a family's place holds, pending entries | held rows go **24 hours** after expiry; pending entries at their expiry | as today | — | done |
| unconfirmed registrations; ended invitations | **30 days** | as today | nothing to prove: nobody confirmed the address | done |
| identity document, health note, emergency contact | cleared **7 days** after the event | as today | special-category data (§95) | done |
| volunteers | **30 days** after the event (§754) | as today | — | done |
| a volunteer's signed agreement («Contract semnat», `event_volunteer_documents`: the file itself, as `bytea`) | with the volunteer's row, by its `ON DELETE CASCADE`: **30 days** after the event, or at «Șterge voluntarul» (§998) | as today | the one file kept in the database rather than the bucket, whose reads are public; at most 10 MB each, one per volunteer — a race's few megabytes | done |
| group-run declarations (`group_run_declarations`: the typed signature name, the address the copy went to, the IP address and browser) | **no time window**: kept while the signer takes part in the club's runs and deleted at their request (§503); only the identity document is cleared 7 days after the run; an Administrator's hold (§556) stops any erase | an inactivity period (for example: erased 24 months after the signer's last run) | the one table of personal data kept with no period. `/devs` → «Mărimea bazei de date» now counts it (rows and the last 30 days) so the period is chosen on a number | the owner decides |
| job runs; throttle buckets | **30 days**; **1 day** | as today | — | done |
| newsletter | unconfirmed addresses after the email-link window; confirmed ones until they unsubscribe (§445) | as today | the notice says so | done |
| staff sessions | **no table**: sign-in is a signed cookie (`auth.ts`, JWT); each lives by its own expiry | nothing to prune | the brief expected rows; there are none | done |

**3. The personal data of past events — minimise the registration, keep the evidence.** Proposed: **N months
after an event (12 is the starting point) the registration row loses most of what identifies the person** — the
name becomes the initials, the telephone number, the date of birth, the club, the notes and the address in
the participant row that no other registration needs are erased — while the **status, the counts, the race
number, the distance and the dates stay**, so every statistic the club is given is the same. The signed
declaration is not touched: it is the evidence the 3 years exist for, and it carries the signer's name by
its nature. **This is pseudonymisation, not anonymisation:** initials, the race number and the event's date can
be matched to a start list, and the full name stays in the declaration beside it, so the row remains personal
data (GDPR recital 26). The notice's section 7 must **not** say «anonymised» unless the lawyer confirms the
remaining fields identify no one — that is a question put to the lawyer, in those words. What must be checked
before anybody writes the code: (i) the **family flow** (§389, §446): a
person's past registrations on an address are listed to whoever holds the address's link, and an anonymised
row there would read as a stranger; (ii) the **members' zone** and the discount codes (§524) read a member's
past registrations; (iii) **returning runners** are prefilled from the participant row and the last
registration; (iv) **the privacy notice's template must say the period** (section 7) and a lawyer reads it;
(v) the public start list shows names only for the confirmed of a current event, so it is untouched; (vi) **the
declaration retention hold (§556)**: `jobs/retention.ts` skips a registration whose declaration is held
(`notHeld`, `retention_hold`) in every step that deletes one, and a registration held for a complaint or a
dispute must keep its contact data with its declaration — the minimising step uses the same condition, so a
hold freezes the row as it freezes the 3-year delete. The
saving is not money (Neon's storage is 1.4 cents) but the amount of personal data the club holds.

### (c) Vercel after December

**What Hobby allows, per Vercel's pages as read on 2026-10-16.** The plan page (vercel.com/docs/plans/hobby,
«last updated 2026-09-14») lists the included usage in the fit table above, and:

| Topic | Hobby |
| --- | --- |
| builds | Basic build machines are included (builds beyond one at a time run in a queue: **1 concurrent build**); build machine 2 vCPU, 8 GB; **a build may take 45 minutes** (vercel.com/docs/limits) |
| deployments | **100 a day**, and a build cancelled by an ignored build step still counts (vercel.com/docs/project-configuration/project-settings § Ignored Build Step); the club does about 14 a day |
| what happens past an allowance | «Hobby plans will be paused when they exceed the included free tier usage» (vercel.com/docs/plans, usage FAQ): **about 30 days without the feature, and Vercel may pause the team: not a bill** |
| team members | none: the Hobby plan has no team collaboration; Pro's developer seats are $20 each and viewers are free |
| functions | 300 seconds maximum duration; cron jobs at most once a day (the club's pingers are external, so unaffected) |
| projects and domains | 200 projects; 50 domains per project |
| logs and firewall | runtime logs for 1 hour; up to 3 custom firewall rules and 3 IP blocks |
| commercial use | «restricted to non-commercial personal use only»; **asking for donations does not count**, but «advertising the sale of a product or service» and «receiving payment to create, update, or host the site» do (vercel.com/docs/limits/fair-use-guidelines § Commercial usage) |

**Hobby since 2026-12-24**, as decided on 2026-12-22: once the site answered from Azure the owner pressed «Cancel Pro», and the seat ended on the
spot (`docs/AZURE.md` Part 3 § The seat). The thirty days before held 5.36 processor hours against Hobby's 4, so the same day Vercel switched
both copies off, until 23 January 2027; nobody visits them. The rule below never came true: Active CPU was 6.78 hours in October, 7.52 in
November and 4.07 on 1–22 December, both projects together, against Hobby's 4. December's bill was the seat alone, $20:
the usage, $12.18 by the 22nd, is inside its credit.

**The fit (2026-10-16).** Everything fits with room except **Active CPU** (the table above: 6.9 CPU-hours at the October
pace against 4), and a pause would take the site down. **Decision rule proposed: go back to Hobby in
December only if two consecutive months show under 3 CPU-hours (read on `/devs` → «Vercel: consumul lunii»);
otherwise stay on Pro — $20 a month, one seat — and apply the levers below to bring the usage back inside
the $20 credit.** Two things to decide with a lawyer or the owner before Hobby at all: the members' shop
(products with prices on the site) may be «advertising the sale of a product»; and sponsors' logos on the
event pages. Neither is decided here; the fallback already recorded (limit 3 above) is Render Free in Frankfurt.

| Lever | What it saves | What it costs | Status |
| --- | --- | --- | --- |
| **One release a day** (the rule «deploy less often», 2026-09-23, and §313's `vercel.json`): the 2026-10-16 count was 7 releases, about 14 builds | build CPU (about 85% of $11.66 on Pro); and, with fewer cold starts and ISR refills, much of the Active CPU the fit above shows | a fix reaches production a day later; a hot fix is the exception | proposed (a habit, not a setting) |
| **Build machine: Basic on both projects.** Read 2026-10-16: both projects use an Elastic «standard» machine, 4 vCPU, billed per CPU-minute; Basic is 2 vCPU | half the build CPU-minutes for the same wall time; Basic is what Hobby gives | builds may take longer (the 45-minute limit is far away) | proposed — the owner's click: each project → Settings → Build and Deployment → Build Machine |
| **`ignoreCommand` in `vercel.json`** that skips the build when nothing under `src/`, `messages/`, `public/`, `scripts/`, `package.json`, `yarn.lock`, `next.config.ts` or `vercel.json` changed | little: **every release changes `CHANGELOG.md`**, whose top heading is the baseline inlined at build (`next.config.ts`), and `yarn ship` waits for production to report the new baseline — so a release must always build; only a merge that is not a release (a test, a runbook) would be skipped | it **overrides each project's dashboard setting** (today «build only when `VERCEL_ENV` is production»), so the command must repeat that test or a preview would build; a cancelled build still counts toward the 100 a day | proposed, **not recommended on its own**; worth it only after one release a day, and never without `CHANGELOG.md` in the list |
| **Observability events off or sampled** | $0.53 of the 16 days; Hobby lists no allowance for them | route-level detail, which Hobby does not have anyway | proposed: read the line on Hobby's Usage page after the downgrade; no per-project switch for the basic events was found in Vercel's REST reference |
| **ISR writes**: which pages revalidate and how often | $0.34 of the 16 days; the public pages are kept for at most a day (`PUBLIC_PAGE_CEILING_SECONDS`, §549) and a write expires what it changed (§333); a quiet day still wrote 1.6–2.3 thousand | a longer ceiling shows a changed row later (writes already expire what they changed) | proposed: find the routes first (the project's Observability → ISR graphs in the dashboard), then decide |
| **The scanners' renders** (§577 B4): about 150 a day of the 404 page rendered per probe | a few CPU-minutes a month | none: the application serves no `.php`, `/wp-*`, `/.env` or `/.git` | proposed, recommended in §577 and still not applied: the owner's four firewall rules |
| **Function region and memory** | little: Provisioned Memory is $0.22 of the 16 days | — | QA's project reads `iad1` and Node 24 on 2026-10-16, while `SETUP.md` §26 says `fra1` and `22.x`: **the owner decides whether that is deliberate**; production is `fra1` and `22.x`. Since the Node 26 upgrade (2026-12-09) `engines.node` (`26.x`) overrides both projects' setting, so both run Node 26 |

### (d) What this change did not do

No deletion, no retention job, no setting, no change to a project at Vercel or Neon: the measurements
and this plan only. The next change comes after the owner's decisions and does them in this order:
(1) read the wakes (`yarn idle:measure`) and the ISR routes, and fix what they name; (2) set the retention
periods the owner chose as platform settings — the row on `/admin/tasks` turns off when one is set — and
change the privacy notice's template with them; (3) the minimisation of past events' registrations, after the
lawyer and the six checks above; (4) the December decision on Hobby against the rule above.

**To read the numbers again:** `/devs` → «Configurație» (the two cards and the deployments line);
`yarn db:sizes --env qa` or `--env production` (read-only, and free on Azure); `yarn idle:measure` (Neon and Vercel alone);
Vercel's Usage page. Quote a figure here only with its date.

## Nonprofit offers — what the club can claim (2026-11-02)

The club is an ONG, and the providers' nonprofit programmes verify it through **Goodstack**, which
checks that the site shows the association's legal name, its street address and a generic email
(Google for Nonprofits asked for both on 2026-11-02; «Contact» shows them, ticked on «Pagini» →
«Contact» → «Ce arată site-ul despre asociație», `DECISIONS.md` §890). What is on offer, what it
would replace, and where it stands. Amounts as listed on the date in brackets; read the offer again
before relying on one.

| Offer | What it gives | What it would replace | State |
| --- | --- | --- | --- |
| **Google for Nonprofits** | Workspace for Nonprofits, Ad Grants, the YouTube Nonprofit Program; Google Cloud credits for organisations hosting their own tools (no amount published — read in the account once verified); Maps Platform credits from $250 a month (2026-11-02) | Team mail (above); possibly the database | **Granted 2026-11-03**: Google Workspace for Nonprofits, Free plan, no charges, 300 licences (3 assigned); Goodstack asked for the address and the email first, now on «Contact»; YouTube applied 2026-11-02 |
| **Microsoft Nonprofits** | Microsoft 365 nonprofit offers; the **Azure Grant**, $2,000 of Azure credits a year (Goodstack's offer page, 2026-11-02) | The database and the hosting, both moved in December 2026 — not the team mail, which Google granted first | **The Azure Grant is live since 2026-11-22** and pays both sites and both databases; the live site shows what is left on «Setări» → «Costuri» and writes when it is time to renew it, from 2027-10-05 to 2027-11-04 (`SETUP.md` §52) |
| **Claude for Nonprofits** | The Team plan at a nonprofit price, verified through Goodstack — $8 per user a month for a standard seat as Anthropic's nonprofit tutorial lists it (2026-11-02); premium seats (the ones with Claude Code) priced separately | The owner's own subscription for the club's AI-assisted development and the volunteers' writing | Not applied. Check the premium seat's price and usage limits against the plan in use before switching: this repository's work runs on Claude Code |
| **Jira** | 100% off, up to 25 users | Nothing — the club's work lives in `/admin/tasks` and on GitHub | Not wanted |

**Mail goes to one provider: Google.** Whichever of Google and Microsoft granted first was to get
the MX, SPF and DKIM; Google did, on 2026-11-03. A Microsoft grant later is taken for what else it
gives (the Azure Grant), never the mail: no MX, SPF or autodiscover of Microsoft's on the domain.
Never split mail across two, and never move `mail.` — application mail is Mailgun's whatever the
team uses.

**Cloud credits are a database move, not a setting — and the move is made.** Neon cost $5.59 for September
and $11.27 for October (both projects, Launch). Of the three choices, Neon Free, Azure or Google Cloud, the club
took Azure: both databases are there since 2026-12-24, and both sites, paid by the grant. The steps, the
records of the moves and the ways back: [`docs/AZURE.md`](./AZURE.md). Still owed: the restore rehearsal
(`docs/RUNBOOKS.md` § Restoring production's database), and the database's panel on `/devs`, which
reads Neon and has no line for Azure. A grant is renewed every year, and one that lapses bills the card on file:
since 2026-12-25 the live site shows what is left of it on «Setări» → «Costuri» and writes in time (`docs/AZURE.md` Part 6).

## Cost

What is left on the card is Neon's last bill, for what it was used in December until the 24th. Azure is paid by the grant, and the rest
are on free plans, Mailgun again since December 2026, Vercel and Neon since the 24th: the running cost is the domain. Record a row the day a plan is
taken **and the day it is dropped** — a temporary upgrade nobody reverses is the expensive failure
here — and a reading now and then, so that a review compares invoices with a record.

| Service | Plan | Cost | Taken | Dropped |
| --- | --- | --- | --- | --- |
| `.com` domain, two years | registration at the club's registrar | *record the invoice: amount, currency, VAT* | 2026-09-16 | renews 2028-09 |
| Neon, both projects | Launch, usage-based: $0.106/CU-hour, $0.35/GB-month of storage, $0.20/GB-month of instant-restore history; no monthly minimum | $1.09 for 10.6 CU-hours in the first 37 hours (2026-09-23, two people testing all day); **$0.14 for 1.28 CU-hours on 2026-10-01**, the first day of the Oct 1 – Nov 1 period. Ceiling: the projects' own limits, production 100 CU-hours and QA 30 (`SETUP.md` §40) — about $13.80 a month at most, under the organisation's $15 spending notification | 2026-09-22 | **2026-12-24**, to Free: no site reads it since that day |
| Vercel, the team (both projects) | Pro, one seat: $20 a month, $20 of usage credit included — taken for the function quota before the race | $0.29 of the credit used on 2026-10-01 with 28 days left in the cycle ($0.21 of it build minutes; $0 on demand): the seat is the bill, the usage sits inside its credit | 2026-09-30 | **2026-12-24**, «Cancel Pro»: both sites answer from Azure (§ (c) Vercel after December) |
| Mailgun | **Free since December 2026**; Foundation before it, for the race ($35 a month, 50k emails) | **$0 today**; for the months on Foundation *record the invoices*. The platform is told on «Setări» → «Emailuri» (§100): Free on both sites since 2026-12-23 | 2026-10-01 | December 2026 |

Expected next spend: the registrar's renewal of the domain in September 2028 ($10.97 a year at the
`.com` registry plus the registrar's margin and VAT; record what the registrar actually charged in
the row above). Both plans taken for the race are dropped, Mailgun's and the Vercel seat, and Neon's with them
(`docs/AZURE.md` Part 2 § Production's move).
