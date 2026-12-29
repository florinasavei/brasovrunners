import { CLUB_TIME_ZONE, formatDay, intlLocale } from "@/i18n/dates";
import { countForm } from "@/i18n/count-form";
import type { EmailLocale } from "@/infrastructure/email/adapter";
import { AZURE_LOW_MONTHS, AZURE_MONTH_LIMIT, AZURE_PARTS, type AzureAlert, type AzureCreditView, azureMoney, type AzurePart, type AzurePlace, azureUncovered } from "@/modules/diagnostics/domain/azure-credit";
import { ALERT_TAGS } from "./domain/subject-tags";
import { type NoticeWords, plainNotice } from "./plain-notice";

/**
 * The words of the Azure credit's alerts (§1136), one source for the email and for «Setări» → «Costuri», which shows each while it is
 * true: so they keep the backoffice's rule for what a screen says (§511), no file and no §-number. Romanian and English, in the
 * language of the reader's own row; every amount and date is Azure's answer, never typed here.
 */

/** Where a month's money went, as the card and the emails name it. */
export const AZURE_PLACE_NAMES: Readonly<Record<EmailLocale, Readonly<Record<AzurePlace, string>>>> = {
  ro: { live: "site-ul live", test: "site-ul de test", other: "altceva decât site-ul" },
  en: { live: "the live site", test: "the test site", other: "something other than the site" },
};

/** What each of Azure's three answers says, as the end of «Azure nu spune site-ului…». */
const PART_NAMES: Readonly<Record<EmailLocale, Readonly<Record<AzurePart, string>>>> = {
  ro: { balance: "cât credit a mai rămas", grant: "până când e valabil", costs: "cât costă luna" },
  en: { balance: "how much credit is left", grant: "how long it is valid", costs: "what the month costs" },
};

/** How the credit is asked for again, from Microsoft's page «Renew your Azure grant», read on 2026-12-25. */
export const AZURE_RENEW_HOW: Readonly<Record<EmailLocale, string>> = {
  ro: "Intră pe nonprofit.microsoft.com cu contul cu care a fost cerut, deschide „Nonprofit grants”, găsește creditul Azure și apasă „Renew Now”.",
  en: "Sign in at nonprofit.microsoft.com with the account that asked for it, open “Nonprofit grants”, find the Azure credit and press “Renew Now”.",
};

export function azureAlertWords(alert: AzureAlert, view: AzureCreditView, locale: EmailLocale): NoticeWords {
  const en = locale === "en";
  const money = (value: number) => azureMoney({ value, currency: view.currency }, locale);
  const day = (date: Date) => formatDay(date, { locale, timeZone: CLUB_TIME_ZONE, style: "long", position: "inline" });
  const { month, lasting, left, expiresAt, renewsFrom } = view;
  const spent = left !== null && left.value < 0.005;
  // By its name, never «this month»: where Azure refused the costs, the ones kept may be last month's.
  const monthName = month ? new Intl.DateTimeFormat(intlLocale(locale), { month: "long", timeZone: "UTC" }).format(month.start) : "";
  const spentOn = month?.places.map(({ place, cost }) => `${AZURE_PLACE_NAMES[locale][place]} ${money(cost)}`).join(", ") ?? "";
  const whereItWent = spentOn !== "" ? [en ? `In ${monthName} it went on: ${spentOn}.` : `În ${monthName} s-a dus pe: ${spentOn}.`] : [];
  const nextCredit = !renewsFrom
    ? []
    : view.renewable
      ? [`${en ? "The next credit can be asked for now." : "Creditul următor se poate cere acum."} ${AZURE_RENEW_HOW[locale]}`]
      : [en ? `The next credit can be asked for from ${day(renewsFrom)}.` : `Creditul următor se poate cere începând cu ${day(renewsFrom)}.`];
  // `infra/` writes the environment into the name of whatever the live site stands on, and its database's server may find no room to come back;
  // the group they all share holds the safe copy of the club's keys, though most of what it costs is the test site's server.
  const switchOff = en
    ? "Switch off in Azure what you do not need, but nothing in the groups with “production” or “shared” in their names: they hold the live site and the club's keys."
    : "Oprește în Azure ce nu îți trebuie, dar nimic din grupurile cu „production” sau „shared” în nume: acolo sunt site-ul live și cheile clubului.";

  if (alert.kind === "renew" && view.past) {
    const last = expiresAt ? day(expiresAt) : "—";
    return en
      ? {
          subject: "The Azure credit's last day has passed: check that it was renewed",
          paragraphs: [`It was ${last}, and the site has not read the credit since: it does not know whether it was renewed.`, AZURE_RENEW_HOW.en, "If it was not renewed, the site keeps working, but Azure now charges the card."],
        }
      : {
          subject: "Ultima zi a creditului Azure a trecut: verifică dacă e reînnoit",
          paragraphs: [`A fost ${last}, iar de atunci site-ul nu a mai citit creditul: nu știe dacă a fost reînnoit.`, AZURE_RENEW_HOW.ro, "Dacă nu e reînnoit, site-ul merge mai departe, dar Azure ia acum banii de pe card."],
        };
  }

  if (alert.kind === "renew") {
    const n = alert.daysLeft;
    const when = en
      ? n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`
      : n === 0 ? "azi" : n === 1 ? "mâine" : `peste ${n} ${countForm(n, "ro") === "other" ? "de zile" : "zile"}`;
    // With nothing left the card pays already, and the alert above this one says so.
    return en
      ? {
          subject: `The Azure credit expires ${when}: it needs renewing`,
          paragraphs: [
            `${expiresAt ? `Its last day is ${day(expiresAt)}. ` : ""}Microsoft gives it again only when asked.`,
            AZURE_RENEW_HOW.en,
            ...(spent ? [] : ["If it is not renewed, the site keeps working, but from then on Azure charges the card. What is left of this credit is lost either way."]),
            "Renewed already? Then there is nothing to do: these messages stop when Azure shows the new credit.",
          ],
        }
      : {
          subject: `Creditul Azure expiră ${when}: trebuie reînnoit`,
          paragraphs: [
            `${expiresAt ? `Ultima lui zi este ${day(expiresAt)}. ` : ""}Microsoft îl dă din nou doar dacă îl ceri.`,
            AZURE_RENEW_HOW.ro,
            ...(spent ? [] : ["Dacă nu îl reînnoiești, site-ul merge mai departe, dar de atunci Azure ia banii de pe card. Ce rămâne din creditul de acum se pierde oricum."]),
            "L-ai reînnoit deja? Atunci nu ai nimic de făcut: mesajele se opresc când Azure arată creditul nou.",
          ],
        };
  }

  if (alert.kind === "card" && alert.reason === "expired") {
    return en
      ? {
          subject: "The Azure credit has expired: the card pays now",
          paragraphs: [
            `Its last day was ${expiresAt ? day(expiresAt) : "—"}. The site keeps working, but what it uses is now charged to the card.`,
            `Ask for it again now. ${AZURE_RENEW_HOW.en}`,
            "If “Renew Now” is no longer there, ask Microsoft's support for nonprofits for a new credit.",
          ],
        }
      : {
          subject: "Creditul Azure a expirat: acum plătește cardul",
          paragraphs: [
            `Ultima lui zi a fost ${expiresAt ? day(expiresAt) : "—"}. Site-ul merge mai departe, dar ce consumă se ia acum de pe card.`,
            `Cere-l din nou acum. ${AZURE_RENEW_HOW.ro}`,
            "Dacă „Renew Now” nu mai apare acolo, cere un credit nou la suportul Microsoft pentru ONG-uri.",
          ],
        };
  }

  if (alert.kind === "card" && alert.reason === "spent") {
    return en
      ? {
          subject: "The Azure credit is used up: the card pays now",
          paragraphs: ["Nothing is left of it. The site keeps working, but what it uses is now charged to the card.", ...whereItWent, switchOff, ...nextCredit],
        }
      : {
          subject: "Creditul Azure s-a terminat: acum plătește cardul",
          paragraphs: ["Nu a mai rămas nimic din el. Site-ul merge mai departe, dar ce consumă se ia acum de pe card.", ...whereItWent, switchOff, ...nextCredit],
        };
  }

  if (alert.kind === "card") {
    const gap = money(alert.reason === "uncovered" ? alert.gap : 0);
    return en
      ? {
          subject: `Azure: the credit does not cover ${gap}`,
          paragraphs: [
            `Azure has costs of ${gap} that are not taken from the credit. That amount may be charged to the card.`,
            "No credit pays for a product from the Azure Marketplace or for a support plan: look in Azure under “Cost analysis”, and switch off what you do not need.",
          ],
        }
      : {
          subject: `Azure: creditul nu acoperă ${gap}`,
          paragraphs: [
            `Azure are costuri de ${gap} care nu se iau din credit. Suma aceasta poate ajunge pe card.`,
            "Niciun credit nu plătește un produs din Azure Marketplace sau un plan de suport: caută în Azure, la „Cost analysis”, și oprește ce nu îți trebuie.",
          ],
        };
  }

  if (alert.kind === "low") {
    const rest = left ? azureMoney(left, locale) : "—";
    const perMonth = money(lasting?.perMonth ?? 0);
    const until = lasting?.endsOn ? day(lasting.endsOn) : "—";
    return en
      ? {
          subject: `The Azure credit is running out: ${rest} left`,
          paragraphs: [
            `At ${perMonth} a month it lasts until ${until}, less than ${AZURE_LOW_MONTHS} months. After that Azure charges the card.`,
            ...whereItWent,
            switchOff,
            ...nextCredit,
          ],
        }
      : {
          subject: `Creditul Azure e pe terminate: mai sunt ${rest}`,
          paragraphs: [
            `La ${perMonth} pe lună ajunge până ${until}, mai puțin de ${AZURE_LOW_MONTHS} luni. După aceea Azure ia banii de pe card.`,
            ...whereItWent,
            switchOff,
            ...nextCredit,
          ],
        };
  }

  if (alert.kind === "month") {
    // Already past the limit in its first days, before a pace can be told: then only what it has cost is known.
    const known = month?.projected != null;
    const heading = money(month?.projected ?? month?.soFar ?? 0);
    const soFar = money(month?.soFar ?? 0);
    const previous = money(month?.previous ?? 0);
    const limit = azureMoney(AZURE_MONTH_LIMIT, locale);
    // Only where the figures say that the credit pays all of it, as the card says it.
    const fromCredit = left && !spent && !view.past && azureUncovered(view) === false ? azureMoney(left, locale) : null;
    return en
      ? {
          subject: known ? `Azure: this month is heading for ${heading}` : `Azure: this month has already cost ${heading}`,
          paragraphs: [
            `It has cost ${soFar} so far${known ? `; if the days left cost what the last ones did, it ends at ${heading}` : ""}. Last month cost ${previous}.`,
            ...whereItWent,
            `That is over ${limit}, more than a usual month.${fromCredit ? ` While there is credit the month is paid from it, and ${fromCredit} is left: it only ends sooner.` : ""}`,
            `Not expected? ${switchOff}`,
          ],
        }
      : {
          subject: known ? `Azure: luna aceasta se îndreaptă spre ${heading}` : `Azure: luna aceasta a costat deja ${heading}`,
          paragraphs: [
            `Până acum a costat ${soFar}${known ? `; dacă zilele rămase costă cât ultimele, se termină la ${heading}` : ""}. Luna trecută a costat ${previous}.`,
            ...whereItWent,
            `E peste ${limit}, mai mult decât o lună obișnuită.${fromCredit ? ` Cât timp mai e credit, luna se plătește din el, și mai sunt ${fromCredit}: doar se termină mai repede.` : ""}`,
            `Nu te așteptai? ${switchOff}`,
          ],
        };
  }

  const parts = new Intl.ListFormat(intlLocale(locale), { type: "conjunction" }).format(alert.parts.map((part) => PART_NAMES[locale][part]));
  // One right opens all three: one refused alone is Azure's own trouble, or a question of its own.
  const all = alert.parts.length === AZURE_PARTS.length;
  return en
    ? {
        subject: all ? "The site cannot read the Azure credit" : `The site cannot read from Azure ${parts}`,
        paragraphs: [
          `Since ${day(alert.since)}, Azure has not told the site ${parts}. While that is so, the alerts about the credit may not come.`,
          all
            ? "“Costs” shows the figures read last and the reason: “not-allowed” means that the site has lost its right to read, and whoever has the club's Azure account gives it again."
            : "“Costs” shows the figures read last and the reason. The rest is read, so the site still has its right.",
        ],
      }
    : {
        subject: all ? "Site-ul nu poate citi creditul Azure" : `Site-ul nu poate citi din Azure ${parts}`,
        paragraphs: [
          `De ${day(alert.since)}, Azure nu spune site-ului ${parts}. Cât timp e așa, alertele despre credit s-ar putea să nu vină.`,
          all
            ? "Pe „Costuri” sunt cifrele citite ultima dată și motivul: „not-allowed” înseamnă că site-ul și-a pierdut dreptul de a citi, iar cine are contul Azure al clubului i-l dă din nou."
            : "Pe „Costuri” sunt cifrele citite ultima dată și motivul. Restul se citește, deci dreptul e la locul lui.",
        ],
      };
}

/** The same words as an email to one person, with the way to the page that shows the figures. */
export function azureAlertEmail(alert: AzureAlert, view: AzureCreditView, locale: EmailLocale, pageUrl: string): { subject: string; text: string; html: string } {
  const { subject, paragraphs } = azureAlertWords(alert, view, locale);
  return plainNotice(ALERT_TAGS, { subject, paragraphs: [...paragraphs, locale === "en" ? `The figures are on this page: ${pageUrl}` : `Cifrele sunt pe această pagină: ${pageUrl}`] });
}
