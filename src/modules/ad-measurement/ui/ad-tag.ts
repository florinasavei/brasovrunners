/**
 * The visitor's answer to the consent banner, and Google's tag behind it (§1111). Browser-only: every function here is called
 * from an effect or a press, never while rendering.
 *
 * The answer is one value in `localStorage`, never sent to the club: «Accept» or «Refuz». Storing it needs no consent of its
 * own — it is what the visitor asked the page to remember (Legea nr. 506/2004, art. 4(6)). Nothing loads from Google until
 * the answer is «Accept»; «Refuz», no answer, scripts off or storage refused all leave the page as it always was.
 */

export const AD_CONSENT_KEY = "br.adConsent";

/** The footer's «Cookie-uri și reclame» asks the banner to open again (`AdChoiceLink` → `AdConsent`). */
export const AD_CHOICE_EVENT = "br:ad-choice";

export type AdConsentAnswer = "granted" | "denied";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function readAdConsent(): AdConsentAnswer | null {
  try {
    const value = window.localStorage.getItem(AD_CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function writeAdConsent(answer: AdConsentAnswer): void {
  try {
    window.localStorage.setItem(AD_CONSENT_KEY, answer);
  } catch {
    /* Not remembered: the banner asks again on the next page, which is the mild failure. */
  }
}

/**
 * Google's tag, once per page: the queue Google's own snippet sets up, the answer the visitor gave, and the script. Ads
 * storage and the conversion's data are granted — that is what «Accept» says; personalisation and analytics are not, and
 * the account's own signals are off, so the club measures which ads bring registrations and nothing follows the visitor.
 */
export function ensureAdTag(tagId: string): void {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer ?? [];
  // Google's script reads each entry as an `arguments` object, not an array: its own snippet, word for word.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "denied", analytics_storage: "denied" });
  window.gtag("js", new Date());
  window.gtag("config", tagId, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagId)}`;
  document.head.appendChild(script);
}

/**
 * «Refuz» after an «Accept» on this page: Google is told at once, and its own first-party cookies (`_gcl_…`) are dropped.
 * A script already loaded cannot be unloaded; with the answer denied it stores and sends nothing more, and the next page
 * loads none.
 */
export function withdrawAdTag(): void {
  window.gtag?.("consent", "update", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (!name?.startsWith("_gcl")) continue;
    document.cookie = `${name}=; Max-Age=0; path=/`;
    document.cookie = `${name}=; Max-Age=0; path=/; domain=.${window.location.hostname.replace(/^www\./, "")}`;
  }
}

/**
 * One «Înscriere trimisă» for Google Ads, only under «Accept», once per screen in this tab — a reload of the same screen
 * does not count it twice.
 */
export function sendAdConversion(tagId: string, label: string, screen: string): void {
  if (readAdConsent() !== "granted") return;
  const key = `br.adConversion:${screen}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    /* No memory of it: a reload may count twice, which only flatters one number. */
  }
  ensureAdTag(tagId);
  window.gtag?.("event", "conversion", { send_to: `${tagId}/${label}` });
}
