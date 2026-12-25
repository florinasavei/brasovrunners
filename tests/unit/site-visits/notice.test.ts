import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { describesSiteStatistics, describesSiteVisits, describesVisitPlaces, isMergeField, mergeText } from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { DECLARATION_TOKENS } from "@/modules/legal-documents/templates/tokens";
import { siteStatisticsClause, siteVisitsClause, siteVisitsMergeValues, visitPlacesClause } from "@/modules/site-visits/notice-words";

/**
 * §1126 — the visits are counted only as the privacy notice in force says they are: `{{siteVisits}}`, its paragraph in section 10, and
 * the switch the public pages ask.
 */
const state = vi.hoisted(() => ({ connection: undefined as string | undefined, described: true, placesDescribed: true as boolean | Error, reads: 0 }));
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: new Proxy(actual.env, { get: (target, key) => (key === "APPLICATIONINSIGHTS_CONNECTION_STRING" ? state.connection : Reflect.get(target, key)) }) };
});
vi.mock("@/modules/public-cache/reads", () => ({
  cachedSiteVisitsDescribed: async () => {
    state.reads += 1;
    return state.described;
  },
  cachedVisitPlacesDescribed: async () => {
    if (state.placesDescribed instanceof Error) throw state.placesDescribed;
    return state.placesDescribed;
  },
}));
const { visitPlacesOnSite, visitsCountedOnSite } = await import("@/modules/site-visits/on-site");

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

describe("BR-REQ-053-01 §1138 the notice's marker for the towns the visits come from", () => {
  const naming = (body: typeof privacyNoticeRo) => paragraphs(body).filter((paragraph) => paragraph.includes("{{visitPlaces}}"));

  it("is a merge field of its own, in a paragraph of its own right after the counting's, in both languages, and the legend lists it", () => {
    expect(isMergeField("visitPlaces")).toBe(true);
    for (const body of [privacyNoticeRo, privacyNoticeEn]) {
      expect(describesVisitPlaces(body)).toBe(true);
      const all = paragraphs(body);
      expect(naming(body)).toHaveLength(1);
      expect(all.indexOf(naming(body)[0])).toBe(all.findIndex((paragraph) => paragraph.includes("{{siteVisits}}")) + 1);
    }
    const legend = DECLARATION_TOKENS.find((entry) => entry.token === "{{visitPlaces}}");
    expect(legend?.example).toEqual({ ro: visitPlacesClause("ro"), en: visitPlacesClause("en") });
    expect(ro.Admin.legal.tokens.visitPlaces).not.toBe("");
    expect(en.Admin.legal.tokens.visitPlaces).not.toBe("");
  });

  it("is off for every notice approved before it, which says only that a visit is passed on without the address", () => {
    expect(describesVisitPlaces(text("Site-ul duce mesajul mai departe fără adresa ta IP, în pagina {{siteVisits}}."))).toBe(false);
    // Nor on its own: a town of visits nobody was told are counted.
    expect(describesVisitPlaces(text("Câte vizite au venit din fiecare oraș, în {{visitPlaces}}."))).toBe(false);
    expect(describesVisitPlaces("not a body")).toBe(false);
    expect(describesVisitPlaces(text("În pagina {{ siteVisits }}, iar orașele în {{ visitPlaces }}."))).toBe(true);
  });

  it("is filled with the card's own title, quoted", () => {
    expect(visitPlacesClause("ro")).toBe(`„${ro.Admin.visits.places.title}”`);
    expect(visitPlacesClause("en")).toBe(`“${en.Admin.visits.places.title}”`);
    for (const [locale, body] of [["ro", privacyNoticeRo], ["en", privacyNoticeEn]] as const) {
      const filled = mergeText(naming(body)[0], siteVisitsMergeValues(locale));
      expect(filled).toContain(visitPlacesClause(locale));
      expect(filled).not.toContain("{{");
    }
  });

  it("says what is sent and beside what it is not, who deletes it, what stays and for how long, who sees it, what for, on what basis and how to object", () => {
    for (const words of ["separat de mesajul de mai sus, adresa ta IP, singură", "fără pagina pe care ai deschis-o și fără site-ul sau aplicația din care ai venit", "orașul, județul și țara, apoi o șterge și scrie zerouri în locul ei", "nici noi nu o păstrăm", "Rămân locul, aproximativ, și momentul în care Azure a primit mesajul, timp de 90 de zile", "doar ca totaluri", "Nu apar pe nicio pagină publică", "O facem doar ca să știm din ce orașe și din ce țări e citit site-ul", "Temeiul și felul în care te opui sunt cele de la numărarea vizitelor"]) {
      expect(naming(privacyNoticeRo)[0]).toContain(words);
    }
    for (const words of ["separately from the message above, your IP address, alone", "without the page you opened and without the site or app you came from", "the town, the county and the country from the address, then deletes it and writes zeros in its place", "we do not keep it either", "The place, approximate, and the moment Azure received the message stay, for 90 days", "only as totals", "They are on no public page", "We do it only to know which towns and countries the site is read from", "The basis and the way to object are those of the counting of visits"]) {
      expect(naming(privacyNoticeEn)[0]).toContain(words);
    }
    // True on an environment that counts nothing too.
    expect(naming(privacyNoticeRo)[0]).toMatch(/^Din ce orașe vin vizitele\. Când numărarea este pornită, /);
    expect(naming(privacyNoticeEn)[0]).toMatch(/^Which towns the visits come from\. When the counting is on, /);
  });

  it("leaves the counting's own paragraph true: the message with the page still goes without the address, and is no longer said to be all", () => {
    for (const [body, words, all] of [[privacyNoticeRo, "fără adresa ta IP și fără datele browserului tău", "Atât."], [privacyNoticeEn, "without your IP address and without your browser's details", "That is all."]] as const) {
      const counting = paragraphs(body).find((paragraph) => paragraph.includes("{{siteVisits}}"));
      expect(counting).toContain(words);
      expect(counting).not.toContain(all);
    }
  });

  it("names the address beside the company that gets it, in section 6", () => {
    expect(section(privacyNoticeRo, 6)).toContain("în Irlanda (secțiunea 10), și adresa IP a cititorului la prima pagină a unei vizite, pe care o șterge după ce află orașul din ea, fără date din înscrieri,");
    expect(section(privacyNoticeEn, 6)).toContain("in Ireland (section 10), and the reader's IP address on a visit's first page, which it deletes once it has found the town from it, no registration data,");
  });
});

describe("§1138 whether a visit's town is looked up", () => {
  it("is what the notice in force says, and no while the database cannot tell", async () => {
    for (const said of [true, false]) {
      state.placesDescribed = said;
      expect(await visitPlacesOnSite()).toBe(said);
    }
    state.placesDescribed = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    expect(await visitPlacesOnSite()).toBe(false);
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
