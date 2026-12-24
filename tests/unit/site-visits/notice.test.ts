import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { describesSiteStatistics, describesSiteVisits, isMergeField, mergeText } from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { DECLARATION_TOKENS } from "@/modules/legal-documents/templates/tokens";
import { siteStatisticsClause, siteVisitsClause, siteVisitsMergeValues } from "@/modules/site-visits/notice-words";

/**
 * §1126 — the visits are counted only as the privacy notice in force says they are: `{{siteVisits}}`, its paragraph in section 10, and
 * the switch the public pages ask.
 */
const state = vi.hoisted(() => ({ connection: undefined as string | undefined, described: true, reads: 0 }));
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: new Proxy(actual.env, { get: (target, key) => (key === "APPLICATIONINSIGHTS_CONNECTION_STRING" ? state.connection : Reflect.get(target, key)) }) };
});
vi.mock("@/modules/public-cache/reads", () => ({
  cachedSiteVisitsDescribed: async () => {
    state.reads += 1;
    return state.described;
  },
}));
const { visitsCountedOnSite } = await import("@/modules/site-visits/on-site");

const text = (paragraph: string) => ({ sections: [{ paragraphs: [paragraph] }] });
const paragraphs = (body: typeof privacyNoticeRo) => body.sections.flatMap((section) => section.paragraphs);
const section = (body: typeof privacyNoticeRo, number: number) => body.sections.find(({ heading }) => heading?.startsWith(`${number}. `))?.paragraphs.join(" ") ?? "";

describe("§1126 the privacy notice's marker for the counted visits", () => {
  it("is a merge field the platform's notice carries in both languages, and the legend lists", () => {
    expect(isMergeField("siteVisits")).toBe(true);
    expect(describesSiteVisits(privacyNoticeRo)).toBe(true);
    expect(describesSiteVisits(privacyNoticeEn)).toBe(true);
    const legend = DECLARATION_TOKENS.find((entry) => entry.token === "{{siteVisits}}");
    expect(legend?.example).toEqual({ ro: siteVisitsClause("ro"), en: siteVisitsClause("en") });
    expect(ro.Admin.legal.tokens.siteVisits).not.toBe("");
    expect(en.Admin.legal.tokens.siteVisits).not.toBe("");
  });

  it("is off for a text that does not name it — the gate for the counter", () => {
    expect(describesSiteVisits(text("Fără analiză de trafic sau urmărire."))).toBe(false);
    expect(describesSiteVisits(text("{{siteVisit}}"))).toBe(false);
    expect(describesSiteVisits("not a body")).toBe(false);
    expect(describesSiteVisits(text("În pagina {{ siteVisits }}."))).toBe(true);
  });

  it("is filled with the backoffice page's own title, quoted", () => {
    expect(siteVisitsClause("ro")).toBe(`„${ro.Admin.visits.title}”`);
    expect(siteVisitsClause("en")).toBe(`“${en.Admin.visits.title}”`);
    for (const [locale, body] of [["ro", privacyNoticeRo], ["en", privacyNoticeEn]] as const) {
      const all = paragraphs(body).map((paragraph) => mergeText(paragraph, siteVisitsMergeValues(locale))).join(" ");
      expect(all).toContain(siteVisitsClause(locale));
      expect(all).not.toContain("{{siteVisits}}");
    }
  });

  it("says in section 10 what is told, what is never kept, where, how long, on what basis and how to object", () => {
    const [ro10] = paragraphs(privacyNoticeRo).filter((paragraph) => paragraph.includes("{{siteVisits}}"));
    const [en10] = paragraphs(privacyNoticeEn).filter((paragraph) => paragraph.includes("{{siteVisits}}"));
    expect(section(privacyNoticeRo, 10)).toContain(ro10);
    expect(section(privacyNoticeEn, 10)).toContain(en10);
    for (const words of ["adresa paginii", "de unde vii", "Nu folosim cookie-uri", "fără adresa ta IP", "Azure Application Insights", "Irlanda", "90 de zile", "legăturile din e-mailuri", "art. 6(1)(f) GDPR", "„Global Privacy Control”", "„Do Not Track”"]) {
      expect(ro10).toContain(words);
    }
    for (const words of ["the page's address", "where you came from", "We use no cookies", "without your IP address", "Azure Application Insights", "Ireland", "90 days", "the links in emails", "art. 6(1)(f) GDPR", "“Global Privacy Control”", "“Do Not Track”"]) {
      expect(en10).toContain(words);
    }
    // True on an environment that counts nothing too, and of what is looked at and left behind.
    expect(ro10).toMatch(/^Numărarea vizitelor\. Când numărarea este pornită, /);
    expect(en10).toMatch(/^Counting visits\. When the counting is on, /);
    expect(ro10).toContain("numele browserului doar ca să lase deoparte roboții și nu îl păstrează");
    expect(en10).toContain("the browser's name only to leave robots out, and does not keep it");
    // How long, among the other periods of section 7.
    expect(section(privacyNoticeRo, 7)).toContain("Cifrele vizitelor site-ului (secțiunea 10): 90 de zile.");
    expect(section(privacyNoticeEn, 7)).toContain("The figures of the site's visits (section 10): 90 days.");
    // The section no longer opens with «no traffic analytics», now that the visits are counted.
    expect(section(privacyNoticeRo, 10)).not.toContain("Fără analiză de trafic");
    expect(section(privacyNoticeEn, 10)).not.toContain("No traffic analytics");
  });

  it("names the company that keeps the figures in section 6, and the counting among what may be objected to in section 8", () => {
    expect(section(privacyNoticeRo, 6)).toMatch(/Microsoft Ireland Operations Limited \(Microsoft Azure\) — cifrele vizitelor site-ului, în Irlanda \(secțiunea 10\)/);
    expect(section(privacyNoticeEn, 6)).toMatch(/Microsoft Ireland Operations Limited \(Microsoft Azure\) — the figures of the site's visits, in Ireland \(section 10\)/);
    // …and among the companies whose access from the USA the section accounts for.
    for (const body of [privacyNoticeRo, privacyNoticeEn]) expect(section(body, 6)).toContain("Vercel, Neon, Microsoft, Mailgun, Cloudflare");
    expect(section(privacyNoticeRo, 8)).toContain("numărarea vizitelor");
    expect(section(privacyNoticeEn, 8)).toContain("the counting of visits");
  });
});

describe("BR-REQ-053-01 §1134 the notice's marker for the totals shown to anyone", () => {
  it("is a merge field of its own, in the same paragraph as the counting, in both languages, and the legend lists it", () => {
    expect(isMergeField("siteStatistics")).toBe(true);
    for (const body of [privacyNoticeRo, privacyNoticeEn]) {
      expect(describesSiteStatistics(body)).toBe(true);
      const naming = paragraphs(body).filter((paragraph) => paragraph.includes("{{siteStatistics}}"));
      expect(naming).toHaveLength(1);
      expect(naming[0]).toContain("{{siteVisits}}");
    }
    const legend = DECLARATION_TOKENS.find((entry) => entry.token === "{{siteStatistics}}");
    expect(legend?.example).toEqual({ ro: siteStatisticsClause("ro"), en: siteStatisticsClause("en") });
    expect(ro.Admin.legal.tokens.siteStatistics).not.toBe("");
    expect(en.Admin.legal.tokens.siteStatistics).not.toBe("");
  });

  it("is off for every notice approved before it, which says that only the club's team sees the figures", () => {
    expect(describesSiteStatistics(text("…le văd doar ca totaluri, în pagina {{siteVisits}} din backoffice."))).toBe(false);
    // Nor on its own: a page of totals nobody was told are counted.
    expect(describesSiteStatistics(text("Pagina {{siteStatistics}} arată oricui câteva totaluri."))).toBe(false);
    expect(describesSiteStatistics("not a body")).toBe(false);
    expect(describesSiteStatistics(text("În pagina {{ siteVisits }}, iar câteva și în pagina {{ siteStatistics }}."))).toBe(true);
  });

  it("is filled with the public page's own title, quoted", () => {
    expect(siteStatisticsClause("ro")).toBe(`„${ro.Statistics.title}”`);
    expect(siteStatisticsClause("en")).toBe(`“${en.Statistics.title}”`);
    for (const [locale, body] of [["ro", privacyNoticeRo], ["en", privacyNoticeEn]] as const) {
      const all = paragraphs(body).map((paragraph) => mergeText(paragraph, siteVisitsMergeValues(locale))).join(" ");
      expect(all).toContain(siteStatisticsClause(locale));
      expect(all).not.toContain("{{siteStatistics}}");
    }
  });

  it("says who sees them, which they are, that none is about any one reader, and what they are for", () => {
    for (const words of ["Cât timp clubul o ține pe site, pagina {{siteStatistics}} arată oricui câteva dintre aceste totaluri", "câte vizite au fost și câte pagini s-au deschis, pe zile", "ce pagini s-au deschis cel mai des și de unde au venit vizitele", "Niciunul nu spune nimic despre vreun cititor anume", "doar ca să știm, și să arătăm,"]) {
      expect(section(privacyNoticeRo, 10)).toContain(words);
    }
    for (const words of ["While the club keeps it on the site, the page {{siteStatistics}} shows anyone some of these totals", "how many visits there were and how many pages were opened, by day", "which pages were opened most and where the visits came from", "None of them says anything about any one reader", "only to know, and to show,"]) {
      expect(section(privacyNoticeEn, 10)).toContain(words);
    }
  });
});

describe("§1126 whether this site counts its visits", () => {
  beforeEach(() => {
    state.connection = "InstrumentationKey=11111111-2222-3333-4444-555555555555;IngestionEndpoint=https://region-1.in.example.test/";
    state.described = true;
    state.reads = 0;
  });

  it("does while the resource is set and the notice in force describes it", async () => {
    expect(await visitsCountedOnSite()).toBe(true);
  });

  it("does not while the notice is silent", async () => {
    state.described = false;
    expect(await visitsCountedOnSite()).toBe(false);
  });

  it("does not without the resource, and then reads nothing", async () => {
    for (const connection of [undefined, "", "a typo"]) {
      state.connection = connection;
      expect(await visitsCountedOnSite()).toBe(false);
    }
    expect(state.reads).toBe(0);
  });
});
