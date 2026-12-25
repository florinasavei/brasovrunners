import type { Env } from "@/shared/config/env";

/**
 * The club's Azure billing, held in memory (§1136): the three answers the site asks for, in the shape Azure gave them on 2026-12-25,
 * with a made-up account and each test's own figures. Whatever else is asked of it — an invoice, the address on it, a payment method —
 * fails the test: the site may read amounts and nothing more.
 */
export const AZURE_PROFILE = "/providers/Microsoft.Billing/billingAccounts/11111111-2222-3333-4444-555555555555:66666666-7777-8888-9999-000000000000_2019-05-31/billingProfiles/AAAA-BBBB-CCC-DDD";

export const AZURE_ENV = {
  APP_BASE_URL: "https://club.example.org",
  AZURE_BILLING_PROFILE: AZURE_PROFILE,
  AZURE_TENANT_ID: "aaaaaaaa-0000-0000-0000-000000000000",
  AZURE_VISITS_READER_CLIENT_ID: "bbbbbbbb-0000-0000-0000-000000000000",
} satisfies Partial<Env>;

/** App Service's own address for tokens, and the key to it: what `process.env` holds on the live site. */
export const AZURE_IDENTITY = { IDENTITY_ENDPOINT: "http://127.0.0.1:41234/msi/token/", IDENTITY_HEADER: "the-host-key" };

const RATE = 0.9;

/** The balance: what is left in dollars, and what the open invoice will take from the credit. */
export function balanceAnswer({ left = 1_940, pending = 0, rate = RATE }: { left?: number; pending?: number; rate?: number } = {}) {
  return {
    eTag: null,
    id: "made-up",
    name: "made-up",
    type: "Microsoft.Consumption/credits/balanceSummary",
    properties: {
      balanceSummary: {
        currentBalance: { currency: "USD", value: left + pending },
        estimatedBalance: { currency: "USD", value: left },
        estimatedBalanceInBillingCurrency: { currency: "EUR", exchangeRate: rate, exchangeRateMonth: 202612, value: left * rate },
      },
      billingCurrency: "EUR",
      creditCurrency: "USD",
      expiredCredit: { currency: "USD", value: 0 },
      isEstimatedBalance: false,
      pendingCreditAdjustments: { currency: "USD", value: 0 },
      pendingEligibleCharges: { currency: "USD", value: -pending },
      reseller: { resellerDescription: "", resellerId: "" },
    },
  };
}

export type FakeLot = { from: string; until: string; original?: number };

/** The credits: one, or two after a renewal. Dates as Azure writes them, with seven decimals. */
export function lotsAnswer(lots: readonly FakeLot[] = [{ from: "2026-11-04T15:14:33", until: "2027-11-04T15:14:33" }]) {
  return {
    value: lots.map(({ from, until, original = 2_000 }) => ({
      eTag: null,
      id: "made-up",
      name: "made-up",
      type: "Microsoft.Consumption/lots",
      properties: {
        billingCurrency: "EUR",
        closedBalance: { currency: "USD", value: original },
        creditCurrency: "USD",
        expirationDate: `${until}.0000000Z`,
        isEstimatedBalance: false,
        originalAmount: { currency: "USD", value: original },
        originalAmountInBillingCurrency: { currency: "EUR", exchangeRate: RATE, exchangeRateMonth: 202611, value: original * RATE },
        poNumber: "",
        source: "Azure non-profit sponsorship credit",
        startDate: `${from}.0000000Z`,
      },
    })),
  };
}

/** One line of the costs: the day, the resource group, what it cost. */
export type FakeCost = readonly [day: string, group: string, cost: number];

export function costsAnswer(lines: readonly FakeCost[], { currency = "EUR", nextLink = null as string | null } = {}) {
  return {
    eTag: null,
    id: "made-up",
    location: null,
    name: "made-up",
    sku: null,
    type: "Microsoft.CostManagement/query",
    properties: {
      nextLink,
      columns: [
        { name: "Cost", type: "Number" },
        { name: "UsageDate", type: "Number" },
        { name: "ResourceGroupName", type: "String" },
        { name: "Currency", type: "String" },
      ],
      rows: lines.map(([day, group, cost]) => [cost, Number(day.replaceAll("-", "")), group, currency]),
    },
  };
}

/** `cost` on each of the days from `from` to `until`, both whole, as «2026-12-01». */
export function everyDay(from: string, until: string, group: string, cost: number): FakeCost[] {
  const days: FakeCost[] = [];
  for (let day = Date.parse(from); day <= Date.parse(until); day += 86_400_000) days.push([new Date(day).toISOString().slice(0, 10), group, cost]);
  return days;
}

type Answer = unknown | (() => Response | Promise<Response>);

export type FakeAzureCall = { url: string; method: string; headers: Record<string, string>; body: unknown };

const ARM = "https://management.azure.com";
const ADDRESSES = {
  balance: `GET ${ARM}${AZURE_PROFILE}/providers/Microsoft.Consumption/credits/balanceSummary?api-version=2023-05-01`,
  grant: `GET ${ARM}${AZURE_PROFILE}/providers/Microsoft.Consumption/lots?api-version=2023-05-01`,
  costs: `POST ${ARM}${AZURE_PROFILE}/providers/Microsoft.CostManagement/query?api-version=2023-11-01`,
};

/** A `fetch` that is Azure: `answers` may be changed between two calls; a function answers with a response of its own (a 403, a 429). */
export function fakeAzure(answers: { balance?: Answer; grant?: Answer; costs?: Answer; token?: Answer } = {}) {
  const calls: FakeAzureCall[] = [];
  const state = { balance: balanceAnswer() as Answer, grant: lotsAnswer() as Answer, costs: costsAnswer([]) as Answer, token: { access_token: "a-token" } as Answer, ...answers };
  const answer = (value: Answer) => (typeof value === "function" ? (value as () => Response | Promise<Response>)() : Response.json(value));
  const fetchImpl = (async (input: URL | string, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    calls.push({ url, method, headers: Object.fromEntries(new Headers(init.headers)), body: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    if (url.startsWith(AZURE_IDENTITY.IDENTITY_ENDPOINT)) return answer(state.token);
    const part = (Object.keys(ADDRESSES) as (keyof typeof ADDRESSES)[]).find((name) => ADDRESSES[name] === `${method} ${url}`);
    if (!part) throw new Error(`the site asked Azure for something it must never read: ${method} ${url}`);
    return answer(state[part]);
  }) as typeof fetch;
  return { calls, state, fetchImpl, asked: () => calls.filter((call) => call.url.startsWith(ARM)).length };
}
