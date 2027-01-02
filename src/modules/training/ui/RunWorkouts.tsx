import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { RunWorkout } from "../repository";
import type { TrainingWords } from "../workout-words";
import { WhenLine } from "./When";
import WorkoutCard from "./WorkoutCard";

/** What the coach put on a club run (§1162), at the foot of its card in «Alergări de grup»: the same card as in a plan, with the way to the plan it comes from. */
export default function RunWorkouts({ workouts, locale, t }: { workouts: readonly RunWorkout[]; locale: Locale; t: TrainingWords }) {
  return (
    <Box sx={{ display: "grid", gap: 1, my: 1 }} data-testid="run-workouts">
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {t("onRun.title")}
      </Typography>
      {workouts.map(({ workout, plan }) => (
        <WorkoutCard key={workout.id} workout={workout} locale={locale} t={t}>
          <WhenLine of={workout} locale={locale} t={t} />
          {plan && (
            <MuiLink variant="body2" href={getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id } } })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, overflowWrap: "anywhere" }}>
              {t("onRun.fromPlan", { plan: locale === "en" ? plan.titleEn : plan.titleRo })}
            </MuiLink>
          )}
        </WorkoutCard>
      ))}
    </Box>
  );
}
