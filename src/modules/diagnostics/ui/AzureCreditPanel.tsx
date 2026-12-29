import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getFormatter, getTranslations } from "next-intl/server";
import { CLUB_TIME_ZONE, formatDay, formatDayRange } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { AzureCreditForPage } from "@/modules/diagnostics/azure-credit";
import {
  AZURE_LOW_MONTHS,
  AZURE_MONTH_LIMIT,
  AZURE_PARTS,
  AZURE_UNREAD_DAYS,
  azureCreditView,
  azureLevel,
  azureMoney,
  azureUncovered,
} from "@/modules/diagnostics/domain/azure-credit";
import { previousMonth, utcMonth } from "@/modules/diagnostics/domain/month-costs";
import { CLUB_MORNING_CLOCK } from "@/modules/jobs/domain/club-morning";
import { AZURE_PLACE_NAMES, AZURE_RENEW_HOW, azureAlertWords } from "@/modules/notifications/azure-credit-words";
import { FOLD_GLYPH_INLINE_SX } from "@/shared/ui/disclosure";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import { PANEL_GLYPHS, type PanelGlyphName } from "@/shared/ui/panel-glyphs";
import QuietHelp from "@/shared/ui/QuietHelp";
import RunnerLoader from "@/shared/ui/RunnerLoader";
import StatusChip from "@/shared/ui/StatusChip";
import CostFact, { COST_FACTS_SX } from "./CostFact";
import { HEADLINE_BOX_SX, SEVERITY_CHIP } from "./cost-rows";

/** The card's picture, by its name in the cards' table (§521). */
const PICTURE = { glyph: "azureCredit" } as const satisfies { glyph: PanelGlyphName };

/** The bar's colour per state: the palette's own, as the chip beside the figure. */
const BAR = { ok: "success.main", watch: "warning.main", act: "error.main", unknown: "text.disabled" } as const;

const LIST_SX = { m: 0, pl: 2.5, "& li": { typography: "body2" } } as const;

/** In the card's place, at about its height, while Azure answers: the first question of an hour takes it some seconds. */
export async function AzureCreditWaiting() {
  const t = await getTranslations("Admin.tasks");
  return (
    <Box role="status" data-testid="azure-credit-waiting" sx={{ ...HEADLINE_BOX_SX, display: "flex", alignItems: "center", gap: 1, minHeight: { xs: 400, md: 235 } }}>
      <RunnerLoader size={20} />
      <Typography variant="body2" color="text.secondary">
        {t("azure.waiting")}
      </Typography>
    </Box>
  );
}

type Asked = AzureCreditForPage | "off" | null;

/**
 * «Azure: mai ai X din credit» — the first card of «Setări» → «Costuri» (§1136; the owner, 2026-12-25: «vreau să văd în Azure exact cât
 * mai am și vreau alerte ca lumea»), above the month's total: the site runs on that credit, and nothing on the page matters more
 * than how much of it is left.
 *
 * In the order it is asked: what is left, the largest line; whatever needs a person now, in the very words of the email about it
 * (`azureAlertWords`); then four facts — this month so far and by its end, how long the credit lasts, when it is renewed. Where the
 * money went, when an email comes and how a renewal is made are one press away.
 *
 * Read-only, and a Server Component: the figures are Azure's, the sums `domain/azure-credit.ts`. A part Azure refused keeps the
 * figure read last, and the card says so. It waits for Azure's answer by itself, behind the page's `Suspense`.
 */
export default async function AzureCreditPanel({ locale, credit: asked, now }: { locale: Locale; credit: Asked | Promise<Asked>; now: Date }) {
  const credit = await asked;
  if (credit === null) return null;
  const t = await getTranslations("Admin.tasks");
  if (credit === "off") {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="azure-credit-off">
        {t("azure.off")}
      </Typography>
    );
  }

  const format = await getFormatter();
  const { reading, reasons, alerts } = credit;
  const view = azureCreditView(reading, now);
  const { month, lasting } = view;
  const level = azureLevel(reading, alerts);
  const chip = SEVERITY_CHIP[level];
  const Glyph = PANEL_GLYPHS[PICTURE.glyph];
  const money = (value: number) => azureMoney({ value, currency: view.currency }, locale);
  const day = (date: Date) => formatDay(date, { locale, timeZone: CLUB_TIME_ZONE, style: "short", position: "inline" });
  // The month Azure counted, in its own clock: its name, never «this month», so a figure kept from the last one is still true.
  const nameOf = (start: Date) => format.dateTime(start, { timeZone: "UTC", month: "long" });
  const monthName = month ? nameOf(month.start) : "";
  const unread = AZURE_PARTS.filter((part) => reasons[part] !== undefined);
  const over = view.past || alerts.some((alert) => alert.kind === "card" && alert.reason !== "uncovered");
  const readAt = AZURE_PARTS.flatMap((part) => (reading[part] ? [Date.parse(reading[part].at)] : []));

  return (
    <Box component="section" aria-labelledby="azure-credit-title" id="azure-credit" data-testid="azure-credit" data-level={level} sx={HEADLINE_BOX_SX}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5 }}>
        <Typography id="azure-credit-title" component="h2" data-testid="azure-credit-left" sx={HEADING_SX.answer}>
          <Glyph aria-hidden sx={FOLD_GLYPH_INLINE_SX} />
          {view.left ? t("azure.left", { amount: azureMoney(view.left, locale) }) : t("azure.leftUnknown")}
          {view.left && <QuietHelp text={t("azure.leftMore")} />}
        </Typography>
        <StatusChip glyph={chip.glyph} color={chip.color} variant={chip.variant} label={t(`severity.${level}`)} testId="azure-credit-state" />
      </Box>

      {view.leftInCredit && view.original && (
        <Typography variant="body2" sx={{ mt: 0.5 }} data-testid="azure-credit-original">
          {t("azure.ofOriginal", { left: azureMoney(view.leftInCredit, locale), original: azureMoney(view.original, locale) })}
        </Typography>
      )}
      {/* The same share as the line above, drawn: nothing a screen reader has not heard. */}
      {view.share !== null && (
        <Box aria-hidden sx={{ mt: 1, height: 8, borderRadius: 1, bgcolor: "action.hover", overflow: "hidden" }}>
          <Box sx={{ width: `${Math.round(view.share * 100)}%`, height: "100%", bgcolor: BAR[level] }} />
        </Box>
      )}

      {alerts.map((alert) => {
        const words = azureAlertWords(alert, view, locale);
        return (
          <Alert key={alert.key} severity={alert.kind === "card" ? "error" : "warning"} sx={{ mt: 1.5 }} data-testid={`azure-credit-alert-${alert.kind}`}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {words.subject}
            </Typography>
            {words.paragraphs.map((paragraph) => (
              <Typography key={paragraph} variant="body2" sx={{ mt: 0.5 }}>
                {paragraph}
              </Typography>
            ))}
          </Alert>
        );
      })}

      <Box sx={{ ...COST_FACTS_SX, mt: 1.5 }}>
        {month && (
          <CostFact label={t("azure.field.soFar", { month: monthName })} testId="azure-credit-so-far">
            <strong>{money(month.soFar)}</strong>
          </CostFact>
        )}
        {month && (
          <CostFact label={t("azure.field.projected")} testId="azure-credit-projected">
            {month.projected === null ? t("azure.tooEarly") : t("azure.about", { amount: money(month.projected) })}
          </CostFact>
        )}
        {!month && <CostFact label={t("azure.field.month")}>{t("azure.notRead")}</CostFact>}
        <CostFact label={t("azure.field.lasts")} wide testId="azure-credit-lasts">
          {over
            ? t("azure.lasts.over")
            : lasting === null
              ? t("azure.notRead")
              : lasting.untilExpiry || lasting.endsOn === null
                ? t("azure.lasts.untilExpiry")
                : t("azure.lasts.until", { date: day(lasting.endsOn) })}
        </CostFact>
        <CostFact label={t("azure.field.renews")} wide testId="azure-credit-renews">
          {!view.renewsFrom || !view.expiresAt
            ? t("azure.notRead")
            : view.past
              ? t("azure.renewNow")
              : formatDayRange(view.renewsFrom, view.expiresAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", position: "inline" })}
        </CostFact>
      </Box>

      {/* Only where both figures say so: with one of them unread, or past the credit's last day, nobody knows who pays. */}
      {!over && azureUncovered(view) === false && (
        <Typography variant="body2" sx={{ mt: 1.5 }} data-testid="azure-credit-from-credit">
          {t("azure.fromCredit")}
        </Typography>
      )}
      {unread.length > 0 && (
        <Typography variant="body2" color="warning.main" sx={{ mt: 0.5 }} data-testid="azure-credit-unread">
          {t("azure.unread", { reasons: unread.map((part) => `${t(`azure.part.${part}`)}: ${reasons[part]}`).join(" · ") })}
        </Typography>
      )}

      <Panel variant="help" title={t("azure.more")} data-testid="azure-credit-more">
        <Stack spacing={1.5} sx={{ pb: 0.5 }}>
          {month && (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {t("azure.spent.title", { month: monthName })}
              </Typography>
              {month.places.length === 0 ? (
                <Typography variant="body2">{t("azure.spent.nothing")}</Typography>
              ) : (
                <Box component="ul" sx={LIST_SX} data-testid="azure-credit-places">
                  {month.places.map(({ place, cost }) => (
                    <li key={place}>{t("azure.spent.line", { place: AZURE_PLACE_NAMES[locale][place], amount: money(cost) })}</li>
                  ))}
                </Box>
              )}
              <Typography variant="body2" data-testid="azure-credit-previous">
                {t("azure.spent.previous", { month: nameOf(previousMonth(utcMonth(month.start)).start), amount: money(month.previous) })}
              </Typography>
              {!over && lasting?.untilExpiry && lasting.months !== null && (
                <Typography variant="body2">{t("azure.spent.perMonth", { amount: money(lasting.perMonth) })}</Typography>
              )}
            </Box>
          )}
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("azure.emails.title")}
            </Typography>
            <Box component="ul" sx={LIST_SX} data-testid="azure-credit-emails">
              <li>{t("azure.emails.card")}</li>
              <li>{t("azure.emails.renew")}</li>
              <li>{t("azure.emails.low", { months: AZURE_LOW_MONTHS })}</li>
              <li>{t("azure.emails.month", { amount: azureMoney(AZURE_MONTH_LIMIT, locale) })}</li>
              <li>{t("azure.emails.unread", { days: AZURE_UNREAD_DAYS })}</li>
            </Box>
            <Typography variant="body2">{t("azure.emails.who", { hour: CLUB_MORNING_CLOCK })}</Typography>
          </Box>
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("azure.renewal.title")}
            </Typography>
            <Typography variant="body2">{AZURE_RENEW_HOW[locale]}</Typography>
            <Typography variant="body2">{t("azure.renewal.ifNot")}</Typography>
          </Box>
          {readAt.length > 0 && (
            <Typography variant="body2" color="text.secondary" data-testid="azure-credit-read-at">
              {/* The oldest of the three: no figure on the card is older than the line says. */}
              {t("azure.readAt", { date: formatDay(new Date(Math.min(...readAt)), { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" }) })}
            </Typography>
          )}
        </Stack>
      </Panel>
    </Box>
  );
}
