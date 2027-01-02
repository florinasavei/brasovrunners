import EventNoteIcon from "@mui/icons-material/EventNote";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { WorkoutOnProfile } from "@/modules/member-workouts/repository";
import KindMark from "@/modules/training/ui/KindMark";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { softCard } from "@/theme/surfaces";
import type { ProfileWords } from "../words";

/** How many the page shows: two or three rows of it on a laptop, and no wall before the races on a phone. */
export const WORKOUTS_SHOWN = 6;

/**
 * «Ultimele antrenamente» (§1196; the owner: «și vreau să aleg cine vede alergările, profilul, și chestiile mele»): what they did and put in alone,
 * once they ticked it on «Setări» — the day, the kind, the kilometres and the time, as the privacy notice names them, and nothing reckoned from
 * them. While there is none, only the page's owner reads why.
 */
export default function ProfileWorkouts({ workouts, own, locale, t, tTraining }: { workouts: readonly WorkoutOnProfile[]; own: boolean; locale: Locale; t: ProfileWords; tTraining: TrainingWords }) {
  if (workouts.length === 0 && !own) return null;
  return (
    <section aria-labelledby="profile-workouts" data-testid="profile-workouts">
      <Typography id="profile-workouts" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5, display: "flex", alignItems: "center", gap: 1 }}>
        <EventNoteIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, color: "secondary.main" }} />
        {t("workouts.title")}
      </Typography>
      {workouts.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("workouts.none")}
        </Typography>
      ) : (
        <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" } }}>
          {workouts.map(({ id, day, kind, metres, seconds }) => (
            <Card key={id} component="li" variant="outlined" sx={{ ...softCard, p: 1.5, display: "flex", alignItems: "center", gap: 1.5 }} data-testid="profile-workout">
              <KindMark kind={kind} size={36} />
              <Box sx={{ minWidth: 0, fontVariantNumeric: "tabular-nums" }}>
                <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                  {[tTraining(`kind.${kind}`), ranWords({ metres, seconds, paced: false }, locale)].filter(Boolean).join(" · ")}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatCalendarDay(day, { locale })}
                </Typography>
              </Box>
            </Card>
          ))}
        </Box>
      )}
    </section>
  );
}
