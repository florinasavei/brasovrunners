import DeleteIcon from "@mui/icons-material/Delete";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { dayKey } from "@/modules/events/domain/calendar";
import { cachedUpcomingEvents } from "@/modules/public-cache/reads";
import { addDays } from "@/modules/training/domain/week";
import { STEP_KINDS, workoutTotals } from "@/modules/training/domain/workout";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { WORKOUT_KINDS, WORKOUT_NOTE_MAX, WORKOUT_TITLE_MAX } from "@/modules/training/fields";
import { findPlan, findWorkout, listLibrary } from "@/modules/training/repository";
import { dayName } from "@/modules/training/ui/WeekNav";
import WorkoutStepsEditor, { type StepsEditorLabels } from "@/modules/training/ui/WorkoutStepsEditor";
import { totalWords } from "@/modules/training/workout-words";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import { isUuid } from "@/shared/ids";
import CheckboxField from "@/shared/ui/CheckboxField";
import SubmitButton from "@/shared/ui/SubmitButton";
import ZoneFrame, { frameParts, openCoachZone } from "../../zone";
import { deleteWorkoutAction, saveWorkoutAction } from "../../training/actions";

type Query = { id?: string | string[]; plan?: string | string[]; day?: string | string[]; from?: string | string[] };
type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Query> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const idOf = (value: string | string[] | undefined) => (typeof value === "string" && isUuid(value) ? value : null);
const RUNS_OFFERED = 60;
const PAIR_SX = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 } as const;

/**
 * One workout's form (§1162): `?id=` an existing one, `?plan=&day=` a new one on a day, nothing — a new one for the library.
 * On a new one, «Din bibliotecă» fills the boxes from a kept workout (`&from=`), to be changed before it is saved.
 */
export default async function WorkoutPage({ params, searchParams }: Props) {
  const opened = await openCoachZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const query = (await searchParams) ?? {};
  const db = getDb();
  const existing = idOf(query.id) ? await findWorkout(db, idOf(query.id) as string) : undefined;
  if (query.id !== undefined && !existing) notFound();
  const planId = existing ? existing.planId : idOf(query.plan);
  const plan = planId ? await findPlan(db, planId) : undefined;
  if ((planId !== null || query.plan !== undefined) && (!plan || (plan.coachStaffUserId !== null && plan.coachStaffUserId !== account.id))) notFound();
  const askedDay = typeof query.day === "string" && /^\d{1,3}$/.test(query.day) ? Number(query.day) : null;
  const day = existing ? existing.day : plan ? askedDay : null;
  if (plan && (day === null || day >= plan.weeks * 7)) notFound();
  const now = new Date();
  const [t, tZone, parts, library, upcoming, messages] = await Promise.all([
    getTranslations("Training"),
    getTranslations("Members"),
    frameParts(account, locale, now),
    !existing && plan ? listLibrary(db) : Promise.resolve([]),
    cachedUpcomingEvents(locale, now),
    getTranslations("Training").then((words) =>
      refusalMessages({
        kind: words("workout.kind"),
        titleRo: words("form.titleRo"),
        titleEn: words("form.titleEn"),
        noteRo: words("workout.noteRo"),
        noteEn: words("workout.noteEn"),
        steps: words("workout.steps"),
        plannedKm: words("workout.plannedKm"),
        plannedMinutes: words("workout.plannedMinutes"),
        day: words("workout.day"),
        eventId: words("workout.run"),
      }),
    ),
  ]);
  const start = existing ?? library.find((workout) => workout.id === idOf(query.from));
  // The club's standing runs, soonest first: those of the plan's weeks, or the next ones for a workout of the library.
  const lastDay = plan ? addDays(plan.startsOn, plan.weeks * 7 - 1) : null;
  const runs = upcoming
    .filter((event) => event.seriesCadence !== null && event.eventStatus !== "CANCELLED")
    .map((event) => ({ id: event.id, title: event.title, on: dayKey(event.startsAt, event.timezone) }))
    .filter((run) => lastDay === null || run.on <= lastDay)
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(0, RUNS_OFFERED);
  // A run already over, or past the list, stays chosen until the coach takes it off.
  const keptRun = existing?.eventId && !runs.some((run) => run.id === existing.eventId) ? existing.eventId : null;
  const steps = readWorkoutSteps(start?.steps);
  const backHref = plan ? { pathname: "/members-area/coach/[planId]" as const, params: { planId: plan.id }, query: { week: String(Math.floor((day ?? 0) / 7) + 1) } } : ("/members-area/coach" as const);
  const reckoned = totalWords({ plannedMetres: null, plannedSeconds: null }, workoutTotals(steps), locale, t);
  const labels: StepsEditorLabels = {
    kind: t("editor.kind"),
    kinds: Object.fromEntries(STEP_KINDS.map((kind) => [kind, t(`steps.kind.${kind}`)])) as StepsEditorLabels["kinds"],
    amount: t("editor.amount"),
    unit: t("editor.unit"),
    units: { min: t("editor.units.min"), s: t("editor.units.s"), km: "km", m: "m", button: t("editor.units.button") },
    paceFrom: t("editor.paceFrom"),
    paceTo: t("editor.paceTo"),
    paceHelp: t("editor.paceHelp"),
    note: t("editor.note"),
    times: t("editor.times"),
    repeat: t("editor.repeat"),
    addStep: t("editor.addStep"),
    addRepeat: t("editor.addRepeat"),
    up: t("editor.up"),
    down: t("editor.down"),
    remove: t("editor.remove"),
    empty: t("editor.empty"),
    wrong: t("editor.wrong"),
  };
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="coach" parts={parts}>
      <MuiLink href={getPathname({ locale, href: backHref })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {t(plan ? "backToPlan" : "backToMine")}
      </MuiLink>
      <Typography variant="h2" sx={{ fontSize: "1.375rem" }}>
        {t(existing ? "workout.change" : "workout.new")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {plan ? [locale === "en" ? plan.titleEn : plan.titleRo, dayName(addDays(plan.startsOn, day ?? 0), locale)].join(" · ") : t("library.title")}
      </Typography>
      {library.length > 0 && plan && (
        <Card variant="outlined" sx={{ p: 1.5, mb: 2 }} data-testid="from-library">
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {t("library.use")}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "flex", flexWrap: "wrap", columnGap: 2 }}>
            {library.map((workout) => (
              <li key={workout.id}>
                <MuiLink
                  href={getPathname({ locale, href: { pathname: "/members-area/coach/workout", query: { plan: plan.id, day: String(day), from: workout.id } } })}
                  aria-current={workout.id === start?.id ? "true" : undefined}
                  sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, "&[aria-current]": { fontWeight: 700 } }}
                >
                  {locale === "en" ? workout.titleEn : workout.titleRo}
                </MuiLink>
              </li>
            ))}
          </Box>
        </Card>
      )}
      <ActionForm key={start?.id ?? "new"} action={saveWorkoutAction} messages={messages} scope="workout" data-testid="training-workout-form">
        <input type="hidden" name="uiLocale" value={locale} />
        <input type="hidden" name="planId" value={plan?.id ?? ""} />
        <input type="hidden" name="workoutId" value={existing?.id ?? ""} />
        <Box sx={{ display: "grid", gap: 2, mb: 2 }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
            <RecallField select name="kind" label={t("workout.kind")} defaultValue={start?.kind ?? "easy"} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 180px", maxWidth: 260 }}>
              {WORKOUT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kind.${kind}`)}
                </option>
              ))}
            </RecallField>
            {plan && (
              <RecallField select name="day" label={t("workout.day")} defaultValue={String(day)} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 220px", maxWidth: 340 }}>
                {Array.from({ length: plan.weeks * 7 }, (_, value) => (
                  <option key={value} value={value}>
                    {dayName(addDays(plan.startsOn, value), locale)}
                  </option>
                ))}
              </RecallField>
            )}
          </Box>
          <Box sx={PAIR_SX}>
            <RecallField name="titleRo" label={t("form.titleRo")} required fullWidth defaultValue={start?.titleRo ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_TITLE_MAX, lang: "ro" } }} />
            <RecallField name="titleEn" label={t("form.titleEn")} helperText={t("form.englishHelp")} fullWidth defaultValue={start?.titleEn ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_TITLE_MAX, lang: "en" } }} />
          </Box>
          <Box component="section" aria-labelledby="steps-title">
            <Typography id="steps-title" variant="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700, mb: 1 }}>
              {t("workout.steps")}
            </Typography>
            <WorkoutStepsEditor steps={steps} labels={labels} />
          </Box>
          <Box sx={PAIR_SX}>
            <RecallField name="noteRo" label={t("workout.noteRo")} multiline minRows={2} fullWidth defaultValue={start?.noteRo ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_NOTE_MAX, lang: "ro" } }} />
            <RecallField name="noteEn" label={t("workout.noteEn")} multiline minRows={2} fullWidth defaultValue={start?.noteEn ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_NOTE_MAX, lang: "en" } }} />
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
            <RecallField name="plannedKm" label={t("workout.plannedKm")} helperText={reckoned ? t("workout.reckoned", { total: reckoned }) : t("workout.plannedHelp")} defaultValue={start?.plannedMetres ? String(start.plannedMetres / 1000).replace(".", locale === "ro" ? "," : ".") : ""} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7 } }} sx={{ flex: "1 1 200px", maxWidth: 300 }} />
            <RecallField name="plannedMinutes" label={t("workout.plannedMinutes")} defaultValue={start?.plannedSeconds ? String(Math.round(start.plannedSeconds / 60)) : ""} slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 4 } }} sx={{ flex: "1 1 160px", maxWidth: 220 }} />
          </Box>
          {(runs.length > 0 || keptRun) && (
            <RecallField select name="eventId" label={t("workout.run")} helperText={t("workout.runHelp")} defaultValue={existing?.eventId ?? ""} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ maxWidth: 480 }}>
              <option value="">{t("workout.runNone")}</option>
              {keptRun && <option value={keptRun}>{t("workout.runKept")}</option>}
              {runs.map((run) => (
                <option key={run.id} value={run.id}>
                  {`${dayName(run.on, locale)} · ${run.title}`}
                </option>
              ))}
            </RecallField>
          )}
          {plan && <CheckboxField name="alsoInLibrary">{t("library.keep")}</CheckboxField>}
          <Box>
            <SubmitButton label={t("workout.save")} pendingLabel={t("saving")} size="medium">
              <SaveIcon />
            </SubmitButton>
          </Box>
        </Box>
      </ActionForm>
      {existing && !plan && (
        <Box component="form" action={deleteWorkoutAction} sx={{ mb: 2 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="workoutId" value={existing.id} />
          <SubmitButton label={t("library.remove")} pendingLabel={t("saving")} variant="text" color="error" size="medium">
            <DeleteIcon />
          </SubmitButton>
        </Box>
      )}
    </ZoneFrame>
  );
}
