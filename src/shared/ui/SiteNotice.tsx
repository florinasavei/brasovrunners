import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Fragment } from "react";
import { type NoticeSpan, noticeParts } from "@/modules/appearance/domain/site-notice";
import { FOLD_GLYPH_INLINE_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";

/** The club's colour down the card's left edge: what tells the notice apart from the cards of the runs under it. */
const EDGE_SX = { bgcolor: "background.paper", borderLeft: 4, borderLeftColor: "primary.main" } as const;

/**
 * Room to read (§1058; the owner, 2026-12-01, of the first statement on production: «nu e spațiată, arată ca naiba»,
 * then «trebuie un pic de padding sus și jos la acest container»): wider sides from a tablet up, room above the title
 * and under the last line.
 */
const ROOM_SX = { px: { xs: 2, sm: 4 } } as const;

/**
 * The boxed fold of a public page (`PUBLIC_FOLD_SX`, «Condiții de participare»'s), with the edge and the room: the
 * title's bar taller, ruled off from the text while open.
 */
const FOLD_SX = {
  ...PUBLIC_FOLD_SX,
  ...EDGE_SX,
  ...ROOM_SX,
  "& > summary": { ...PUBLIC_FOLD_SX["& > summary"], py: 2.5 },
  "&[open]": { pb: 3.5 },
  "&[open] > summary": { borderBottom: 1, borderColor: "divider", mb: 1.5 },
} as const;

/** A one-line notice: the same card, with nothing to open. */
const LINE_SX = { border: 1, borderColor: "divider", borderRadius: 2, py: 2.5, ...EDGE_SX, ...ROOM_SX } as const;

const TITLE_SX = { fontWeight: 700, fontSize: "1.125rem", letterSpacing: "0.01em" } as const;
/** Inside `<summary>` the title is a block `<span>`: a summary holds phrasing content, never a `<p>`. */
const SUMMARY_TITLE_SX = { ...TITLE_SX, display: "block" } as const;
const PIN_SX = { ...FOLD_GLYPH_INLINE_SX, color: "primary.main" } as const;

/** The text at the reading size on a tall line, a gap between paragraphs; a list item reads like a paragraph. */
const PARAGRAPH_SX = { mt: 1.75, lineHeight: 1.7 } as const;
const LIST_SX = { mt: 1.5, mb: 0, pl: 3 } as const;
const ITEM_SX = { mb: 1, lineHeight: 1.6 } as const;

/** The title as words alone, for the fold's toggle: a link inside it would be a link inside a button. */
const plainText = (spans: readonly NoticeSpan[]) => spans.map((span) => span.text).join("");

/** Words and links of one line; a link opens beside the page, which stays where the reader was. */
function Spans({ spans }: { spans: readonly NoticeSpan[] }) {
  return spans.map((span, index) =>
    span.href ? (
      <Link key={index} href={span.href} target="_blank" rel="noopener noreferrer" sx={{ fontWeight: 500, overflowWrap: "anywhere" }}>
        {span.text}
      </Link>
    ) : (
      <Fragment key={index}>{span.text}</Fragment>
    ),
  );
}

/**
 * The notice itself (`modules/appearance/domain/site-notice.ts` reads the text): the first line as a
 * title with a pin, the rest in a native fold under it — no script — open on arrival when the club
 * ticked «deschis». A one-line notice is its title alone. Drawn by the «Alergări» page and by the
 * backoffice's preview under «Setări» → «Aspect».
 */
export function NoticeFold({ text, open, titleId }: { text: string; open: boolean; titleId: string }) {
  const { title, body } = noticeParts(text);
  if (body.length === 0) {
    return (
      <Box sx={LINE_SX}>
        <Typography component="p" id={titleId} variant="body1" sx={TITLE_SX}>
          <PushPinOutlinedIcon aria-hidden sx={PIN_SX} />
          <Spans spans={title} />
        </Typography>
      </Box>
    );
  }
  return (
    <Box component="details" open={open} sx={FOLD_SX} data-testid="site-notice-fold">
      <Box component="summary">
        <Typography component="span" id={titleId} variant="body1" sx={SUMMARY_TITLE_SX}>
          <PushPinOutlinedIcon aria-hidden sx={PIN_SX} />
          {plainText(title)}
        </Typography>
      </Box>
      {body.map((block, index) =>
        block.kind === "list" ? (
          <Box key={index} component="ul" sx={LIST_SX}>
            {block.items.map((item, itemIndex) => (
              <Typography key={itemIndex} component="li" variant="body1" sx={ITEM_SX}>
                <Spans spans={item} />
              </Typography>
            ))}
          </Box>
        ) : (
          <Typography key={index} variant="body1" sx={PARAGRAPH_SX}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                <Spans spans={line} />
              </Fragment>
            ))}
          </Typography>
        ),
      )}
    </Box>
  );
}

/**
 * «Anunț fixat» (§1057): the club's notice at the top of the «Alergări» page — the site's first page
 * while «Pagina principală» is off — under the club's name and before the runs (the owner, 2026-12-01:
 * «Vreau să fie pe pagina de alergări»). Nobody can dismiss it: it stays until the club unticks it. The
 * page passes the text in force in its language, or draws nothing. Here, beside the other public
 * pieces, because `modules/appearance/ui` is the backoffice's alone (§848). No wider than a column one
 * reads without losing the line (§1058): 960 pixels on a laptop, about a hundred characters a line
 * instead of two hundred; a phone's whole width.
 */
export default function SiteNotice({ text, open }: { text: string; open: boolean }) {
  return (
    <Box
      component="aside"
      aria-labelledby="site-notice-title"
      data-testid="site-notice"
      sx={{ mt: 1, mb: 4, maxWidth: 960, overflowWrap: "break-word" }}
    >
      <NoticeFold text={text} open={open} titleId="site-notice-title" />
    </Box>
  );
}
