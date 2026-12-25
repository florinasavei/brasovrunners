import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AzureCreditForPage } from "@/modules/diagnostics/azure-credit";
import { azureAlerts, azureBalanceOf, azureCostsOf, azureGrantOf, type AzureReading, NOTHING_READ } from "@/modules/diagnostics/domain/azure-credit";
import { balanceAnswer, costsAnswer, everyDay, type FakeCost, type FakeLot, lotsAnswer } from "../../helpers/fake-azure";

/**
 * §NNN — the first card of «Costuri», rendered to HTML the way the page sends it, over the real catalogues and in both languages: the
 * credit left as the page's largest line, what needs a person in the words of the email about it, four facts, the rest behind a press.
 */
const state = { locale: "ro" as "ro" | "en" };
vi.mock("next-intl/server", async () => {
  const { createFormatter, createTranslator } = await import("next-intl");
  const catalogues = {
    ro: (await import("../../../messages/ro.json")).default,
    en: (await import("../../../messages/en.json")).default,
  };
  return {
    getTranslations: async (namespace: string) => createTranslator({ locale: state.locale, messages: catalogues[state.locale], namespace: namespace as "Admin" }),
    getFormatter: async () => createFormatter({ locale: state.locale, timeZone: "Europe/Bucharest" }),
    getLocale: async () => state.locale,
  };
});

const { default: AzureCreditPanel, AzureCreditWaiting } = await import("@/modules/diagnostics/ui/AzureCreditPanel");

const NOW = new Date("2026-12-25T08:05:00.000Z");
const USUAL: readonly FakeCost[] = [
  ...everyDay("2026-11-21", "2026-11-30", "rg-club-shared", 1),
  ...everyDay("2026-12-11", "2026-12-24", "rg-club-production", 0.4),
  ...everyDay("2026-12-11", "2026-12-24", "rg-club-qa", 0.4),
];

type Given = { when?: Date; left?: number; pending?: number; lots?: readonly FakeLot[]; costs?: readonly FakeCost[] };
function read({ when = NOW, left = 1_746.73, pending = 11.2, lots, costs = USUAL }: Given = {}): AzureReading {
  const at = when.toISOString();
  return { balance: azureBalanceOf(balanceAnswer({ left: left / 0.9, pending: pending / 0.9 }), at), grant: azureGrantOf(lotsAnswer(lots), at), costs: azureCostsOf(costsAnswer(costs), at) };
}
function credit(reading: AzureReading, now = NOW, patch: Partial<AzureCreditForPage> = {}, uncoveredSince: string | null = null): AzureCreditForPage {
  return { reading, reasons: {}, alerts: azureAlerts(reading, { since: now.toISOString(), uncoveredSince, reading }, now), ...patch };
}

async function render(locale: "ro" | "en", given: Parameters<typeof AzureCreditPanel>[0]["credit"], now = NOW) {
  state.locale = locale;
  return renderToStaticMarkup((await AzureCreditPanel({ locale, credit: given, now })) as ReactElement);
}
const text = (html: string) =>
  html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, " ").trim();
/** The words of one element, by its test id: from its opening tag to the one that closes it. */
function part(html: string, id: string): string {
  const open = new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`).exec(html);
  if (!open) return "";
  const tags = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "g");
  tags.lastIndex = open.index;
  let depth = 0;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return text(html.slice(open.index, tag.index));
  }
  return "";
}

describe("§NNN «Azure: mai ai X din credit»", () => {
  it("says what is left first, then the month, how long it lasts and when it is renewed, in Romanian", async () => {
    const html = await render("ro", credit(read()));
    const words = text(html);
    expect(html).toMatch(/<h2[^>]*id="azure-credit-title"/);
    expect(part(html, "azure-credit-left")).toContain("Azure: mai ai 1.746,73 € din credit");
    expect(html).toContain('data-level="ok"');
    expect(part(html, "azure-credit-state")).toBe("în regulă");
    expect(part(html, "azure-credit-original")).toBe("1.940,81 USD din cei 2.000,00 USD primiți de la Microsoft.");
    expect(words).toContain("În decembrie, până acum 11,20 €");
    // Today and six more days at 0,80 €.
    expect(words).toContain("Până la sfârșitul lunii cam 16,80 €");
    expect(words).toContain("Cât ține până expiră");
    expect(words).toContain("De reînnoit mar., 5 oct. 2027 – joi, 4 nov. 2027");
    expect(words).toContain("Se plătește din credit, nu de pe card.");
    expect(html).not.toContain("azure-credit-alert-");
    expect(html).not.toContain("azure-credit-unread");
  });

  it("reads the same in English, with the same figures", async () => {
    const html = await render("en", credit(read()));
    const words = text(html);
    expect(part(html, "azure-credit-left")).toContain("Azure: 1,746.73 € of the credit left");
    expect(words).toContain("1,940.81 USD of the 2,000.00 USD given by Microsoft.");
    expect(words).toContain("In December, so far 11.20 €");
    expect(words).toContain("By the end of the month about 16.80 €");
    expect(words).toContain("How long it lasts until it expires");
    expect(words).toContain("To be renewed Tue, 5 Oct 2027 – Thu, 4 Nov 2027");
    expect(words).toContain("Paid from the credit, not from the card.");
  });

  it("keeps where it goes, when an email comes and how it is renewed one press away, closed", async () => {
    const html = await render("ro", credit(read()));
    const fold = /<details[^>]*data-testid="azure-credit-more"[\s\S]*<\/details>/.exec(html)?.[0] ?? "";
    expect(fold).toMatch(/^<details(?![^>]* open)/);
    const words = text(fold);
    expect(words).toContain("Detalii și alerte");
    expect(words).toContain("Pe ce s-a dus în decembrie site-ul live: 5,60 € site-ul de test: 5,60 € În noiembrie: 10,00 €.");
    expect(words).toContain("La 16,80 € pe lună, creditul ajunge până expiră. Ce rămâne nefolosit atunci se pierde.");
    expect(words).toContain("mai ajunge mai puțin de 3 luni");
    expect(words).toContain("o lună se îndreaptă spre mai mult de 60,00 €");
    expect(words).toContain("site-ul nu mai poate citi creditul de 3 zile");
    expect(words).toContain("Site-ul se uită o dată pe zi, după ora 08:00, și scrie tuturor administratorilor.");
    expect(words).toContain("nonprofit.microsoft.com");
    expect(words).toContain("Citit de la Azure vin., 25 dec. 2026, la 10:05.");
    // Nothing to fill in or save: the card only reads.
    expect(html).not.toContain("<form");
  });

  it("says when the credit runs out, where that comes before its last day", async () => {
    const dear = everyDay("2026-11-01", "2026-11-30", "rg-club-production", 100 / 30);
    const reading = read({ left: 250, costs: dear, pending: 0 });
    const html = await render("ro", credit(reading));
    expect(part(html, "azure-credit-lasts")).toBe("Cât ține cam până joi, 11 mar. 2027");
    expect(html).toContain('data-level="watch"');
    expect(part(html, "azure-credit-alert-low")).toContain("Creditul Azure e pe terminate: mai sunt 250,00 €");
    expect(part(html, "azure-credit-alert-low")).toContain("La 100,00 € pe lună ajunge până joi, 11 mar. 2027, mai puțin de 3 luni.");
    // «Until it expires» is not said beside a date it runs out on.
    expect(text(html)).not.toContain("creditul ajunge până expiră");
  });

  it("puts what the card pays in red, and stops saying that the credit pays", async () => {
    const html = await render("ro", credit(read({ left: 0, pending: 0 })));
    expect(html).toContain('data-level="act"');
    expect(part(html, "azure-credit-state")).toBe("de rezolvat");
    expect(html).toMatch(/MuiAlert-\w*[eE]rror/);
    expect(part(html, "azure-credit-alert-card")).toContain("Creditul Azure s-a terminat: acum plătește cardul");
    expect(html).not.toContain("azure-credit-from-credit");
    expect(part(html, "azure-credit-lasts")).toBe("Cât ține s-a terminat");
    expect(text(html)).not.toContain("creditul ajunge până expiră");
  });

  it("never says that the credit pays where that is not known: something it does not cover, a part read at another hour, its last day over", async () => {
    // 30 € that nobody pays, found this morning for the first time: no alert yet, and no promise either.
    const found = await render("ro", credit(read({ costs: [...USUAL, ["2026-12-23", "rg-pictures", 30]] })));
    expect(found).not.toContain("azure-credit-alert-");
    expect(found).not.toContain("azure-credit-from-credit");
    // The costs were refused, and the ones kept are from the morning.
    const apart = { ...read(), costs: read({ when: new Date(NOW.getTime() - 3 * 3_600_000) }).costs };
    expect(await render("ro", credit(apart, NOW, { reasons: { costs: "Azure 429" } }))).not.toContain("azure-credit-from-credit");
    // The evening of the last day, the credit read that afternoon.
    const evening = new Date("2027-11-04T18:00:00.000Z");
    const html = await render("ro", credit(read({ when: new Date("2027-11-04T15:00:00.000Z"), costs: [], pending: 0 }), evening), evening);
    expect(html).toContain('data-level="act"');
    expect(html).not.toContain("azure-credit-from-credit");
    expect(part(html, "azure-credit-alert-renew")).toContain("Ultima zi a creditului Azure a trecut: verifică dacă e reînnoit");
    expect(part(html, "azure-credit-lasts")).toBe("Cât ține s-a terminat");
    expect(part(html, "azure-credit-renews")).toBe("De reînnoit acum");
  });

  it("gives no date years away while the credit's last day has not been read", async () => {
    const html = await render("ro", credit({ ...read(), grant: null }, NOW, { reasons: { grant: "Azure 500" } }));
    expect(part(html, "azure-credit-lasts")).toBe("Cât ține până expiră");
    expect(part(html, "azure-credit-renews")).toBe("De reînnoit necitit");
  });

  it("gives no estimate in a month's first three days", async () => {
    const when = new Date("2027-01-02T06:00:00.000Z");
    const reading = read({ when, costs: [["2027-01-01", "rg-club-production", 0.8]], pending: 0.8 });
    const html = await render("ro", credit(reading, when), when);
    expect(part(html, "azure-credit-so-far")).toBe("În ianuarie, până acum 0,80 €");
    expect(part(html, "azure-credit-projected")).toBe("Până la sfârșitul lunii prea devreme de spus");
    expect(part(await render("en", credit(reading, when), when), "azure-credit-projected")).toBe("By the end of the month too early to tell");
  });

  it("says how a credit is renewed while it can be, and how many days are left", async () => {
    const when = new Date("2027-10-21T05:00:00.000Z");
    const html = await render("ro", credit(read({ when, costs: [], pending: 0 }), when), when);
    const alert = part(html, "azure-credit-alert-renew");
    expect(alert).toContain("Creditul Azure expiră peste 14 zile: trebuie reînnoit");
    expect(alert).toContain("Ultima lui zi este joi, 4 nov. 2027.");
    expect(alert).toContain("apasă „Renew Now”");
    const en = await render("en", credit(read({ when, costs: [], pending: 0 }), when), when);
    expect(part(en, "azure-credit-alert-renew")).toContain("The Azure credit expires in 14 days: it needs renewing");
    // Twenty and more take «de».
    const earlier = new Date("2027-10-10T05:00:00.000Z");
    expect(part(await render("ro", credit(read({ when: earlier, costs: [], pending: 0 }), earlier), earlier), "azure-credit-alert-renew")).toContain("peste 25 de zile");
  });

  it("shows what was read last and says what Azure did not answer now", async () => {
    const reading = { ...read(), costs: read({ when: new Date("2026-12-24T06:05:00.000Z") }).costs };
    const html = await render("ro", credit(reading, NOW, { reasons: { costs: "Azure 429" } }));
    expect(part(html, "azure-credit-unread")).toBe("Azure nu a răspuns acum la tot (cât costă luna: Azure 429). Ce vezi e ce s-a citit ultima dată.");
    // The oldest of the three is the one the line names.
    expect(part(html, "azure-credit-read-at")).toContain("Citit de la Azure joi, 24 dec. 2026, la 08:05.");
  });

  it("says that it does not know, never a zero, when nothing was ever read", async () => {
    const html = await render("ro", credit(NOTHING_READ, NOW, { reasons: { balance: "not-allowed", grant: "not-allowed", costs: "not-allowed" } }));
    const words = text(html);
    expect(part(html, "azure-credit-left")).toContain("Azure: nu știm încă cât credit mai ai");
    expect(html).toContain('data-level="unknown"');
    expect(words).toContain("Luna aceasta necitit Cât ține necitit De reînnoit necitit");
    // The one amount on it is the limit a month is held against.
    expect(words.match(/[\d.,]+ €/g)).toEqual(["60,00 €"]);
    expect(words).not.toContain("Se plătește din credit");
  });

  it("waits for Azure's answer itself, so the page need not, and says so in its place", async () => {
    expect(part(await render("ro", Promise.resolve(credit(read()))), "azure-credit-left")).toContain("Azure: mai ai 1.746,73 € din credit");
    expect(await render("ro", Promise.resolve(null))).toBe("");
    for (const [locale, words] of [["ro", "Se citește creditul Azure…"], ["en", "Reading the Azure credit…"]] as const) {
      state.locale = locale;
      const waiting = renderToStaticMarkup(await AzureCreditWaiting());
      expect(waiting).toContain('role="status"');
      expect(text(waiting)).toBe(words);
    }
  });

  it("is one quiet line on the test site, and nothing away from Azure", async () => {
    // True on the live site too, on the day somebody deletes the variable there.
    expect(text(await render("ro", "off"))).toBe("Creditul Azure nu se citește aici și nu vine nicio alertă despre el: lipsește variabila AZURE_BILLING_PROFILE, care se pune doar pe site-ul live (SETUP.md §52).");
    expect(text(await render("en", "off"))).toBe("The Azure credit is not read here and no alert about it will come: the variable AZURE_BILLING_PROFILE is missing, which only the live site is given (SETUP.md §52).");
    expect(await render("ro", null)).toBe("");
  });
});
