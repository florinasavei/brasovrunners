import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { hasRichTextContent, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { FOLD_GLYPH_INLINE_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import SiteNoticeMemory from "@/shared/ui/SiteNoticeMemory";
import { noticeMark } from "@/shared/ui/site-notice-memory";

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
  "& > summary": { ...PUBLIC_FOLD_SX["& > summary"], py: 1.5 },
  "&[open]": { pb: 3.5 },
  "&[open] > summary": { borderBottom: 1, borderColor: "divider", mb: 1.5 },
} as const;

/** A one-line notice: the same card, with nothing to open. */
const LINE_SX = { border: 1, borderColor: "divider", borderRadius: 2, py: 1.5, ...EDGE_SX, ...ROOM_SX } as const;

/** The body's size, bold (the owner, 2026-12-19, of a title typed in capitals: «scrisul ăsta de la comunicarea oficială e prea mare»). */
const TITLE_SX = { fontWeight: 700, fontSize: "1rem", letterSpacing: "0.01em" } as const;
/** Inside `<summary>` the title is a block `<span>`: a summary holds phrasing content, never a `<p>`. */
const SUMMARY_TITLE_SX = { ...TITLE_SX, display: "block" } as const;
const PIN_SX = { ...FOLD_GLYPH_INLINE_SX, color: "primary.main" } as const;

/**
 * The text as the site's renderer draws it (`RichText`, §1059), held to the reading size of §1058 from here — the
 * renderer is the one every page shares: a paragraph on a 1.7 line, 14 pixels under the block before it; a list item
 * 8 pixels from the next; a heading with room above it; no margin under the last block, where the card's own room is;
 * a link a little bolder, broken anywhere rather than past the edge. The selectors outrank the renderer's own classes.
 */
const BODY_SX = {
  "& > p, & > blockquote": { mt: 1.75, mb: 0 },
  "& p": { lineHeight: 1.7 },
  "& > ul, & > ol": { mt: 1.5, mb: 0, pl: 3 },
  "& ul > li, & ol > li": { mb: 1, lineHeight: 1.6 },
  "& li > span": { lineHeight: "inherit" },
  "& > h2, & > h3": { mt: 3, mb: 0 },
  "& a": { fontWeight: 500, overflowWrap: "anywhere" },
} as const;

/**
 * The notice itself (`modules/appearance/domain/site-notice.ts` reads the setting): the title with a pin, the text in
 * a native fold under it — no script — open on arrival when the club ticked «deschis». The title is words alone, never
 * a link: it is the fold's toggle. A notice with no text is its title alone. Drawn by the «Alergări» page and by the
 * backoffice's preview under «Setări» → «Aspect».
 */
export function NoticeFold({ title, body, open, titleId }: { title: string; body: RichTextDoc; open: boolean; titleId: string }) {
  if (!hasRichTextContent(body)) {
    return (
      <Box sx={LINE_SX}>
        <Typography component="p" id={titleId} variant="body1" sx={TITLE_SX}>
          <PushPinOutlinedIcon aria-hidden sx={PIN_SX} />
          {title}
        </Typography>
      </Box>
    );
  }
  return (
    // `open` is the club's on arrival; on «Alergări» a visitor's own fold may close it before React hydrates (§1080), which
    // React leaves as it finds it.
    <Box component="details" open={open} sx={FOLD_SX} data-testid="site-notice-fold" suppressHydrationWarning>
      <Box component="summary">
        <Typography component="span" id={titleId} variant="body1" sx={SUMMARY_TITLE_SX}>
          <PushPinOutlinedIcon aria-hidden sx={PIN_SX} />
          {title}
        </Typography>
      </Box>
      <Box sx={BODY_SX}>
        <RichText body={body} />
      </Box>
    </Box>
  );
}

/**
 * «Anunț fixat» (§1057): the club's notice at the top of the «Alergări» page — the site's first page
 * while «Pagina principală» is off — under the club's name and before the runs (the owner, 2026-12-01:
 * «Vreau să fie pe pagina de alergări»). Nobody can dismiss it: it stays until the club unticks it. The
 * page passes the notice in force in its language, or draws nothing. Here, beside the other public
 * pieces, because `modules/appearance/ui` is the backoffice's alone (§848). The width of the page's
 * column, as the runs under it (§1059; the owner, 2026-12-01: «vreau ca acest card să fie cât e
 * domeniul»), replacing §1058's 960 pixels; the room inside the card stays. A text a visitor folded
 * stays folded in that browser until the club changes the notice (§1080, `site-notice-memory.ts`): the
 * island right after the fold closes it before the first paint, and on a page reached by a link.
 */
export default function SiteNotice({ title, body, open }: { title: string; body: RichTextDoc; open: boolean }) {
  return (
    <Box
      component="aside"
      aria-labelledby="site-notice-title"
      data-testid="site-notice"
      sx={{ mt: 1, mb: 4, overflowWrap: "break-word" }}
    >
      <NoticeFold title={title} body={body} open={open} titleId="site-notice-title" />
      {hasRichTextContent(body) && <SiteNoticeMemory titleId="site-notice-title" mark={noticeMark(title, body)} />}
    </Box>
  );
}
