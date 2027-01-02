<!-- Operational runbooks. Each is run once, or rarely. -->

# Runbooks

**Baseline `BR-V6.50-2027-01-02`** · versioned with the whole set · [changelog](../CHANGELOG.md)


| Runbook | When |
| --- | --- |
| [Repository settings](#repository-settings) | When a branch rule or a repository setting is in question |
| [Staff sign-in: Zitadel tenant](#staff-sign-in-zitadel-tenant) | Once per environment, before that environment's staff can sign in for real |
| [Domain binding](#domain-binding) | Once, at the end of M1 before launch |
| [Legal document version](#legal-document-version) | Whenever an approved privacy, terms, or declaration version changes |
| [Deploy a release](#deploy-a-release) | Every merge to `qa`, and every promotion to `main` |
| [Release from the phone](#release-from-the-phone) | A release with the PC off — the owner on holiday, GitHub's app in hand |
| [A health check, and the small fixes it finds](#a-health-check-and-the-small-fixes-it-finds) | The owner says «health check», or asks for the site to be faster or steadier: one session does all of it and reports once |
| [Copy an event from production to QA and back](#copy-an-event-from-production-to-qa-and-back) | A change to a live event is to be tried and approved on QA first, then brought back |
| [The database does not answer](#the-database-does-not-answer) | The deep health or an email from Azure says so; kept pages still show, and whatever is made for one person fails |
| [Restoring production's database](#restoring-productions-database) | Rows were deleted or changed by mistake, and the audit trail cannot put them back |
| [The live site on Azure, and the way back](#the-live-site-on-azure-and-the-way-back) | Azure does not answer and the site has to come from Vercel again; or a page here says «Vercel» about what visitors see |
| [An email about the Azure credit](#an-email-about-the-azure-credit) | An email tagged `[sistem]` says that the credit expires, ends, or does not cover something |
| [The domain stops answering](#the-domain-stops-answering) | The site, the backoffice and QA «cannot be found» at once; the monitor on the public name is red |
| [The raffle on race day: drawing the winner](#the-raffle-on-race-day-drawing-the-winner) | An event's raffle is drawn: the numbers, the file for random.org, the winner by number |
| [Google Calendar will not add the calendar again](#google-calendar-will-not-add-the-calendar-again) | Somebody removed or hid the club's calendar, or deleted an event, and the site's buttons now do nothing |


---

## Repository settings

The repository was bootstrapped once (2026-09-02; `DECISIONS.md` §118 keeps the sequence).
What still has to be true, and is checked in Settings when something looks wrong:

- **Branches:** `qa` is the default; `main` is production and accepts the `qa → main` release
  pull request only. Head branches are deleted after merge; squash and merge commits allowed,
  rebase merge off.
- **Rulesets** (`SETUP.md` §4.1, §4.2): on both branches a pull request is required, the
  `docs-check` status (`yarn check`) is required, direct and force pushes and deletion are
  blocked; `main` takes merge commits only. No required approval while there is one
  maintainer — it would make every pull request unmergeable; add it when a second person
  exists.
- **Security:** secret scanning, push protection and Dependabot alerts on (§98).
- **The AI reviewer** reads code, pull requests, checks and logs, nothing else
  (`AGENTS.md` §22). The repository is public, so read access is implicit; were it private, a
  fine-grained token scoped to this repository with `Contents: read` and `Metadata: read`,
  with an expiry, never pasted into a transcript.


---

## Staff sign-in: Zitadel tenant

Run once per environment. Nothing here touches application code — `DECISIONS.md` §26 and
`AGENTS.md` §13.1 are the reasoning; this is the procedure, and it is written to be followed
without reading either.

**Zitadel does not decide who may sign in. `staff_users` does.** Zitadel proves an account is
who it says it is; the allowlist in this application's own database decides whether that account
is staff. An account Zitadel authenticates perfectly is refused if no row invites it. That split
is the whole design, and it is why every refusal below is *our* refusal, not the provider's.

### What exists today

| | |
| --- | --- |
| Instance | `brasov-runners-8iqx8c.eu1.zitadel.cloud` — one instance, both environments |
| Project | **Brasov Runners** — one project, one application per environment |
| QA application | **Brasov Runners QA**, id `389311611728311022`, client `389311611745088238` |
| Production application | **Brasov Runners Production**, id `391132995823612650` |
| Plan | Free. See "What the free tier refuses" below before planning anything on it |

One application per environment, never one shared: the same reasoning `AGENTS.md` §7.3 gives for
two Vercel projects. A shared application means a shared client secret, so rotating it for one
environment breaks the other, and a mistake in QA's redirect list is a mistake in production's.

### Creating an environment's application

Projects → **Brasov Runners** → Applications → **New** → type **Web** → auth method **Basic**.
Then set these, which are identical in both environments:

| Screen | Field | Value |
| --- | --- | --- |
| Settings | Response Types | `Code` |
| Settings | Grant Types | `Authorization Code` |
| Settings | Authentication Method | `Basic` |
| Settings | Refresh Token | unchecked |
| Settings | Use new Login UI | checked |
| Settings | Custom base URL for the new Login UI | **empty** — see below |
| Settings | Back-Channel Logout URI | empty |
| Token Settings | Auth Token Type | `Bearer Token` |
| Token Settings | User roles inside ID Token | unchecked |
| Token Settings | **Include user profile info in the ID Token** | **checked** — see below |
| Token Settings | ClockSkew | `0` |
| Additional Origins | Origins | empty |

And these, which differ:

| | QA | Production |
| --- | --- | --- |
| Development Mode | **on** — only so `http://localhost` is accepted | **off** |
| Redirect URIs | `https://qa.<domain>/api/auth/callback/zitadel`, `https://<the qa app>.azurewebsites.net/api/auth/callback/zitadel`, `https://<the qa provider host>/api/auth/callback/zitadel`, `http://localhost:47821/api/auth/callback/zitadel` | `https://<domain>/api/auth/callback/zitadel`, `https://<the production app>.azurewebsites.net/api/auth/callback/zitadel`, `https://<the production provider host>/api/auth/callback/zitadel` |
| Post Logout URIs | `https://qa.<domain>`, `https://<the qa app>.azurewebsites.net`, `https://<the qa provider host>` | `https://<domain>`, `https://<the production app>.azurewebsites.net`, `https://<the production provider host>` |

Keep the hosts' own names in both lists alongside the club's domain: the server's on Azure, and
Vercel's, the spare (`<the … provider host>` above). They are what still works when DNS has a bad day,
and the first is the one the smoke check and the scheduler call. The team signs in at the server's own
name as at the club's once the site has `AUTH_TRUST_HOST` in place of `AUTH_URL` (`DECISIONS.md` §1133;
the order of that change: `SETUP.md` §51, 3).

**The redirect URI must match what the application sends, character for character.** Add a new
hostname to a Vercel project and you have created a second redirect URI that Zitadel has never
heard of; sign-in from that host is then refused until it is added. That is one of the two
failures below, and it is the reason the order in § Domain binding matters.

### The two settings that cost an afternoon each

**1. "Include user profile info in the ID Token" — tick it.** Without it the ID token carries no
`email` and no `email_verified`. This application's gate has nothing to match, so it refuses,
and the sign-in page says **«Autentificarea nu a mers»** (Auth.js's own "Access Denied" until §1170). That
sentence is the one an uninvited stranger reads, which is deliberate (§19.4: the screen
must not confirm whether an address is staff) and is exactly why the cause is invisible. It has
now cost an afternoon twice, on QA in September and on production the same month. The server log
says `NO_EMAIL_CLAIM` when it happens.

**2. "Custom base URL for the new Login UI" — leave it empty.** It points Zitadel at a
*self-hosted copy of Zitadel's own login application*, not at this site. Empty means Zitadel uses
its hosted login, which is what works. Putting the club's address there sends everyone signing in
to a page that does not exist. To make the sign-in page look like the club, use **Branding** on
the instance or organisation instead — logo, colours, background, free, and it leaves the URL
alone.

### Wiring the environment

Four variables, from the application's own screens. The issuer is the instance, identical
everywhere; it is on the application's **URLs** screen, without a path.

```text
AUTH_ZITADEL_ID      the Client ID from the application header
AUTH_ZITADEL_SECRET  shown once at creation; Actions → Generate new client secret to get another
AUTH_ZITADEL_ISSUER  https://brasov-runners-8iqx8c.eu1.zitadel.cloud
STAFF_AUTH_MODE      provider
```

Set them on that environment's Vercel project. The repository is linked to QA, so production is
addressed through an empty scratch directory rather than by relinking (`SETUP.md` §26):

```bash
npx vercel link --project brasov-runners-production --yes --cwd <empty directory>
npx vercel env add    AUTH_ZITADEL_ID     production --value "<client id>"     --yes --cwd <that directory>
npx vercel env add    AUTH_ZITADEL_SECRET production --value "<client secret>" --yes --cwd <that directory>
npx vercel env add    AUTH_ZITADEL_ISSUER production --value "<issuer>"        --yes --cwd <that directory>
npx vercel env update STAFF_AUTH_MODE     production --value provider          --yes --cwd <that directory>
```

**Order matters.** `src/shared/config/env.ts` refuses to start when `STAFF_AUTH_MODE=provider`
and any of the other three is missing. Setting the mode first does not merely break sign-in — the
next deployment fails to boot, and the whole site is down. Add the three, then the mode.

Variables reach a running application only on a **new deployment**. Before deploying, prove the
combination boots, from the repository root:

```bash
node --import tsx -e "import('./src/shared/config/env').then(({envSchema}) => console.log(envSchema.safeParse({APP_ENV:'production',APP_BASE_URL:'https://example.test',STAFF_AUTH_MODE:'provider',AUTH_SECRET:'x',AUTH_ZITADEL_ID:'x',AUTH_ZITADEL_SECRET:'x',AUTH_ZITADEL_ISSUER:'https://example.test',EMAIL_DELIVERY_MODE:'capture'}).success))"
```

`AUTH_SECRET` is Auth.js's own session secret, not Zitadel's. It is generated per environment and
shared with nothing.

### Zitadel's own emails

Invitations, password resets and verification codes are sent by Zitadel, not by the site, and
from whatever SMTP provider is active on the instance. Since 2026-09-18 that is the club's
Mailgun domain (`SETUP.md` §26 has the values), so a colleague invited from Zitadel gets a mail
from `noreply@mail.<domain>` with the club's reply address. The club's own invitation, with the
numbered steps, follows it about a minute and a half later: the press that asked Zitadel sends
it that gap after Zitadel's answer (`DECISIONS.md` §1021), so "only Zitadel's arrived" a minute
after the press is the order working. If a new colleague reports "no invitation arrived": Default
Settings → SMTP Provider → the Mailgun provider must be the **active** one, and Mailgun →
Reporting → Logs shows the attempt. Deactivate rather than delete
an old provider; the delete confirmation wants the sender name character for character.

### The first administrator

**Insert the first `staff_users` row by hand.** The screen that invites people sits behind the
sign-in it would be granting, so the first row cannot come from the backoffice. One row, the
address lowercased, role `SUPERADMIN`, `zitadel_subject` and `first_signed_in_at` left null:

```sql
insert into staff_users (email, display_name, role)
values ('<the administrator address>', '<their name>', 'SUPERADMIN');
```

Run it with `psql` against that environment's own database, at the address its site reads
(`DATABASE_URL`); both are on Azure since December 2026. Every later
colleague is invited from `/admin/staff` normally.

### Verifying, without guessing

Each step proves one link in the chain, and they narrow a failure to one cause. Run them in
order against the environment's own host.

```bash
# 1. Is the provider configured in the running build at all?
curl -s https://<host>/api/auth/providers

# 2. Does Zitadel accept the redirect URI the application actually sends?
#    A 302 to the login page means yes. An error page names the mismatch.
CSRF=$(curl -s -c /tmp/j https://<host>/api/auth/csrf | grep -o '"csrfToken":"[^"]*"' | cut -d'"' -f4)
AUTH=$(curl -s -b /tmp/j -o /dev/null -w '%{redirect_url}' -X POST -d "csrfToken=$CSRF" https://<host>/api/auth/signin/zitadel)
echo "$AUTH"; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "$AUTH"

# 3. Is the client secret right? invalid_grant/Code.Invalid = yes, the code was fake.
#    invalid_client = the secret is wrong.
curl -s -u "<client id>:<client secret>" \
  -d "grant_type=authorization_code&code=deliberately-invalid&redirect_uri=https://<host>/api/auth/callback/zitadel" \
  https://brasov-runners-8iqx8c.eu1.zitadel.cloud/oauth/v2/token
```

Then sign in for real, and confirm it bound rather than trusting the screen: the row must now
carry a `zitadel_subject` and a `first_signed_in_at`. Both fill together or neither does — a
CHECK constraint enforces it.

```sql
select email, role, zitadel_subject is not null as bound, first_signed_in_at from staff_users;
```

### Diagnosing «Autentificarea nu a mers»

The sentence is **this site's, not Zitadel's** ("The sign-in did not work" in English). Zitadel authenticated the account and
this application's gate refused the result, or the person gave up or took longer than a quarter of an hour. The screen says
nothing more, on purpose. The server log names which refusal:

| Logged | Means | Fix |
| --- | --- | --- |
| `NO_EMAIL_CLAIM` | The token has no `email` | Tick "Include user profile info in the ID Token" |
| `EMAIL_NOT_VERIFIED` | The Zitadel user's address is unverified | Verify it in Zitadel → Users |
| `NOT_INVITED` | No `staff_users` row for that address | Insert it, or invite from `/admin/staff` |
| `EMAIL_BOUND_ELSEWHERE` | The row is already bound to a different Zitadel subject | Deliberate: one row, one account |
| `TEAM_SIGNS_IN_AT_ZITADEL` | A colleague at the members' door | None: the page tells them, and its button is the team's |
| `MEMBER_SIGNS_IN_AT_ENTRA` | A member at the team's door | None: the page points to the members' sign-in |

`npx vercel logs https://<host> --cwd <the linked directory>` reads them.

If the failure happens *before* the login page, it is Zitadel's own error and the cause is in
step 2 or 3 above — a redirect URI or the client secret, not the allowlist.

### What the free tier refuses

Checked 2026-09-17 on zitadel.com/pricing. These are limits, not warnings:

- **Zero custom domains.** Sign-in stays on `brasov-runners-8iqx8c.eu1.zitadel.cloud`. A
  `login.<domain>` needs the **PRO tier at US$100/month** — roughly a hundred times this club's
  entire running cost, for a hostname a volunteer reads for two seconds. It also buys a second
  domain migration every time the club changes domain, since the redirect URIs would follow.
  Decided against; **Branding** gives the club's look for nothing.
- **One administrator.** One person can administer identity. A second needs the paid tier. This
  is the club's real succession risk, not the domain: `BR-BUS-101` requires that no single
  person be the only one able to recover the platform, and today one person is. Recovery for
  Zitadel therefore rests on that account's own recovery, which must be in the password manager.
- **100 daily active users.** Irrelevant at three to five staff, and it counts staff only —
  participants never sign in at all (§10.3).
- **One instance, one day of audit trail.** The audit trail this product relies on is its own
  `audit_logs` table, not Zitadel's, so the one-day retention costs nothing here.

If the free tier ever stops fitting, the alternative recorded in `DECISIONS.md` is Auth.js
against Google or Microsoft directly — free, and natural if the club's nonprofit application
lands and staff already hold club accounts (§56).

### Rollback

Set `STAFF_AUTH_MODE=disabled` and redeploy. The backoffice answers 404 to every staff request —
the same honest state it was in before the application existed. No `staff_users` row is touched,
and no Zitadel configuration needs undoing.

## Domain binding

Run once, at the end of M1, before launch. Nothing here touches application code. If any step requires
a code change, something violated the rule in `AGENTS.md` §8 that `APP_BASE_URL` is the
single source of every absolute URL.

Related: `SETUP.md` §26 holds the hostname table. `BR-REQ-101-02` is the acceptance
criteria for this runbook.

### Prerequisites

- [ ] Domain registered and owned by the Brașov Runners account, not a personal one.
- [ ] DNS management location decided, and access recorded in the password manager.
- [ ] Both Vercel projects running on their default hostnames with green health checks.
- [ ] Two recovery-capable owners have access to the registrar.

### The scriptable half

Most of the binding is one command, so the day the domain exists is a paste of DNS records rather
than an afternoon across five consoles:

```bash
yarn domain:bind production <domain>                                      # dry run: prints what it would change
yarn domain:bind production <domain> --apply                              # canonical: apex + www, www → apex (308), APP_BASE_URL
yarn domain:bind production <second-domain> --alias-of <domain> --apply   # a second domain: apex + www → the canonical (308)
yarn domain:bind qa qa.<domain> --apply                                   # QA, when wanted — see step 1
```

It adds the hostnames to that environment's own Vercel project, sets each redirect on the host,
sets `APP_BASE_URL` for a canonical domain — the single source of every absolute URL the
application emits (`AGENTS.md` §8), which is why nothing else needs editing — and prints the DNS
records to create and the consoles it deliberately does not touch. An alias changes no variable.
It does not redeploy: `APP_BASE_URL` reaches a running application only on a new deployment, and
when that happens is the operator's call.

Needs `npx vercel login` once; every call goes through `vercel api`, so the token the CLI holds is
the token used (`SETUP.md` §26 says why the CLI's credentials file is not read directly). Vercel's
API documents a 400 for a project whose latest production deployment failed; a project with no
deployment at all accepted the club's domain on 2026-09-16. The checklist below is still the
record of what was done, and the steps the script prints are the same ones.

### Step 1 — QA first

Optional. QA works on its provider hostname indefinitely; moving it to `qa.<domain>` rehearses
step 3 but is not a prerequisite for it. If you do it, add the Zitadel redirect URI for the new
host *before* the redeploy that carries the new `APP_BASE_URL`, or QA sign-in is refused until you
do.

- [ ] Add `qa.<domain>` to the QA application and let the provider issue the certificate.
- [ ] Create the DNS record the provider's domain screen asks for. Do not guess the record
      type; use what the screen shows.
- [ ] Set `APP_BASE_URL=https://qa.<domain>` in the QA application environment and restart.
- [ ] Staff authentication QA: add the new callback and post-logout URLs and the new allowed origin. Auth.js derives these from the address the sign-in was opened at (§1133), so this is a configuration change and not a provider one.
      Keep the old entries until step 4.
- [ ] Verify HTTPS resolves and `/api/health` responds.
- [ ] Verify staff login completes end to end.
- [ ] Verify `robots.txt` and the `X-Robots-Tag` header still say `noindex, nofollow`.
- [ ] Send one test registration and confirm the email link points at the new host and works.

### Step 2 — Email

- [x] Add the sending domain in Mailgun and create the SPF, DKIM, and tracking records —
      done 2026-09-18, `mail.<domain>` (`SETUP.md` §26 has the records and the 255-character
      trap).
- [x] Wait for verification — minutes, once the DKIM record was whole.
- [x] Point the Mailgun webhook at the production host — four events, domain-level; the
      signing key is on the production project. A second webhook points at QA.
- [ ] Confirm the production sender name and address match what the club approved
      (`BUSINESS.md` §9).
- [ ] **If the club also wants mailboxes on the domain** — the provider is not chosen yet: a
      nonprofit grant from Google or Microsoft, or Zoho Mail as the fallback (`SETUP.md` §26) —
      split the domain by function so the two never share an MX or an SPF record: the mailbox
      provider takes the apex — its MX, its SPF include, its DKIM — and Mailgun takes a subdomain, `mail.<domain>`, as
      the sending domain. `MAILGUN_DOMAIN` and `EMAIL_FROM_ADDRESS` then carry the subdomain
      (`noreply@mail.<domain>`, so DKIM aligns), and `EMAIL_REPLY_TO` points at the club mailbox
      people should answer to. Configuration only; nothing under `src/` changes.

### Step 3 — Production

- [ ] Add the apex and `www` to the production application and issue certificates.
- [ ] Create the apex and `www` DNS records.
- [ ] Set `APP_BASE_URL=https://<domain>` in the production application and restart.
- [ ] The `www` to apex redirect exists — `yarn domain:bind` sets it on the host when it adds the
      apex; confirm with `curl -sI https://www.<domain>`, which answers 308 to the apex.
- [ ] Staff authentication production: the same callback, post-logout and origin entries, for the new address.

### Switching the canonical domain

Run once, on the day the club moves from one of its domains to the other — `.com` to `.ro`, or
back (`DECISIONS.md` §55). Everything needed is here; nothing below requires reading another
document, and **no application code changes**. If a step here turns out to need a code change,
something has violated `AGENTS.md` §8.

#### What follows automatically, and why

`APP_BASE_URL` is the single source of every absolute URL this application emits (§8), so moving
it moves all of these at once, on the next deployment:

- canonical tags, `hreflang` alternates and Open Graph URLs;
- `sitemap.xml` and `robots.txt`;
- every email action link — built when the message is rendered, not when it is queued, so even
  messages already waiting in the outbox go out with the new host;
- the authentication callback and the Mailgun webhook URL.

Two more things cost nothing by design. **Cookies are host-only** — no `domain` attribute — so the
old host's cookies simply stop being sent; the only effect is that each staff member signs in once
more, and participants hold no session at all. And **the identity provider's own hostname is not
the club's**, so it does not move: the sign-in page keeps the address it has, and only the list of
URIs it accepts changes. That is a direct consequence of staying on the provider's free tier
(`docs/PLATFORM.md`, limit 4); a custom identity domain would add a second domain migration to
every switch.

#### The two commands

```bash
# 1. The new canonical: its apex serves the site, its www redirects to the apex, APP_BASE_URL moves.
yarn domain:bind production <new-domain>            # dry run first — prints exactly what it will change
yarn domain:bind production <new-domain> --apply

# 2. The old one becomes a permanent redirect, so every link ever shared keeps working.
yarn domain:bind production <old-domain> --alias-of <new-domain> --apply
```

Both print the DNS records to create at the registrar. The script never redeploys: `APP_BASE_URL`
reaches a running application only on a new deployment, and choosing when is the operator's call.

QA is the same two commands with `qa` and the QA hostnames, and is worth doing first: it rehearses
the whole thing on a site nobody is reading.

#### What does not follow automatically

- [ ] **Identity provider redirect URIs.** Add `https://<new-domain>/api/auth/callback/zitadel`
      and the post-logout URI `https://<new-domain>` **before** the redeploy, or the first person
      to sign in afterwards is refused. Keep the old entries until sign-in is proven on the new
      host, then remove them.
- [ ] **`PRODUCTION_SITE_URL` in the qa project**, which is what the "this is not the real site"
      banner links to. It is the only variable that names the real site from somewhere else, so
      nothing else corrects it: miss it and QA keeps sending visitors to the domain you just left.
- [ ] **The Mailgun sending domain may stay where it is.** DKIM aligns with the `From` address,
      not with the site's host, so mail sent from a subdomain of the old name keeps delivering
      from the new site. Move it only if the club wants the address to match the site — and if it
      does, that is a fresh domain verification with its own SPF and DKIM records and its own
      propagation wait, so start it days ahead, not on the day.
- [ ] **Search Console**: add the new host as a property and submit its sitemap. Keep the old
      property — it is what reports that the redirect is being followed.
- [ ] **Anything printed.** A race number, a flyer or a shirt carries whichever address was
      current when it went to print, and a redirect cannot fix a QR code somebody photographs in
      a year. This is the reason to decide the final domain before the first print run rather
      than after.

#### Verify

```bash
yarn smoke https://<new-domain>
curl -sI https://<old-domain>            # 308, pointing at the new apex
curl -sI https://www.<new-domain>        # 308, pointing at the new apex
curl -s https://<new-domain>/sitemap.xml | head -5   # every URL is the new host
```

Then sign in as a member of staff, end to end, and send one test registration to confirm the email
link points at the new host and works.

#### Rollback

Run the two commands the other way round and redeploy. Certificates and DNS records for both names
can stay in place — holding two domains is the normal state here, and which one is canonical is
one variable and two redirects.

### Step 4 — Canonical cleanup

- [ ] Confirm canonical tags, `hreflang` alternates, `sitemap.xml`, `robots.txt`, and Open
      Graph URLs all render the new host. Any that do not indicate a literal escaped the
      configuration rule.
- [ ] Confirm production allows indexing and QA still does not.
- [ ] Confirm runner profile pages still carry `noindex, nofollow` and are absent from the
      sitemap.
- [ ] Keep the hosts' own names on Zitadel's two lists (§ Staff sign-in), and remove them from every other allowlist.
- [ ] Decide whether Vercel's default hostnames stay reachable. Recommended: no, otherwise they
      are duplicate content. The server's own name on Azure stays: the jobs, the monitors and the
      team's sign-in use it (§1133), and it tells search engines to keep nothing (§1127).
- [ ] Submit the production sitemap to Search Console.

### Step 5 — Records

- [ ] Update the `SETUP.md` §26 hostname table to the final values and remove the current
      hostname column.
- [ ] Note the binding date and the DNS location in `DECISIONS.md`.
- [ ] Add the domain renewal date and owner to the operations handover in `SETUP.md` §30.

### Rollback

Set `APP_BASE_URL` back to the provider default hostname and restart. Certificates and DNS
records can stay in place. Because no application code references the domain, nothing else
needs undoing.


---

## Deploy a release

Every merge to `qa` and every promotion to `main`. Short, because the parts that used to be
remembered are now enforced — but read the ordering rule once, because it is the only part a
person still has to get right.

Related: `AGENTS.md` §6.3, §6.4, §7.6; `DECISIONS.md` §31.

### The rule that prevents the incident

A push to `qa` starts the Vercel build and the migration workflow at the same moment. Two things
keep the deployed code and the schema from ever disagreeing (`DECISIONS.md` §62):

1. **The build waits for the migration.** `scripts/wait-for-migration.mjs` is the first step of
   `yarn build`: on a production deployment it polls the environment's database until the
   migration the build was compiled against is applied, then builds. New code never goes live
   against an old schema. It applies nothing itself. If the migration never comes — it failed,
   or on production nobody approved it — the build fails after `MIGRATION_WAIT_MINUTES` (20)
   and the previous deployment keeps serving.
2. **Expand and contract never share a migration**, and `yarn migrations:check` refuses one that
   does. While the migration runs and until the new build is live, the *old* code is serving, and
   a drop it still reads breaks it for exactly that long — which is what happened on 2026-09-17.

| The migration | Ships |
| --- | --- |
| Adds a column, table, index, value or constraint, or backfills | In the same release as the code that uses it |
| Drops, renames, changes a type, or makes an existing column NOT NULL | In the release **after** the code that stopped using it, as its own migration, with a `-- contract:` line naming that release |

That is `AGENTS.md` §7.6's expand/contract rule, stated as the thing you actually decide, and the
check is what makes deciding it wrong impossible to merge.

### Deploying to QA

1. **Merge the pull request into `qa`.** That is the whole of it. If the change touched
   `src/db/migrations/**`, `.github/workflows/migrate.yml` applies it to the QA database, and
   the Vercel build waits for it before building, so the new code goes live only once the
   schema is there.
2. **Watch the migrate run** if there was one. It prints the target host, the pending
   migrations, and the head it finished on. A failure exits non-zero, the run is red, and the
   build fails twenty minutes later with a message naming the migration — the previous
   deployment keeps serving throughout.
3. **Smoke it.** The workflow does this automatically where the environment has an
   `APP_BASE_URL` secret; do it by hand otherwise:

   ```bash
   yarn smoke https://<the QA hostname from SETUP.md §26>
   ```

   `ok` is what you want, on Azure from the first minute: the jobs' silence is counted from the
   server's start there (§1132). Anything else, read the report: it names which of the database,
   the schema and the jobs is unhappy. A question nobody answers within fifteen seconds is put
   three times before the site counts as out of reach.
4. **If the schema is behind**, the smoke output says so and names the migration. It should no
   longer happen — the build waits — but a migration applied by hand to the wrong database
   would produce it. Run the migrate workflow for `qa` from the Actions tab, then redeploy.

### Deploying to production

Everything above, plus the gate. `AGENTS.md` §6.4 is the promotion flow; this is the database
half of it.

1. **Confirm QA has accepted the change**, including the migration.
2. **Open the `qa → main` release PR.** Review the complete diff *and the migration plan* — the
   pending list the QA run printed is that plan.
3. **Merge with a merge commit.** Do not squash: §6.4 preserves ancestry.
4. **Approve the migrate run in the Actions tab** if the release carries a migration: the push
   to `main` starts it, the `production` environment holds it for its required reviewer, and
   the Vercel build is waiting for it. Approve within twenty minutes; the build then proceeds by
   itself. Miss the window and the build fails, the old deployment keeps serving, and a
   redeploy from the Vercel dashboard (or an empty commit) after the run is green finishes it.
5. **Smoke production**, and this time without `--allow-degraded` once the schedulers have had a
   tick.

### The first production deployment

Done on 2026-09-17 (`qa → main` #45, `BR-V1.34`) and again on 2026-09-18 (#47, `BR-V1.35`),
in the order § Deploying to production keeps. Two things it added, once: the first
Administrator's `staff_users` row by hand (§ Staff sign-in — there is no other way in), and
the scheduler's two repository secrets (`SETUP.md` §26) with the pinger monitors. What #47
taught: the build waits at most twenty minutes for the migration run to be approved; approved
later, the failed build is redeployed by hand (`vercel redeploy <deployment>`) and nothing was
lost — the previous deployment served throughout.


### Applying a migration by hand

For a one-off — a new environment, a database being repaired — the same script the workflow runs:

```powershell
$env:DATABASE_URL_QA = "<that environment's direct connection string>"
yarn db:migrate:env qa
Remove-Item Env:\DATABASE_URL_QA
```

It prints what it will do before it does it. `production` additionally requires `--yes`.

### What must never happen

- Migrating from the Vercel build command or from application startup (`AGENTS.md` §7.6). A
  destructive migration must never run because somebody requested a page. The build *waits*
  for a migration (`scripts/wait-for-migration.mjs`); it never applies one.
- A drop shipped in the same release as the code change that made it possible.
- A deployment finished without a smoke check. "The build went green" is not "the site works".
- `yarn db:seed` against a deployed database, a new copy's own excepted (`infra/README.md`): it deletes every
  event and translation before re-seeding. Use `yarn db:seed:legal` for the sample legal documents alone.


---

## Release from the phone

(«Release de pe telefon».) The PC is off; a change was made in a Claude Code on the web session
or by a cloud agent, and its pull request into `qa` is open. `.github/workflows/release.yml`
lands it and ships it to production, the same steps `docs/DISPATCHER.md` § Land a batch and
§ Ship do on the PC (`DECISIONS.md` §535). Set up once: `SETUP.md` § 41 — the `SHIP_TOKEN`
secret, the `SHIP_PRODUCTION_URL` variable, the `ship` label, and one dry run.

### Before the press: the pull request carries its release entry

The branch must hold one `.release/<branch-slug>.json` (`.release/README.md`: the § title and
text, the CHANGELOG bullet, the SPECS criteria) and write its own README, SETUP or docs text —
the phone's release refuses an entry that leaves `docsNotes` for a person. The pull request's
`docs-check` run already checks the entry: a red `docs-check` names what is wrong in it. A branch
with no entry is refused ("Nothing to release"); a branch already landed by hand (its CLAUDE.md
carries a newer baseline than `qa`'s) ships as it is.

### The first time: a dry run

1. GitHub app → the repository → **Actions** → **release** → **Run workflow**.
2. **pr**: the pull request's number. **baseline**: leave empty (the next `BR-V2.NN` after
   `qa`'s) or type one, like `BR-V2.18`. Tick **dry_run**. → **Run workflow**.
3. Open the run → **Summary**: the steps, the landing commit, the files it would change and the
   documents' diff. Nothing was pushed or shipped.

### Every release: the label

1. GitHub app → the pull request → **Labels** → tick **ship**, as soon as the pull request is open: the
   release runs every check itself, on the tree it lands, and stops on a red one.
2. The run starts (**Actions** → **release**). It merges `qa` in, lands the entry as one commit
   pushed to the branch, then runs `yarn ship`: the pull request's checks on the landed tree, the
   merge into `qa`, `qa`'s run, the `qa → main` release PR (merged when GitHub's required checks and the house's four
   are green; a Vercel status is never waited on, §703), the production migration approved,
   and production's `/api/health` reporting the new baseline. About a quarter of an hour (eighteen
   minutes on 2 January 2027, before §1197 took two off), and about ten minutes for a change of
   screens alone (below).
3. It ends with a comment on the pull request: "Released BR-V2.NN…" or "The release stopped",
   followed, when ship itself stopped, by ship's reason. The run's **Summary** page says, in a
   table, each step's outcome and ship's minutes. The comment and the label's removal are made
   with the run's own token, so a stopped release loses its label and the label can be ticked
   again (`DECISIONS.md` §658) — a run started by hand under **Actions** has no label to remove.

### A change of screens alone: about ten minutes

There is nothing to choose. The job `tested-tree` reads the change itself (`scripts/screens-only.mjs`,
`DECISIONS.md` §1197): when it only changes words, colours or layout, beside documents and tests, the
release does not wait for the browser tests. They run on `main` once the change is live, and the
closing comment links that run. Everything else, the 18 000 other tests and the build, still passes
before.

- **What keeps the long road:** registrations, emails, the database, the legal texts, who may open a
  page, what a press calls, a shared piece that runs in the browser (every form is made of them), and
  any file the script does not know. The job's log names the files that kept it long.
- **What it costs:** a screen broken in a way only a browser sees stands for some minutes. GitHub
  emails whoever merged that the run on `main` failed.
- **After a red run on `main`** every change waits for its browser tests again, until one there is
  green. Mend it at once; the mend takes the long road and opens the short one. Was it only a flake:
  open the run → **Re-run failed jobs**.

While ship waits for production — first for the baseline production runs, at the end for the new
one — its log says what production answers every two minutes, one of three lines:

- **«no answer for 12 min: TypeError fetch failed — ENOTFOUND …: a name or network failure»** —
  production does not answer at all: its name does not resolve, the connection is refused, or the
  certificate fails. It is not the release: follow § The domain stops answering.
- **«production answers with BR-V2.64-…; waiting for BR-V2.65-…»** — the site is up and runs
  another build. At the end of a release that means the new deployment is slow or failed: open
  Actions → **azure-site** and look at the run on `main`.
- **«production answers but its body carries no baseline»** — something answers that is not the
  application: a parking or hold page, a proxy's error, an empty body. Treat it like no answer.

After an hour (at the start) or twenty minutes (at the end) ship stops with the same words after
«STOP:»; the comment on the pull request carries them too.

If the pull request shows **«This branch has conflicts»**, the label starts nothing — GitHub runs
no `pull_request` workflow while a branch cannot merge into its base, and no run, no summary and
no comment appear. Use **Actions** → **release** → **Run workflow** → the PR's number instead
(dry run off): a run by hand starts regardless, and its first step merges `qa` in by rule.

One release runs at a time, and one more can wait for it; a newer request replaces the one
waiting (GitHub keeps one pending run, the newest) — so release one pull request, then label the
next. A running release is never cancelled by a new request. Only a person with write access can
start one; anyone else's label stops at the first step.

### When it stops

The run's **Summary** says where, in words:

- **Nothing happened at all** after ticking **ship** — no run under **Actions**, no comment: the
  pull request has a merge conflict with `qa` («This branch has conflicts»). Run **release** by
  hand with its number; the merge step resolves the journal, the catalogues and the tests by rule
  and names anything else.
- **A batch's `yarn batch:merge` stopped on README.md, SETUP.md or CLAUDE.md**: two branches
  wrote the same lines of documentation — each branch writes its own index row, section or command
  line, and no rule merges prose, so the stop is by design (`docs/DISPATCHER.md` § Cloud loop).
  A Claude Code on the web session: "resolve the conflict in <file>, keep both sides' lines,
  commit, and run yarn batch:merge again"; then push and tick **ship**.
- **"pull request create failed: … Resource not accessible by personal access token"**: the
  token lacks **Pull requests: Read and write** (`SETUP.md` § 41, step 3). Open the release
  pull request by hand (base `main`, head `qa`), then run **release** by hand with the batch
  pull request's number: it finds that pull request and continues from it.
- **"qa has no scripts/merge-branches.mjs yet"**: the release tooling is not in `qa` yet — this
  one release goes from the PC (`docs/DISPATCHER.md` § Ship).
- **"Set once in … Secrets and variables"** or **"GitHub refused to say what … may do"**: the
  token or the variable is missing or expired — `SETUP.md` § 41.
- **"Bringing the branch up to date with qa stopped"**: a merge conflict no rule resolves (the
  files are named), two branches that took the same migration number, a migration production or
  QA already applied that the merge would move, or a typecheck that fails after the merge. Fix it
  on the branch — a Claude Code on the web session: "merge origin/qa into this branch and fix" —
  then tick **ship** again (the label came off at the stop).
- **"The landing stopped"**: the entry is incomplete, leaves `docsNotes`, names a requirement
  SPECS.md does not have, or a decision placeholder no branch wrote. Fix the entry on the branch
  and tick **ship** again.
- **"docs:check refused the landed tree"**: usually a new file without its README row — add it
  on the branch.
- A stop inside **Ship** before the `qa → main` release merged (a red check, the `qa` run, the
  release PR's checks): the table's last line names the step. If the pull request already merged
  into `qa`, running **release** again with its number continues from there — a merged pull
  request ships `qa` as it is.
- **"production never reported …"** (at the start, step 1): nothing has merged yet. The words
  after it say which case (above, under § Every release): no answer → § The domain stops
  answering; another build → the **azure-site** run on `main`. Once production answers with the
  baseline `main` carries, tick **ship** again — the label came off at the stop.
- **A stop after the `qa → main` release merged** — the migration's or production's; the table
  lists the step «migration», and the comment says «The release is already in main»
  (`DECISIONS.md` §658). **Never tick ship again, nor run release again**: a second run takes its
  starting baseline from `main`, which is now the new one, waits an hour for a baseline production
  does not run, and stops with a second «The release stopped» for a release that went out. Instead:
  - **the migration** («no migrate.yml run appeared», «was still … after an hour», «ended
    failure; production still runs the previous build»): the summary names the run. Fix the
    migration, or approve and re-run **migrate** on `main` by hand (Actions → the run → **Review
    deployments** / **Re-run jobs**); then, if production's build gave up waiting for the
    migration, run its **azure-site** run on `main` again, and redeploy Vercel's newest, the spare;
  - **the migration still «Waiting» although the run's log says «approved migration run …»**
    (2026-10-06, BR-V2.72): the `Production` environment does not count an approval by the person
    whose push started the run, and the release token acts as that person. On the run's page
    (desktop view), **Start all waiting jobs** → tick Production → **I understand the consequences,
    start deploying** runs it with the administrator's bypass; the migration is the one QA already
    ran. Then the production build that gave up waiting needs a new deployment: Vercel →
    **Redeploy**, or the next change merged into `main`;
  - **"production did not report … in time"** (step 7): no answer → § The domain stops
    answering; another build → open Actions → **azure-site** → the run on `main`, fix what stopped
    it and run it again.

  Either way the release is done once `/api/health` reports the new baseline.

Never push to `qa` or `main` by hand from the phone: the release PR and the production migration
are the run's to open, merge and approve.

## A health check, and the small fixes it finds

(«Health check».) The owner says it in two words, or asks for the site to be faster or steadier.
One session does all of it and reports once, at the end: he is not asked which fix to build, nor
whether to release what is green (`DECISIONS.md` §1141; the owner, 2026-12-27: «you require too much
input from my end… this is supposed to be a vibecoded project»).

### What still needs his yes

Only these, each asked in one line while the rest of the work goes on:

- anything that can cost money, and stopping, restarting or resizing anything on Azure;
- the database's structure, deleting data or a backup;
- a legal text, and sending an email;
- a made-up registration or a load test on the live site.

### 1. Check, and change nothing

| What | How |
| --- | --- |
| Both sites answer | `yarn smoke` with the site's address, or `/api/health?deep=1`, once each |
| Failed runs | `gh run list --limit 300 --json workflowName,conclusion,createdAt`, then the red ones' logs |
| Azure: the alerts, the day's backup, a week of the servers | with the club's own `az` profile (`docs/AZURE.md` § Access), never another: `az monitor metrics alert list`, the alerts that fired, `az postgres flexible-server backup list`, `az monitor metrics list` for the two sites, their plans and the two databases |
| The database | `yarn db:sizes --env production`: read-only |
| Security | `yarn npm audit --all --recursive`, and the repository's Dependabot alerts |
| Dead code | `node scripts/unused-exports.mjs`, and a package no file imports |
| Speed | the list, the calendar, one event's page and the gallery, in both languages, in the suite's Chromium at 360 × 740 and three device pixels per CSS pixel: the bytes by kind, the requests and their hosts, the largest content and what it is, and the page's width at 320 and at 360 pixels |

Say what could not be checked.

### 2. Measure each candidate on the live page, before building it

A guess about speed is not a finding. Before any design, put the change into the live page in the
browser and time it: Playwright's `page.route()` on the document, `route.fetch()`, the HTML
rewritten exactly as the change would write it, `route.fulfill()`; a behaviour is held back by a
script added with `addInitScript`. Only GETs reach the site, and a browser a program drives is not
counted in «Vizitatori» (`src/modules/site-visits/domain/view.ts`).

- Two lines, both with the processor four times slower: 1.6 Mbit/s with 150 ms, and 9 Mbit/s with 60 ms.
- Five to seven loads of each variant, the variants taking turns and the order rotated; the medians
  and how far the loads differ among themselves.
- A quiet computer: another project's test run doubles every figure.
- Time the thing itself (an `elementtiming` attribute on it) beside the largest content, which can be
  another element from one variant to the next.
- What a visitor could see change is shown to the owner as it is: the real pictures side by side, at
  the phone's size and magnified.

The first time (§1141) this dropped the most obvious candidate, the list's first picture asked for
eagerly, before a line of it was written.

### 3. Build what measured better, drop the rest

Every candidate that is small, safe and measured better is built: there is no question about which.
One change, one commit, the smallest that works, no new package; its test fails without it;
`yarn vitest run --project guards` and the pre-commit hook on every commit, the whole suite once at
the end; an e2e spec it touches runs on both projects against a production build. What did not
measure better is dropped, and written into the release entry with its numbers, so that nobody
builds it again unmeasured.

### 4. One pull request, released when it is green

All of it is one branch, one release entry and one pull request into `qa`: a deployment of
production is a slow moment for whoever is on the site. When its checks are green, tick **ship**
(§ Release from the phone), without asking. After the release, measure the live pages again.

### 5. One report

Short and plain, with one small table: what changed, with its before and its after; what was
dropped, and why; what it costs; whether both sites answer `ok`; and the one next thing worth
doing. A decision taken for the owner is named there, never asked in the middle of the work.

### What it cost the first time

Four fleets of agents in one evening spent the five-hour usage limit and cut the last one off in
the middle of its task. Agents are for the critique of a design and the review of the finished
branch; a round of small corrections is done by hand.

## A red backstop run (scheduled-jobs)

`.github/workflows/scheduled-jobs.yml` runs four times a day (01:17, 07:17, 13:17, 19:17 UTC) and is the only automatic
watch over production's jobs and outbox (§874). It reads `/api/health?deep=1` **before** it pokes the two job endpoints
(a poke records a ping, which would hide a dead pinger), pokes anyway, and judges at the end in the «Verdict» step
(`scripts/backstop-verdict.mjs`). GitHub emails the owner when it is red. Read the `::error::` line of that step:

- **«job … is stale» / «failing» / «never_run»** — the pinger (cron-job.org, `SETUP.md` §40) has stopped calling, or
  the job fails. A release or a restart is no reason since §1132: a server that has just started counts the silence from
  its start. `registration-maintenance` stale between 03:05 and 04:00 in Brașov is the known nightly gap and does
  not turn the run red. What to do: open the pinger's monitors for that environment (disabled, failed, wrong secret?),
  fix or re-enable them; the pokes of this very run already did the due work. **Do not judge the pinger by re-running
  the workflow:** its own pokes record pings, so a re-run within 35 minutes by day (125 at night) reads green whether the
  pinger is alive or dead. Judge it by the pinger's own history on cron-job.org (calls in the last hour or two, each
  answered 200), or by the `last ping` time in the error line compared with this workflow's own run times — a ping
  between two backstop runs came from the pinger. If the pinger is fine, read `/devs` → Stare for the job's last error.
- **«email outbox is stalled»** — a message is deferred by the provider's allowance, overdue or failed
  (`modules/notifications/health.ts`). Open `/devs` → outbox: deferred rows go at the allowance reset, overdue rows mean
  the outbox job is not running (the pinger, as above), failed ones need «Reîncearcă emailurile eșuate».
- **«database does not answer»** — § The database does not answer, below. The line goes on to speak of Neon's quota, which stops
  neither site since 2026-12-24; for the same reason its «Neon budget» reads «unknown», and that is right.
- **A `::warning::` «production is not configured»** is not red: `PRODUCTION_APP_BASE_URL` or `PRODUCTION_JOB_SECRET` is
  empty and nothing is watching or poking production — `SETUP.md` §40 step 3.

## The database does not answer

Both databases are on Azure Database for PostgreSQL, QA's since 2026-12-17 and production's since 2026-12-24 (`docs/AZURE.md` Part 2). There
is no monthly quota there and nothing sleeps, so there is nothing to raise and nothing to wake: a database that does not answer is down, full, or
refuses the address it is asked at. What it looks like: `/api/health?deep=1` names the database, kept pages still show while the backoffice, a sign-in
and a registration fail, and for production Azure emails the owner («Baza de date nu raspunde», «Baza de date se umple», «Baza de date are
prea multe conexiuni»: `infra/alerts.bicep`).

1. **Look at the server.** Azure Portal, through the club's own tenant (`docs/AZURE.md` § Access) → `psql-brasovrunners-production-polandcentral`, or
   QA's, `psql-brasovrunners-qa-northeurope` → «Overview»: does it run? «Resource health»: is the trouble Microsoft's? Then there is nothing to do but wait.
2. **Is it full?** The same page → «Metrics»: storage (at 95% the server only reads, though it grows by itself before that), active connections (the
   site may open ten, the server takes 35), memory.
3. **Restart it**, when it runs and still does not answer: «Overview» → «Restart». It keeps its place. **Never «Stop», and never another size, on production's
   server:** Warsaw had no room for another one in December 2026, so a server that lets go of its place may not get it back.
4. **«password authentication failed»**: the address is not the database's own any more. Two places hold it and both must say the one kept in the club's key
   vault (`docs/AZURE.md` Part 6): `DATABASE_URL` in the site's settings (App Service → the app → Settings → «Environment variables»; saving starts the site
   afresh by itself) and `DATABASE_URL` in GitHub's environment of the same name, which the migrations use. The migration's own log says to copy it from
   Neon: those words are older than the move.
5. **It answers, and what it holds is wrong**: § Restoring production's database, below. **It is gone altogether**: `infra/README.md` § If something ever has to be
   made again.

Then finish what failed: the run of `migrate.yml` or of **azure-site** once more, and the label `ship` again if a release stopped.

## Neon suspended a project

**Neither site reads Neon since 2026-12-24**, so this stops nothing of the club's: for QA or for production, § The database does not answer,
above. What follows is for a deployment whose database is on Neon.

What it looks like: every query refused with `53000 Your account or project has exceeded the quota`; a migration run
that stops with it (printed by `scripts/db-error.mjs` since §868, with what to do); the environment's job endpoints
answering 500; `scheduled-jobs.yml`'s «Verdict» step red (its `::error::` names the database or the Neon budget). It happened to QA on 2026-10-28: 30 CU-hours used, and
Neon suspends a project at its monthly compute quota until the next period (`SETUP.md` §40).

1. **Confirm it.** `GET https://console.neon.tech/api/v2/projects/<project id>` with the environment's `NEON_API_KEY`
   (`.env.local` for QA, the Vercel project for production): `settings.quota.compute_time_seconds` against
   `compute_time_seconds`. Equal or above — that is it.
2. **Raise the quota** — only the project concerned: `PATCH` the same address with
   `{"project":{"settings":{"quota":{"compute_time_seconds":<new seconds>}}}}` (3 600 a CU-hour). The owner decides the
   number; QA has had 216 000 (60 CU-hours) since 2026-10-28.
3. **Lift the suspension.** Raising the quota alone does not: `POST …/endpoints/<endpoint id>/start` keeps answering
   «quota exceeded». Set the quota to `0` (no limit), start the endpoint, then set the quota back to the number of
   step 2 at once — Neon's own documentation names this reset (consumption limits).
4. **Finish what failed**: re-run the failed `migrate.yml` run (`gh run rerun <id> --failed`), redeploy the
   environment's newest Vercel deployment if its build gave up waiting, and tick `ship` again if a release stopped.

## Restoring production's database

When: rows were deleted or changed by mistake (a bad script, an erase of the wrong registration), and the audit trail cannot put them back. Azure
brings back any moment of the last 14 days **in a new server** and leaves the live one as it is; what was lost is then carried over. Nobody has rehearsed this
yet (`docs/OWNER-TODO.md` item 22): do it once on a quiet day.

1. **Pick the moment**, in UTC, just before the mistake, from the audit log or the registrations' history. Earlier is safer than later, and more than 14 days
   ago is gone.
2. **Ask for the new server**, with the moment and a name that says what it is, in Git Bash on the club's own profile (`docs/AZURE.md` § Access):

   ```bash
   export AZURE_CONFIG_DIR="$HOME/.azure-brasovrunners"; az account set --subscription "$AZURE_SUBSCRIPTION_ID"
   az postgres flexible-server restore -g rg-brasovrunners-production -n psql-brasovrunners-restore-check \
     --source-server psql-brasovrunners-production-polandcentral --restore-time "<YYYY-MM-DD>T<HH:MM:SS>Z"
   ```

   Warsaw may have no room for it («RegionalAllocationFailed», `docs/AZURE.md` Part 2 § Production's region): ask again later. The live server is not touched
   either way.
3. **Let yourself in.** The new server does not get the old one's firewall rules: portal → the new server → «Networking» → your own address, alone.
4. **Check it with a read-only count**: only `SELECT`, as in step 4 of § Restoring production from Neon's history, below, compared with `/admin` as it stood.
5. **Bring the rows back, or switch**: step 5 of the same section, with this server in place of the branch. Those rules are the allocator's and the law's, not
   the host's, so they hold here word for word. To switch, the new server first needs the old one's firewall rule, or the site cannot reach it.
6. **Delete the new server the same day**, and read its name twice first: in the list it stands beside the live one. It is billed by the hour, and it holds
   people's data that production may since have erased.

## Restoring production from Neon's history

**Until 2026-12-24.** Production's data is on Azure since then (§ Restoring production's database, above), and Neon only holds the old copy, locked, until it is
deleted by 2027-01-07. Steps 4 and 5 still hold for both; the rest is for a deployment whose database is on Neon.

When: rows were deleted or changed by mistake (a bad script, an erase of the wrong registration), and the audit trail cannot
put them back. **Never restore over production**: a restore in place rewrites the live database, including every
registration taken since the moment you restore to (Neon may keep a backup branch of the state it replaced; unverified, see below, and not a reason to try it). Restore to a **new branch**, look at
it, and only then decide what to bring back. Nobody has rehearsed this yet (`SETUP.md` §25, §30 stay open;
`docs/OWNER-TODO.md` item 22): do it once on a quiet day.

**Check against Neon's documentation — still open.** The steps follow Neon's pages on branch restore, point-in-time
branching and the restore window. On 2026-11-01 the build and review sessions could not reach neon.com or neon.tech (the
network allowlist refuses both), so the labels below are from memory and **neon.com must be allowed for a session that
re-reads those three pages, then this paragraph replaced with the pages' names and the date read**. Two points are
especially unverified: the default versus the maximum restore window per plan, and whether an in-place restore keeps a
backup branch. Until then, read the console against this text on the first rehearsal.

1. **How far back can you go.** In the Neon console open the production project (not QA) → **Settings** → the storage /
   restore-window setting ("Restore window", the history Neon keeps; read the plan's default and its maximum in the console, not here). A moment older
   than the window cannot be restored. The history is billed ($0.20/GB-month of changes retained, `docs/PLATFORM.md`), so the
   club keeps it short; if the loss is older than the window, stop here and say so.
2. **Pick the moment.** Just before the mistake, in UTC, from the audit log or the registrations' history. Earlier is safer
   than later; you only lose what you do not bring back.
3. **Restore to a new branch.** Production project → **Branches** → create a branch from the `production`/default branch with
   the option to take **past data** ("a point in time"), the date and time from step 2, and a name that says what it is
   (`restore-check-<date>`). Do not use the in-place **Restore** action on the default branch. Wait until the new branch
   shows an endpoint.
4. **Check the branch with a read-only count.** From the branch's **SQL Editor** (or its connection string in a local `psql`
   that you close afterwards, never written into a file): `SELECT count(*) FROM registrations;` and, for the moment
   in question, the same count with the event's id, compared with `/admin` as it stood. Only `SELECT`. The branch is a
   separate database with its own endpoint, so nothing here touches production.
5. **Bring the rows back, or switch.** *Rows:* a copy bypasses the allocator, so it must take the allocator's lock and
   re-count, exactly as a registration does (`AGENTS.md` §10.6). (a) Never bring back a row whose erasure the audit trail
   records (at the person's request) or that the retention job removed: the branch holds data erased since the moment
   chosen, which is also a reason to delete it the same day. (b) Bring each registration's dependent rows (declaration
   acceptance and the rest) with it, or none of them: a confirmed row without its signed declaration is forbidden.
   (c) Mechanism, in two halves. First, copy from the branch into **staging tables on production** — one `psql` per
   connection, the two connection strings in the shell environment and never in a file:
   `psql "$BRANCH_URL" -c "\copy (SELECT … ) TO STDOUT" | psql "$PRODUCTION_URL" -c "\copy restore_stage_<table> FROM STDIN"`,
   one pipe per table, into tables created for this (`CREATE TABLE restore_stage_<table> (LIKE <table>)`). Nothing live
   has changed yet. Second, **one transaction on production** that locks the event row the way the allocator does
   (`SELECT … FROM events WHERE id = … FOR UPDATE`), re-counts the event's counted places, inserts a held or confirmed
   registration only into a counted free place — anything else goes back through the staff verbs («Adaugă pe lista de
   așteptare», «Trimite-i oferta») —, inserts each registration together with its dependent rows from the staging tables,
   and commits, or rolls back as a whole. Then drop the staging tables, re-check the event's counted places on `/admin`,
   run `yarn smoke` on production, and write what was brought back, and why, into `docs/OWNER-TODO.md` item 22. If that is
   more than a few rows, close the event's registrations while you do it. *Switch:* only if the whole database is damaged;
   it means pointing `DATABASE_URL` in the live app's settings on Azure, on the production Vercel project (the spare) and
   in the GitHub `production` environment to the branch's connection strings and redeploying, which loses everything
   written since the moment chosen — an owner's decision, not a reflex.
6. **Delete the branch.** When the rows are back and checked, Branches → the restore-check branch → **Delete**. A forgotten
   branch keeps computing and storing, and bills, and holds personal data that production may since have erased.

Record the date, the moment restored to, what was brought back and what the console really said in `docs/OWNER-TODO.md`
item 22, and then tick `SETUP.md` §25 and §30.

## The live site on Azure, and the way back

Since 2026-12-24 at 07:41 both sites answer from Azure (`docs/AZURE.md` Part 3), and since 12:14 that day both databases are there too (Part 2). Vercel is the
spare. So where a page here says Vercel about what visitors see, read Azure: the deployment is the run of Actions → **azure-site** on
its branch, and «redeploy» is that run once more; a variable is changed among the app's settings, and on the Vercel project too, so
that the spare keeps up. Never `az webapp restart`: it leaves a gap of a minute and a half (`SETUP.md` §51).

**One address that never finishes loading, while the others answer** (the race's page, on 2026-12-28, after a release): a kept page is drawn
once for everybody, and that drawing waits for something that does not come. An event's page opened with `?lista=1` after its address is drawn
apart; if it answers, the page's data is well. Since §1148 such a wait ends by itself in fifteen seconds. One that lasts is a new fault: «redeploy»
draws every page anew.

**The way back**, for the day Azure's web server is down and the database answers, on the owner's word. **Until 23 January 2027 there is
none for free:** Vercel has switched its copies off (402, `DEPLOYMENT_DISABLED`) and builds nothing («Account is blocked.»), so it takes a month of Pro first,
$20. Then, or afterwards:

1. **`DATABASE_POOL_MAX=3` on the production project there**: once is enough, and it is best done as soon as Vercel opens again, not on the day it is needed
   (while it is switched off it refuses a new setting). The new database's address, `DATABASE_URL`, is there since 2026-12-26.
2. **Redeploy that project**, because each host keeps its own drawn pages.
3. **Put the two old records back** at the registrar (`SETUP.md` §26), and the jobs' old addresses on cron-job.org and on GitHub (`SETUP.md` §40); all of
   them stand together in the club's private plan of the move.

The records live 30 seconds, so with step 1 already done it is minutes; after 2027-02-15, when Vercel's own certificates end, some of them without HTTPS.
The spare is no help when it is the database that is down, because both hosts read the same one: § The database does not answer.

## An email about the Azure credit

(«Creditul Azure…», «Azure: …», tagged `[sistem]`.) Both sites and both databases are paid from the credit Microsoft gives the club each year (`docs/AZURE.md`
Part 6). **Nothing stops when it ends: Azure charges the card.** The live site looks at it once a day, at the maintenance job's first run after 08:00 club
time, and writes to everybody who may open «Setări» → «Costuri» (`DECISIONS.md` §1136). The first card there says the same words for as long as they are true.

| The subject | When it comes | What to do |
| --- | --- | --- |
| «Creditul Azure expiră …: trebuie reînnoit» | from the first day it can be renewed, then 21, 14, 7, 3 and 1 days before the last one, and on it; once renewed, never again that year. Once that day has passed and Azure has not been read since, it says «Ultima zi a creditului Azure a trecut: verifică dacă e reînnoit» | renew it, a few minutes and only by hand: `SETUP.md` §52, step 4 |
| «Creditul Azure a expirat: acum plătește cardul» | its last day has passed; once a month while it stays so | the same, at once; if «Renew Now» is no longer there, a new credit from Microsoft's support for nonprofits |
| «Creditul Azure s-a terminat: acum plătește cardul» | nothing is left of it; once a month while it stays so | switch off what the site does not need (below), and ask for the next credit from the day the email names |
| «Creditul Azure e pe terminate: …» | less than three months are left, at what this month or the last one costs; once for each whole month left | the same page and the same care |
| «Azure: luna aceasta se îndreaptă spre …» | the month heads above €60, the budget's own figure; once a month | the email says how much went on the live site, on the test site and on anything else: switch off what nobody expected (below). The credit pays it, and ends sooner |
| «Azure: creditul nu acoperă …» | two mornings in a row, what Azure has not invoiced yet was more than the credit will pay, by over €5 and a tenth of it; once a month while it lasts, and again when it starts again | usually an Azure Marketplace product or a support plan, which no credit pays |
| «Site-ul nu poate citi creditul Azure», or «… nu poate citi din Azure …» for a part of it | all three readings, or that part, have not been answered for three days | the card says which and why; the words are in `SETUP.md` §52, step 3 |

**Where to look, and what never to switch off.** Azure Portal, through the club's own tenant (`docs/AZURE.md` § Access) → Cost Management → «Cost analysis», by
resource group. Whatever is under `rg-brasovrunners-production` is the live site: **its database server is never stopped and never resized**, because
Warsaw may have no room to give it back (`docs/AZURE.md` Part 2). `rg-brasovrunners-shared` is never removed either: it holds the safe copy of
the club's keys and the members' sign-in directory, and only the test site's server in it, `asp-brasovrunners-polandcentral`, may go, with that site. What
costs on its own is `rg-foto-ai-us`, by the picture.

**One email per person per alert.** The day's look is `lookedAt` in the `platform_settings` row `azureCredit`, which only the live site has, beside each part as it
was last read; the outbox refuses a second email with the same key (`azure-credit:<the alert>:<staff id>`). A look Azure did not answer is made again
the next morning, not at the next run.

## The domain stops answering

(«Domeniul nu mai răspunde».) The club's name does not resolve, or does not reach its host, while
the deployments behind it run on: the database, the outbox and the functions are fine, nobody can
find them by name (`DECISIONS.md` §659). The names are in `SETUP.md` §26's table; below, `<domain>`
is the club's `.com` and every time is UTC. The setup that keeps such an hour cheap — the contact
mailbox, the renewal, the monitors on the address no registrar can hold — is `SETUP.md` §26 and
§40.

### What it looks like

- **A browser says the server cannot be found** (`DNS_PROBE_FINISHED_NXDOMAIN` in Chrome, «Server
  Not Found» elsewhere) for the public site, the backoffice and QA at once: the apex, `www`, `qa.`
  and the `mail.` subdomain are one zone, and they go together. Mail from `mail.` fails its SPF and
  DKIM checks at the receiving end, and every link in an email names the dead host.
- **Not everybody sees it at once.** A phone or a network whose resolver cached the name keeps
  showing the site for up to two days (the `.com` delegation's cache), while new visitors see
  nothing; after the fix, a resolver that cached the «no such name» keeps it for up to fifteen
  minutes. One person who sees the site proves nothing, either way.
- **cron-job.org emails** a failed «brasovrunners PROD health» (and «QA health»): the monitors on
  the public name. The monitors on the hosts' own addresses (`vercel.app`, `azurewebsites.net`) stay green (`SETUP.md` §40) — that
  pair, one red and one green, is this runbook's case.
- **Ship's wait** prints «no answer for N min: TypeError fetch failed — ENOTFOUND …: a name or
  network failure», or «production answers but its body carries no baseline» when the registrar
  serves a hold or parking page in the site's place (§ Release from the phone).

### Two minutes from a phone

1. **Is the site alive?** Open `/api/health` on production's own address on Azure, the one its jobs call
   (`SETUP.md` §40; QA's is beside it), which no registrar can hold. It answers with a `build` and a
   baseline → the site is alive and **the name is the problem**: go on; meanwhile the team can sign in and
   work at that same address, once the site has `AUTH_TRUST_HOST` in place of `AUTH_URL` (`SETUP.md` §51, 3);
   with `AUTH_URL` still set, the sign-in goes back to the club's name (§ Staff sign-in). It does not answer either
   → not this runbook: Azure's status page, the last **azure-site** run on `main`, and § The live site
   on Azure, and the way back.
2. **Is the name in the registry?** dnschecker.org → `<domain>` (the apex) → type **A** →
   **Search**.
   - **Red everywhere** → the name is gone from the registry: the registrar. Causes 1–3 below,
     in that order.
   - **Red in places, green in others** → propagation: records or nameservers changed in the last
     hours, or a hold lifted minutes ago. Recheck in fifteen minutes; if nobody changed anything
     and nothing was lifted, read it as red everywhere.
   - **Green everywhere**, with the address in `SETUP.md` §26's table → the name is fine and what
     fails is your own network's cache: switch the phone to mobile data, or wait fifteen minutes.
     Green everywhere and still nothing on mobile data → cause 6, the host.
3. **Since when, and do the jobs run?** cron-job.org → each job → **History**. The health monitor
   on the public name dates the start to the hour. The job pings and the host's own (`vercel.app` or `azurewebsites.net`) health
   monitor green → the jobs run and the outage grace (below) is watching the name; the job pings
   red too → they still call the public name, and nothing runs until it is back (`SETUP.md` §40
   moves them).
4. **From a computer, if one is at hand:** `dig +norecurse @a.gtld-servers.net <domain> NS` asks
   the `.com` registry itself. An answer naming the registrar's nameservers → the registry is fine,
   look at the zone (causes 4–6); `NXDOMAIN` → a hold or an expiry, whatever any phone shows.
   lookup.icann.org → `<domain>` shows the domain's status: `clientHold` or `serverHold` is a hold.

### The causes, likeliest first, and the fix for each

1. **The registrar's hold for the ICANN contact verification.** ICANN requires the registrant's
   email address to be verified within **15 days** of the registration and of every change of the
   registrant contact; unverified, the registrar suspends the domain (`clientHold`), the registry
   stops publishing it, and the records stay exactly as they were. The email comes from the
   registrar's verification service, not from the registrar's own name, and often lands in spam.
   Fix: search the contact mailbox (`SETUP.md` §26) — inbox, **Spam**, **All mail** — for the
   verification email and click its link; no email, or the link expired: the registrar's control
   panel → the domain → resend the verification, then click. The hold lifts at the registry within
   minutes; resolvers that cached the «no such name» answer keep it up to fifteen minutes more.
2. **The yearly renewal.** The expiry is in `SETUP.md` §26 (2028-09-16); once
   `DOMAIN_REGISTERED_ON` is set, «Sarcini» turns amber 90 days before it, and from 30 days before
   it `/api/health` answers 503 on every host, so the monitors alarm. Auto-renew fails on an
   expired or refused card; the domain expires and the registrar parks it (a parking page: «carries
   no baseline») or holds it. Fix: the control panel → renew, update the card; then raise
   `DOMAIN_RENEWAL_YEARS` wherever the site runs (`SETUP.md` §26) and redeploy. Past the registrar's grace period a
   redemption fee applies, so the day it is seen, not later.
3. **An unpaid invoice** at the registrar — another service on the same account — can suspend the
   account's domains. Fix: pay it, and ask the registrar's support to lift the suspension.
4. **A nameserver change.** Someone changed the domain's nameservers away from the registrar's
   `ns1`–`ns4` (`SETUP.md` §26), and the new ones hold no zone. dnschecker red in places, then
   everywhere. Fix: put the registrar's four back; a nameserver change propagates for up to two
   days.
5. **A deleted zone or record.** The registrar's Zone Editor lost the apex `A`, a `CNAME` or the
   whole zone: the registry answers (step 4 above), the name has no address. Fix: enter the records
   again from `SETUP.md` §26's table (TTL 30) and §35's for `mail.`.
6. **The host's own configuration.** The name resolves to Azure and Azure refuses it. The portal → the
   production app → **Custom domains**: each name is there with its certificate; one that is missing is
   added back with it (`SETUP.md` §51, 7). A «certificate failure» in ship's line: the same page; Azure
   renews its own while the name points at it. On the spare the page is Vercel → the production project →
   **Settings** → **Domains**, and «Invalid Configuration» there is ordinary while Azure answers.

### What the platform does meanwhile, and what is left to do after

Nothing is lost: registrations, the desk and the outbox keep their data, and anybody whose
resolver still has the name keeps using the site. What a name outage does to the participants is
run their deadlines — an address link, a declaration hold, a waiting-list offer, an invitation, a
family form — while nobody can reach the page that keeps them. **The outage grace**, its own
decision in this release (`docs/PLATFORM.md` § When the name is gone), stops that clock:

- **While the name is gone**, if the job pings call the hosts' own addresses (`SETUP.md` §40),
  the maintenance job sees the name fail twice ten minutes apart, holds every running deadline
  still and emails the Administrators «Site-ul nu se găsește după nume». If the pings call the
  public name, no job runs at all and the grace sees the silence at the first run after.
- **After**, the Administrators get «Site-ul nu a răspuns o vreme: termenele au fost prelungite»: how long, what was moved,
  and each claim that lapsed and could not be revived (its place was taken, or the platform had
  already expired it). «Sarcini» shows «Site-ul de negăsit: ceasul termenelor» in red until every
  one is handled. **That email is the list to work from:** under its bold line it names each claim
  not revived — the person, the event, what it was — with a link to its page in the backoffice, and
  under the list one sentence per kind with the verb its state has now. Without the email the list
  is incomplete: «Înscrieri» → the event and state **«Expirată»** → **Filtrează** finds the lapsed
  offers, declaration holds and address links (their history on the registration's page carries
  «Nereluat după întreruperea site-ului…»); a family's reservation is still awaiting its address,
  with the same history line; an expired invitation's line is in the event's own history; a place
  held for a family form has no row at all. Ask any Administrator for the email before relying on
  this. (The «Până când» column shows no deadline for an expired registration and does not sort by
  its expiry.) For each, as the email says it:
  1. **A lapsed offer, declaration hold or address link** — the registration is «Expirată», and no
     verb seats an expired row: the person registers again (or the staff use «Adaugă înscrierea»),
     and once they wait, **«Trimite-i oferta»** seats them (an Administrator; one supplementary
     place when none is free, confirmed and audited).
  2. **A family reservation** cleared while the address waited — the address is still unconfirmed:
     **«Dă-i un loc acum»** on that registration seats them, with one confirmed supplementary place
     when none is free.
  3. **An expired invitation** cannot be re-sent («Retrimite» is for an open one): send a new one to
     the same address from «Trimite invitații».
  4. **A place held for a family form** is nobody's registration yet: the person fills in the form
     again.
- `/devs` → Stare shows what the name answered at the maintenance job's last real run and the last
  three windows.

### A release during such an hour

Ship's first step waits **60 minutes** for production to name the baseline `main` runs, by the
public name; while the name is gone it waits the full hour and stops. Ship's lines say which case
it is (§ Release from the phone).

- **A STOP before the `qa → main` release merged** (the start, «production never reported …»):
  nothing merged. Once `/api/health` on the domain answers with a baseline, tick **ship** again on
  the pull request, or **Actions** → **release** → **Run workflow** with its number.
- **A STOP once the release is in `main`** (the comment says «The release is already in main»):
  **never tick ship again**. § When it stops says what instead — the migration's run, or the
  **azure-site** run on `main` — and the release is done once `/api/health` reports the new baseline.

### The worked example: 2026-10-03

| UTC | What happened |
| --- | --- |
| 2026-09-16 | The domain is registered. The registrar's verification service sends the ICANN contact verification to the registrant mailbox; it lands in spam and is not seen. |
| 2026-10-03, about 11:04 | The registrar puts the domain on hold for the unverified contact. The `.com` registry answers «no such name»; the public site, the backoffice, QA and the `mail.` subdomain go with it. |
| about 12:02 | The hourly health monitor on the public name fails and cron-job.org emails. cron-job.org's job pings call the public name, and the GitHub backstop calls nothing — its base-URL secrets are unset, so its steps skip green — so no job runs from here on. |
| between about 12:00 and 18:00 | A release from the phone waits its hour in ship's first step and stops; its log said the same two lines it says for a slow build (since then it says what it sees). A phone that had the name cached keeps showing the site, while new visitors see nothing — which made a dead name look like a dead site to some and a live one to others. |
| about 18:24 | The verification email is found in spam and clicked; the registry publishes the domain again within minutes. |
| about 18:24–18:40 | A network's resolver keeps its cached «no such name» for about a quarter of an hour; mobile data sees the site at once. The jobs run at their next ping. |

Seven hours twenty minutes. What it leaves: the registrant contact is a mailbox outside the domain,
read daily, with the registrar's senders whitelisted (`SETUP.md` §26); the job pings and a second
health monitor call the `vercel.app` addresses (`SETUP.md` §40); and the deadlines' clock stops
while the name is gone (the outage grace).


---

## Race results: registering the finishers

How a race's finishers get into «Clasament» and onto the event page (`DECISIONS.md` §808–§810, and the
age categories, the podium, and the finish line — «Sosire», since §986 «Cronometrare» on «Ziua cursei»; the owner's procedure is `SETUP.md` §45; the colleagues'
version is the backoffice «Ghid», sections Organizator and Administrator). Only a **race** has
results; a group run has none.

Related requirements: `BR-REQ-050-02`, `BR-REQ-039-01`, `BR-REQ-060-01`.

### Who does what

| Step | Who |
| --- | --- |
| Presses «Start» at the gun on «Cronometrare» | Organizer or Administrator |
| Records each finisher on «Cronometrare» as they cross — the elite's button, or the bib's number and «Sosit» (or notes number and time on paper) | Any staff role that works the desk, the desk Volunteer included; anybody for the paper sheet |
| Sets the race's age categories | Organizer or Administrator |
| Enters or imports the times, saves the ranking | Organizer or Administrator |
| Reads the podium and hands out the awards | Organizers |
| Publishes the ranking on the event page | Administrator |

### Before the race

1. **Decide the categories.** Open the race in its editor → the card «Înscrierile primite» at the end of the page → «Clasament» → «Categorii de vârstă» (the button shows for a published race, or one that has started). Leave the
   box empty for the standard groups (sub 18, 18-29, 30-39, 40-49, 50-59, 60+), or write the ages each group
   starts at, comma-separated — «18, 35, 45, 55» — and «Salvează categoriile». Each group is awarded for women
   and for men. A later change recounts the saved results' category places, so decide before publishing.
2. **Make sure every runner has a race number** (the desk gives them at check-in, `SETUP.md` §39; the printed
   sheet lists them). A result is a row per race number: no number, no row.
3. **Plan the timing.** One phone at the line on «Cronometrare» (below) is enough for a club race; for a bunch finish
   two volunteers may press the same runners — the first press wins, the second is kept in «Istoricul sosirilor» —
   and a paper sheet of «number, time since the gun» stays the backup for a race of more than a hundred.

### At the finish: «Cronometrare»

Open **«Ziua cursei» → «Cronometrare»** on a phone at the line (`/admin/checkin/cronometrare?eventId=<id>`; the link on
«Clasament» and the old `/admin/events/<id>/results/sosire` lead there; every role that works the desk). The page shows the
gun and a clock since it.

1. **«Start».** An Organizer or Administrator presses **«Start»** at the gun: the times count from that moment
   (`events.race_gun_at`). Without it they count from the planned start (`race_starts_at`, else the event's start). It is
   offered from three hours before the planned start to six after; «Mută startul acum» and «Anulează startul» move or
   remove it until the first finisher, after which it is fixed — a second press of one's own within ten seconds is taken
   for the same press, sent twice, and changes nothing; a «Start» from a page drawn before another organizer's press moves
   nothing either, and the page then says who gave the start and when. The public page, the emails and the checkpoints keep
   the planned times.
2. **Each finisher.** An elite: press their button at the top (the bib's label large, the name under it). Anyone else:
   type the bib's number and press **«Sosit»**, **«Finish»** or Enter — the same press: the box empties at once and keeps
   the focus, and a toast of two or three seconds at the top says «Nr. 205 — sosit la 0:23:41» once the site has it (an
   elite's says its label too; a press refused, a number already in and a press still waiting say it on their own line under
   the box, with no toast). A bunch: with the box empty, «Finish» once per runner — each toast says the time caught —, then
   the numbers in order; each takes the oldest caught moment. Every press is stamped with its own moment on
   the server's clock (the phone's wall clock and an offset measured by a round trip, so a locked screen or a wrong clock
   changes nothing), saved at once, and «Ultimii sosiți» names who entered it. Without signal the presses wait on the
   phone and go by themselves; a reload sends what is left — only by the account that pressed them. A press the site
   could not save (a passing database error in a bunch finish) waits too and is tried again by itself while the next
   ones go; a press sent twice is recognised by its own id and kept once. «Site-ul a fost actualizat» (a deploy during
   the race): reload the page, the presses wait.
3. **What the line says.** A number somebody entered first: «#123 era deja trecut de <nume> la <timp>» — nothing changes,
   the second time is kept in «Istoricul sosirilor» on «Clasament» for the organizers to compare. An elite already «Sosit»
   whose number is typed again is asked first — on this phone, once the page knows the elite crossed: after any press of
   yours, or a reload (a second press never changes the first time anyway). «Anulează» (focused, so Enter or Esc) records
   nothing and uses no caught moment; «Trece numărul din nou» records it at the moment «Sosit» (or «Finish») was pressed,
   the first time staying. A number no confirmed registration and no elite line holds: refused, with the time to write on paper (the
   runner is typed on «Clasament» later under «Alergători neînscriși»). Before the start, or more than a day after it:
   refused — and a press arriving more than a day and three hours after the start is refused whatever moment it carries.
   A runner saved as «Abandon» or «Neprezentat» by mistake who crosses becomes «Sosit», the note kept; one saved
   «Descalificat», or written off after the moment a press carries, stays as decided — the press goes to «Istoricul
   sosirilor».
4. **A mistake.** «Anulează» on your own line, for ten minutes, while nobody changed it and nobody pressed the number
   again after you (a second press of it is somebody else's, maybe the right one: the line then says «Clasament»
   corrects it). After that — or for anybody else's line, or a line typed on «Clasament» — correct it on «Clasament»,
   whose lines say «introdus de …» / «modificat de …».

The fallback is the old way: somebody records «number, time since the gun» on paper, a phone or a timing app that
exports CSV, and the times are entered or imported after the race (next section). Note who dropped out, who never
started and any disqualification with the reason for the note box either way.

### After the race: enter and save

1. Open «Clasament». Under «Alergători înscriși» every registered runner with a number has a line.
2. **Type** the times in «Timp» (`h:mm:ss`, `mm:ss` or `mm:ss.t`; digits alone work too — `12345` becomes `1:23:45` when the box is
   left — and a dot, a comma or a space stands for a colon), **or pick them**: the clock beside «Timp» and «Timp cip» opens the hours,
   minutes and seconds on the 24-hour clock, and «OK» writes `h:mm:ss` (tenths are typed). A time alone means «Sosit». For the others pick
   the state in «Stare», without a time. «Timp cip» and «Notă» are optional.
3. **Or import**: «Importă din CSV» — paste or choose a file of `number, time[, chip time][, status]`, with or without
   a header, comma, semicolon or tab separated. The rows fill the boxes; nothing is saved yet. A bad line refuses
   the whole file, naming the line.
4. A number no registration holds lands under «Alergători neînscriși»: write the name and, for a category, the sex
   and the birth date. Tick «A acceptat să apară cu numele în clasament» only when the person said so (for a minor,
   the parent); the record keeps who ticked and when.
5. Press **«Salvează tot clasamentul»** once. Everything is saved in one go or, if a line is wrong, nothing — the
   sentence names the runner and the box. The places overall, by sex and by category are computed on every save;
   ties share a place and the next is skipped. An emptied line is a deleted result. A page opened before a
   colleague saved is refused rather than written over theirs: reload and save again.
6. A number pressed more than once at «Cronometrare» — or whose «Timp» is not the one recorded — shows **«Timpi la sosire:»**
   under its «Timp», each time with who pressed it and when: **«Folosește»** beside one makes it the line's «Sosit» time after a
   question, the places follow, and «Istoricul sosirilor» names who chose it (§1012). The page need not be reloaded while
   «Cronometrare» goes on recording: only a change to that runner's own line refuses the press. A «Descalificat» runner shows
   no times to choose: a disqualification is changed by hand in «Stare», then «Salvează tot clasamentul».
7. «Descarcă clasamentul (CSV)» is the staff file with the names; the download is in the trail.

### The awards

«Premii» on the same page lists, from the saved results, the first places for women and for men and — when the race
awards them — in each category, youngest group first, with number, name and time. Ties stand on the same step. The
card's own form says how many places (1–10, three by default) and whether the categories are awarded: for «top 5 men
and top 5 women» write 5 and untick «Premiezi și fiecare categorie», then «Salvează premiile». Give the awards from
this list; correct a time and save, and the podium follows. The public page is unchanged by these rules.

### Publish

An Administrator ticks «Clasamentul e public pe pagina evenimentului» and «Salvează». Refused while the privacy
notice or the terms in force do not describe the results (`/admin/legal`; `/admin/tasks` carries the rows). It may be
ticked before the race (§985): «Public de la start», and nothing shows until the start; from the start every saved
result appears, and while the race runs the open page refreshes itself every 30 seconds. Under each «Pe site:
Participant #…» on «Clasament» a sentence says why there is no name. On the page: place, number, time, category and the date the names leave; a name only for
a registered runner who ticked «Vreau să apar pe lista de participanți & rezultate» under a notice that described
the results, or a typed runner the staff recorded as agreeing; everyone else «Participant #număr». The names
leave the page with the public list's period («Setări» → «Termene»); the ranking stays by race number, up to three
years from the race, while the privacy notice in force names `{{resultsByNumber}}` (§1153: «Clasament» says «Public,
fără nume»). Under an older notice it leaves with them: «Clasament» says «Nu mai e pe site», and approving the notice
from the template brings it back by itself. Untick at any time; the rows stay.

### Afterwards

A corrected answer on a registration (sex, birth date) or an erased registration moves the places at once; an
erased runner's row stays nameless on its number with its overall place, its category cleared. Three years after
the race the retention sweep deletes the results with the registrations; delete the downloaded CSV within the same
period. «Toate datele unei persoane» lists a person's results.

## The raffle on race day: drawing the winner

How an event's raffle is drawn (`DECISIONS.md` §948, §949, §983, §984, §1023 and §1028). The club's own procedure for a raffle with a
sign-up of its own is `SETUP.md` §47; the colleagues' version is the backoffice «Ghid», section Organizator, «Tombola: numerele
voluntarilor și extragerea pe random.org». The draw is never made on the site: the site hands out who takes part, numbers only, and
random.org shuffles them.

Related requirements: `BR-REQ-050-02`, `BR-REQ-071-01`, `BR-REQ-060-01`.

### Who does what

| Step | Who |
| --- | --- |
| Ticks «Prezent» for each volunteer who came (on «Voluntari») | Organizer or Administrator |
| Confirms a volunteer not confirmed for the raffle alone («Confirmă pentru tombolă»), a minor with the parent's agreement and how | Organizer or Administrator |
| Checks the runners in at the desk | Any staff role that works the desk |
| Takes «Descarcă pentru random.org» and the CSV, draws on random.org | Organizer or Administrator |

### The numbers

Every runner and elite takes part with their race number, written as the event writes it (§735: «7», or «007» under `pad3`). Every
volunteer takes part with their **volunteer number**, «V001», «V002», … — given by itself the moment the volunteer is confirmed, in
the order of confirmation; nothing is set first, and a cancelled or deleted volunteer's number is never given again. «V007» and race
number 7 are two different people: the two series never meet. A line of the elite list nobody numbered yet has no number to draw:
«Tombolă» says how many such participants there are — number them first with «Dă număr elitelor fără număr» in the event's editor.

### A volunteer who is not confirmed

A volunteer still «Înscris» — a minor whose parent has not given the volunteering agreement, for instance — reads «Nu ·
neconfirmat» and is in no file (`DECISIONS.md` §1028). Before the draw:

1. On «Ziua cursei» → «Tombolă» (or on the volunteer's own page), on the person's row: for a **minor**, choose «Cum și-a dat
   acordul părintele» — «telefonic», «la fața locului» or «în scris» —, then press **«Confirmă pentru tombolă»**.
2. The question names the person. For a minor tick «Părintele sau tutorele a fost de acord să participe la tombolă» (the approved
   rules take a minor only with it); press «Da, confirmă pentru tombolă». «Cu înscriere separată», tick «A acceptat regulamentul»
   on the row first: the press also signs the person up.
3. The row reads «Da · confirmat doar pentru tombolă» with their V number (drawn now if they had none): they are in both files. As a
   volunteer they stay «Înscris», their agreement and the parent's link untouched. «Jurnal» says who decided, when, and how the
   parent agreed. «Scoate» still takes them out; a cancelled volunteer is in nothing.

### The draw

1. **Close the sign-up** (a raffle «Cu înscriere separată» only): untick «Înscrierile la tombolă sunt deschise» in the editor.
2. **Mark who is there**, if the draw is among the present only: «Prezent» on «Voluntari» for the volunteers; the desk's check-in for
   the runners.
3. **Take the file.** «Ziua cursei» → «Tombolă» (or the registrations list, or «Voluntari», with the event chosen): **«Descarcă
   pentru random.org»** — or **«Descarcă pentru random.org — doar prezenții»** — a text file, `tombola-<zi>-random-org.txt`, one
   number per line, the race numbers first, then the V numbers. No names: a name would leave the site for a service the privacy
   notice does not name.
4. **Draw.** On random.org → «List Randomizer», paste the whole content of the file and press «Randomize». The first number of the
   shuffled list is the winner; the next ones, if there are several prizes.
5. **Find the name.** Look the number up on «Tombolă» or in «Lista pentru tombolă (CSV)» of the same scope (the CSV holds the same
   numbers, in the same order, with the names). Announce the winner as the rules say; nothing is published on the site.

Each download is recorded in the trail (`event.raffle_list_exported`, `format` `csv` or `random-org`) with the counts, never a name.
Delete the downloaded files once the prizes are given.

## Google Calendar will not add the calendar again

The owner, 2026-10-08: «Why can't I add the event back to my Google calendar after I removed it?»
and «Still can't re-import the Brașov Runners calendar». Nothing is wrong with the site: the feed
and the files answer as always. Google does three things that look like a broken button
(`DECISIONS.md` §674):

- **The «×» beside a calendar in Google's left list hides it; it does not unsubscribe.** The
  calendar is still there, under Settings → «Calendare» with its box unticked.
- **Google keeps a calendar it has seen by its address.** The site's «Google Calendar» button is
  Google's quick-add link for the feed; for an address Google believes it already has, the press
  does nothing, or adds a calendar that stays empty for up to a day.
- **A deleted event sits in the calendar's Bin for 30 days**, and a file carrying the same event
  (the same UID — on purpose, so an edit updates the entry rather than adding a second one) is
  ignored meanwhile.

What always works, on a computer or a phone's browser — **not** the Google Calendar phone app,
which cannot add a calendar by its address:

1. On the calendar page, «Adresa calendarului, de copiat» (on a phone, the «?» beside the
   heading) → **Copiază**.
2. calendar.google.com → **«+»** beside «Alte calendare» → **«Din URL»** → paste the address.
3. If Google says it already has it, add **`?v=2`** at the end of the address (then `?v=3`, …).
   That is a new address to Google and the same file to the site, which ignores the query.
4. On Android, switch the new calendar on in the app: Google Calendar → Meniu → Setări → 🏃 BVR →
   Sincronizare.

A deleted single event: restore it from the Bin (calendar.google.com → ⚙ → «Coș de gunoi»), or
wait the 30 days; the event page's «Adresa fișierului, de copiat» gives the event's own file for
«Din URL» as well.


---

## Email has stopped

The monitor mail from cron-job.org says `/api/health?deep=1` failed (the daily 04:02 check; the
hourly `/api/health` is shallow since §577 and says only whether the site answers), or
`/admin/tasks` is red at the top (`DECISIONS.md` §98), or its row «Emailuri pe care nu le duce nimeni»
is red (§622). First look at «Setări» → «Emailuri» → «Coada de trimitere»: its header says whether
Mailgun has said stop, until when, and who carries the mail meanwhile («Mailgun în pauză până la 10:15 —
Gmail preia», «… — Gmail nu e configurat»). **The switch:** «Prin ce pleacă emailurile» → «Gmail preia când
Mailgun se oprește» → Da → «Salvează drumurile» (greyed «până la aprobarea notei din șablonul nou» until the
privacy notice in force names `{{gmailFallback}}`: approve it from the template on «Documente legale» first): while Mailgun is paused or out of allowance, every group
leaves through the club's Gmail, within «Limita Gmail pe zi» (raise it there, 500 at most, if Gmail is
the one that is full), and returns to Mailgun on its own afterwards. While Gmail carries everything,
`/api/health?deep=1` answers 200 with `email.status: "degraded"` and the monitor stays quiet; it answers
503 once a row has waited ninety minutes with nothing to carry it.
Meanwhile the public pages say it themselves,
for as long as it lasts: every page that waits for an email shows «Emailurile noastre întârzie acum»
with how many messages wait, the oldest's wait, the estimate when there is one and that the deadline
runs from the send, and the event page and the form say it in one line (§623) — nothing to switch on
or off; it goes when the queue is through. Four causes, told apart by the same page:

1. **Deferred by the allowance** — Mailgun Free's 100 messages a day are spent. Nothing is
   lost; the queue resumes at the time the alert names (the UTC reset, five minutes past).
   If it is registration day and people are waiting for confirmations: Mailgun → Billing →
   Basic removes the daily limit the moment it is paid; then «Setări» → «Emailuri» (`/admin/settings/emails`, §516) → "The Mailgun
   plan" → Basic → save, so the counters and "Trimite acum" stop counting against a hundred
   (`DECISIONS.md` §100) — saving also reopens Mailgun's road at once and makes the allowance-deferred rows due, so Gmail stops carrying (§622); the next scheduler tick — or "Trimite acum" — sends everything. When
   the month is over and the plan is cancelled, set it back to Free there. `docs/PLATFORM.md`
   has the price. With «Gmail preia când Mailgun se oprește» on, the deferred rows leave through Gmail
   at once instead (§622), and «Trimite acum» says «N prin Gmail — cota Mailgun epuizată până la …».
2. **Overdue** — messages waited more than ninety minutes for a scheduler. cron-job.org →
   the two job monitors: paused, disabled after failures, or the `JOB_SECRET` changed (a history
   entry that is a 200 taking about twenty seconds is a long run that finished after the response,
   not a failure — the body says `continuing: true` only with the job's "save responses" on; Vercel's
   function log line `[jobs] <job>: finished after the response in <ms> ms` is the authority:
   `SETUP.md` §40, `DECISIONS.md` §667). Run
   `yarn smoke` on the environment; `jobs[].status` names which one is stale. Pressing
   "Trimite acum" on `/admin/registrations` drains the outbox by hand meanwhile. A send to many — «Eveniment
   anulat», «Detalii actualizate (loc, oră, program)», «Reminderul dinaintea startului», «Mesaj de la organizatori»,
   «Mulțumim după cursă» (sent by «Trimite mulțumirile») and «Înscrierile s-au deschis» (`SEND_TO_MANY_MESSAGE_TYPES`, in
   the order they leave) — waiting behind the registrations' own emails is not a stall and is not counted overdue: it
   leaves at the queue's pace. An organizers' message shows «Au plecat · Așteaptă» on its «Mesaje trimise» row; the others
   show on «Setări» → «Emailuri» → «Emailuri azi». An Administrator's «Retrimite» of one of them for one runner is that
   runner's own message and is judged as one.
3. **Paused by the provider** (§605) — `lastError` starts "paused by the provider:". Mailgun
   answered 429, or 400 "not allowed to send" with the probation's words («You are sending too fast.
   Your account is on probation…»): the message waits, due at `Retry-After` or fifteen minutes, and no
   attempt is spent, and no other Mailgun message is tried until the pause ends, so nothing fails.
   A row paused recently and queued longer ago than the overdue allowance turns **overdue**: ask
   Mailgun's support to lift the probation or check Sending → Logs, and lower «Limita pe oră» (90 while
   the probation lasts). With the switch on, Gmail carries the queue during the pause (§622) — no SQL,
   no setting by hand. Mailgun rows only waiting for the
   hour's pace (`hourPaced` in `/api/health`, «Limita pe oră» on «Emailuri») are not an alert while
   Mailgun's hour is full; a Gmail row, or a Mailgun row behind an hour with room, is.
4. **Failed** — since §622 only a refusal *of the message or the account*: a `401` or `403` (the
   `MAILGUN_API_KEY`, an unverified domain), a `400` that is not about the address ("not allowed to
   send" without the probation's words: an unverified or closed domain, an account under review), or a
   message that could not be rendered. A transient refusal (a 5xx, a timeout, a 404 — `SETUP.md` §35:
   EU domains answer at `api.eu.mailgun.net`) is never FAILED any more: it is retried hourly and shows
   as **overdue** instead (`retryingLate`, once past six attempts), and «Sarcini» turns
   red for it with the reason on the row. The alert carries the last reason; open Mailgun → Sending → Logs. Once the
   cause is fixed: «Setări» → «Emailuri» → «Coada de trimitere» → **«Reîncearcă emailurile eșuate»**
   puts every FAILED message of the last seven days back in the queue, from the first attempt, in one
   press (Administrator, three presses an hour, audited); an address problem stays BOUNCED. One message
   can still be resent from the registration's page (`/admin/registrations/<id>` → Retrimite).

The health page answers 200 again on its own once no row is deferred, overdue or failed in
the last seven days; a failed row that is not retried keeps the alert up for those seven days,
which is deliberate — it is the one the club still owes somebody. **«Trimite acum» during a stop**
says what it did: «N prin Gmail — Mailgun în pauză până la HH:MM» with the switch on, or a refusal
naming the remedy (the switch, Gmail's limit, or the hour Mailgun reopens) — never «0 trimise».

**People waiting for their declaration link** after the email was late or lost: the event's page
in the backoffice (`/admin/events/<id>` → «Înscrierile primite») →
«Retrimite declarația tuturor care nu au semnat», Administrator only (`DECISIONS.md` §606). The
dialog says how many wait to sign and how many it skips — anyone whose declaration email is still
queued or left in the last hour, and anyone whose five resends of the hour are spent — and every
email it queues carries a new link, so the link in the earlier email stops working. It queues;
the outbox sends at the road's pace. Three presses an hour per event; no state or deadline moves.

## A way of sending is down: Gmail or Mailgun (§778)

What it looks like: «Sarcini» → «Club» has the red row **«O cale de trimitere nu merge»** (`emailRoadDown`), or **«Mesaje de pe
site pe care nu le-a dus nimeni»** (`relayLost`), or each Administrator got the email «{road} nu a trimis un mesaj: a plecat
prin …» / «Un mesaj de pe site nu a putut fi trimis». `/devs` → «Stare» says, per road, `merge` or `refuză`, the last message
it carried, its last refusal's short code and since when it has been failing; «Setări» → «Emailuri» → **«Mesaje de pe site»**
has the same two lines and one row per message of the last seven days.

What the platform does by itself, so there is little to do at the moment itself (`notifications/relay.ts`):

- **«Scrie-ne» and «Spune-ne ceva» are outbox rows.** The form queues the message and answers «trimis»; the same request sends
  it after its response, by the road the club chose for that form (the contact form: Gmail). The words stay in the row only until
  it leaves: delivered, they are deleted at once and the row stays as the trace — road, time, tries, what each road answered.
- **A failure of the service counts against its road** — a refused login (`smtp EAUTH`, Mailgun `401`), a `5xx`, no connection, a spent
  allowance or a pause. After **two** such failures of one message the other road gets its turn, both ways (Mailgun to Gmail, Gmail to
  Mailgun); the row then says «Trimis prin cealaltă cale», a line `[email-relay] … left by gmail` goes to the function log, an audit row
  `email_road.failed_over` names the roads (never a word of the message or an address), and each Administrator and Superadministrator is
  emailed once per club day per road. A road Mailgun has stopped (a pause, the allowance) or a road this deployment does not have is skipped at once.
- **A pin that lets go.** A refused address is the recipient's, not the road's: the message ends «Adresă refuzată», the other road is not tried.
  A send whose connection broke where the service may already have the message (a plain `Timeout`, a socket error after the connection was made,
  a connection closed with no answer — Nodemailer calls them all `CONN`, so the message decides) pins it to that road for **three tries**: nothing
  can say whether the first road delivered, but retrying the same road risks a second copy exactly as much as the other would, and a pin that
  never let go would lose the message at the day's end while the other road was healthy. After three, or at once if that road is stopped, the
  other road carries it (the row says «rămâne deocamdată pe această cale» while it is pinned). A message that may not take the other road
  (Girl Zone without the tick) keeps its own and is given up on at a day, with the Administrators told.
- **Girl Zone** goes by Gmail only if the club ticked «Dacă Mailgun pică, trimite prin Gmail-ul clubului» on «Pagini» → «Contact» AND the notice in
  force names Gmail for her messages (the tick is greyed until it does). Without the tick her message waits for Mailgun, never by the club's mailbox;
  with it, the public form says her message may leave by the club's mailbox when the email service is down.
- **A day without a road** (`RELAY_GIVE_UP_MS`): the message is FAILED, its words deleted, the Administrators emailed «Un mesaj de pe site
  nu a putut fi trimis», an audit row `email_relay.lost` written. «Reîncearcă emailurile eșuate» does not put it back — there is nothing left to send.

What to do, by the road's code on the row:

1. **Gmail — `smtp EAUTH`** (Google answered `535-5.7.8`): the app password was revoked, or 2-Step Verification was turned off. Create a new app
   password in the club's Google account (`SETUP.md` §38 steps 1–2), put it in `CONTACT_SMTP_PASSWORD` on the Vercel project (never in the
   repository), redeploy. The row turns green with the first message Gmail carries.
2. **Gmail — `smtp ETIMEDOUT` / `ECONNECTION`**: Google or the network. Nothing to change unless it lasts; the other road carries meanwhile.
   A road rings red on «Sarcini» only while its failures have gone on for over an hour and are still coming — one failure on a quiet road does not.
3. **Gmail accepted it and nobody saw it**: look at the form's «Către» on «Pagini» → «Contact». If it is the club's own Gmail address — the
   account that sends — Gmail may keep the message in Sent / All mail and not in the Inbox (the card warns beside the box); give the form another
   address, or set its road to Mailgun.
4. **Mailgun — `mailgun 401` / `403`**: the key or the sending domain (`MAILGUN_API_KEY`, `MAILGUN_DOMAIN`; EU accounts answer at `api.eu.mailgun.net`,
   `SETUP.md` §35). **`420` / `429`**: the plan's allowance or the probation's pause — see «Email has stopped».
5. **QA only:** a message to an address the allowlist does not name is captured, not sent — one rule for both roads since §778. `EMAIL_ALLOWLIST` on the
   QA project names who may receive (`*` for everybody); a captured message shows in the row with 0 recipients and in `/devs`.

The monitors stay quiet for a relay row that waits: `/api/health?deep=1` counts it as `waiting`, and `overdue` after ninety minutes like every other
row; a message given up on is not a 503 — it has its own «Sarcini» row for seven days.

## Legal document version

Applies to the privacy notice, the terms, and the event declaration. All three share the
`legal_documents` mechanism described in `AGENTS.md` §12.5. The backoffice drafts, edits and approves versions
(`DECISIONS.md` §46, §53, §57), and an approved version's page offers *the next version from this
one*, prefilled. This runbook is the other path — text arriving as a migration — which production's
first approved version may still use while no Administrator can sign in there.

Related requirement: `BR-REQ-053-01`.

### Who does what

| Step | Who |
| --- | --- |
| Provides the approved wording in Romanian and English | Club, or its legal adviser |
| Records the approval | Administrator |
| Prepares the migration or seed | Developer |
| Verifies the result in QA and production | Administrator |

An AI agent may draft the platform's templates (`src/modules/legal-documents/templates/`,
`DECISIONS.md` §95), format approved text and prepare the migration. It never marks a text
approved and never fills in a club fact; the club reads and approves.

### The shortest path: one press (2026-09-19, `DECISIONS.md` §132)

`/admin/legal` as a Superadministrator: the box "Într-un pas" lists the club's legal name,
CIF, seat and contact email as the deployment holds them (`CLUB_LEGAL_NAME`,
`CLUB_REGISTRATION_NUMBER`, `CLUB_REGISTERED_ADDRESS`, `EMAIL_REPLY_TO`). Check them, press
"Aprobă cele trei texte acum": version 1 of the privacy notice, the terms and the declaration
is created from the platform's text with those facts written in and approved in your name.
A document that already has an approved version is not touched. A missing variable shows in
red and the button is withheld — set it in the Azure portal → the app → Settings → «Environment variables» (saving
restarts the site on its own) and come back.

### The same facts on the site (2026-09-29, `DECISIONS.md` §565)

The legal name and the CIF also show on the site, from the same two variables: one line
«<legal name> (<site name>) · CIF <CIF>» at the end of every club page, «Echipa» and the contact
page, and the block under the footer's bar on every page (the legal name, «C.I.F.», «România»; the
social marks; «Contact»). Nothing to do but set `CLUB_LEGAL_NAME` and `CLUB_REGISTRATION_NUMBER` on
the Vercel project and redeploy; unset, the line and the block's first column are simply absent.
The seat is not shown. The phone under «Contact» is a setting, not a variable: «Pagini» →
«Contact» → «Telefon public», Administrator; an empty box shows no number. Never type any of these
values into the repository: `yarn secrets:check` refuses a commit that carries one your
`.env.local` holds.

### The short path: start from the platform's text (2026-09-18)

`/admin/legal` → "Versiune nouă" → the link for the document under "Sau pornește de la
șablon" / "Or start from the template". The draft is prefilled with the complete text in both languages; fill the
four facts in angle brackets (legal name, registered address, registration number, contact
email), read it, save, open the PDF, approve. The declaration's text carries tokens —
`{{participant}}`, `{{idDocument}}`, `{{event}}`, `{{eventDate}}`, `{{eventLocation}}`,
`{{signedAt}}` — that are filled per person and per event; leave them as they are.

### A minor on a group run: approve the group-run declarations again (§769)

Since §769 the group-run declarations (asphalt and the rough terrain) carry a paragraph for a minor who
signs beside a parent — the template names `{{minor}}`, `{{signerAlone}}` and `{{minorMinimumAge}}` — and the
signing page offers «Semnez pentru un minor (sub 18 ani)» **only while** the declaration in force of the run's
kind names `{{minor}}` in both languages **and** the run's own «Vârsta minimă» (the «Regulamentul» card) is under
18. Until then nothing changes for anybody: an adult signs as before, and `/admin/tasks` carries the row «Declarațiile
alergărilor de grup: minorul și părintele» (`groupRunMinorText`), which closes by itself the day every group-run
text in force has the paragraph. To switch it on: `/admin/legal` → the row «Declarație pe propria răspundere (alergare
de grup, asfalt)» → «Regenerează din șablon» → read the draft, fill the four facts, «Aprobă și publică»; the same
for «teren accidentat»; then the privacy notice from its template (its group-run paragraph now says the minor's name is
kept on the same row, and the minor's birth date is only checked). A Romanian lawyer reads the minor's paragraph first:
the minor signs for themselves, the parent approves in advance (Codul civil art. 41 alin. (2)) and accepts the
risks and the waiver for the minor «în limitele permise de lege», never for harm the club causes (art. 1355). The
Administrators are told by email that the templates changed (§639). A run saved with the default fourteen takes minors
from fourteen; set the box to 18 (or more) on a run that is for adults only.

### Five more clauses in the race declaration, and the signature's trace: approve the texts again (§771)

Since §771 the two race declarations (the rough terrain's and the road's, both languages) carry five more
clauses among the runner's duties — valid medical insurance or the medical costs borne in full; the marked route
followed and the instructions of the organiser and the volunteers respected, the organiser being able to stop or
disqualify; disqualification without appeal, «în limitele permise de lege», for leaving the marked route, unsporting
behaviour or breaking the rules — on those objective grounds only, which the organiser tells; litter in the event's area
a ground of disqualification; no vehicle of any kind in its perimeter — and, in the closing, one sentence: the name typed
when signing electronically is the person's electronic signature, equivalent between them and the organiser to a
handwritten one, and ticking the box accepts that mode. The privacy notice's template says, in the declaration's paragraph
(and the group run's, and the volunteers'), that the IP address and the browser at the moment of signing are kept with
the signed declaration as proof of the signature, as long as the declaration; it no longer says the IP address is not kept.
**Template only:** the texts in force do not move, a registration is neither refused nor changed, and nothing is gated, so
`/admin/tasks` carries no new row; every Administrator is emailed «Șabloanele textelor legale s-au schimbat», in the next morning's digest (§639, §775),
and `/admin/legal` marks the declarations and the notice «Șablon nou». Until the club approves them the signed PDFs
carry the new line (the IP address and the browser are kept from the first signing after this release, whatever text is
in force), but the declaration and the notice a person read do not mention it — **approve the notice from the new template on production the same day this release
reaches production, first in the sitting and before the declarations** (the race is live with real registrations, and the
notice in force still says «nu și adresa IP»): `/admin/legal` → the text's row → «Regenerează din șablon» → read
the draft, fill the four facts, «Aprobă și publică». A Romanian lawyer reads the disqualification clause, the signature
sentence and the notice's section 10 sentence («singura adresă IP pe care o păstrăm este cea a unei semnături electronice»,
which replaced «platforma nu stochează nicio adresă IP») first (an electronic signature «ca o semnătură olografă» is the parties' agreement, eIDAS art. 25 and Legea nr.
214/2024), and the notice's sentence on the IP address (GDPR art. 6(1)(f), the proof of the signature, kept as long as the
declaration). The trace is on the signed PDF — «Semnat electronic la … · IP … · …» under the signature — and in «Toate
datele unei persoane»; a paper signature keeps none.

### After a race: the declarations and the export

On the event page: "Declarațiile semnate (PDF)" — every signed declaration, one per page — and
"Export CSV" on the registrations list (first name, last name, identity document among the
columns). Keep both in the club's own archive with restricted access; they carry names and
identity documents. The platform keeps the rows three years from the event and then removes
them; the PDF can be regenerated at any time until then. Each participant already holds their
own copy, sent by email at signing. With `DECLARATIONS_ARCHIVE_TO` set to the club's mailbox
(`SETUP.md` §35), the club's copy arrives there at signing too, one email per declaration,
subject "Declarație semnată: <name> — <event>" — the archive builds itself (`DECISIONS.md` §99).

### Deleting a version (2026-09-29, `DECISIONS.md` §567)

`/admin/legal` → the version's row → «Șterge» (Administrator and above). What it does depends on
what stands on the version, and the screen says which before anything is pressed:

- **Nothing depends on it** — «Șterge definitiv»: the row and both texts go, the number is retired
  for good (§203). Type the phrase shown (`GDPR 2`) and a reason.
- **A signature, an event or a registration depends on it** — two steps: step 1 states what happens
  («1 semnătură, 0 evenimente și 0 înscrieri rămân valabile…») and asks a reason (at most 200
  characters); step 2 asks the version's number, typed by hand, then «Șterg versiunea N». The
  version leaves the list and moves into the closed fold «Versiuni șterse» under its text's card;
  it can never be put in force again. Its text is **kept**: the signatures still point at it, and
  the registration's page, the race desk and the signed PDF still show it. Nothing is restored from
  the fold — the same words again are a new version, approved like any other.
- **The version in force** is refused either way: approve the next version first.

Every deletion leaves an audit row (`legal_document.deleted` for the first kind,
`legal_document_version.deleted` for the second) naming who, when and why.

### «Șabloanele textelor legale s-au schimbat» comes once a day, as a digest (§639, §775)

A release that moves a legal template used to send this email at once, so six releases in a night sent six.
Since §775 it is a digest: **at most one email per environment per club day (Europe/Bucharest)**, from the
maintenance job's first run **at or after 08:00 club time** (05:00 UTC in summer time, 06:00 UTC in winter time).

- **What it sends.** ONE look a day: the first run at or after 08:00 club time reads the legal texts' overview, and if a
  text's template is newer than the text in force and not already announced it queues ONE email per Administrator and
  Superadministrator (their staff row's language first, the other language below, as before). It names every text whose
  template is newer, including one an earlier email named and nobody has approved yet, on one bold line («Șablon nou: …»,
  the names `/admin/legal` lists), and says to approve them all in one sitting. It carries no section number: the
  platform keeps no per-text change log, only «this template is newer than the text in force».
- **What it does not send.** Nothing when nothing changed, however many mornings pass. Nothing before 08:00: a night's
  releases wait for the morning. Nothing a second time the same day, and nothing later the same day: a template that
  moves after the morning's look, at 10:00 or at 22:30, is in the next morning's email. A look whose read failed is not
  retried the same day; tomorrow's look names the same texts, and `/admin/tasks` keeps the rows meanwhile.
- **Where the mark is.** «The day's look» is `checkedAt` in the `platform_settings` row `legalTemplatesNotice` (QA and
  production each have their own); `announcedAt`, the fingerprint and the pairs of the last email are in the same row, the
  email written in the same transaction as its mark, so it survives a restart, a deploy and a redeploy. No table and no
  column is new, and a row written before the digest (it carries a `templatesStamp` nothing reads now) still reads.
  Deleting the row does not make the same change go again: the per-person idempotency key
  (`legal-templates:<fingerprint>:<staff id>`) refuses an email already queued for it.
- **What stays.** The recipients (§639: whoever may approve a legal text), `/admin/tasks` with one row per text (the
  rows, not the email, are the authority), and that the platform drafts and approves nothing.

### Sample versions, and why the first approved one is not version 1

Every environment except production is seeded with a clearly marked **sample** version of all
three keys (`src/db/seeds/sample-legal-documents.ts`, `DECISIONS.md` §29): complete in structure,
every club-specific fact a visible `<PLACEHOLDER>`, and a not-approved banner as the first section
of each rendered page. Production is refused outright — the seed throws rather than skipping — so
production carries nothing until this runbook is followed there.

That means the club's first *approved* version is version 2 in an environment that already carries
a sample, and version 1 in production. Version numbers are per key and per database, never reused,
and step 1 below is where you find out which one to use. Do not delete the sample version to
"start at 1": a version an acceptance references is immutable (§12.5), and QA will have
acceptances against it.

### Before you start

- [ ] The wording is approved by a named person, with the date recorded.
- [ ] Both Romanian and English bodies exist. A missing locale blocks publication for that
      locale.
- [ ] For a declaration, confirm which events will reference the new version. Existing
      acceptances keep the version they accepted.

### Procedure

1. **Choose the key and version.** `PRIVACY_NOTICE`, `TERMS`, or `EVENT_DECLARATION`, with
   the next integer version for that key *in the database you are applying to* — which differs
   between production and an environment carrying a sample. Versions are never reused.
2. **Convert the approved text to Tiptap JSON** using the allowlisted schema. Do not paste
   arbitrary HTML.
3. **Compute `content_sha256`** as the deterministic hash over the canonical serialized
   JSON, using the same function the application uses. Do not compute it by hand.
4. **Write the migration or seed** inserting one `legal_documents` row and one
   `legal_document_translations` row per locale.
5. **Set `effective_at`** to the moment the version becomes current. Set `is_approved` and
   `approved_by_staff_user_id` from the recorded approval.
6. **Apply in QA first.** Verify the public legal route renders the new version in both
   locales, and that a new registration stores the new privacy-notice version.
7. **For a declaration**, repoint the intended events at the new
   `declaration_document_id`. Do not repoint an event whose registration is already open
   unless the club has decided to, because participants would then see different versions
   for the same event.
8. **Apply in production** through the normal gated migration path.

### Verification

- [ ] The public legal routes render the new version in both locales.
- [ ] The previous version is unchanged and still resolvable for existing acceptances.
- [ ] `content_sha256` matches a recomputation from the stored JSON.
- [ ] A new registration records the new privacy-notice version.
- [ ] An existing accepted declaration still references its original version and hash.
- [ ] No staff role can edit either version through any interface. The event editor's declaration
      field selects among approved versions and writes none of them.
- [ ] For a declaration, every event that should use it points at the new
      `declaration_document_id` — set from the event editor, not by hand.

### What must never happen

- Editing a version that a participant has already accepted.
- Publishing a version with only one locale present when both are required.
- Marking a declaration as accepted on a participant's behalf.
- Describing the acceptance as a qualified electronic signature.

## Copy an event from production to QA and back

The owner, 2026-10-13: «I need … to export and import an event as JSON so that I can test on QA the
changes made on PROD and I can pre-approve them» (`DECISIONS.md` §751). An Administrator takes one
event's configuration out of a site as a file and brings it into another, as a new draft or over an
existing event after a diff. The loop: **production → QA (as new), change and approve on QA, QA →
production (over the event)**.

Related requirements: `BR-REQ-050-02`, `BR-REQ-051-01`, `BR-REQ-060-01`.

### What the file is

`<slug>-<day>.json`, `format: "brasovrunners-event"`, `version: 2` (a race's `durationMinutes` is its
«Timp limită», counted from the gun; a `version: 1` file from an older release is still read, its race's
minutes recounted from the gun so the end stays the same): both languages' texts, the date and
its zone, the place, the registration settings (the declaration by its key, never an id), the
programme, the partners, the route and its maps, the bib design, the lists' switches, and each picture
or GPX by its public address with its size and SHA-256. It never holds a registration, an invitation, a
participant, a volunteer, an audit row, a member of staff or an address; the reader refuses a key it
does not know, so nothing of the kind can be added by hand either.

### The loop

1. **On production** — `/admin/events` → the event → the card «Duplică sau șterge evenimentul» →
   «Exportă evenimentul (JSON)». The press is recorded in the audit trail (`event.exported`: who and which event).
2. **On QA** — `/admin/events` → «Importă un eveniment (JSON)» → choose the file → **«Ca eveniment nou»** →
   «Creează ciorna». The result is a draft with a free page address (a number is added when the file's is
   taken) and its pictures copied into QA's own storage. A picture the page lists as not copied was
   unreachable or did not match its hash: add it by hand in the editor.
3. **On QA** — change what changed, read the page («Previzualizare»), have it approved.
4. **On QA** — export the event again.
5. **On production** — «Importă un eveniment (JSON)» → choose QA's file → **«Peste un eveniment existent»**
   → pick the production event → **read the diff**: every field that would change, old and new, in both
   languages, the pictures named → tick «Am citit diferențele…» → type the event's title (production
   asks a second time and says how many people are registered) → «Aplică peste eveniment».
   Choosing the file and reading the diff writes nothing; only the last press does.

### What an import over an event changes, and what it never touches

| It changes | It never touches |
| --- | --- |
| The configuration the diff shows, through the editor's own save: the same validation, the same version guards (a colleague's save since the diff is a CONFLICT), the capacity under the event's lock — never below the places taken, the offers a raised capacity makes — and the editor's own audit rows | The registrations, the invitations, the race numbers already given |
| The pictures and the GPX that differ, by the hash of their bytes (the same photograph is not copied again) | The publication state (a published event stays published), the status (a cancellation is its own act), the featured mark |
| The cover, the bib design and the texts of both languages | A published event's page addresses, and a series' rule |
| «Puncte pe traseu», where the file's list differs from the event's: a point the file still has — the same Romanian name at the same kilometre — takes the file's values where it is; a point the file no longer has is removed, and one it adds is added | The volunteers, their roles and their numbers — and, on «Planul voluntarilor», who stands at every point the file still has (`DECISIONS.md` §953), the plan's own points — the ones added by hand on the plan's page, on the route or at the start–finish — with the people at them, and the coordinates of every point it keeps (§961): a file carries none of them |

**After an import that renamed, moved or dropped a point, open «Planul voluntarilor».** A file carries no ids, so a
point whose Romanian name or kilometre changed is another point to it: the old one is removed and the people who stood
at it are back under «Fără punct» — still volunteers, with their roles, to be placed again with «Pune aici».
Everybody at a point the file still has stays where they stood. Nobody is told either way.

**It tells nobody.** A change that reaches people already registered — a new date, another place — is
announced from the editor's «Anunță participanții despre schimbare», which an import never presses.
The pictures an import copied for a save that was then refused are stored pictures nothing names; the
pictures' sweep takes them after a week.

### When it refuses, and what to do

- **«Fișierul nu e un fișier de eveniment…» / an unknown version** — make the file again from a site that is
  up to date with this one.
- **The event is published and the file would leave it incomplete** (a summary or a title missing in one
  language, a place in neither) — complete the text on the site the file came from, export again.
- **Capacity below the places taken** — the file asks for fewer places than people hold; change the file's
  site, not the number of people.
- **A picture or file cannot be copied** — over an event the import refuses whole, so nothing the event holds
  is emptied; the page names which. The importing site's server fetches the file's addresses itself: https
  only, a public name, and only an object of the site's own store; `http://localhost` is fetched only
  where the importing site is a developer's.
- **«Altcineva a salvat între timp…»** — the event or a language changed after the diff was shown; open the
  import again.
- **The page address belongs to another event** — change the file's, or the other event's.
- **The declaration is not in force** — the file names `EVENT_DECLARATION` or `EVENT_DECLARATION_ROAD`; the
  site it goes to needs an approved version of that key (`/admin/legal`) first.
- **The public list stays off** on a new draft where the privacy notice that describes it is not in force
  (BR-REQ-039-01); the page says so.

### What must never happen

- Importing over production without reading the diff. The diff is the review.
- Adding a registration, a person or an address to a file by hand — the reader refuses it, and a file of
  another site's registrations is a data breach however it was made.
- Applying a series' rule from a file: it is exported for information and never applied (`DECISIONS.md` §751).

## Hotfix — a fix straight to production

When production shows something broken that must go now — the owner, 2026-09-29: «HOTFIX!!! fără teste»:

1. **Branch from main.** `git fetch origin`, `git worktree add --no-track -b hotfix/<what> .claude/worktrees/hotfix-<what> origin/main`, then `yarn install` in it.
2. **The smallest change, and only the checks that break a deploy:** `yarn typecheck`, `eslint` on the touched files, `yarn secrets:check` (the repository is public). A test that no longer compiles is made to compile; the tests themselves follow in the next batch.
3. **Into main with the owner's authorisation.** Commit, push, `gh pr create --base main`, then `gh pr merge <n> --merge --admin`. Nothing else is ever merged with `--admin`.
4. **Back into qa at once.** `gh pr create --base qa --head main`, then `gh pr merge <n> --merge --admin`, so the next batch starts from the fixed code.
5. **Production.** Actions → **azure-site** sends main by itself; then read `/api/health`. Vercel, the spare, builds it too; after an instant rollback there it no longer gives the domain to new deployments: promote the new production deployment once it is READY (`vercel promote <deployment url> --yes --scope <team>`).
6. **The next batch, first item:** the tests the hotfix left behind, and a `.release` entry that records the hotfix as an amendment of the decision it changed.

Azure has no instant rollback. The stop-gap while the hotfix builds is the last good **azure-site** run of `main`, run again: it sends that run's commit once more, in about seven minutes (not tried yet, 2026-12-24). If that run is from before §1133 and the site already has `AUTH_TRUST_HOST` in place of `AUTH_URL`, put `AUTH_URL` (the same address as `APP_BASE_URL`) back first, or nobody can sign in (`SETUP.md` §51, 3). On the spare it is `vercel rollback <previous production deployment> --yes --scope <team>`. Never instead of the hotfix: the owner wants the fix, not yesterday's site.
