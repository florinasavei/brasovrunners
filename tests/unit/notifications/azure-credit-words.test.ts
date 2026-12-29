import { describe, expect, it } from "vitest";
import { azureAlerts, azureBalanceOf, azureCostsOf, azureCreditView, azureGrantOf, type AzureAlert, type AzureCreditView, type AzurePart, NOTHING_READ } from "@/modules/diagnostics/domain/azure-credit";
import { azureAlertEmail, azureAlertWords } from "@/modules/notifications/azure-credit-words";
import { balanceAnswer, costsAnswer, everyDay, type FakeCost, lotsAnswer } from "../../helpers/fake-azure";

/**
 * §1136 — the words of the Azure credit's alerts, as the email and «Costuri» both say them: what happened, what it means for the card,
 * and the one thing to do. In Romanian and in English, with nothing left unfilled.
 */
const LIVE = "rg-club-production";
const PAGE = "https://club.example.org/ro/admin/settings/costs";

function situation(iso: string, { left = 1_746, pending = 0, costs = [] as readonly FakeCost[], uncoveredSince = null as string | null, readAt = iso } = {}) {
  const now = new Date(iso);
  const at = new Date(readAt).toISOString();
  const reading = { balance: azureBalanceOf(balanceAnswer({ left: left / 0.9, pending: pending / 0.9 }), at), grant: azureGrantOf(lotsAnswer(), at), costs: azureCostsOf(costsAnswer(costs), at) };
  return { view: azureCreditView(reading, now), alerts: azureAlerts(reading, { since: at, uncoveredSince, reading: NOTHING_READ }, now) };
}

const only = ({ view, alerts }: { view: AzureCreditView; alerts: AzureAlert[] }, kind: AzureAlert["kind"]) => {
  const alert = alerts.find((one) => one.kind === kind);
  if (!alert) throw new Error(`no ${kind} alert here`);
  const said = (locale: "ro" | "en") => {
    const { subject, paragraphs } = azureAlertWords(alert, view, locale);
    return [subject, ...paragraphs].join("\n").replaceAll("\u00a0", " ");
  };
  return { ro: said("ro"), en: said("en") };
};

function unread(parts: AzurePart[]) {
  const { view } = situation("2026-12-25T06:00:00Z");
  return only({ view, alerts: [{ kind: "unread", parts, since: new Date("2026-12-21T06:00:00Z"), key: "unread" }] }, "unread");
}

const DEAR = everyDay("2026-12-01", "2026-12-24", "rg-club-pictures", 3);
const SITUATIONS: Record<string, ReturnType<typeof only>> = {
  expired: only(situation("2027-11-05T06:00:00Z", { costs: everyDay("2027-10-01", "2027-11-04", LIVE, 1) }), "card"),
  spent: only(situation("2026-12-25T06:00:00Z", { left: 0, costs: DEAR, pending: 72 }), "card"),
  uncovered: only(situation("2026-12-25T06:00:00Z", { costs: DEAR, uncoveredSince: "2026-12-24T06:00:00Z" }), "card"),
  renew: only(situation("2027-10-28T05:00:00Z"), "renew"),
  tomorrow: only(situation("2027-11-03T06:00:00Z"), "renew"),
  today: only(situation("2027-11-04T06:00:00Z"), "renew"),
  passed: only(situation("2027-11-05T06:00:00Z", { readAt: "2027-11-04T06:00:00Z" }), "renew"),
  spentInItsLastMonth: only(situation("2027-10-20T06:00:00Z", { left: 0, costs: everyDay("2027-10-01", "2027-10-19", LIVE, 3), pending: 57 }), "card"),
  renewWithNothingLeft: only(situation("2027-10-20T06:00:00Z", { left: 0, costs: everyDay("2027-10-01", "2027-10-19", LIVE, 3), pending: 57 }), "renew"),
  lowFromLastMonth: only(situation("2027-01-02T06:00:00Z", { left: 186, costs: DEAR, pending: 72, readAt: "2026-12-31T06:00:00Z" }), "low"),
  low: only(situation("2026-12-25T06:00:00Z", { left: 186, costs: DEAR, pending: 72 }), "low"),
  month: only(situation("2026-12-25T06:00:00Z", { costs: DEAR, pending: 72 }), "month"),
  monthNothingLeft: only(situation("2026-12-25T06:00:00Z", { left: 0, costs: DEAR, pending: 72 }), "month"),
  monthNotCovered: only(situation("2026-12-25T06:00:00Z", { costs: DEAR }), "month"),
  firstDays: only(situation("2027-01-02T06:00:00Z", { costs: [["2027-01-01", LIVE, 61]], pending: 61 }), "month"),
  unread: unread(["balance", "grant", "costs"]),
  unreadCosts: unread(["costs"]),
};

describe("§1136 the words of the Azure credit's alerts", () => {
  it.each(Object.entries(SITUATIONS))("«%s» leaves nothing unfilled, in either language", (_name, { ro, en }) => {
    for (const words of [ro, en]) {
      expect(words).not.toMatch(/undefined|null|NaN|Invalid|—|\{|\}/);
      expect(words.split("\n").length).toBeGreaterThan(1);
      // The card says them too: a screen's own rule (`i18n/plain-words.test.ts`), which reads the catalogues alone.
      expect(words).not.toMatch(/§|\.md\b|de obicei|în general|\busually\b|\bgenerally\b|platform/i);
      for (const line of words.split("\n")) expect(line.length, line).toBeLessThanOrEqual(200);
    }
    // The same facts: every amount said in one is said in the other, in its own way of writing it.
    const amounts = (words: string) => [...words.matchAll(/([\d.,]+) (?:€|USD)/g)].map((found) => found[1].replace(/[.,]/g, ""));
    expect(amounts(ro)).toEqual(amounts(en));
  });

  it("says who pays from now on, and that the site does not stop", () => {
    expect(SITUATIONS.expired.ro).toContain("Creditul Azure a expirat: acum plătește cardul\nUltima lui zi a fost joi, 4 nov. 2027. Site-ul merge mai departe, dar ce consumă se ia acum de pe card.");
    expect(SITUATIONS.spent.ro).toContain("Creditul Azure s-a terminat: acum plătește cardul");
    expect(SITUATIONS.spent.ro).toContain("În decembrie s-a dus pe: altceva decât site-ul 72,00 €.");
    expect(SITUATIONS.spent.ro).toContain("Creditul următor se poate cere începând cu marți, 5 oct. 2027.");
    expect(SITUATIONS.uncovered.ro).toContain("Azure: creditul nu acoperă 72,00 €\nAzure are costuri de 72,00 € care nu se iau din credit. Suma aceasta poate ajunge pe card.");
    expect(SITUATIONS.uncovered.en).toContain("Azure: the credit does not cover 72.00 €\n");
  });

  it("does not call last month «this month», nor say «from» of a day already past", () => {
    // The costs were read last on 31 December, and it is January.
    expect(SITUATIONS.lowFromLastMonth.ro).toContain("În decembrie s-a dus pe: altceva decât site-ul 72,00 €.");
    expect(SITUATIONS.lowFromLastMonth.en).toContain("In December it went on: something other than the site 72.00 €.");
    for (const { ro, en } of [SITUATIONS.lowFromLastMonth, SITUATIONS.spent]) expect(ro + en).not.toMatch(/Luna aceasta|This month/);
    expect(SITUATIONS.spentInItsLastMonth.ro).toContain("Creditul următor se poate cere acum. Intră pe nonprofit.microsoft.com");
    expect(SITUATIONS.spentInItsLastMonth.en).toContain("The next credit can be asked for now. Sign in at nonprofit.microsoft.com");
    // Nothing is left to lose, and the card pays already: only the renewal is asked for.
    expect(SITUATIONS.renew.ro).toContain("Ce rămâne din creditul de acum se pierde oricum.");
    expect(SITUATIONS.renewWithNothingLeft.ro).not.toMatch(/se pierde|de atunci/);
    expect(SITUATIONS.renewWithNothingLeft.en).not.toMatch(/is lost|from then on/);
  });

  it("does not know whether a credit was renewed once its last day passed unread, and says so", () => {
    expect(SITUATIONS.passed.ro).toContain("Ultima zi a creditului Azure a trecut: verifică dacă e reînnoit\nA fost joi, 4 nov. 2027, iar de atunci site-ul nu a mai citit creditul: nu știe dacă a fost reînnoit.");
    expect(SITUATIONS.passed.en).toContain("The Azure credit's last day has passed: check that it was renewed\nIt was Thursday, 4 Nov 2027,");
    // Expired for certain: the button may be gone.
    expect(SITUATIONS.expired.ro).toContain("Dacă „Renew Now” nu mai apare acolo");
  });

  it("says what a dear month means and what to do about it", () => {
    expect(SITUATIONS.month.ro).toContain("E peste 60,00 €, mai mult decât o lună obișnuită. Cât timp mai e credit, luna se plătește din el, și mai sunt 1.746,00 €: doar se termină mai repede.");
    expect(SITUATIONS.month.ro).toContain("Nu te așteptai? Oprește în Azure ce nu îți trebuie, dar nimic din grupurile cu „production” sau „shared” în nume: acolo sunt site-ul live și cheile clubului.");
    expect(SITUATIONS.month.en).toContain("Not expected? Switch off in Azure what you do not need, but nothing in the groups with “production” or “shared” in their names: they hold the live site and the club's keys.");
    // With nothing left, or charges the credit does not take, it does not say that the credit pays.
    for (const { ro, en } of [SITUATIONS.monthNothingLeft, SITUATIONS.monthNotCovered]) {
      expect(ro).toContain("E peste 60,00 €, mai mult decât o lună obișnuită.\n");
      expect(en).toContain("That is over 60.00 €, more than a usual month.\n");
    }
  });

  it("names the day the way it is said, and where the renewal is asked for", () => {
    expect(SITUATIONS.renew.ro).toContain("expiră peste 7 zile");
    expect(SITUATIONS.renew.en).toContain("expires in 7 days");
    expect(SITUATIONS.tomorrow.ro).toContain("expiră mâine");
    expect(SITUATIONS.tomorrow.en).toContain("expires tomorrow");
    expect(SITUATIONS.today.ro).toContain("expiră azi");
    expect(SITUATIONS.today.en).toContain("expires today");
    for (const words of [SITUATIONS.renew, SITUATIONS.expired]) for (const said of [words.ro, words.en]) expect(said).toContain("nonprofit.microsoft.com");
  });

  it("says how fast it goes, and what a month's first days have already cost", () => {
    // 24 days at 3 € and seven more: 93 € a month, two of them left.
    expect(SITUATIONS.low.ro).toContain("Creditul Azure e pe terminate: mai sunt 186,00 €\nLa 93,00 € pe lună ajunge până miercuri, 24 feb. 2027, mai puțin de 3 luni.");
    expect(SITUATIONS.month.ro).toContain("Azure: luna aceasta se îndreaptă spre 93,00 €\nPână acum a costat 72,00 €; dacă zilele rămase costă cât ultimele, se termină la 93,00 €. Luna trecută a costat 0,00 €.");
    expect(SITUATIONS.firstDays.ro).toContain("Azure: luna aceasta a costat deja 61,00 €\nPână acum a costat 61,00 €. Luna trecută a costat 0,00 €.");
    expect(SITUATIONS.firstDays.en).toContain("Azure: this month has already cost 61.00 €");
  });

  it("says what it can no longer read, and who gives the right to read it again", () => {
    expect(SITUATIONS.unread.ro).toContain("Site-ul nu poate citi creditul Azure\nDe luni, 21 dec. 2026, Azure nu spune site-ului cât credit a mai rămas, până când e valabil și cât costă luna.");
    expect(SITUATIONS.unread.en).toContain("Since Monday, 21 Dec 2026, Azure has not told the site how much credit is left, how long it is valid and what the month costs.");
    expect(SITUATIONS.unread.ro).toContain("„not-allowed” înseamnă că site-ul și-a pierdut dreptul de a citi, iar cine are contul Azure al clubului i-l dă din nou.");
    // One refused alone is not a right that was lost.
    expect(SITUATIONS.unreadCosts.ro).toContain("Site-ul nu poate citi din Azure cât costă luna\n");
    expect(SITUATIONS.unreadCosts.ro).toContain("Restul se citește, deci dreptul e la locul lui.");
    expect(SITUATIONS.unreadCosts.en).toContain("The site cannot read from Azure what the month costs\n");
    expect(SITUATIONS.unreadCosts.ro).not.toContain("pierdut dreptul");
  });

  it("is an email of the club's own, tagged, with the way to the page", () => {
    const { view, alerts } = situation("2027-11-04T06:00:00Z");
    const email = azureAlertEmail(alerts[0], view, "ro", PAGE);
    expect(email.subject).toBe("[sistem] Creditul Azure expiră azi: trebuie reînnoit");
    expect(email.text.split("\n\n").at(-1)).toBe(`Cifrele sunt pe această pagină: ${PAGE}`);
    expect(email.html).toBe(email.text.split("\n\n").map((line) => `<p>${line}</p>`).join(""));
  });
});
