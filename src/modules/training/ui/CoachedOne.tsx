import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import ChipLink from "@/shared/ui/ChipLink";
import Initials from "@/shared/ui/Initials";
import type { WordReason } from "../domain/attention";
import type { GroupMember } from "../repository";
import type { TrainingWords } from "../workout-words";
import WhyAWord from "./WhyAWord";

/**
 * Whose plan its coach is looking at (§1194): everybody in it as chips, the whole group first, and under them the one followed, with the next race
 * they chose to show. One person's plan asks nothing. In a group's, a change is everybody's, and it says so.
 */
export default function CoachedOne({ group, followed, picture, why, race, hrefOf, t }: { group: readonly GroupMember[]; followed: GroupMember | null; /** Of the one followed (§1196). */ picture?: string; why: WordReason | null; race?: string; hrefOf: (who: string | undefined) => string; t: TrainingWords }) {
  return (
    <Box sx={{ mb: 1.5 }} data-testid="coach-followed">
      {group.length > 1 && (
        <Box role="group" aria-label={t("coached.choose")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 0.75 }}>
          <ChipLink href={hrefOf(undefined)} label={t("coached.all")} glyph="club" active={!followed} current={followed ? undefined : "page"} keepScroll />
          {group.map(({ id, name }) => (
            <ChipLink key={id} href={hrefOf(id)} label={name} glyph="person" active={id === followed?.id} current={id === followed?.id ? "page" : undefined} keepScroll />
          ))}
        </Box>
      )}
      {followed && (
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, mt: 0.5 }}>
          <Initials of={followed.name} picture={picture} size="small" />
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 28 }}>
              <Typography component="h3" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
                {followed.name}
              </Typography>
              <WhyAWord why={why} t={t} />
            </Box>
            {race && (
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }} data-testid="training-next-race">
                {t("group.race", { race })}
              </Typography>
            )}
            {group.length > 1 && (
              <Typography variant="body2" color="text.secondary">
                {t("coached.shared")}
              </Typography>
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
}
