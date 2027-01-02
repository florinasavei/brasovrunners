<!-- PROJECT_BASELINE: BR-V6.50-2027-01-02 -->

# Brașov Runners — Business Guide

**Baseline `BR-V6.50-2027-01-02`** · versioned with the whole set · [changelog](./CHANGELOG.md)


**Audience:** Club organizers, event coordinators, content contributors, sponsors, and other non-technical stakeholders.

This document explains what the platform is for and how it behaves. Product acceptance criteria are in [`SPECS.md`](./SPECS.md); technical rules are in [`AGENTS.md`](./AGENTS.md); setup steps are in [`SETUP.md`](./SETUP.md); planning rationale is preserved in [`DECISIONS.md`](./DECISIONS.md).

## 1. Club context

Brașov Runners is a small local running club that organizes:

- regular social and training meetups;
- weekly and occasional community runs;
- larger local running events;
- local races and running contests;
- articles, announcements, and photo stories about the community.

The platform should help the club operate professionally without becoming a large commercial race-management product.

## 2. Product purpose

The platform has five main jobs:

1. Help people discover what Brașov Runners is organizing.
2. Give people clear information before they join or register.
3. Let people register with minimal friction and without creating a password account.
4. Let the club manage places, waiting lists, declarations, participants, and transactional email safely.
5. Let trusted contributors keep the website current without asking a developer for every change.

The guiding rule is:

> Build the smallest reliable platform that serves the real needs of the local running community.

## 3. Audiences

### Visitor

A person browsing the public website.

They can:

- understand what Brașov Runners is;
- browse upcoming runs, meetups, events, and races;
- read event information in Romanian or English;
- see how many places are currently available;
- see the distances offered by a race and choose one;
- read published race results (from M2);
- read articles and view public galleries (from M5);
- open an optional public runner profile when given its link.

### Participant

A person registering for an event. A participant does not need an application account or password.

They can:

- submit their name and email for an eligible event, acknowledging the privacy notice;
- choose whether their name may appear in public results;
- confirm control of that email address;
- sign the approved declaration when a place is available;
- join a waiting list when the event is full;
- accept a time-limited waiting-list offer;
- unregister through a secure email link before the event starts;
- request or receive a replacement management link;
- sign up for an event's raffle, where the club asks a sign-up of its own, and withdraw before the draw (BR-BUS-053);
- optionally create and publish a small public runner profile with selected social links.

### Author

A trusted club contributor who writes content.

They can:

- create article drafts;
- edit their own drafts;
- write or translate assigned descriptions;
- select or upload editorial images when permitted;
- preview content;
- submit drafts for editorial review.

They cannot publish content or access participant data.

### Editor

A trusted organizer or communications person.

They can:

- review and edit all editorial content;
- publish, unpublish, and archive content;
- manage event descriptions and translations;
- manage galleries and approved media;
- manage the public information needed for event publication.

### Administrator

A small number of trusted club operators.

They can additionally:

- manage registrations, participants, waiting lists, and public profiles;
- inspect declaration and email state;
- resend the email appropriate to the participant's current state;
- cancel, safely restart, waitlist, or promote a registration without bypassing email confirmation or declaration acceptance;
- export necessary participant data;
- manage staff roles;
- resolve failed transactional emails;
- perform sensitive operational actions with an audit trail.

## 4. Business rules

These IDs are stable references used by `SPECS.md` and `AGENTS.md`.

### BR-BUS-001 — One community platform

The public website, events, registration, waiting lists, declarations, participant administration, public runner profiles, articles, galleries, and mini CMS belong to one Brașov Runners platform.

The club should not need separate systems for ordinary free meetups unless an external registration provider is deliberately selected for a specific event.

### BR-BUS-010 — Event categories

An event has a **type** — what it is — and, where it is run at all, a **surface** — what it is run
on. The two are separate questions, and one label could not answer both (`DECISIONS.md` §61).

Types:

- group run (the weekly runs, the intervals, the long run — the session shape is the title's job);
- race or running contest;
- hike;
- coffee;
- meetup — anything else the club gathers for, with the theme in the title.

Surfaces: asphalt, trail, mixed. A coffee or a meetup has none.

A race is an event type, not a separate registration system.

### BR-BUS-011 — Small meetup and large event differences

A small meetup may need only:

- date and time;
- meeting point, and a link to it on a map;
- approximate distance or difficulty;
- a link to the route, where the club has drawn one. This is a **different link from the map**:
  where to turn up and where the run goes are two questions, and the club answers them with two
  different pages more often than with one. It is a link and never an uploaded file, because the
  route already lives on the service the club drew it on and a copy would go stale;
- short description;
- no registration or simple internal registration.

A larger event or race may additionally need:

- two times rather than one: when to be there, and when the race starts. Runners need both, and
  the difference is often an hour;
- longer description;
- capacity;
- registration opening and closing dates;
- a waiting list;
- an external registration link;
- participant export;
- stronger operational checks.

One event at a time may be the club's **featured** event. The website leads with that one, in
full, above the ordinary list — the anniversary cross rather than the fourth card down. Marking
a second event as featured is refused: two lead events is no lead event.

The map link is the one the organizer already uses and shares. The platform stores it rather
than building it, so the club is never tied to one map provider.

The same event model supports both without forcing race-only complexity onto weekly meetups.

### BR-BUS-012 — A race may offer several distances

A race such as a 5 km, 10 km, and 21 km event on the same morning is one race to a visitor
and several events to the system. It is modelled as a **race** that groups **child events**,
one per distance.

Rules:

- the race carries the shared name, date, place, and description, and has one public page;
- each distance is its own event with its own distance, capacity, free-place count, waiting
  list, and declaration;
- a person may hold at most one active registration across the distances of one race;
  registering for a second distance is treated as a duplicate;
- a race with a single distance is simply an event, and needs no race record;
- results, when published (M2), are per distance.

The registration behavior of a child event is identical to any other internal event. The
race only groups.

### BR-BUS-020 — Event publication

An event is published or it is not, and both languages go live together. Publishing is a decision
about the event, not about a language: the club advertises a race, not a Romanian race and an
English one.

Publishing is refused while either language is incomplete, and the interface says which language
and which fields. That is the same rule the club would apply by hand — a page that reads as
half-translated in one language is worse than a page that is not there yet.

An event that has no translation in a language simply does not exist in that language: the page
is not found, the listing does not carry it, and the sitemap does not list it. It must never
display the other language's text as if it were a translation.

Cancelled events remain visible with a clear cancelled status when that information is still
useful to visitors.

### BR-BUS-030 — Registration modes

Each event uses exactly one registration mode:

- **None:** information only; no registration action.
- **Internal:** Brașov Runners manages registration in this platform.
- **External:** the visitor follows a link to another registration provider.

An external event does not create a local participant registration unless a later explicit integration is built.

### BR-BUS-031 — No participant account required

Internal registration does not require a participant login, password, or account of any kind.

The participant supplies the details a race needs and acknowledges the current approved privacy
notice before the registration is accepted. The acknowledged privacy-notice version is recorded
with the registration.

What is asked, and why each one is there:

- **legal name** — first and last. This is the name the declaration is signed with and the name
  on any list the club must hand to an authority;
- **club** — free text the person types (or the club's own name, filled in by the member tick). The
  public list shows it only as the event's «Clubul pe lista publică» says (`DECISIONS.md` §753,
  §756): by default the club's own name for everyone who typed it, and nothing for any other text,
  so another club or a silly line never appears on a page, and membership is never shown unless the
  person wrote the club on the form. The backoffice and the exports keep what was typed;
- **public display name** — what a start list or a results table shows. It is the legal name
  by default, because that is what a start list normally says and what the club prints. The
  form carries a collapsed section for changing it, so somebody who would rather appear as
  "Ana P." — or under the name everyone at the club actually uses — says so there, without
  changing the name their declaration is signed with. Appearing nowhere at all is a different
  question, asked separately;
- **date of birth** — age categories are worked out against the day of the race, so the platform
  stores the date and never a number that would be wrong a year later;
- **sex** — race categories. Female, male, or unspecified;
- **nationality** and **city** — results and the club's own record of who it reaches;
- **telephone**, and an **emergency contact** name and number — the organizer needs to reach
  somebody on the day. Required for that reason;
- **t-shirt size** and **club or team** — optional, and only useful when there is a shirt;
- **“I am a Brașov Runners team member”** — optional, and a **claim rather than a fact**. The
  club has members who run its races and organizers who run them too, and until now the only way
  to tell them from a stranger was whether somebody happened to type the club's name into a free
  text box. Nobody's answer is checked against anything: most members of this club have no
  backoffice account, so a verified flag would say "no" for exactly the people the question is
  asked to find. It is therefore for the club's own information — it changes no price, no
  place, and no position in a queue — and every screen that shows it says "declared". The one
  thing it does change is a look: at a race whose number has a members' design, whoever ticked
  it wears that design, with the same number in the same order (`DECISIONS.md` §972). An
  organizer corrects one that is wrong.

An organizer entering a registration for somebody who telephoned may leave unknown details
blank. Refusing the row would lose the registration; an incomplete one can be completed later.

**Health information is asked separately, or not at all.** Anything about a medical condition,
an allergy or a medication is a special category of personal data. It is optional, it carries
its own consent worded on its own, it appears on no public page, it is left out of the
registrations export, and withdrawing the consent erases the text rather than hiding it.

Control of the email address is confirmed through an emailed link before the registration can progress. The confirmation link is valid for the club's email-link window (48 hours by default, "Termene" on `/admin/emails`). When it is not used in time the registration expires, and the person may start again while registration is still open.

Sign-in exists only for staff using the CMS and backoffice.

### BR-BUS-032 — Email identity and duplicate prevention

The platform treats one canonical email address as one participant identity.

Rules:

- surrounding whitespace is ignored;
- email comparison is case-insensitive;
- for consumer Gmail addresses, dots in the part before `@` are ignored;
- for consumer Gmail addresses, a `+tag` suffix is ignored for duplicate detection;
- `gmail.com` and `googlemail.com` are the same inbox and collapse to one identity;
- Gmail-specific rules are not applied to custom domains or other providers;
- one participant (one canonical address) may carry several registrations for the same event, one per runner — a family on one inbox — up to the club's limit per address ("Maxim de înscrieri pe o adresă (pe eveniment)", 4 unless the club changes it);
- the same runner (the same name, as the signature compares names) never has two registrations for the same event on one address;
- one participant may hold only one active registration across the distances of one race (BR-BUS-012);
- the same participant may register for different events;

A second person on an address that is already registered is never added from the public form. Sending the form again with another name registers nobody, and the screen says what it says to everybody. The address receives an email: "you are already registered — register someone else with the same address?". Its single-use link opens the form for the other person with the address fixed, or, at the club's limit, the email says so. Each person then confirms their own registration and signs their own declaration (an adult never signs for another adult; a minor as BR-BUS-033 says), and has their own number and QR code. So an address receives one QR code per confirmed person, and reminders come one per person. The flow is available once the one-registration-per-address constraint is dropped (DECISIONS.md §389).

These rules prevent common aliases of the same inbox. They do not prove that two unrelated email addresses belong to different humans. Stronger identity verification is not planned.

### BR-BUS-033 — Confirmation and declaration

For internal registration, the normal sequence is:

1. participant submits name and email and acknowledges the privacy notice;
2. participant confirms the email address within the club's email-link window (48 hours by default);
3. if a place is available, the platform temporarily holds it;
4. participant reads and signs the approved declaration — online, or on paper at the desk on race day before picking up the number; on an event where the club ticked «Eliberează singur locurile nesemnate la termen», a place still unsigned at the participation window's deadline is released then, whether or not anybody waits, and nobody is given it by itself — the organizers hand out the free places from then on (`DECISIONS.md` §914);
5. registration becomes confirmed;
6. a confirmation email containing a secure management/unregistration link is sent.

The declaration is versioned and tied to the event and registration. The participant signs by explicitly accepting the declaration and typing their full name. The participant signs the text they read: if the declaration changes between reading and signing, nothing is recorded and the participant is asked to read the current text and sign again.

V1 records electronic acceptance evidence. It must not be described as a qualified electronic signature unless a separate legally reviewed implementation is introduced.

Staff cannot sign the declaration on behalf of a participant.

### BR-BUS-034 — Capacity and public free places

Capacity is optional.

For a capped event:

- the public event page shows the exact number of places immediately available to a new registrant;
- confirmed registrations consume places;
- a temporary hold while a participant signs the declaration, and an unexpired hold while one accepts a waiting-list offer, also consume a place;
- ordinary waiting-list entries do not consume a place, but they have priority over later registrations;
- the displayed free-place number therefore respects both occupied places and existing waiting-list priority;
- pending email confirmations do not consume places;
- cancellations and expired holds release places; a declaration hold past its deadline expires only as far as the queue wants its place — one person waiting releases one hold, the one whose deadline passed first — or once the event has started or been cancelled (`DECISIONS.md` §160); otherwise the place stays the participant's until the start, and the declaration may still be signed online or on paper at the desk;
- every capacity-changing action promotes eligible waiting participants before allocating a direct place to a later registrant;
- concurrent actions must never exceed capacity or let a later registrant jump the queue;
- a registration on the **«lista de invitați speciali»** (*special guests list*; «lista ascunsă» in
  §647, «în afara locurilor» before it) consumes no place in any state: the club's organizers, pacemakers and invited runners run
  without taking one of the announced places. It still has a declaration, a race number — from the
  special guests' own series when the event sets one — and, if the person ticked, a row on the public
  list — only if the event ticks «Arată invitații speciali pe lista publică», off by default (§743). It enters no public number unless the event ticks «Numără și invitații speciali», and never the
  places line or the free places. Only an Administrator puts somebody on it or takes them off, only
  while the event's «Folosește lista de invitați speciali» is on (taking off always), and every change is written
  to the journal (`DECISIONS.md` §643, §647). «Lista de invitați speciali» is the backoffice's word —
  every screen that shows it says in plain words what it does; it is not for an ordinary participant and
  hides nobody. Publicly
  these people are «în afara locurilor anunțate» (*outside the advertised places*), and while the
  event's switch is on, or anybody on the list still holds a place, its places line says so in one
  sentence, naming nobody;
- an **invitation** (*invitație*) is a place the club keeps for a person it names — a member, a
  partner, a guest — and emails one personal link to: it consumes a place from the moment it is sent
  until it is accepted, withdrawn, or its deadline passes (seven days by default, never after the
  start — the club may invite after registration closes), and is never released earlier for somebody waiting, because it is the club's
  choice. It is not a registration: the invited person opens the form from the link, fills in the rest
  and signs the declaration themselves; accepting moves the kept place to their registration, and so
  does a registration of the invited address made another way, once it gets its place. On a full
  race, or while anyone waits for the site's places, each invitation that needs a place adds one supplementary place, which
  the Administrator confirms before the send; one sent «pe lista de invitați speciali» keeps none (`DECISIONS.md` §647); a
  place kept for the club nobody holds needs none (`DECISIONS.md` §914). While the race has blank spare bibs printed for
  the desk, the Administrator may also tick that the invited person gets one: once their registration is confirmed they
  wear the lowest blank bib free at that moment, and an ordinary number when none is left (`DECISIONS.md` §992);
- **«Locuri păstrate pentru club»** (*places kept for the club*): of the capacity, a number of places the site never gives.
  The site takes registrations until only these are left — then it reads full, or offers the waiting list — and announces
  the capacity less them («N înscriși din 165 de locuri»); nothing public names the reserve. The waiting list is never
  offered them by itself; the organizers give them — «Trimite-i oferta», «Oferă-i un loc acum», «Dă-i un loc acum», an
  invitation, the desk — with no supplementary place while one is left. A place freed while the site's places are taken
  stays the club's, a cancellation included. 0 by default, never more than the capacity, and every change of it, like
  every change of the capacity, is kept in the event's history with who, when, why and how many were taken
  (`DECISIONS.md` §914).

The initial direct declaration hold is the club's setting (30 minutes by default, "Termene"), capped by registration closing and event start. For an event further away than its **participation window** (per event; default: asked 7 days before, due 2 days before the start), the place is instead held until the window's deadline and the declaration is the participant's confirmation that they are still coming — the race is free, and a place taken in June by somebody who forgot by October is a place nobody ran on (`DECISIONS.md` §104). Either deadline is enforced only when it protects somebody: with nobody on the waiting list, the person who forgot keeps the place and their number, and signs on race day at the desk; the declaration is asked once more two days before the start, and a race called off refuses the signature and releases the place (`DECISIONS.md` §160).

For an event without a capacity limit, the page shows that registration is open without displaying a fabricated number of places.

### BR-BUS-035 — Waiting list and promotion

A capped internal event automatically offers a waiting list when no free place remains and registration is still open.

Rules:

- a person confirms their email before entering the active waiting list;
- the declaration is signed only after a place is offered;
- the default queue order is first confirmed onto the waiting list, first offered;
- an existing eligible waiting list always has priority over a later direct registration;
- when a place is released, the next eligible participant receives a time-limited offer;
- the initial waiting-list offer window is the club's setting (24 hours by default, "Termene") and never extends beyond registration closing or event start;
- an offered place is temporarily held and therefore reduces the public free-place count;
- the participant becomes confirmed only after signing the declaration;
- declining or cancelling the offer releases the place immediately;
- an expired offer leaves the active queue; the participant may rejoin at the end while registration remains open — an offer's deadline is always enforced, because it was a promise made to the queue;
- when the event starts, any remaining waiting-list entries are closed; the participant receives no further message about that event;
- an administrator may exceptionally promote a different participant only with a recorded reason.

The “claim your place” prompt is the V1 engagement mechanism. Points, badges, streaks, rankings, and competitive gamification are not planned.

### BR-BUS-036 — Unregistration by email

A participant may unregister before the event starts through a secure link received by email.

The link opens a confirmation page. Opening the link alone must not cancel the registration; the participant confirms the action on the website.

Unregistration can apply to a pending declaration, waiting-list entry, waiting-list offer, or confirmed registration.

When a held or confirmed place is released, the next waiting-list promotion is evaluated automatically.

Repeated unregistration requests are safe and show the current state rather than creating duplicate actions.

### BR-BUS-037 — Backoffice registration management and resend

A participant gets a **race number** when their registration is confirmed, in order of
confirmation, and a number is never given twice. The backoffice prints them as a sheet, two per
A4 page with the club's logo, the number and the name, all of them or a range. Test
registrations get no number and are never printed. A confirmed runner's number can be replaced
by hand while it is not printed — the old one stays retired — and it is never cleared. A printed
one changes only when the runner is handed one of the desk's blank spare bibs: they wear its
number from then on, and the printed number is retired too, so no two people ever wear one number.
A person the club invited with a blank bib wears, from their confirmation, the lowest blank spare
free at that moment instead of the next number in order — or the next number when none is left.

**Race day has a desk** (2026-09-18). Every confirmed participant receives, in the confirmation
email, a code and its QR; at the pickup table a volunteer — any staff role, on a phone — scans
it or types a name, sees the runner's name, state and number, hands over the number and marks
them *here*. The process leaves room for everything that goes wrong at a table: no email
arrived, the QR is on a dead phone, the person never registered. A volunteer can confirm a
pending registration on the spot — the address vouched for by the volunteer, the declaration
signed by the participant on a printed copy of the approved text and recorded under the
volunteer's name — give a number by hand, undo a mistake; somebody who never registered is
entered by an organizer or an administrator, whom the volunteer calls (`DECISIONS.md` §1025).
What a volunteer cannot do is see an address, cancel, erase or export: those stay with the
administrator. And nothing at the desk places anybody past the event's capacity: a walk-in at a
full event joins the waiting list, and a place is given only when one is free. Participants can
also say "I am here" from their own link from the day before the start.

The backoffice shows, for each registration:

- participant name and email;
- canonical duplicate-detection identity;
- current registration state;
- email confirmation state;
- declaration version and signature time;
- waiting-list time or offer deadline;
- place-hold deadline;
- confirmation/cancellation times;
- email delivery and resend history;
- administrative audit history;
- «Ce îi spui»: what to tell the person if they ask where their registration stands — their own words, in their language, with no address and no link.

An administrator can:

- resend the email that matches the participant's current required action;
- cancel a registration, or restart an eligible cancelled/expired registration at the correct step for the participant's verification state; never jump it directly to Confirmed;
- place a registration on the waiting list;
- promote the next waiting participant;
- exceptionally promote a selected participant with a reason;
- resend a secure management link;
- correct a participant name;
- unpublish an inappropriate public profile.

The recommended resend follows the current state:

| Registration state | Recommended resend |
| --- | --- |
| Pending email confirmation | Confirm-email link |
| Pending declaration | Complete-declaration link |
| Waiting list | Waiting-list status and management link |
| Waiting-list offer | Claim-place offer with current deadline |
| Confirmed | Confirmation and management/unregistration link |
| Cancelled or expired | Current registration status notice, with an eligible restart link; never a confirmation |

A resend creates a new delivery record and a new action token where needed. It must not duplicate the registration, change its state, extend an offer without an explicit Admin action, or silently bypass declaration requirements.

An organizer may also **enter a registration for somebody** who asks in person, on the phone,
or after a run. It is that person's registration, not the club's: it takes its place in the same
order as one made online, it starts unconfirmed, and the participant receives the ordinary email
and signs the declaration themselves. Nobody signs a declaration for somebody else, and the
organizer confirms on the form that they are relaying a request rather than inventing one.
Before signing, the person checks the name the organizer typed — the name the declaration is
signed with and the race number prints — and corrects it if it is wrong, and gives whatever else
the form asks that the organizer left out (`DECISIONS.md` §905, §907).

The administrative changes to a registration are entering one, correcting the name it carries,
cancelling it, and erasing it. Each is recorded with who did it and when.

**Cancelling and erasing are different answers to different questions.** A runner who drops out
is cancelled: the place goes to the first person waiting, and the record of what they agreed to
stays, which is what the club needs if a question comes up later. A person who asks to be
removed from the club's records is erased: their registration and the declaration they signed
are deleted outright, the place is released the same way, and what remains is a line in the log
saying an administrator deleted a registration on a date and why — not who it was.

The second one exists because the first cannot answer it. A cancelled registration still holds
a name, an email address and a signed declaration, so "we cancelled you" is not a reply to
somebody asking to be forgotten, and "we cannot remove you" is not a reply the club may give.

Erasing is deliberately the heavier action: it asks for a reason, it says plainly that it cannot
be undone, and it is available to an Administrator alone.

The email is the participant identity: a participant row's address is never overwritten, and participant records are never merged in V1. An Administrator may move one registration to another address with «Schimbă adresa» (`AGENTS.md` §10.3, §15.11 verb 8): the registration is re-pointed to the participant of the new address, keeping its state, place and number; every link sent to the old address stops working; both addresses are told; and the new address receives the next step while there is one. It is one registration per press, audited, and never an unaudited database edit.

### BR-BUS-038 — Optional public runner profile

A verified participant may choose to publish a small profile.

V1 profile fields are:

- public display name;
- short biography;
- optional Strava link;
- optional Instagram link;
- optional Facebook link;
- optional TikTok link;
- optional YouTube link;
- optional personal website link.

Rules:

- the profile is private by default;
- the participant manages it through a secure emailed link rather than a password account;
- email is never displayed;
- private registration history is never displayed;
- links are validated against approved HTTPS destinations;
- external content is not embedded or imported;
- an administrator may unpublish abusive or inappropriate content;
- profiles (M4) are public by direct URL but excluded from the public sitemap and runner directory, and served with `noindex, nofollow`;
- Strava support is an outbound profile link only, not OAuth or activity synchronization.

A club member with an account has a page of their own first (`DECISIONS.md` §1176): the past races they choose, each with its result, its
links and one picture, and by a tick of theirs their last workouts, shown to nobody but them, to the club's members, or to anyone with
the link; a picture of their own stands beside their name (§1196). The profile of a participant
without an account stays M4.

### BR-BUS-039 — Public participant list

For a particular event, the club may choose to publish on the event page the names of the
people who have confirmed a place. This is a disclosure of personal data, not a display
setting, and it is treated as one.

Rules:

- **off unless the club turns it on, for one event at a time.** Every event is created with no
  public list, and no event acquires one by being copied from an event that had one;
- only people who have **confirmed** appear. Somebody part-way through registering has not
  agreed to anything yet, and publishing that they tried is a disclosure they never made;
- **the registered name and nothing else.** No email address, no status, no place number, no
  count of who is still deciding, and nothing at all about a waiting list;
- since 2026-09-25 (DECISIONS.md §396), once the privacy notice in force describes it, the list also shows the people who ticked "I want to appear" and hold a place awaiting confirmation or stand on the waiting list, each name with its state and the waiting list in its queue order without positions; a cancelled, expired, unconfirmed-address or test registration still never appears;
- **a participant is on it only because they asked to be.** The registration form of an event
  with a list offers, in plain words, "I want to appear on the participants & results list"
  («Vreau să apar pe lista de participanți & rezultate»), unticked; no tick, no listing
  (`DECISIONS.md` §143, §570 — one tick for the list and, once they are published, the results). A list switched on later means asking the people already
  registered, because a question nobody was asked cannot be answered on their behalf. A
  participant may withdraw afterwards, by writing to the club;
- **it may not be switched on until the approved privacy notice describes it.** The sample
  notice carries the paragraph with the club's facts left as placeholders; the approved wording
  is the club's to write;
- an event registered elsewhere never publishes a list here: those entries are the other
  organizer's, and this platform holds none of them;
- a demonstration registration is never a person and never appears (BR-BUS-037).

Names are listed in the order people confirmed — the one order that is a fact about them
rather than an accident of storage.

### BR-BUS-040 — Bilingual experience

Romanian and English are supported from V1.

- Romanian is the default language.
- Navigation, forms, validation messages, action pages, emails, declarations, and editorial content are localized. This is about the **public site** and the email participants receive.
- The backoffice is the club's own tool, used by a handful of people who all speak Romanian, and its labels for the club's own vocabulary — a publication state, a staff role, a registration state — are written once, in Romanian. Two copies of the same seven words made the screen harder to work on rather than easier.
- **What is written twice is only what a translator would change**: the title, the page address, the short description and the two search-engine fields. The time, the type, the capacity, the meeting point, the street address, the difficulty and the cost are one answer for the whole event, given once. Those last four used to be asked per language, and the second answer was not a translation — it was the same fact again. The trade the club accepted: the English page shows those four in the club's own words.
- **The difficulty and the cost are now chosen from a list, not typed.** Difficulty is easy, moderate or hard; cost is free or paid. An organizer picks one answer for the event and the English page says it in English, which the typed version could not do. Both may be left unanswered, and then the page says nothing about them — an event with no stated cost is not thereby free. Cost says only *whether* the event charges; if the club ever runs one that does, the amount is a separate question nobody has had to answer yet.
- Content may exist in Romanian before an English translation is ready.
- Public URLs identify the language.
- Dates and numbers are formatted for the selected language.
- A registration keeps the language used when it was created so follow-up email remains consistent.

### BR-BUS-041 — The phone is the primary device

Most people will read events, register, confirm their email, sign the declaration, and accept
a waiting-list offer on a phone, often outdoors and often in a hurry. The website is designed
for the phone first; the larger layout is derived from it.

Rules:

- every participant journey can be completed on a phone with one hand, without horizontal
  scrolling, in either language;
- the essential facts of an event are visible on the first screen of a phone;
- deadlines on the declaration and offer pages are visible without searching, and stated as a
  time of day rather than only as "thirty minutes";
- registration is one page, not a sequence of steps. Questions nobody has to answer are folded
  away behind a heading that says what they are; every consent is asked in the open, because a
  choice somebody never saw is not a choice they declined;
- when a form is refused, the page says which answers to fix and takes the person to the first
  of them, rather than returning them to the top;
- nothing important is available only by hovering with a mouse;
- emails are designed to be read on a phone;
- the organizer surfaces needed on race morning, finding a participant and seeing their
  status, work on a phone; the rest of the backoffice may be more comfortable on a laptop;
- release checks are done on a real phone over mobile data, not only in a desktop browser.

### BR-BUS-050 — Mini CMS purpose

The mini CMS exists so approved club members can maintain content without code changes.

It supports only:

- **standing pages the club writes about itself** — "About Brașov Runners", "Contact" and their
  like. They appear in the site menu in the order the club chooses, go live in both languages
  together like an event, and their address stops changing once published, so a link already
  shared keeps working. Deliberately plain: a title and text, no photo galleries and no layout
  choices, because the club needs to say things rather than design them;
- **photo albums** — from a run, a race, a meetup: a title and a date, the photos uploaded from a
  phone and shrunk on it before they leave, kept in two sizes with no location data, published
  in both languages together. Light by construction, on the club's own bucket, never on the
  hosting provider's disk;
- articles and announcements;
- event titles, descriptions, locations, images, and SEO text;
- selected static content such as About and homepage introduction;
- gallery descriptions, captions, and alternative text;
- Romanian and English versions;
- drafts, review, publication, unpublication, and archiving;
- protected preview;
- a small media library.

It is not a generic website builder.

Legal documents — the privacy notice, the terms, and the event declaration — are **not** CMS
content. No staff role edits them here in any form; new versions are loaded by the maintainer
following a written procedure, and the backoffice may only show them.

The event half of this is built and in use, and it is now the whole of an event: an organizer
creates a race, sets its times, its place, its distance and whether it takes entries at all,
duplicates last year's to make this year's, previews it, publishes it, archives it when it is
over, and deletes one made by mistake — without a developer. Deleting is refused for an event
anybody has registered for; archiving is the answer there. Articles, static pages, galleries and
the media library are not built yet.

### BR-BUS-051 — Editorial workflow

Editorial statuses are:

- **Draft:** work in progress and not public.
- **In review:** submitted by an author for an editor.
- **Published:** visible publicly, in every language the item has.
- **Archived:** no longer active and not public.

The status belongs to the event, not to one of its languages: publishing puts Romanian and
English live in the same moment, and unpublishing takes both down.

An author creates and updates drafts and submits them for review. An editor or administrator decides what is published.

Once content is published, only an editor or administrator may change the live version in V1. The interface clearly warns when a save affects the public site, and the warning has to be answered before the save is accepted.

When two people edit the same text at once, the second save is refused rather than silently overwriting the first, and the person is told to reload and reapply their change. Nothing is lost quietly.

A page address may be changed while the text has never been published. Once it has been public, it stays as it is: people and search engines have followed it.

Scheduled publication, comments, full revision history, and simultaneous collaborative editing are not planned.

### BR-BUS-052 — Content quality

Published content should be:

- accurate;
- written for runners rather than internal staff;
- clear about date, time, meeting point, distance, elevation, and required preparation where relevant;
- accessible, including meaningful image alternative text;
- free of private participant data;
- reviewed before publication when created by an author.

AI may help draft or translate content, but a responsible person reviews it before publication.

Published content must also be findable. Search engines and AI assistants both read these
pages and repeat what they say, so the essential facts of an event (date, time, meeting point,
distance, cost, whether registration is required, and whether it has been cancelled) belong in
the written text, not only in an image or a visual badge. A page that states its facts plainly
serves a newcomer, a screen reader, a search engine, and an assistant with the same words.

### BR-BUS-053 — Legal content and declarations

Privacy, terms, and declaration wording require human approval. AI must not invent legal text.

Each legal or declaration document has a version and effective date. A registration stores the exact declaration version and content hash accepted by the participant.

Changing a declaration creates a new version. It does not rewrite the historical record of people who accepted an earlier version.

The club writes this wording itself, in the backoffice, and what it may take back is deliberately
narrow. A version that has been **approved** is never edited, never deleted, and its approval is
never withdrawn — once the club has published words as its own, the record of what it published
stands whether or not anybody happened to sign against it. What may be removed is a **draft
nobody has ever seen**: an unapproved version is not on the public site and nobody can have
agreed to it, so a paragraph somebody started and thought better of does not have to stay in the
club's document list for ever. A correction to approved wording is the next version, which is
what versioning is for.

Any version can be downloaded from the backoffice as a PDF in either language, carrying the
club's logo, the version number, its effective date and the text's fingerprint on every page —
a copy to read on paper or send to an adviser. It is a rendering of the stored version, never a
place the words are written.

Until the club approves its own wording, every environment except production carries a clearly
marked **sample** privacy notice, terms and declaration: complete in structure so the club or its
lawyer can edit a concrete draft rather than face a blank page, and blank in substance so nothing
in them can be mistaken for a decision the club made. Each one says so at the top of its own
page, in both languages. Production carries none, and registration there correctly refuses
everyone until the approved text is loaded.

**An event's raffle** (2026-11-18) is the organizers' to run, and by default everybody of the groups the club ticks —
the confirmed runners with a race number, the race's elites, the confirmed volunteers with a number — is in it «din
oficiu», with nothing to do. Where the club asks **a sign-up of its own** for it, only those who sign up take part, and
a participant signs up in one of three ways while the club keeps the sign-ups open: from their own registration's page
(the link in the emails), on the raffle's form on the event's page — their race number, or their volunteer number with
«Sunt voluntar», and the name they registered with — or at the desk on race day. Each way asks them to accept the
club's **«Regulamentul tombolei»** (the raffle's rules), a legal text like the others: the platform's template, approved
by the club, never by the platform. Until the rules are approved and the privacy notice in force describes the sign-up,
no way of signing up opens — and with a sign-up of its own nobody takes part who has not signed up, so until then the
club leaves the raffle «din oficiu». A sign-up sends no email, publishes no name and is
deleted thirty days after the event; a participant withdraws before the draw from the same page, or by telling the
organizers. The form never says whether a number exists: a number and a name that do not belong together get one
neutral answer. The draw itself happens at the event, outside the site, among those signed up. A volunteer the
organizers have not confirmed — a minor whose parent has not yet agreed to the volunteering, for instance — may be
confirmed by an organizer **for the raffle alone** (2026-11-20, `DECISIONS.md` §1028): they take part with their volunteer
number and stay unconfirmed as a volunteer; a minor only once the parent or guardian agreed to the raffle, as the rules
ask, the organizer recording how — by telephone, in person or in writing — and who decided.

### BR-BUS-060 — Staff roles and least privilege

Five roles, and **they nest**: each can do everything the one below it can, plus one thing more.
That property matters more than the individual grants — a permission is a threshold rather than a
list of roles, so adding a role later cannot silently take one away.

| Staff role | Adds, on top of the role below |
| --- | --- |
| Volunteer (`CONTRIBUTOR`) | The race-day desk: scans, marks present, confirms on paper, gives a place, types a number, takes a runner off the raffle or puts them back — asked first, kept with who pressed (`DECISIONS.md` §1020); somebody who is not on the list is an organizer's to add, so the volunteer calls one (`DECISIONS.md` §1025); the finish line, «Cronometrare»: records a finisher by the bib's number or an elite's button, and undoes their own press for ten minutes (`DECISIONS.md` §986); and the raffle's tab, «Tombolă», for an event that holds a raffle: reads who takes part and who was there — names and numbers, never an address — and signs a runner up who accepted the rules (`DECISIONS.md` §1014), the raffle's files staying the organizers'. Nothing else (`DECISIONS.md` §103) |
| Copywriter (`COPYWRITER`) | The words of every event and page, in both languages, at any status; submits drafts for approval. No settings, no publishing |
| Organizer (`MODERATOR`) | Reads every event and changes none of them (`DECISIONS.md` §542); pages and the gallery — approving, publishing, unpublishing, archiving; reads the registrations, the export and the numbers; at the race-day desk, adds somebody who is not on the list («Adaugă pe cineva», with the Administrators, `DECISIONS.md` §1025); messages an event's participants; enters and corrects a race's results, presses «Start» at the gun and reads who entered each finish (`DECISIONS.md` §808, §986); confirms a volunteer who is not confirmed for the raffle alone, a minor with the parent's or guardian's agreement and how it was given (`DECISIONS.md` §1028) |
| Technical (dev) | The configuration report at `/devs`. **No participant data** |
| Admin | Every event — creating, configuring, publishing, cancelling, a series (§542); changing registrations, participants, waiting lists, test registrations, and deleting an event |
| Superadmin | The staff list itself: who is here and what they may do |

**The line that matters is between Technical and Admin, and it is personal data.** Everything up
to Technical is about the club's own content and its own configuration; everything from Admin up
is about the people who registered. That is what lets the club give somebody technical help
without also giving them the participant list.

The top of the hierarchy is defined by one capability: only a superadmin manages the staff list.
A role that could grant itself a higher one would make every rule beneath it decorative — so an
admin may read every participant record and still cannot change who else may.

Only a superadmin manages the staff list: they add a colleague by email address and role,
change a role, and revoke access. Adding someone does not send them anything yet — the platform
has no sending domain — so the entry simply waits, and access begins at that person's first
sign-in with that address. Nobody outside the list can sign in at all.

A superadmin cannot change their own role or remove their own access, and the club can never be
left without a superadmin: those refusals exist so the club cannot lock itself out of its own
backoffice.

**Permissions per person, beside the roles (`DECISIONS.md` §687).** Some jobs do not fit a rung:
the first is running the members' shop without being an administrator. Rather than a new role —
which would hand the job to every role above it, and could not be combined with being the
organizer — such a job is a permission given to one person: «Gestionează magazinul» is the first.
Only a colleague with a backoffice role below the one that already includes it may be given it
(a volunteer, a copywriter, an organizer, a technical helper — never a member, and an admin has it
by rank); it is given and taken away on the team page by whoever may manage that person, never by
the person themselves, and every change is recorded. Changing the person's role to one that may
not hold it takes it away. A permission opens the job and nothing more: it is never a way to a
member's or a participant's address.

**The team's undertaking, before the backoffice opens (`DECISIONS.md` §1006).** Every colleague below the administrator — a
volunteer, a copywriter, an organizer, a technical helper — accepts the club's «Angajament de confidențialitate și protecția
datelor pentru echipă» once per version before any page, press or file of the backoffice answers them: that they act under
the club's authority, use the participants', volunteers' and members' data only for their role's tasks and keep them
confidential, during and after the role. Until the club approves a version nobody is asked; an admin and a superadmin
never are; a new version is asked once more. The team page says who accepted which version, when and under which name.

Participants are not application roles. Having permission to write articles does not grant access to participant data.

**«Voluntar» names two different things, and the words keep them apart (`DECISIONS.md` §754).** The
staff role above — the **desk Volunteer** (`CONTRIBUTOR`) — is an account on «Echipa» that signs in
and works the race-day desk. An **event's volunteer** («voluntar la eveniment», the «Voluntari» card
of one event) is a person who offered to help at that event, or whom an organizer entered: a name,
an address, a telephone number and a role the club defined for that event. An event's volunteer has
no account, signs in nowhere, holds no place of the race and is not a participant; whoever works at
the desk also needs an account on «Echipa», with the role Voluntar. An event's volunteer accepts the
club's **volunteer agreement** («Contract de voluntariat»: unpaid help, what the volunteer and the club
each do) — on the event page's form, from an emailed single-use link, or by signing the printed copy at
the desk — and is «Contract neacceptat încă» on the card until they do.

An administrator can also fill an event's queue with clearly labelled **test registrations**, so
the waiting list can be watched working without ten real mailboxes, and remove them again so the
demonstration is repeatable. They behave exactly like real entries — they take places and are
promoted in turn — and they are left out of every count the club is given. They cannot be created
in production at all, and the addresses behind them can never receive mail.

### BR-BUS-070 — Participant privacy

Participant lists are private.

The public website must not reveal email addresses, private registration lists, declaration records, management links, or backoffice details.

A public runner profile exposes only information the participant explicitly published. Public profile publication does not automatically publish event participation.

The platform collects only information needed by the active workflow. V1 normally needs name, email, language, registration state, declaration acceptance, transactional email state, and optional public profile fields.

A visitor may write to the club through a contact form on the website; the message goes to the club's own mailbox as ordinary correspondence, is used only to answer, and is never stored by the platform.

### BR-BUS-071 — Participant exports

Only an administrator may export participant data.

Exports are created for a real organizer need, contain only necessary fields, and are not stored publicly. The action is recorded.

### BR-BUS-072 — Public results require consent given at registration

Published race results are a public list of people by name. That is only lawful and fair when
each person has agreed to it.

Rules:

- at registration the participant chooses whether their name may appear in public results;
  the choice and its wording version are recorded with the registration;
- the choice can be changed from the registration management page until the results for that
  event are published;
- a participant who declines appears in results as an anonymous entry with distance, result,
  and status only;
- after publication, a name-removal request is handled by the club through the privacy
  contact, and the results are republished;
- the consent is collected from the first registration onward (M1), even though results are
  published only from M2, because it cannot be gathered afterwards;
- the default for the choice is an owner decision recorded in section 9;
- one exception, for a runner the club enters by hand who never registered (no form, so no choice at
  registration): the name appears only while a staff member has recorded that the person agreed to appear
  by name, the record naming who recorded it and when (audited), under a privacy notice that describes it;
  for a minor it is the parent or guardian who tells the organizers; without that record the entry is
  anonymous, like a participant who declines. A registered participant's own choice is never replaced by
  a staff record, and the agreement can be withdrawn at any time by writing to the club.

### BR-BUS-080 — Transactional email

V1 email is operational, not marketing.

Messages include:

- confirm your email;
- complete and sign the declaration;
- joined waiting list;
- a place is available from the waiting list;
- registration confirmed;
- registration cancelled;
- waiting-list offer expired;
- a held place that lapsed: once for each place lost, to the person who had not signed the declaration by the deadline when somebody else wanted the place, or at the deadline the club set to release the unsigned places, with what they can still do — never after the start or for a cancelled event (`DECISIONS.md` §638, §914);
- that release, once per deadline, to each Administrator: how many places were released and how many are still unsigned, the free places and the waiting list after it, and who gives the places now — never a name (`DECISIONS.md` §914);
- secure registration-management link;
- secure public-profile management link;
- current registration status notice for a cancelled or expired registration;
- the reminder before the event and the thank-you after it;
- the signed declaration to the participant, and the club's archive copy;
- a race number given by hand;
- a staff invitation: who added the colleague, as what, and where to sign in (`DECISIONS.md` §141);
- "registration is open", once, to an address left on the event's page before its window — the address kept only until the message is queued (`DECISIONS.md` §146);
- "somebody has confirmed", to the club's own mailboxes: who, which event, which race number. Only when the club has named a mailbox for it, never for a test registration (`DECISIONS.md` §245).

Who at the club receives the archive copy of a signed declaration, and who is told when somebody confirms, is set in the backoffice rather than in the deployment: one mailbox for the declarations, plus visible copies (Cc) and hidden ones (Bcc), and a list for the confirmation notices. A hidden copy delivers the participant's name and identity document to a mailbox nobody on the message can see, and the screen that sets it says so (`DECISIONS.md` §244).

The club writes its own wording for any message — the subject and the paragraphs, in each language, from the backoffice, with a preview of the result. What a message *carries* is not editable: the button and its secure link, the QR code, the attached declaration and the sign-off are the platform's, because they are what makes the message work rather than what it says (`DECISIONS.md` §247).

The club can switch the anti-bot check on the registration and contact forms on or off from the backoffice, without a developer — because the day it starts refusing real people is the day it must be quickest to stop. The quieter defences stay on regardless (`DECISIONS.md` §254).

The club designs its own race number: what is printed on it — the runner's name, the event, the date, the club's logo — how large the number is, where the name sits, a picture of its own instead of the coloured band, a strip of sponsors, and cut marks on the printed sheet. The preview in the backoffice is the sheet that prints (`DECISIONS.md` §249).

An administrator may resend the state-appropriate message. QA email is captured or restricted to approved testers. Production email goes to the intended participant.

Every staff press that can send an email says which email leaves, to whom, before it is pressed; the toast after it says what left and when; and «Emailuri azi» lists the day's emails by press. Where it is sensible, the person's own email may be left unsent: a race number given by hand, a cancellation by staff (one or in bulk), a runner turned volunteer, a volunteer's roles given, taken or changed (and a volunteer added or reopened with roles), the volunteer's second copy of their agreement once the parent's consent is recorded on paper, a shop order marked paid, a colleague's or members' invitation («Adaugă fără invitație»: nothing is sent and the sign-in provider is not asked — «Retrimite invitația» sends both later), the declaration sent again when a save moves a deadline later (one moved earlier is always told), and the new-event alert to the newsletter's subscribers at a publication. Where the press asks a question, the email is the answer pressed: two answers, «… și trimite emailul» and «… fără email», no box ticked in advance and Enter answering neither (`DECISIONS.md` §976) — the race number by hand, the cancellations, «Transformă în voluntar», a cancelled volunteer reopened with roles, the parent's consent on paper, «Marchează plătită», the invitations on «Echipa» («Adaugă și trimite invitația» / «Adaugă fără invitație») and the three publications («Publică și anunță abonații» / «Publică fără anunț»). Beside a button that asks nothing, it is a box «Trimite emailul», ticked by default: a volunteer's roles block, «Adaugă voluntarul», «Salvează» on a volunteer, and the editor's «Trimite din nou „Semnează declarația”» beside the save. What the press sends anybody else always goes — the freed place's offer to the next in line, the club's archive and notices. The email is never optional where it is the point: a resend, an offer, a declaration to sign, a link, the copy of a document the person signed (the desk's paper confirmation, the volunteer's paper contract), and the club's refusal under the terms, whose email states its ground. The audit trail records every email left unsent (`DECISIONS.md` §912).

Newsletters and promotional campaigns require a separate consent model and decision.

### BR-BUS-090 — QA before production

Every normal release is tested in QA before production.

- `qa` contains the integrated release candidate.
- `main` contains production.
- Every change reaches `qa` on a branch named for what it carries, so whoever reads the list of
  pull requests knows what each one will change.
- QA uses synthetic participant data.
- QA cannot send arbitrary live email.
- Production data is not copied into QA.

### BR-BUS-100 — AI review is advisory and read-only

Claude, Codex, or another AI reviewer may read repository content, pull requests, checks, and pipeline logs. By default it publishes findings only as a workflow summary or artifact.

When pull-request comments are desired, a separate trusted relay may post validated output. The AI review job itself remains read-only. Neither component may push code, modify branches or workflows, merge, deploy, alter settings, or read production secrets. Human maintainers remain responsible for release decisions.

## 5. Content types

### Articles and announcements

Examples:

- upcoming event announcements;
- event recaps;
- training or safety guidance;
- volunteer information;
- community stories;
- sponsor acknowledgements when approved.

Required publication information:

- language;
- title and slug;
- short summary;
- body;
- author attribution where desired;
- publication status and date;
- SEO title and description or approved defaults;
- cover image and alternative text when used.

### Event content

Operational details and editorial descriptions are related but different.

Operational details include:

- event type and status;
- start and end time;
- capacity;
- registration mode and dates;
- declaration version;
- waiting-list availability.

Editorial content includes:

- title and description;
- meeting-point wording;
- difficulty wording;
- image and alternative text;
- SEO text;
- localized slug.

Authors may work on assigned editorial content. Editors or administrators control operational registration settings.

### Legal documents

Privacy notice, terms, and the event declaration are versioned legal documents, not
ordinary editorial content. Each has a key, a version number, an effective date, an
approval record, and Romanian and English bodies.

Rules:

- an administrator introduces a new version; authors and editors cannot edit them;
- a version that a participant has already accepted is never modified;
- the privacy notice and terms are reachable from every public page;
- the wording is approved by a responsible person before production use.

### Static pages

V1 may allow editing a small fixed list:

- About;
- homepage introduction;
- community or organizer introduction;
- contact and social information when approved.

The CMS cannot create arbitrary site routes or page layouts.

### Galleries

Galleries include:

- title and description;
- optional link to an event;
- images;
- captions;
- alternative text;
- sort order;
- language-specific publication.

## 6. Main journeys

### Register when a place is available

1. A visitor opens the event page and sees the current free-place count.
2. They submit their full name and email without creating an account.
3. They receive and open the confirmation email.
4. The platform confirms the email and temporarily holds a place.
5. They read and sign the approved declaration.
6. Their registration becomes confirmed.
7. They receive a confirmation email with a secure unregistration link.

### Join and leave the waiting list

1. The event page shows zero free places and offers the waiting list.
2. The participant submits name and email and confirms the address.
3. They enter the waiting list without consuming a place.
4. They may unregister from the waiting list through the emailed management link.

### Claim a waiting-list place

1. A confirmed participant unregisters or another hold expires.
2. The next eligible waiting participant receives a time-limited offer.
3. The public free-place count remains zero while that place is held.
4. The participant opens the offer and signs the declaration before the deadline.
5. Their registration becomes confirmed.
6. If the offer expires or is declined, the place is offered again.

### Unregister a confirmed registration

1. The participant opens the management link from their email.
2. They review the event and current registration state.
3. They explicitly confirm unregistration.
4. The registration becomes cancelled and the place is released.
5. They receive a cancellation email.
6. The system evaluates the waiting list.

### Publish a runner profile

1. A verified participant requests or receives a profile-management link.
2. They add a public name, short biography, and selected social links.
3. They explicitly publish the profile.
4. The profile becomes available by its direct URL without exposing email or registration history.
5. They can later request another management link to edit or unpublish it.

### Publish an article

1. An author creates a Romanian draft.
2. The author or another contributor adds an English draft when required.
3. The author previews the page.
4. The author submits it for review.
5. An editor corrects and publishes each language independently.
6. The published language appears in listings, metadata, and sitemap entries.

## 7. Success conditions

The product is successful when:

- visitors can understand the next club activities quickly on a phone;
- a participant can register, confirm, and sign on a phone in under a minute of their own time;
- exact free-place counts are accurate under concurrent registration activity;
- participants register, confirm email, sign the declaration, waitlist, and unregister without an account;
- duplicate Gmail aliases do not create duplicate registrations;
- waiting-list offers are reliable and auditable;
- transactional email can be resent from the backoffice;
- optional public profiles expose only explicitly published information;
- trusted contributors keep content current without a developer;
- organizers manage participants privately;
- QA catches changes before production;
- one freelancer can maintain and hand over the system.

Do not define success using invented visitor, registration, or conversion numbers. Real targets may be added only after the club agrees them.

## 8. Scope, milestones, and deferred items

The launchable product is milestone **M1**. Later milestones are scheduled and ordered by the
owner (see `DECISIONS.md` §13). Everything is built in that order.

| Milestone | Delivers |
| --- | --- |
| M1 — Launch | Public event pages, the complete registration journey with waiting list, staff login with a minimal backoffice, live transactional email, legal documents, production on the custom domain |
| M2 — Race features | Multi-distance race pages and registration, bib assignment and export, results import and publishing with consent, backoffice completeness (resend, export, staff-created registrations, exceptional promotion) |
| M3 — Announcements | Timestamped event updates with editorial approval, and operational notices to registered participants |
| M4 — Runner profiles | Optional public runner profiles with social links, moderation |
| M5 — Mini CMS | Articles, static pages, galleries and media, the Author role in full |

Requirements for a milestone are written in `SPECS.md` when that milestone starts, not
before. M1 requirements are complete. The three M2 items that are cheap now and expensive
later are in M1: the race grouping (BR-BUS-012), results consent at registration (BR-BUS-072),
and a bib-number field on the registration.

### Not planned

These are not scheduled. Building any of them requires an owner decision recorded in
`DECISIONS.md` first.

- payments, refunds, and invoices;
- team, proxy, household, and minor registration;
- configurable event-question builders;
- emergency contacts, medical information, identity documents, and age verification;
- birth year and gender collection, and therefore age or gender result categories;
- paper/offline declaration capture (`DECISIONS.md` §10 proposes a bounded form);
- race-day check-in and timing integration;
- participant-record merge workflows;
- points, badges, streaks, rankings, and other gamification;
- recurring-event generation;
- route and GPX tools;
- Strava/Garmin OAuth, activity import, or statistics;
- searchable runner directory;
- public attendance history;
- participant-uploaded profile photos;
- bulk race photo hosting (`DECISIONS.md` §8);
- newsletter campaigns and marketing automation;
- scheduled publishing;
- content comments and collaborative editing;
- arbitrary page building;
- automatic unreviewed AI publication.

## 9. Owner decisions required before production

The club must approve:

- final brand identity and public wording;
- privacy, terms, and declaration text;
- whether typed-name acceptance is sufficient for the intended events, or whether the drawn
  (mouse or touch) signature and emailed PDF copy the owner sketched on 2026-09-16 replace it —
  and, if a copy goes to a club mailbox, that the privacy notice says so (`DECISIONS.md` §56);
- retention, deletion, and historical-record policy;
- support and organizer contact addresses;
- production sender name and email address;
- photo-consent and removal procedure;
- initial staff receiving Author, Editor, or Admin access;
- final confirmation-link, direct-hold, and waiting-list offer durations if different from the initial defaults of 48 hours, 30 minutes, and 24 hours — set on `/admin/emails` → Termene since `BR-V1.86` (§377);
- the domain name to be registered and bound at the end of M1;
- any future event requiring questions, minors, medical data, payments, or results;
- ~~whether analytics is needed and what consent is required~~ — decided 2026-12-22 (`DECISIONS.md` §1126):
  the site counts its own visits, without cookies and without recognising a reader; the privacy notice the club
  approves says so, and a browser's own setting stops it. Some of the totals may be shown to anyone, on «Statistici»,
  once that notice says so and the club publishes the page (§1134). The ads' tag loads only with consent (§1111);
- the default for the public-results consent at registration, and its wording;
- ~~whether AI training crawlers may use the club's published content~~ — decided 2026-12-01
  (`DECISIONS.md` §1060): they may, like the crawlers that retrieve pages to answer questions and
  the search engines; production's `robots.txt` names none of them.

### BR-BUS-101 — Hosting and ownership stay simple

Brașov Runners should own the domain, hosting, repository, database, staff authentication, email service, and media storage accounts. A freelancer may be granted access but must not become the only person capable of recovering the platform.

The application's host is Azure App Service since December 2026, one server for QA and one for production; Vercel, the V1 host, stays as the spare. This is an operational choice, not a product dependency: changing hosting later must not change registration, waiting-list, declaration, CMS, profile, or participant behavior.

QA and production have separate database servers, on Azure since December 2026: the smallest size
offered there, paid from the nonprofit grant, each keeping its last 14 days so that any moment of
them can be brought back. The small server is appropriate while the club values low cost over a
contractual availability promise. Move to a size or a plan with stronger guarantees or additional
security controls only when the club decides those guarantees are worth their higher price, not
merely because a quiet database accumulated ordinary use. The cost screen must name the plan that
is actually active and show usage as money; it must not present the 100 CU-hours of Neon's Free
plan as a current outage threshold. Neon held both databases until then. The checkpoint set for
December 2026, whether its account returns to Free, is settled by the move: no site depends on it
any more, and it is on Free since 2026-12-24.

The public domain and normal DNS stay with the club's registrar, which may change. Cloudflare is used for R2 media storage and does not need to control the main site's DNS unless a later feature requires it.

The source repository starts under the maintainer's personal GitHub account and is
transferred to a club-owned organization before handover, so that the club, not an
individual, owns the code.

The public domain is bound at the end of M1. Until then both applications run on their provider-assigned hostnames. Binding the real domain must be a configuration and DNS change only, with no change to application behavior.

The club may hold more than one domain name over time. Exactly one of them is the site's canonical address at any moment; every other one redirects to it, so a visitor, a search engine and an email link all arrive at the same place. Which domain is canonical is an operational setting, and changing it must be a configuration change with no change to application behavior.

## 10. Document synchronization

When a rule in this file changes:

1. update its requirements and acceptance criteria in `SPECS.md`;
2. update implementation constraints in `AGENTS.md`;
3. update provider or repository steps in `SETUP.md` when affected;
4. update the summary in `README.md`;
5. bump the shared baseline marker in all six documents;
6. append the reason to `DECISIONS.md` without rewriting existing history;
7. update `MANIFEST.txt` when the change is a headline decision.

A change is never a single-file edit. `AGENTS.md` §1.4 holds the change-type matrix that
says which documents each kind of change affects.
