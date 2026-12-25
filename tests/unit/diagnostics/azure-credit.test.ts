import { describe, expect, it } from "vitest";
import {
  type AzureAlert,
  azureAlerts,
  azureBalanceOf,
  azureCostsOf,
  azureCostsQuestion,
  azureCreditRowOf,
  azureCreditView,
  azureGrantOf,
  azureLevel,
  azureMoney,
  azureMonth,
  type AzureReading,
  azureUncovered,
  latestReading,
  NOTHING_READ,
} from "@/modules/diagnostics/domain/azure-credit";
import { balanceAnswer, costsAnswer, everyDay, type FakeCost, type FakeLot, lotsAnswer } from "../../helpers/fake-azure";

/**
 * §1136 — the arithmetic of the club's Azure credit: what Azure's answers say, what a month costs, how long the credit lasts and what
 * is worth an email. The answers have the shape Azure gave on 2026-12-25; every instant is handed to the functions.
 */
const NOW = new Date("2026-12-25T08:05:00.000Z");
const LIVE = "rg-club-production";
const on = (iso: string) => new Date(iso);
const daysOn = (days: number, from = NOW) => new Date(from.getTime() + days * 86_400_000);

/** A usual fortnight: 0,80 € a day on the live site, so a December of about 5,60 € to come. */
const USUAL: readonly FakeCost[] = everyDay("2026-12-11", "2026-12-24", LIVE, 0.8);

type Given = { when?: Date; left?: number; pending?: number; lots?: readonly FakeLot[]; costs?: readonly FakeCost[] };

/** All three parts read at one moment. The balance is given in euro: the made-up month's rate is 0,9. */
function read({ when = NOW, left = 1_746, pending = 0, lots, costs = USUAL }: Given = {}): AzureReading {
  const at = when.toISOString();
  return {
    balance: azureBalanceOf(balanceAnswer({ left: left / 0.9, pending: pending / 0.9 }), at),
    grant: azureGrantOf(lotsAnswer(lots), at),
    costs: azureCostsOf(costsAnswer(costs), at),
  };
}

describe("§1136 what Azure's three answers say", () => {
  const at = NOW.toISOString();

  it("reads what is left, in dollars and in euro, and what of the open month the credit will pay", () => {
    const balance = azureBalanceOf(balanceAnswer({ left: 1_940.81, pending: 1.78 }), at)!;
    expect(balance.at).toBe(at);
    expect(balance.leftInCredit).toEqual({ value: 1_940.81, currency: "USD" });
    expect(balance.left.currency).toBe("EUR");
    expect(balance.left.value).toBeCloseTo(1_746.729, 6);
    expect(balance.covered.value).toBeCloseTo(1.602, 6);
    // Nothing else of the answer is kept: no name, no id, no reseller.
    expect(Object.keys(balance).sort()).toEqual(["at", "covered", "left", "leftInCredit"]);
  });

  it("reads a credit already in the currency Azure bills in, which has no conversion", () => {
    const answer = balanceAnswer({ left: 100, pending: 7 });
    const summary = answer.properties.balanceSummary as Partial<typeof answer.properties.balanceSummary>;
    delete summary.estimatedBalanceInBillingCurrency;
    expect(azureBalanceOf(answer, at)).toEqual({
      at,
      left: { value: 100, currency: "USD" },
      leftInCredit: { value: 100, currency: "USD" },
      covered: { value: 7, currency: "USD" },
    });
  });

  it("reads the credit as given and its last day", () => {
    expect(azureGrantOf(lotsAnswer(), at)).toEqual({ at, original: { value: 2_000, currency: "USD" }, expiresAt: "2027-11-04T15:14:33.000Z" });
  });

  it("after a renewal reads what runs today and the later last day, whatever the order", () => {
    const old = { from: "2026-11-04T15:14:33", until: "2027-11-04T15:14:33" };
    const renewed = { from: "2027-10-20T09:00:00", until: "2028-10-20T09:00:00", original: 1_500 };
    const next = { from: "2027-11-04T15:14:33", until: "2028-11-04T15:14:33", original: 1_500 };
    const during = "2027-10-25T06:00:00.000Z";
    for (const lots of [[old, next], [next, old]]) {
      // The new one has not begun: 2,000 were given, and there is credit until 2028.
      expect(azureGrantOf(lotsAnswer(lots), during)).toEqual({ at: during, original: { value: 2_000, currency: "USD" }, expiresAt: "2028-11-04T15:14:33.000Z" });
    }
    // Both run for a while.
    expect(azureGrantOf(lotsAnswer([old, renewed]), during)?.original.value).toBe(3_500);
    // A year on, the old one is history.
    expect(azureGrantOf(lotsAnswer([old, next]), "2027-12-01T06:00:00.000Z")?.original.value).toBe(1_500);
  });

  it("still names the last day of a credit that has expired", () => {
    expect(azureGrantOf(lotsAnswer(), "2027-11-20T06:00:00.000Z")).toMatchObject({ original: { value: 2_000 }, expiresAt: "2027-11-04T15:14:33.000Z" });
  });

  it("adds a day's lines up by where the money went, and drops what cost nothing", () => {
    const costs = azureCostsOf(
      costsAnswer([
        ["2026-12-24", "rg-club-production", 0.25],
        ["2026-12-24", "RG-Club-Production", 0.25],
        ["2026-12-24", "rg-club-qa", 0.1],
        ["2026-12-24", "rg-club-shared", 0.3],
        ["2026-12-24", "rg-pictures", 2],
        ["2026-12-24", "", 1],
        ["2026-12-25", "rg-club-production", 0],
      ]),
      at,
    );
    expect(costs).toEqual({
      at,
      currency: "EUR",
      days: [
        { day: "2026-12-24", place: "live", cost: 0.5 },
        { day: "2026-12-24", place: "test", cost: 0.4 },
        { day: "2026-12-24", place: "other", cost: 3 },
      ],
    });
    // Two empty months are an answer, not a failure.
    expect(azureCostsOf(costsAnswer([]), at)).toEqual({ at, currency: null, days: [] });
  });

  it("finds its columns by name, whatever their order", () => {
    const answer = costsAnswer([["2026-12-24", LIVE, 0.5]]);
    answer.properties.columns.reverse();
    for (const row of answer.properties.rows) row.reverse();
    expect(azureCostsOf(answer, at)).toEqual({ at, currency: "EUR", days: [{ day: "2026-12-24", place: "live", cost: 0.5 }] });
  });

  it("refuses an answer that is not whole: half the costs would read as a cheap month", () => {
    expect(azureCostsOf(costsAnswer(USUAL, { nextLink: "https://management.example.test/next" }), at)).toBeNull();
    const noCurrency = costsAnswer(USUAL);
    noCurrency.properties.columns.pop();
    expect(azureCostsOf(noCurrency, at)).toBeNull();
    for (const bad of [["not a number", 20261224, LIVE, "EUR"], [1, 202612, LIVE, "EUR"], [1, null, LIVE, "EUR"]]) {
      const answer = costsAnswer(USUAL);
      answer.properties.rows.push(bad as never);
      expect(azureCostsOf(answer, at), JSON.stringify(bad)).toBeNull();
    }
  });

  it("is nothing for whatever is not such an answer", () => {
    for (const other of [null, undefined, "", "<html>", {}, { error: { code: "429" } }, { value: [] }, { properties: {} }]) {
      expect(azureBalanceOf(other, at)).toBeNull();
      expect(azureGrantOf(other, at)).toBeNull();
      expect(azureCostsOf(other, at)).toBeNull();
    }
  });

  it("asks for every day of last month and of this one, by resource group", () => {
    expect(azureCostsQuestion(NOW)).toEqual({
      type: "ActualCost",
      timeframe: "Custom",
      timePeriod: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-25T23:59:59Z" },
      dataset: { granularity: "Daily", aggregation: { totalCost: { name: "Cost", function: "Sum" } }, grouping: [{ type: "Dimension", name: "ResourceGroupName" }] },
    });
    expect(azureCostsQuestion(on("2027-01-01T06:00:00Z"))).toMatchObject({ timePeriod: { from: "2026-12-01T00:00:00.000Z", to: "2027-01-01T23:59:59Z" } });
  });
});

describe("§1136 what the month costs", () => {
  const month = (costs: readonly FakeCost[], when = NOW) => azureMonth(read({ costs, when }).costs!);

  it("is the days so far, then as many usual days as are left, today among them", () => {
    const december = month([...everyDay("2026-11-01", "2026-11-30", "rg-club-shared", 1), ...USUAL, ["2026-12-25", LIVE, 0.1]]);
    expect(december.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(december.soFar).toBeCloseTo(14 * 0.8 + 0.1, 6);
    // Today has only begun to be counted: it will be a usual day, and six more follow.
    expect(december.projected).toBeCloseTo(14 * 0.8 + 7 * 0.8, 6);
    expect(december.previous).toBeCloseTo(30, 6);
    expect(december.places).toEqual([{ place: "live", cost: expect.closeTo(11.3, 6) }]);
  });

  it("does not take one dear day for a pace", () => {
    const pictures: FakeCost = ["2026-12-24", "rg-pictures", 30];
    const december = month([...USUAL, pictures]);
    expect(december.soFar).toBeCloseTo(41.2, 6);
    expect(december.projected).toBeCloseTo(41.2 + 7 * 0.8, 6);
    // The dearest first.
    expect(december.places.map((entry) => entry.place)).toEqual(["other", "live"]);
  });

  it("does take three dear days for one", () => {
    expect(month(everyDay("2026-12-22", "2026-12-24", LIVE, 10)).projected).toBeCloseTo(30 + 7 * 10, 6);
  });

  it("counts a day that is already dearer than usual at what it has cost", () => {
    expect(month([...USUAL, ["2026-12-25", LIVE, 5]]).projected).toBeCloseTo(14 * 0.8 + 5 + 6 * 0.8, 6);
  });

  it("in its first three days cannot be told yet, whatever the end of the one before cost", () => {
    const newYear = [...USUAL, ...everyDay("2026-12-25", "2026-12-31", LIVE, 1.8), ...everyDay("2027-01-01", "2027-01-03", LIVE, 0.8)];
    const before = (day: string) => newYear.filter(([when]) => when < day);
    const january = month(before("2027-01-01"), on("2027-01-01T06:05:00Z"));
    expect(january).toMatchObject({ start: on("2027-01-01T00:00:00Z"), soFar: 0, projected: null, places: [] });
    expect(january.previous).toBeCloseTo(14 * 0.8 + 7 * 1.8, 6);
    expect(month(before("2027-01-03"), on("2027-01-03T22:00:00Z")).projected).toBeNull();
    expect(month(newYear, on("2027-01-04T06:05:00Z")).projected).toBeCloseTo(31 * 0.8, 6);
  });

  it("never expects money back: a correction below zero is no pace", () => {
    expect(month([["2026-12-22", LIVE, -3], ["2026-12-23", LIVE, -3], ["2026-12-24", LIVE, -3]]).projected).toBeCloseTo(-9, 6);
  });
});

describe("§1136 how long the credit lasts", () => {
  it("is until its last day when it would outlive it, at the dearer of the two months", () => {
    const view = azureCreditView(read({ costs: [...everyDay("2026-11-01", "2026-11-30", LIVE, 1.7), ...USUAL] }), NOW);
    expect(view.lasting).toMatchObject({ untilExpiry: true, perMonth: expect.closeTo(51, 6) });
    expect(view.share).toBeCloseTo(0.97, 6);
    expect(view.renewsFrom?.toISOString()).toBe("2027-10-05T15:14:33.000Z");
    expect(view.daysLeft).toBe(314);
  });

  it("is the day it runs out when that comes first", () => {
    // 100 € a month and 250 € left: two and a half months.
    const { lasting } = azureCreditView(read({ left: 250, costs: everyDay("2026-11-01", "2026-11-30", LIVE, 100 / 30) }), NOW);
    expect(lasting?.untilExpiry).toBe(false);
    expect(lasting?.months).toBeCloseTo(2.5, 6);
    expect(lasting?.endsOn?.toISOString().slice(0, 10)).toBe("2027-03-11");
  });

  it("is until its last day while that day has not been read, unless it runs out within the year it is given for", () => {
    const unread = (left: number) => azureCreditView({ ...read({ left, costs: everyDay("2026-11-01", "2026-11-30", LIVE, 100 / 30) }), grant: null }, NOW);
    expect(unread(1_700).lasting).toMatchObject({ untilExpiry: true });
    expect(unread(250).lasting).toMatchObject({ untilExpiry: false, months: expect.closeTo(2.5, 6) });
    expect(unread(250)).toMatchObject({ expiresAt: null, daysLeft: null, past: false, renewable: false });
  });

  it("is until its last day when nothing is being spent, and unknown when a part is missing or the currencies differ", () => {
    expect(azureCreditView(read({ costs: [] }), NOW).lasting).toEqual({ perMonth: 0, months: null, endsOn: null, untilExpiry: true });
    expect(azureCreditView({ ...read(), costs: null }, NOW).lasting).toBeNull();
    expect(azureCreditView({ ...read(), balance: null }, NOW).lasting).toBeNull();
    const dollars = azureCostsOf(costsAnswer(USUAL, { currency: "USD" }), NOW.toISOString());
    expect(azureCreditView({ ...read(), costs: dollars }, NOW)).toMatchObject({ lasting: null, uncovered: null, currency: "USD" });
  });

  it("counts the days to the last one on the club's calendar", () => {
    const daysLeft = (iso: string) => azureCreditView(read(), on(iso)).daysLeft;
    expect(daysLeft("2027-11-04T06:00:00Z")).toBe(0);
    expect(daysLeft("2027-11-03T21:59:00Z")).toBe(1);
    // 00:30 on the 4th in Brașov.
    expect(daysLeft("2027-11-03T22:30:00Z")).toBe(0);
    expect(daysLeft("2027-11-05T06:00:00Z")).toBe(-1);
  });

  it("knows the moment a renewal is accepted and the moment the credit is over", () => {
    const at = (iso: string) => { const { renewable, past } = azureCreditView(read(), on(iso)); return { renewable, past }; };
    expect(at("2027-10-05T15:14:32Z")).toEqual({ renewable: false, past: false });
    expect(at("2027-10-05T15:14:33Z")).toEqual({ renewable: true, past: false });
    expect(at("2027-11-04T15:14:33Z")).toEqual({ renewable: true, past: true });
  });
});

describe("§1136 what is worth an email", () => {
  const MARKS = { since: daysOn(-1).toISOString(), uncoveredSince: null, reading: NOTHING_READ };
  const alerts = (reading: AzureReading, now = NOW, marks: Parameters<typeof azureAlerts>[1] = MARKS) => azureAlerts(reading, marks, now);
  const keys = (list: readonly AzureAlert[]) => list.map((alert) => alert.key);

  it("is nothing on a usual day", () => {
    expect(alerts(read())).toEqual([]);
    expect(alerts(read(), NOW, null)).toEqual([]);
  });

  it("is the renewal, from the first moment Microsoft accepts it, once per step", () => {
    const step = (iso: string) => keys(alerts(read({ when: on(iso), costs: [] }), on(iso)));
    expect(step("2027-10-05T05:00:00Z")).toEqual([]);
    expect(step("2027-10-06T05:00:00Z")).toEqual(["renew:2027-11-04:30"]);
    expect(step("2027-10-14T05:00:00Z")).toEqual(["renew:2027-11-04:21"]);
    expect(step("2027-10-15T05:00:00Z")).toEqual(["renew:2027-11-04:21"]);
    expect(step("2027-10-21T05:00:00Z")).toEqual(["renew:2027-11-04:14"]);
    expect(step("2027-10-28T05:00:00Z")).toEqual(["renew:2027-11-04:7"]);
    expect(step("2027-11-01T06:00:00Z")).toEqual(["renew:2027-11-04:3"]);
    expect(step("2027-11-03T06:00:00Z")).toEqual(["renew:2027-11-04:1"]);
    expect(step("2027-11-04T06:00:00Z")).toEqual(["renew:2027-11-04:0"]);
    expect(alerts(read({ when: on("2027-11-03T06:00:00Z"), costs: [] }), on("2027-11-03T06:00:00Z"))).toMatchObject([{ kind: "renew", daysLeft: 1 }]);
  });

  it("falls silent once Azure shows the credit renewed", () => {
    const when = on("2027-10-21T05:00:00Z");
    const lots = [{ from: "2026-11-04T15:14:33", until: "2027-11-04T15:14:33" }, { from: "2027-11-04T15:14:33", until: "2028-11-04T15:14:33" }];
    expect(alerts(read({ when, lots, costs: [] }), when)).toEqual([]);
  });

  it("is the card once the credit has expired, believed only from an answer given after its last day", () => {
    const after = on("2027-11-05T06:00:00Z");
    expect(alerts(read({ when: after, costs: [] }), after)).toEqual([{ kind: "card", reason: "expired", key: "card:expired:2027-11" }]);
    // The morning before is the last time it was read. It may have been renewed since, so the renewal is still asked for, under the key already sent.
    expect(alerts(read({ when: on("2027-11-04T06:00:00Z"), costs: [] }), after)).toEqual([{ kind: "renew", daysLeft: -1, key: "renew:2027-11-04:0" }]);
    // As on the evening of the last day itself.
    expect(alerts(read({ when: on("2027-11-04T15:00:00Z"), costs: [] }), on("2027-11-04T18:00:00Z"))).toEqual([{ kind: "renew", daysLeft: 0, key: "renew:2027-11-04:0" }]);
  });

  it("is the card once nothing is left, and not «running out» beside it", () => {
    expect(alerts(read({ left: 0 }))).toEqual([{ kind: "card", reason: "spent", key: "card:spent:2026-12" }]);
  });

  it("is the card for charges the credit does not cover, found two mornings in a row", () => {
    // 41,20 € this month, of which the credit takes 11,20 €: 30 € are nobody's.
    const reading = read({ costs: [...USUAL, ["2026-12-23", "rg-pictures", 30]], pending: 11.2 });
    expect(azureCreditView(reading, NOW).uncovered).toEqual({ value: expect.closeTo(30, 6), of: expect.closeTo(41.2, 6), month: "2026-12" });
    expect(azureUncovered(azureCreditView(reading, NOW))).toBe(true);
    expect(alerts(reading)).toEqual([]);
    expect(alerts(reading, NOW, { ...MARKS, uncoveredSince: NOW.toISOString() })).toEqual([]);
    const yesterday = { ...MARKS, uncoveredSince: daysOn(-1).toISOString() };
    // Its first day and the month in the key: once a month while it lasts, and again when it starts again.
    const card = { kind: "card", reason: "uncovered", gap: expect.closeTo(30, 6), key: "card:uncovered:2026-12-24:2026-12" };
    expect(alerts(reading, NOW, yesterday)).toEqual([card]);
    // Azure answered nothing the next morning: the same finding, a day older, is not a second one.
    const found = read({ when: daysOn(-1), costs: [...USUAL, ["2026-12-23", "rg-pictures", 30]], pending: 11.2 });
    expect(alerts(found, NOW, { ...yesterday, reading: found })).toEqual([]);
    // On the page, a balance and costs of different hours cannot tell: what the morning found stands.
    expect(alerts({ ...reading, balance: read({ when: daysOn(0.2), pending: 11.2 }).balance }, daysOn(0.2), { ...yesterday, reading })).toEqual([card]);
  });

  it("holds last month's charges against the credit too until their invoice closes, and tells them under that month", () => {
    // 41 € in December, 30 € of them nobody's, bought on its last day; the credit still has December's 11 € to pay, and January's first.
    const december: FakeCost[] = [...everyDay("2026-12-21", "2026-12-31", LIVE, 1), ["2026-12-31", "rg-market", 30]];
    const first = on("2027-01-01T06:05:00Z");
    expect(azureCreditView(read({ when: first, costs: december, pending: 11 }), first).uncovered).toEqual({ value: expect.closeTo(30, 6), of: expect.closeTo(41, 6), month: "2026-12" });
    const second = on("2027-01-02T06:05:00Z");
    const next = read({ when: second, costs: [...december, ["2027-01-01", LIVE, 1]], pending: 12 });
    expect(alerts(next, second, { ...MARKS, uncoveredSince: first.toISOString() })).toEqual([{ kind: "card", reason: "uncovered", gap: expect.closeTo(30, 6), key: "card:uncovered:2027-01-01:2026-12" }]);
    // Past the first days no invoice is open: a balance a day ahead of its costs finds nothing.
    const fifth = on("2027-01-05T06:05:00Z");
    expect(azureUncovered(azureCreditView(read({ when: fifth, costs: [...december, ...everyDay("2027-01-01", "2027-01-03", LIVE, 10)], pending: 60 }), fifth))).toBe(false);
    // Nothing nobody pays, and the invoice still open: covered.
    expect(azureUncovered(azureCreditView(read({ when: first, costs: everyDay("2026-12-01", "2026-12-31", LIVE, 1), pending: 31 }), first))).toBe(false);
    // Closed: the credit has only January to pay, and December is over.
    expect(azureCreditView(read({ when: second, costs: [...december, ["2027-01-01", LIVE, 1]], pending: 1 }), second).uncovered).toEqual({ value: expect.closeTo(0, 6), of: 1, month: "2027-01" });
  });

  it("lets the balance and the costs differ by a little, and compares only what was read together", () => {
    // Azure fills the two in at different hours: 5 €, or a tenth of the month.
    expect(azureUncovered(azureCreditView(read({ pending: 7 }), NOW))).toBe(false);
    expect(azureUncovered(azureCreditView(read({ costs: everyDay("2026-12-01", "2026-12-24", LIVE, 10), pending: 217 }), NOW))).toBe(false);
    const yesterday = read({ when: daysOn(-1) });
    expect(azureUncovered(azureCreditView({ ...read(), balance: yesterday.balance }, NOW))).toBeNull();
    expect(azureUncovered(azureCreditView({ ...read(), balance: null }, NOW))).toBeNull();
  });

  it("is a credit that would run out in under three months, once per whole month left", () => {
    const november = everyDay("2026-11-01", "2026-11-30", LIVE, 1.5);
    const low = (left: number) => keys(alerts(read({ left, costs: november })));
    expect(low(45 * 3.01)).toEqual([]);
    expect(low(45 * 2.9)).toEqual(["low:2"]);
    expect(low(45 * 2.1)).toEqual(["low:2"]);
    expect(low(45 * 1.5)).toEqual(["low:1"]);
    expect(low(45 * 0.5)).toEqual(["low:0"]);
  });

  it("says nothing of a small rest that lasts to the credit's last day anyway", () => {
    const when = on("2027-10-01T05:00:00Z");
    expect(alerts(read({ when, left: 90, costs: everyDay("2027-09-01", "2027-09-30", LIVE, 1.5) }), when)).toEqual([]);
  });

  it("is a month that heads above the limit, once a month", () => {
    const dear = everyDay("2026-12-01", "2026-12-24", LIVE, 2);
    // 48 € so far and seven days at 2 €: 62 €.
    expect(alerts(read({ costs: dear, pending: 48 }))).toEqual([{ kind: "month", key: "month:2026-12" }]);
    expect(alerts(read({ costs: everyDay("2026-12-01", "2026-12-24", LIVE, 1.9), pending: 45.6 }))).toEqual([]);
    // In a month's first days only what it has already cost is held against it.
    const second = on("2027-01-02T06:00:00Z");
    expect(alerts(read({ costs: [...dear, ["2027-01-01", LIVE, 3]], pending: 3, when: second }), second)).toEqual([]);
    expect(alerts(read({ costs: [["2027-01-01", LIVE, 61]], pending: 61, when: second }), second)).toEqual([{ kind: "month", key: "month:2027-01" }]);
    // Kept from December and shown in January: not this month's news.
    expect(alerts(read({ costs: dear, pending: 48, when: on("2026-12-31T06:00:00Z") }), on("2027-01-01T06:00:00Z"))).toEqual([]);
    // The limit is in euro: another currency is not compared with it.
    const crowns = azureCostsOf(costsAnswer(everyDay("2026-12-01", "2026-12-24", LIVE, 50), { currency: "CZK" }), NOW.toISOString());
    expect(alerts({ ...read(), costs: crowns })).toEqual([]);
  });

  it("is a part Azure has not answered for three days, or never since the first look", () => {
    const old = read({ when: daysOn(-4) });
    expect(alerts({ ...read(), grant: old.grant })).toEqual([{ kind: "unread", parts: ["grant"], since: daysOn(-4), key: "unread:2026-12-21" }]);
    // One silent for longer: named with the rest, from its own day. Alone it had its email; the others' silence is news, and its return is not.
    const longer = read({ when: daysOn(-9) }).grant;
    expect(alerts({ ...old, grant: longer })).toEqual([{ kind: "unread", parts: ["balance", "grant", "costs"], since: daysOn(-9), key: "unread:2026-12-21" }]);
    expect(keys(alerts({ ...read(), grant: longer }))).toEqual(["unread:2026-12-16"]);
    expect(keys(alerts({ ...old, grant: read().grant }))).toEqual(["unread:2026-12-21"]);
    expect(alerts({ ...read(), grant: read({ when: daysOn(-3) }).grant })).toEqual([]);
    // Nothing ever read: said after three days of trying, not on the first morning.
    expect(alerts(NOTHING_READ)).toEqual([]);
    expect(alerts(NOTHING_READ, NOW, { ...MARKS, since: daysOn(-4).toISOString() })).toEqual([
      { kind: "unread", parts: ["balance", "grant", "costs"], since: daysOn(-4), key: "unread:2026-12-21" },
    ]);
    expect(alerts(NOTHING_READ, NOW, null)).toEqual([]);
  });

  it("puts the most pressing first", () => {
    const when = on("2027-10-29T05:00:00Z");
    const dear = everyDay("2027-10-01", "2027-10-28", LIVE, 3);
    expect(alerts(read({ when, left: 0, costs: dear, pending: 84 }), when).map((alert) => alert.kind)).toEqual(["card", "renew", "month"]);
  });
});

describe("§1136 the card's state, the kept row and the figures as written", () => {
  it("is green while there is nothing to say, amber when there is, red when the card pays or the renewal is a week away", () => {
    const reading = read();
    expect(azureLevel(reading, [])).toBe("ok");
    expect(azureLevel(NOTHING_READ, [])).toBe("unknown");
    expect(azureLevel(reading, [{ kind: "month", key: "month:2026-12" }])).toBe("watch");
    expect(azureLevel(reading, [{ kind: "renew", daysLeft: 8, key: "r" }])).toBe("watch");
    expect(azureLevel(reading, [{ kind: "renew", daysLeft: 7, key: "r" }])).toBe("act");
    expect(azureLevel(reading, [{ kind: "card", reason: "spent", key: "c" }])).toBe("act");
  });

  it("takes each part from whichever answer is the later, never an empty one", () => {
    const morning = read({ when: daysOn(-0.1), left: 1_000 });
    const older = read({ when: daysOn(-2), left: 1_100 });
    expect(latestReading(older, morning)).toEqual(morning);
    expect(latestReading(morning, older)).toEqual(morning);
    expect(latestReading({ ...morning, grant: null }, older)).toEqual({ ...morning, grant: older.grant });
    expect(latestReading(NOTHING_READ, NOTHING_READ)).toEqual(NOTHING_READ);
  });

  it("reads back the row it wrote, and an unreadable one as none", () => {
    const row = { lookedAt: NOW.toISOString(), since: NOW.toISOString(), uncoveredSince: null, reading: read() };
    expect(azureCreditRowOf(JSON.parse(JSON.stringify(row)))).toEqual(row);
    expect(azureCreditRowOf({ ...row, reading: NOTHING_READ })?.reading).toEqual(NOTHING_READ);
    for (const other of [undefined, null, {}, { lookedAt: "yesterday" }, { ...row, reading: { balance: 5 } }]) expect(azureCreditRowOf(other)).toBeNull();
  });

  it("writes euro as the page does, and any other currency by its code", () => {
    expect(azureMoney({ value: 1_769.117, currency: "EUR" }, "ro")).toBe("1.769,12\u00a0€");
    expect(azureMoney({ value: 1_769.117, currency: "EUR" }, "en")).toBe("1,769.12\u00a0€");
    expect(azureMoney({ value: 2_000, currency: "USD" }, "ro")).toBe("2.000,00\u00a0USD");
    expect(azureMoney({ value: 0, currency: null }, "ro")).toBe("0,00");
  });
});
