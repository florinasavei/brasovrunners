import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import type { TrainingWords } from "@/modules/training/workout-words";
import { featuredCard, softCard } from "@/theme/surfaces";
import type { TrainingView } from "../views";
import OwnWorkoutForm from "./OwnWorkoutForm";

/** One of their own being changed, its boxes in its card's place on its day, under the ring (§1181; the owner: «nu pop-up, dar highlight»). */
export default function OwnWorkoutEditing({ workout, title, today, view, described, linkDescribed, locale, t }: { workout: MemberWorkout; title: string; today: string; view: TrainingView; described: boolean; linkDescribed: boolean; locale: Locale; t: TrainingWords }) {
  return (
    <Card component="section" aria-labelledby="own-workout-editing" variant="outlined" id={`workout-${workout.id}`} sx={{ ...softCard, ...featuredCard, p: { xs: 1.5, sm: 2 }, scrollMarginTop: 72 }} data-testid="own-workout-editing">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
        <EditIcon aria-hidden="true" color="primary" fontSize="small" sx={{ flexShrink: 0 }} />
        <Typography id="own-workout-editing" variant="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
          {`${t("change")}: ${title}`}
        </Typography>
      </Box>
      <OwnWorkoutForm existing={workout} day={workout.day} today={today} view={view} described={described} linkDescribed={linkDescribed} locale={locale} t={t} />
    </Card>
  );
}
