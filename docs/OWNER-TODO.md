# What the club still owes

The club's own work rather than code, moved verbatim from `CLAUDE.md` on 2026-10-29 (`DECISIONS.md` §869): `CLAUDE.md`
loads into every AI session, and this list was two fifths of it. `/admin/tasks` reads the same items from the live
system and is the authority; this file is the summary with its history.

**Still owed, all of it the club's own work rather than code** (checked against the live
systems on 2026-09-22; `/admin/tasks` shows the same list with the steps, read from the system —
it is the authority, this is the summary):

1. ~~cron-job.org monitors~~ — done 2026-09-18 evening: six jobs, both environments `ok`.
2. ~~Mailgun sending domain~~ — done 2026-09-18 evening: `mail.` subdomain verified,
   production sends live, webhook signed; `contact@mail.<domain>` forwards to the owner until
   the club has a mailbox; Zitadel's own mail goes through the same domain. QA sends through
   the same domain with its own key since 2026-09-23, to anyone, tagged `[QA]` (§307).
   Procedure: `SETUP.md` §35.
3. ~~Production Zitadel application~~ — done 2026-09-17: application, `STAFF_AUTH_MODE=provider`,
   the owner's SUPERADMIN row. Sign in at `/admin` on the production host.
4. ~~The club's approved legal texts~~ — the **terms** and the **privacy notice** are approved
   and live on production (verified 2026-09-22 at `/ro/termeni` and `/ro/confidentialitate`):
   the club's own text, carrying its legal name, seat and CIF, with no placeholder and no
   sample banner. The **declaration** is approved in the same screen and cannot be read from
   outside — `/admin/legal` on production says which of the three are in effect, and a
   registration is refused while it is not.
5. **Volunteer accounts** for race day (`SETUP.md` §34) and a rehearsal on QA. Since the
   invitation key is set (item 10), "Add" on Echipa creates the account and sends the
   invitation itself.
6. ~~Neon keys~~ — done 2026-09-18 evening: a project-scoped key on each Vercel project,
   `/devs` shows the database's month on both. Still optional: a custom domain for the R2
   bucket; the retention and support decisions of `SETUP.md` §30.
7. ~~The anti-bot check~~ — done 2026-09-19: the widget `brasovrunners-site`, both keys on
   both Vercel projects, the box shows on the QA form (`SETUP.md` §36). The row turns green
   on each project's next deployment.
8. **The five legal texts** approved on production — since `BR-V2.00` (§418) from the counsel-reviewed templates, all five in one sitting, BEFORE the race is published — from the platform's templates — **again, since Since `BR-V2.04` (§450) an Administrator approves them; the Superadministrator role is no longer needed for it.
   2026-09-24**: the templates now carry the GDPR rewrite (§322–§324), the per-event minimum age
   (§329) and the minor's own signature (§330); the texts in effect say none of it until the club
   approves new versions, and the minor's second signature stays off until it does (§330). Approved
   on production from the platform's templates
   (`/admin/legal` → New version → "start from the platform's text", four facts to fill) —
   the same item as 4, with the texts now written. Approving new versions from the templates also makes the terms and the privacy notice read their deadlines from "Termene" (§377); the production texts keep their literal numbers until then.
   **Since §393 two more texts:** the optional group-run declarations (asfalt, trail) — `/admin/legal` → Versiune nouă → «pornește de la
   textul platformei» → each of the two, four facts each; until the trail text is approved no run offers the button. **And the notice once more:** since §396 its section 4 describes the public list's states; until a notice from the new template is approved on production, public lists show confirmed names only (`/admin/tasks` shows the row `listStatesNotice`).
9. ~~The health monitor~~ — done 2026-09-19: `GET /api/health` every 30 minutes with failure
   notifications on production and QA (`SETUP.md` §36). Both answered `ok` on 2026-09-22.
10. ~~The invitation key~~ — done 2026-09-20, and **only actually working since 2026-09-22**:
    the token was on both Vercel projects from the start, but the service account had never been
    made an **Org User Manager**, so it authenticated and could create nobody. Every "Add" wrote
    the allowlist row, was refused by Zitadel, and said so in a banner that was gone at the next
    click — the first to find out was the colleague, meeting "User not found in the system" at
    sign-in. The membership is granted now (§288, `SETUP.md` §37, which carries the one-call
    check). The two code follow-ups §288 asked for are done (§297): Echipa marks a row whose
    sign-in account does not exist, and `/admin/tasks` probes the key with the call the invitation
    actually makes, so "authenticates but may not" is a red row rather than a colleague's surprise.
11. ~~The contact form's Gmail~~ — done 2026-09-20: `CONTACT_SMTP_USER`,
    `CONTACT_SMTP_PASSWORD` and `CONTACT_FORM_TO` on both projects, and `/ro/contact` shows
    the **form** on production and on QA rather than the address (§149, `SETUP.md` §38). Who
    receives a message is «Pagini» → «Contact» → "Cine primește mesajele de contact".
12. ~~**The race itself**~~ — done 2026-10-02 (§632): the 21 November race was published by 2026-10-02 and full that day
    (`SETUP.md` §39). **What is left for race day, both before any result is entered:** (a) set «Startul cursei» in
    `/admin/events` → the race → «Când și unde» (the field `SETUP.md` §39 lists; it holds the gun time, not the desk's): the hour the gun goes, with the tick «Startul cursei nu e stabilit» cleared — while it is ticked the gun time is saved empty whatever the boxes hold. Every «Sosit» stamp counts from
    it; when it is empty the site counts from the event's start (`gunOf`, `src/modules/results/results.ts`), which
    `SETUP.md` §39 sets to the hour the desk opens, so the times would all be too long by the minutes between the desk and the
    gun. (b) On «Înscrierile primite» → «Clasament», choose «Categorii de vârstă» (empty means the standard groups; or the ages each group starts at). Changing them
    later recounts the saved results' category places (`docs/RUNBOOKS.md` § Race results).
13. ~~**The monitors' cadence, for Neon's bill**~~ — set 2026-09-24, the eight jobs recorded in
    `SETUP.md` §40: production health hourly at :02 (not 02:02 or 03:02), QA's every six hours;
    the job monitors frequent, because an idle ping wakes nothing. The two small things left then, minute 45
    on "prod maintenance day" and QA's „Cât de des verifică platforma" → 2 ore, are done too (read 2026-12-24). The
    Neon limits themselves are set (production 100 CU-hours a month, QA 30).

14. **The privacy notice, once more** — the template now says a person may register someone else on their own address, entering Since `BR-V2.03` (§445) the template also describes the newsletter and its topics — approve the notice after this release, once, to cover everything.
    that person's data on their behalf and receiving their messages (§389); the notice in force on production says none of it until
    the club approves a new version from the platform's text (`/admin/legal`, the same click as item 8).
    Since `BR-V1.96` (§393, §396) the template also describes the optional group-run declaration and the public list's states — one new version covers all of it.
15. ~~**The family flow's contract release, `BR-V1.94`**~~ — done 2026-09-25 (§390): — one contract-only migration drops `registrations_event_participant_unique`;
    the flow is on wherever migration `0073` ran; production got it with this release. What is left is item 14, the notice.
16. **Approve the legal texts again, from the new templates** — first on QA, then on production. Since `BR-V2.13`–`BR-V2.15`
    the templates carry the trail and the road race declarations (§515), the group-run declarations for a whole series (§523)
    and a privacy notice that describes the members' zone (§524). `/admin/legal` → «Aprobă acum textele care lipsesc…» approves
    in one press every text that has no approved version; a text already in force is «Versiune nouă» → «Pornește de la șablon»,
    one at a time. A Romanian lawyer should read the declarations first. This covers items 8 and 14 too.
    Since §639 every Administrator and Superadministrator is emailed «Șabloanele textelor legale s-au schimbat» at most once a
    club day, as a digest from 08:00 club time (§775) naming every text whose template is newer; `/admin/tasks` keeps the rows.
    Since §550 the notice's template also says that only the club's organizers and administrators see the newsletter's
    subscriber list with the addresses and may download it — approve that notice before an Organizer reads the addresses
    on production.
    Since §562 its section 5 also describes the optional «Vreau să primesc oferte și beneficii de la Brașov Runners și partenerii
    săi.» (`{{promotionalMaterials}}`): until a notice from that template is approved, the form shows no such box and nothing is
    kept (`/admin/tasks` carries the row `promoNotice`).
    Since §564 the four declarations' templates speak Romanian: «eveniment montan» for the mountain race, «teren accidentat»
    for the ground, not one «trail» — «Regenerează din șabloane» makes the drafts; the texts in force keep their words until approved.
    Since §568 the four declarations name serious injury and death among the inherent risks and waive the claims for them
    «în limitele permise de lege» (never for harm the club causes: Codul civil art. 1355) — the lawyer reads that paragraph first.
    Since §613 the notice's template also names the race number on the public list (`{{participantListNumbers}}`); until a
    notice from that template is approved, the list shows no numbers (`/admin/tasks` carries the row `listNumbersNotice`).
    Since §618 the terms' template says the club may refuse or cancel a registration on objective grounds only, told by email with the
    ground — approve the terms from the new template (`/admin/legal` → «Șablon nou»; the lawyer reads §3's last paragraph first, and decides whether the form's express-acceptance box, whose words (§421) name only the club's cancelling or changing of the event, must also name the cancelling of a registration).
    Since §636 the owner decided it must: once terms carrying that paragraph's grounds word for word are in force in both languages, the form's box also names «refuzarea sau anularea unei înscrieri de către club» and the fold «Cum funcționează înscrierea» says the club may refuse — until then `/admin/tasks` carries the row `refusalTerms`.
    Since §646 the terms' and the privacy notice's templates also describe the waiting list in both modes — freed places offered in order of confirmation when the event offers them automatically, otherwise by the organizers to one person on objective grounds they can state — and the places the club may seat outside the advertised ones; approve the terms and the notice from the new templates on production, in the same sitting, like every text.
    Since §741 the notice's template says that an event's route map loads with the page, and when an event has both a Strava and a Garmin Connect map only the chosen tab's loads (Strava first), the other when its tab is chosen, each provider seeing the visitor's IP address — approve the notice from the new template before relying on the maps opening by themselves, a lawyer reading that paragraph first (whether loading a provider's frame that may set cookies without a press needs the visitor's consent under Legea nr. 506/2004 art. 4(5) is the lawyer's question, not decided here).
    Since §754 the notice's template also describes the event volunteers (`{{volunteers}}`: what a sign-up keeps, why, who sees it, thirty days after the event) — approve the notice from the new template before an event's page can offer «Vreau să fiu voluntar», a lawyer reading section 5's paragraph and section 7's thirty days first; until then the form is not on any page and `/admin/tasks` carries the row `volunteersNotice` while an event ahead takes volunteers.
    Since §758 a seventh text, «Contract de voluntariat»: approve the volunteer agreement from the template (a lawyer reads it first, against Legea nr. 78/2014) — until it is in force in both languages no event page shows «Vreau să fiu voluntar» (`/admin/tasks` carries the row `volunteerAgreement`) — and, in the same sitting, a notice from the new template, whose volunteers' paragraph names the agreement's acceptance (`{{volunteerAgreement}}`; until then the form, the link and «Semnat pe hârtie» wait and `/admin/tasks` carries the row `volunteerAgreementNotice`; `SETUP.md` §44 steps 2–3). Before approving, the owner and the lawyer decide whether the club must keep a record of the agreements beyond the thirty-day deletion of the volunteers' rows, and how (a narrowed acceptance record, or an archive copy to the club like the declarations'): until then the text promises only the volunteer's copy by email and the proof kept as the notice says.
    Since §761 a volunteer ticks every role they would do and the organizers give one (or several, since §837): the agreement template names the roles offered for in its own sentence (`{{volunteerRoleChoices}}`, «Ce presupune fiecare rol») — approve the agreement from the new template, a lawyer reading the two new sentences first; until then a sign-up accepts «în rolul Masă, Traseu» and `/admin/tasks` carries the row `volunteerRoleChoicesAgreement`. The notice's volunteers paragraph now names the roles ticked, the role given and the short email naming it — approve the notice from the new template too.
    Since §771 the two race declarations carry five more clauses (insurance or the medical costs, the marked route and the volunteers' instructions, disqualification on objective grounds, litter, no vehicle) and the typed-name signature sentence, and the notice says an electronic signature keeps the IP address and browser — approve both on production from the new templates, the notice first, a lawyer reading the disqualification clause, the signature sentence and the notice's IP paragraph and section 10 first (`docs/RUNBOOKS.md`).
    Since §985 a race's results may be ticked public before it and show on its page from its start, every finish as it is saved, the page refreshing itself every 30 seconds while the race runs: the notice's template still says «Clasamentul unei curse … apare doar după cursă» and the terms' «îl publicăm doar după cursă» — no template was edited (the texts are the club's, §29) — so the club and its lawyer may want both to say «de la startul cursei, pe măsură ce sosesc alergătorii» before approving them again.
    Since §1153 the notice's template also says that a race's ranking stays on its page without names once the public list has closed (`{{resultsByNumber}}`), and since §1145 it describes the club's private archive of photographs: approve the notice from the new template on production, a lawyer reading section 4's sentence on the ranking first, and the anniversary run's ranking and its «Clasament» chip come back by themselves, by race number; until then «Clasament» in the backoffice says «Nu mai e pe site».
    **What approving opens, and the order (added 2026-11-01).** Approving the new privacy notice and the new terms is what
    opens the race's results: `setResultsPublished` refuses with `RESULTS_NOTICE` while the notice in force does not describe
    them and `RESULTS_TERMS` while the terms do not (`/admin/tasks` carries a row for each). **The notice in force on production
    is wrong today** on two points: it says the IP address is not kept, while every e-signature has kept the IP address and the
    browser since `BR-V3.30` (§771; `docs/RUNBOOKS.md` § Five more clauses in the race declaration), and it does not describe
    what happens to contact messages (§778). The order: the Romanian lawyer reads the templates first; then, on production in
    `/admin/legal`, the notice first, then the terms, then the declarations; all of it **before 21 November**.
    **Two data questions for the same lawyer sitting:** (1) how long the group-run declarations are kept — today there is no
    limit (`docs/PLATFORM.md` § retention table: kept while the signer takes part and erased at their request), and the
    platform needs a period; (2) whether the notice must name «Lista internă de așteptare», whose lines (name, optional
    address, a note) are kept until the event is deleted or someone presses «Șterge»; there is no retention sweep (§854 left it open).
17. **Re-grade every event's difficulty** — migration `0104` put each event in the middle step of its old band (§526). Open each
    event in `/admin/events` and choose the band and «Nivelul» (one of the band's three levels, 1–15 in order); the guide («Ghid») explains the scale.
18. **Open the members' zone and the FAQ** — approve the members' zone address, `/ro/zona-membri` (it sits outside the backoffice,
    which departs from the brief: §524); add the first members on «Echipa» → «Adaugă mai mulți membri» (after the notice of item 16);
    write «Pagini» → «Pagini standard» → «Membri» and «Întrebări frecvente» (§525) in both languages, then publish them;
    add the partners' codes in «Membri» → «Coduri de reducere» → «Adaugă un cod».
19. **Keep the jobs and a monitor off the public name, and the domain's contact read** — from the
    registrar hold of 2026-10-03 (`docs/RUNBOOKS.md` § The domain stops answering). **Done:** the six job pings of cron-job.org and
    the backstop's `PRODUCTION_APP_BASE_URL` and `QA_APP_BASE_URL` on GitHub call each site's own address, on Azure since
    2026-12-23 (QA) and 2026-12-24 (production), and `PRODUCTION_JOB_SECRET`, missing on 2026-11-01, is set: the run of
    2026-12-24 was green for both sites and printed both production jobs' JSON. **Never made:** the two health monitors on those same
    addresses, production hourly and QA six-hourly, beside the ones on the public name (`SETUP.md` §40, step 2). **Left, at the
    registrar:** the registrant and admin contact
    a mailbox outside the domain, read daily; the registrar's and its verification service's senders whitelisted there;
    auto-renew on with a valid card; `DOMAIN_REGISTERED_ON` and `DOMAIN_RENEWAL_YEARS` wherever each site runs (`SETUP.md` §26).
20. **Open the members' shop** — approve a privacy notice from the template (section 5 names the shop,
    `{{membersShop}}`; a lawyer reads the accounting-records period first), then in the top bar's «Magazin»
    write how to pay and who receives the orders, and add the products. Payment is never on the site.
    The steps are `SETUP.md` §43; `/admin/tasks` carries the row `shopNotice` while a product is visible.
    A colleague who is not an Administrator runs it once given «Gestionează magazinul» on «Echipa».
21. **Confirm every upcoming race's «Timp limită»** — the duration box of a race is «Timp limită»
    since the checkpoints release (§757), counted from the gun, and the race's page shows «Timp limită:
    2 h 30 min» (with checkpoints, also «Sosire · se închide la 12:30») from the end saved under the
    old «Durata» meaning. No end moved; what the page says is the minutes from the gun to that end,
    and a race whose gun is after its meeting time now reads shorter than the box said. Before the
    release reaches production, open each upcoming race in `/admin/events` → «Când și unde» and confirm
    «Timp limită» — the 21 November race first.

22. **Rehearse restoring production's database** — never done; the box in `SETUP.md` §25 and §30 stays open until
    someone does it once. Since 2026-12-24 the data is on Azure, which brings back any moment of the last 14 days, in a new
    server. The steps are `docs/RUNBOOKS.md` § Restoring production's database: the new server, a read-only count, then delete
    that server the same day. Do it on a quiet day, not on the day it is needed; an hour of it costs about two cents, from the grant.
23. **A second person who can recover the platform** (`BR-BUS-101`, `BUSINESS.md`): today one person holds every account.
    The cheap first step: a second person on the club's Azure, where both sites and both databases are since December 2026, and a
    sealed note, kept by someone else, of where each
    account's two-factor recovery codes are kept (never the codes in this repository). Then the same for GitHub,
    the registrar, Cloudflare, Mailgun and Vercel. On Zitadel the free tier allows one administrator (`docs/PLATFORM.md`), so a second
    person there needs the paid tier, or a recovery route that does not need one (the sealed note of recovery codes).
24. ~~**Mailgun's two dates.**~~ — done: Mailgun is Free, $0, since December 2026, and «Planul Mailgun» on «Setări» → «Emailuri» says
    Free on both sites since 2026-12-23. The platform's daily brake follows that setting
    (`src/modules/notifications/domain/email-plan.ts`): a hundred emails a day, for both sites together. Nothing to pay, nothing to press.
25. ~~**Vercel in December.**~~ — done 2026-12-24: Azure answers both sites, so the owner pressed «Cancel Pro» that morning and the seat
    ended on the spot. Vercel is on its free plan, as the spare (item 30).
26. **Approve the team's undertaking — before the next race day** (§1006; the owner, 2026-11-19: «Voluntarii trebuie să
    semneze acordul GDPR când intră în platformă»). A ninth text, «Angajament de confidențialitate și protecția datelor
    pentru echipă»: a lawyer reads the template first (its questions are at the top of
    `src/modules/legal-documents/templates/team-agreement.ts`), then `/admin/legal` → «Versiune nouă» → the template → the
    club's facts → «Aprobă și publică», on QA first, then on production, at least a day before the race: the moment it is
    in force, every colleague below the Administrator is stopped at their next page until they accept it — and, since
    §1026, again at every sign-in, each acceptance kept with the sign-in it answers. A version approved before §1026 says
    «la prima intrare» in section 10: regenerate it from the template and approve the new draft the same way. Neither
    «Aprobă acum textele care lipsesc…» nor «Aprobă ciornele» approves it. The steps are `SETUP.md` §48; `/admin/tasks`
    carries the row `teamAgreement` until a version is in force. **Ask the lawyer, too, whether the acceptance may go with
    the account**: «Retrage accesul» deletes the colleague's row and their acceptances with it (the name typed, the
    version, the text's fingerprint, the IP address and the browser; the trail keeps the version alone), as section 12 of
    the privacy notice says of an account whose access is withdrawn — so after a former colleague breaks the
    confidentiality that outlasts the role, the proof is gone. Keeping it would be a change to that section and a time
    limit for it (three years, like the trail?), then a release; until the lawyer says so, it goes with the account.
27. **Ask the lawyer about «Confirmă pentru tombolă»** (§1028, 2026-11-20). The organizers may now confirm a volunteer for
    the raffle alone — a minor only once the parent or guardian agreed, recording how: «telefonic», «la fața locului» or «în
    scris». The approved «Regulamentul tombolei» already says a minor takes part with that agreement, so no text was
    changed; but the privacy notice's template names neither this confirmation nor the record of how a parent agreed (its
    raffle paragraph names the sign-up, its volunteers' paragraph the volunteering agreement). Ask whether section 5 should
    say it — one sentence, then the notice approved again (`SETUP.md` §47). Nothing in the platform waits on it.
28. **Name random.org in the privacy notice** (§1023, 2026-11-20). «Descarcă pentru random.org» now writes each
    participant's number **and name** — the owner's choice, asked the eve of the race — and the file is pasted into
    random.org's List Randomizer, so random.org receives the names. The notice in force does not name it. Ask the lawyer for
    one sentence in the raffle paragraph (random.org, the draw, names and numbers), then approve the notice again
    (`SETUP.md` §47); until then, keep the random.org screen off the livestream.
29. **Ask the lawyer about «Toate numele în clasament»** (§1029, 2026-11-21). On «Clasament» an Administrator may now
    name every confirmed runner in the published results, also those who did not tick «Vreau să apar pe lista de
    participanți & rezultate» — the owner's choice on race day, told that those runners did not agree. The approved
    privacy notice and the registration form say a name shows only for whoever ticked. Ask the lawyer for the basis
    (legitimate interest, with the right to object?) and the sentence in the notice, then approve it again
    (`SETUP.md` §47). A runner who objects cannot be hidden one by one yet: untick «Toate numele» and every runner is back
    to their own tick.
30. **The Azure move (2026-12-09), the owner's part** (`docs/AZURE.md` § The owner's decisions). Sign in to the club's
    Azure again — `az login --tenant` with the club's own profile, as `AZURE_ADMIN_USER_2` (§ Access); the sign-in had
    expired. Say yes or no to each DNS record before it is added (the email domain's verification, SPF and DKIM; Mailgun's
    stay). Mailgun is on Free (item 24) and stays as the fallback road, not closed. Before the emails move on
    production: the club approves a privacy notice naming Microsoft as email provider, database host and members' sign-in.
    **The sites and the databases moved: both sites answer from Azure since 2026-12-24 at 07:41, and production's database is there since
    12:14 the same day, QA's since 2026-12-17** (`docs/AZURE.md` Part 3, and Part 2 § Production's move). Done with it: both sites' settings, GitHub's
    identities, the privacy notice on production, which covers the visits, the database and the site, the DNS records, the jobs,
    «Cancel Pro» on Vercel, Neon on its Free plan, both plans named on «Setări» → «Costuri» of the live site (the last two on 2026-12-24, late), and
    the new database's address on the spare at Vercel (2026-12-26; its last two steps, after 23 January 2027, need nothing from the owner:
    `docs/AZURE.md` Part 3 § The seat).
    **Left, the owner's own:** (a) by 7 January 2027, a yes to delete the old data on Neon and the move's dump files, as the privacy notice
    promises; (b) every year, the Azure credit renewed, or the card pays: in 2027 from 5 October to 4 November (`SETUP.md` §52, step 4). The live site writes when it is time.

**The values behind items 10 and 11 are in `.env.local` and in each site's settings on Azure**, never in
this repository — it is public, and `yarn secrets:check` blocks a commit that carries one. The
club's four legal facts live the same way (`SETUP.md` §30), which is why the approved texts on
production read with the club's real name and CIF while the templates in `legal-documents/` show
`<PLACEHOLDER>`.
