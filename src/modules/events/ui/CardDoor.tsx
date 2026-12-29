import DrawIcon from "@mui/icons-material/Draw";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import LeaderboardIcon from "@mui/icons-material/Leaderboard";
import PhotoLibraryIcon from "@mui/icons-material/PhotoLibrary";
import ReadMoreIcon from "@mui/icons-material/ReadMore";
import Box from "@mui/material/Box";
import { TAP_TARGET } from "@/shared/ui/tap-target";

/**
 * The door's glyph (§1039): the page, its «Clasament» (the results chip's leaderboard), the event's album (the gallery's) — and «Vin!»
 * (the «Vii?» box's own calendar tick) and «Semnează declarația» (the declaration offer's pen), §1094.
 */
const GLYPHS = { page: ReadMoreIcon, results: LeaderboardIcon, album: PhotoLibraryIcon, going: EventAvailableIcon, declaration: DrawIcon } as const;

/**
 * The button drawn inside its link (§1156 — the owner, of three of them one under another on a phone: «these buttons are way too big, I
 * need them to fit on 1 row»): 34 pixels tall, while the link around it keeps the 44 a thumb is owed (BR-REQ-041-01 criterion 36), as
 * the chips on the same card do (`ComingChip`). Three stand on one row of a phone's card, with room to spare at 360 pixels; on the
 * narrowest, under 340, without their glyphs.
 */
const DRAWN_BUTTON_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.5,
  minHeight: 34,
  px: 1,
  borderRadius: 1,
  bgcolor: "primary.main",
  color: "primary.contrastText",
  fontSize: "0.8125rem",
  whiteSpace: "nowrap",
  "@media (max-width: 339.95px)": { "& svg": { display: "none" } },
} as const;

/**
 * "Descrierea completă a evenimentului" on a listing card (`DECISIONS.md` §305), shared by the
 * series card and the single-date card so the two read alike.
 *
 * A link that looks like a link, with a glyph, not a button (§319; the owner, twice: "should be
 * smaller and not in caps", then "sunt încă prea mari și nu au iconițe!"). The outlined MUI
 * button of §305 and §308 was a 44-pixel box with a border — however small its type, it read as
 * the card's main control, which is the registration button's job on the event page, not this
 * one's. Now: the "read more" glyph, sentence case, a small bold type in the primary colour, no
 * border, an underline on hover and a visible focus ring. The height stays at the 44 pixels
 * BR-REQ-041-01 criterion 6 asks of anything a thumb must hit — an invisible box around the text,
 * not a drawn one.
 *
 * A Server Component: the glyph is rendered here, never passed as a prop to a client component
 * (the hydration defect `shared/ui/action-icons.ts` documents), and the anchor needs no island.
 */
export default function CardDoor({ href, label, short, glyph = "page", button = false, newTabLabel }: {
  href: string;
  label: string;
  /** What a phone shows of a button's words when several share its row (§1156); the link's name stays the whole `label`. */
  short?: string;
  glyph?: keyof typeof GLYPHS;
  button?: boolean;
  /** «se deschide într-o filă nouă», for a button that opens beside the page it is on (§1158): a screen reader hears it after the label. */
  newTabLabel?: string;
}) {
  const Glyph = GLYPHS[glyph];
  // «Vezi clasamentul», «Album foto», «Vin!» and «Semnează declarația» as real buttons (§1043 — the owner: «nu trebuie să fie pill-uri, ci butoane», on a row of their own).
  if (button)
    return (
      <Box
        component="a"
        href={href}
        {...(newTabLabel ? { target: "_blank", rel: "noopener" } : {})}
        aria-label={newTabLabel ? `${label} — ${newTabLabel}` : short ? label : undefined}
        sx={{
          ...TAP_TARGET,
          minWidth: 44,
          display: "inline-flex",
          alignItems: "center",
          fontWeight: 500,
          lineHeight: 1.3,
          textDecoration: "none",
          "&:hover > span": { bgcolor: "primary.dark" },
          "&:focus-visible": { outline: "none" },
          "&:focus-visible > span": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
        }}
      >
        <Box component="span" sx={DRAWN_BUTTON_SX}>
          <Glyph aria-hidden="true" sx={{ fontSize: 16 }} />
          {short ? (
            <>
              <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                {label}
              </Box>
              <Box component="span" sx={{ display: { sm: "none" } }}>
                {short}
              </Box>
            </>
          ) : (
            label
          )}
        </Box>
      </Box>
    );
  return (
    <Box
      component="a"
      href={href}
      sx={{
        ...TAP_TARGET,
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 0.5,
        mx: -0.5,
        borderRadius: 1,
        fontSize: "0.875rem",
        fontWeight: 600,
        lineHeight: 1.3,
        color: "primary.main",
        textDecoration: "none",
        "&:hover": { textDecoration: "underline" },
        "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
      }}
    >
      <Glyph aria-hidden="true" sx={{ fontSize: 20 }} />
      {label}
    </Box>
  );
}
