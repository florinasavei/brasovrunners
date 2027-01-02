import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import Box from "@mui/material/Box";
import Link from "next/link";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import Initials, { type InitialsSize } from "@/shared/ui/Initials";

/** Where «Poza mea» stands on «Setări». */
export const OWN_PICTURE_ANCHOR = "picture";

/**
 * One's own mark, as its owner sees it (§1196; the owner, of this very circle: «și vreau să-mi pot pune o poză de profil aici»): a press leads to
 * where the picture is put, and a small camera at its edge says so. A plain link, so no tab of the zone carries a script for it.
 */
export default function OwnCircle({ name, picture, size, label, locale }: { name: string; picture: string | null; size?: InitialsSize; label: string; locale: Locale }) {
  return (
    <Box sx={CIRCLE_SX}>
      <Link href={`${getPathname({ locale, href: "/members-area/settings" })}#${OWN_PICTURE_ANCHOR}`} prefetch={false} aria-label={label} title={label} data-testid="own-circle">
        <Initials of={name} picture={picture} size={size} />
        <PhotoCameraIcon aria-hidden="true" />
      </Link>
    </Box>
  );
}

const CIRCLE_SX = {
  flexShrink: 0,
  "& > a": { position: "relative", display: "block", borderRadius: "50%", textDecoration: "none", WebkitTapHighlightColor: "transparent" },
  "& > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
  "& svg": { position: "absolute", right: -4, bottom: -4, boxSizing: "border-box", width: 24, height: 24, p: "3px", borderRadius: "50%", bgcolor: "background.paper", color: "primary.main", border: 1, borderColor: "divider" },
} as const;
