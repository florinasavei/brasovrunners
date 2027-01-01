import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import type { RaceWords } from "../words";

/**
 * «Ai mai alergat-o?» (§1193; the owner, 2027-01-01: «când definesc o cursă să pot alege din anii precedenți, ca să pot seta "ediții"»), above a
 * race's boxes: one of their own from an earlier year, which fills in what the race is. It asks for a page and saves nothing, so it needs no
 * script; `keep` is what the address already says of the form.
 */
export default function EarlierRace({ races, chosen, keep, locale, t }: { /** Each race once, whichever years it was run in. */ races: readonly { id: string; name: string; year: string }[]; chosen: string | null; keep: Readonly<Record<string, string>>; locale: Locale; t: RaceWords }) {
  if (races.length === 0) return null;
  return (
    <Box component="form" method="get" action={getPathname({ locale, href: "/members-area/races" })} sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 1, pt: 1.5, pb: 1 }} data-testid="race-earlier">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <TextField select size="small" name="again" id="race-again" label={t("earlier.label")} helperText={t("earlier.help")} defaultValue={chosen ?? ""} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 260px", minWidth: 0, "& select": { ...TAP_TARGET, boxSizing: "border-box" } }}>
        <option value="">{t("earlier.none")}</option>
        {races.map(({ id, name, year }) => (
          <option key={id} value={id}>
            {`${name} · ${year}`}
          </option>
        ))}
      </TextField>
      <SubmitButton label={t("earlier.fill")} pendingLabel={t("earlier.fill")} variant="outlined" size="medium">
        <EventRepeatIcon />
      </SubmitButton>
    </Box>
  );
}
