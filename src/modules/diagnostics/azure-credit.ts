import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { platformSettings } from "@/db/schema/platform-settings";
import type { Database } from "@/db/types";
import { getPathname } from "@/i18n/navigation";
import { azureProof, azureToken } from "@/infrastructure/azure/identity";
import { morningLookDue } from "@/modules/jobs/domain/club-morning";
import { azureAlertEmail } from "@/modules/notifications/azure-credit-words";
import { preferredTransport } from "@/modules/notifications/domain/email-transport";
import { drainRelayAfterResponse } from "@/modules/notifications/drain";
import { readEmailTransport } from "@/modules/notifications/email-transport";
import { enqueueRelay } from "@/modules/notifications/relay";
import { canOpenSettingsTab } from "@/modules/staff-identity/domain/settings-tabs";
import { listStaffUsers } from "@/modules/staff-identity/repository";
import { env as siteEnv, type Env } from "@/shared/config/env";
import {
  type AzureAlert,
  azureAlerts,
  azureBalanceOf,
  azureCostsOf,
  azureCostsQuestion,
  azureCreditRowOf,
  type AzureCreditRow,
  azureCreditView,
  azureGrantOf,
  type AzurePart,
  type AzureReading,
  azureUncovered,
  latestReading,
  NOTHING_READ,
} from "./domain/azure-credit";

/**
 * Reads the club's Azure credit for «Setări» → «Costuri», and looks at it once a day for the alerts (§1136). What the figures mean is
 * `domain/azure-credit.ts`; this file only asks, keeps and tells.
 *
 * **It can read amounts and nothing more.** The site asks as the read-only identity it already carries for the visits (§1127), which
 * the owner made a reader of the club's billing profile on 2026-12-25; it asks three addresses — the credit's balance, the credit
 * itself, what each day cost — and never for an invoice, a card, a name or an address. Only on Azure App Service, where the identity is.
 *
 * **Azure allows a few of these a minute** and refuses the next with a 429, so the page keeps each answer for an hour and the job asks
 * once a morning. A part that is refused shows what was read last, from the job's row, with its date.
 */

type Reader = Pick<Env, "AZURE_BILLING_PROFILE" | "AZURE_TENANT_ID" | "AZURE_VISITS_READER_CLIENT_ID">;

const ARM = "https://management.azure.com";
/**
 * The name the questions are asked under. Azure counts them by it, and whoever gives none shares one count with every customer who gives
 * none: on 2026-12-25 the first question in an hour was refused that way, and the same one with a name was not.
 */
const CLIENT_TYPE = "br-azure-credit";
/**
 * One sign-in, then the three at once, which take Azure three to five seconds; on a server that had only just started, eight were not enough
 * (§1137). On the page only the card waits, behind its own boundary, and the jobs' monitor gives up after half a minute.
 */
const PATIENCE_MS = 20_000;
/** An hour, as Vercel's month is kept (§479): Azure itself fills the figures in a few times a day. */
const KEPT_SECONDS = 3_600;

/** Why a part was not read, in a word a person can look up: `unconfigured`, `no-identity`, `not-allowed`, `Azure 429`. */
class AzureNotRead extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

type Loaders = { [Part in AzurePart]: () => Promise<NonNullable<AzureReading[Part]>> };

/** The three questions, each asked only when its loader runs, with one sign-in between them. */
function loaders(env: Reader, now: Date, fetchImpl: typeof fetch): Loaders {
  const { AZURE_BILLING_PROFILE: profile, AZURE_TENANT_ID: tenant, AZURE_VISITS_READER_CLIENT_ID: clientId } = env;
  const readAt = now.toISOString();
  let signIn: ReturnType<typeof azureToken> | undefined;
  // One patience for all of them, begun by the first question.
  let signal: AbortSignal | undefined;

  const ask = async (path: string, body?: object): Promise<unknown> => {
    if (!profile || !tenant || !clientId) throw new AzureNotRead("unconfigured");
    const proof = azureProof(null);
    if (!proof) throw new AzureNotRead("no-identity");
    signal ??= AbortSignal.timeout(PATIENCE_MS);
    try {
      // The trailing slash is part of the name this token is asked for.
      signIn ??= azureToken({ tenant, clientId, resource: `${ARM}/`, proof, signal, fetchImpl });
      const signedIn = await signIn;
      if (!signedIn.ok) throw new AzureNotRead(signedIn.reason);
      const answer = await fetchImpl(`${ARM}${profile}/providers/${path}`, {
        method: body ? "POST" : "GET",
        headers: { authorization: `Bearer ${signedIn.token}`, clienttype: CLIENT_TYPE, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal,
      });
      if (answer.status === 401 || answer.status === 403) throw new AzureNotRead("not-allowed");
      if (!answer.ok) throw new AzureNotRead(`Azure ${answer.status}`);
      return await answer.json();
    } catch (error) {
      if (error instanceof AzureNotRead) throw error;
      throw new AzureNotRead(error instanceof Error ? error.name : "no answer");
    }
  };
  const whole = <T>(value: T | null): T => {
    if (value === null) throw new AzureNotRead("unexpected answer");
    return value;
  };

  return {
    balance: async () => whole(azureBalanceOf(await ask("Microsoft.Consumption/credits/balanceSummary?api-version=2023-05-01"), readAt)),
    grant: async () => whole(azureGrantOf(await ask("Microsoft.Consumption/lots?api-version=2023-05-01"), readAt)),
    costs: async () => whole(azureCostsOf(await ask("Microsoft.CostManagement/query?api-version=2023-11-01", azureCostsQuestion(now)), readAt)),
  };
}

export type AzureAnswer = {
  reading: AzureReading;
  /** Why each part that was not read was not. */
  reasons: Partial<Record<AzurePart, string>>;
};

/** All three at once, each on its own: one refused does not hide the other two. Never throws. */
async function gather(load: Loaders): Promise<AzureAnswer> {
  const reasons: AzureAnswer["reasons"] = {};
  const settle = async <T>(part: AzurePart, one: () => Promise<T>): Promise<T | null> => {
    try {
      return await one();
    } catch (error) {
      reasons[part] = error instanceof AzureNotRead ? error.reason : "error";
      return null;
    }
  };
  const [balance, grant, costs] = await Promise.all([settle("balance", load.balance), settle("grant", load.grant), settle("costs", load.costs)]);
  return { reading: { balance, grant, costs }, reasons };
}

/** The three parts read now, from Azure: the morning's look. */
export function readAzureCredit(env: Reader, now: Date, fetchImpl: typeof fetch = fetch): Promise<AzureAnswer> {
  return gather(loaders(env, now, fetchImpl));
}

/**
 * The same for the page, each part from Next's data cache for an hour; a refusal is never kept, so the next opening asks again.
 *
 * Past the hour Next hands back the old answer at once and asks again behind the page, where a refusal would reach only the server's
 * log: so the card waits for that question too, and a site that lost its right to read says so the same day.
 */
function readAzureCreditCached(env: Reader, now: Date, fetchImpl: typeof fetch): Promise<AzureAnswer> {
  const load = loaders(env, now, fetchImpl);
  const kept = <T>(part: AzurePart, one: () => Promise<T>) => async (): Promise<T> => {
    let asked: Promise<T> | undefined;
    const ask = () => (asked ??= one());
    try {
      const value = await unstable_cache(ask, ["br-azure-credit", part, env.AZURE_BILLING_PROFILE ?? ""], { revalidate: KEPT_SECONDS })();
      return asked ? await asked : value;
    } catch (error) {
      if (error instanceof AzureNotRead) throw error;
      // No data cache here (outside a request): ask once, directly.
      return ask();
    }
  };
  return gather({ balance: kept("balance", load.balance), grant: kept("grant", load.grant), costs: kept("costs", load.costs) });
}

export const AZURE_CREDIT_SETTING_KEY = "azureCredit";

async function readRow<T extends Record<string, unknown>>(db: Database<T>): Promise<AzureCreditRow | null> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, AZURE_CREDIT_SETTING_KEY)).limit(1);
  return azureCreditRowOf(row?.value);
}

async function writeRow<T extends Record<string, unknown>>(db: Database<T>, value: AzureCreditRow, now: Date): Promise<void> {
  await db
    .insert(platformSettings)
    .values({ key: AZURE_CREDIT_SETTING_KEY, value, updatedAt: now, updatedByStaffUserId: null })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: now, updatedByStaffUserId: null } });
}

export type AzureCreditForPage = AzureAnswer & { alerts: AzureAlert[] };

/**
 * Whether this very server is Azure's: App Service names the site in its process, and nothing else does. There the hosting and
 * the database are the credit's, and the pages about money and configuration say nothing of Neon or Vercel (§1149); the spare copy on
 * Vercel, a laptop and CI keep those cards.
 */
export function runsOnAzure(): boolean {
  return Boolean(process.env.WEBSITE_SITE_NAME);
}

/** Whether this site has an Azure to speak of: it was told which billing profile is the club's, or it runs there. */
export function hasAzure(env: Reader = siteEnv): boolean {
  return Boolean(env.AZURE_BILLING_PROFILE) || runsOnAzure();
}

/**
 * What the card shows. `off` where this site runs on Azure and nobody told it which billing profile to read — the test site, on
 * purpose: one site watches one credit — and null where there is no Azure at all, and so nothing to say.
 */
export async function azureCreditForCosts<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
  env: Reader = siteEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<AzureCreditForPage | "off" | null> {
  if (!env.AZURE_BILLING_PROFILE) return hasAzure(env) ? "off" : null;
  const [row, answer] = await Promise.all([readRow(db), readAzureCreditCached(env, now, fetchImpl)]);
  const reading = latestReading(answer.reading, row?.reading ?? NOTHING_READ);
  return { reading, reasons: answer.reasons, alerts: azureAlerts(reading, row, now) };
}

export type AzureCreditLook = {
  /** Whether this run asked Azure (false: not its turn, or no Azure to ask). */
  looked: boolean;
  /** Emails queued this run. */
  queued: number;
};

/**
 * The day's look (`club-morning.ts`): the first run of the maintenance job at or after 08:00 club time asks Azure, keeps what it
 * read, and emails what is worth an email (`azureAlerts`) to everybody who may open «Costuri», in their own language, once per
 * person per alert's key. A site told of no billing profile reads and writes nothing here.
 */
export async function watchAzureCredit<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
  env: Reader & Pick<Env, "APP_BASE_URL"> = siteEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<AzureCreditLook> {
  if (!env.AZURE_BILLING_PROFILE) return { looked: false, queued: 0 };
  const kept = await readRow(db);
  if (!morningLookDue(kept?.lookedAt ?? null, now)) return { looked: false, queued: 0 };

  const nowIso = now.toISOString();
  const claimed: AzureCreditRow = { since: nowIso, uncoveredSince: null, reading: NOTHING_READ, ...kept, lookedAt: nowIso };
  await writeRow(db, claimed, now);

  const { reading: read, reasons } = await readAzureCredit(env, now, fetchImpl);
  for (const [part, reason] of Object.entries(reasons)) console.warn(`[azure-credit] ${part} not read: ${reason}`);
  const reading = latestReading(read, claimed.reading);
  const view = azureCreditView(reading, now);
  // Untouched when it cannot be told: a morning Azure did not answer neither starts nor ends the count.
  const uncovered = azureUncovered(view);
  const row: AzureCreditRow = { ...claimed, reading, uncoveredSince: uncovered === null ? claimed.uncoveredSince : uncovered ? (claimed.uncoveredSince ?? nowIso) : null };
  await writeRow(db, row, now);

  const alerts = azureAlerts(reading, row, now);
  if (alerts.length === 0) return { looked: true, queued: 0 };

  const road = preferredTransport(await readEmailTransport(db), "RELAY_NOTICE", false);
  const recipients = (await listStaffUsers(db)).filter((member) => canOpenSettingsTab(member.role, "costs") && member.email.trim() !== "");
  const queued: string[] = [];
  for (const alert of alerts) {
    for (const member of recipients) {
      const locale = member.preferredLocale;
      const pageUrl = `${env.APP_BASE_URL}${getPathname({ locale, href: "/admin/settings/costs" })}`;
      const sent = await enqueueRelay(db, {
        type: "RELAY_NOTICE",
        road,
        to: member.email,
        locale,
        content: { ...azureAlertEmail(alert, view, locale, pageUrl), noReplyTo: true, fallbackAllowed: true, notice: true },
        idempotencyKey: `azure-credit:${alert.key}:${member.id}`,
        now,
      });
      if (sent) queued.push(sent.id);
    }
  }
  drainRelayAfterResponse(queued);
  return { looked: true, queued: queued.length };
}
