"use client";

import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Tooltip from "@mui/material/Tooltip";
import { readingTimeMs, TOOLTIP_TEXT_SX } from "@/shared/ui/tooltip-text";
import { usePathname } from "next/navigation";
import { ACTION_ICONS } from "@/shared/ui/action-icons";
import { type AdminGroup, groupTabs } from "../domain/admin-groups";
import { activeAdminTabHref } from "../domain/admin-tab-match";
import type { AdminSection } from "../domain/roles";
import { type ComponentType, useEffect, useRef } from "react";
import ArticleIcon from "@mui/icons-material/Article";
import ChecklistIcon from "@mui/icons-material/Checklist";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import EventIcon from "@mui/icons-material/Event";
import GavelIcon from "@mui/icons-material/Gavel";
import GroupIcon from "@mui/icons-material/Group";
import ListAltIcon from "@mui/icons-material/ListAlt";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import NewspaperIcon from "@mui/icons-material/Newspaper";
import PhotoLibraryIcon from "@mui/icons-material/PhotoLibrary";
import StorefrontIcon from "@mui/icons-material/Storefront";
import TuneIcon from "@mui/icons-material/Tune";

export type AdminTab = {
  href: string;
  label: string;
  section: AdminSection;
  /** A figure beside the label — how many are signed up, on "Înscrieri" (§255); the volunteers still in, on «Voluntari». */
  count?: number | null;
  /** What that figure counts, as the tab's tooltip (§277). */
  countHint?: string;
  /**
   * The groups still in progress, each a smaller outlined pill beside the figure, only above zero (§626,
   * §632): drawn in `COUNT_PILL_ORDER` whatever order they arrive in.
   */
  countPills?: readonly CountPill[];
  /**
   * Other addresses this tab stands for — «Setări» on `/devs`, the row's «Configurație» tab that
   * lives outside `/admin/settings` (§520) — so the bar still says where the reader is.
   */
  alsoActiveOn?: readonly string[];
};

/**
 * Which group a small pill beside the «Înscrieri» figure stands for (§626, §632; the owner, 2026-10-02,
 * verbatim: «Tot pe acest pull [sic] trebuie să afișăm și pe cei care aștept [sic] confirmarea mailului sau
 * semnarea declarației», read as this tab's pill — an interpretation his screenshot of the tab backs):
 * those completing their registration with a place — a declaration to sign, an open offer,
 * a family's hold, a part OF the figure — those awaiting the email confirmation, and the waiting list,
 * both outside it.
 *
 * And the one pill of «Voluntari» (the owner, 2026-11-04: read it like «Înscrieri»): `toAct`, the volunteers
 * the organizers still have to confirm or give a role — a part of that tab's figure, everyone still in.
 */
export type CountPillKind = "inProgress" | "awaitingEmail" | "waiting" | "toAct";

/** One pill: its group, how many, and what a screen reader says for it — «16 în curs de confirmare». */
export type CountPill = { kind: CountPillKind; count: number; label: string };

/** The pills' order: the part of the figure first, then the two outside it, nearest a place first. */
const COUNT_PILL_ORDER: readonly CountPillKind[] = ["inProgress", "awaitingEmail", "waiting", "toAct"];

/**
 * Each group's glyph, the one the participant's own steps wear for that step (`RegistrationSteps`: the
 * pen for the declaration, the envelope with the tick for the address) and the waiting list's hourglass;
 * the volunteers to confirm or place wear the person with the gear that «Dă-i rolul …» wears on a volunteer.
 * Named in the registry, never imported here (§318). Each with the test id its pill carries.
 */
const COUNT_PILL_LOOK = {
  inProgress: { glyph: ACTION_ICONS.declaration, testId: "registered-inProgress-pill" },
  awaitingEmail: { glyph: ACTION_ICONS.emailConfirmation, testId: "registered-awaitingEmail-pill" },
  waiting: { glyph: ACTION_ICONS.waiting, testId: "registered-waiting-pill" },
  toAct: { glyph: ACTION_ICONS.role, testId: "volunteers-toAct-pill" },
} satisfies Record<CountPillKind, { glyph: unknown; testId: string }>;

/**
 * One icon per section (the owner, 2026-09-18: "icons for each tab"), from the icon package
 * MUI ships — imported one file each, so the bundle carries twelve glyphs and not the set.
 *
 * Every section in `AdminSection` needs a row here, and `emails` had none: a missing key is
 * not a type error, because the record is keyed by `string`, so the tab simply rendered as the
 * one bare word in a row of glyphs (the owner, 2026-09-22: "I am missing the icons for the
 * email"). Widening the key to `AdminSection` is what makes the next omission a build failure.
 */
const ICONS: Record<AdminSection, ComponentType<SvgIconProps>> = {
  events: EventIcon,
  checkin: EmojiEventsIcon,
  guide: MenuBookIcon,
  pages: ArticleIcon,
  gallery: PhotoLibraryIcon,
  // The list, not the person with the tick: that is checking a runner in, a verb the desk and
  // the registration's "⋮" wear, and a tab must not look like one of its own verbs (§318).
  registrations: ListAltIcon,
  // «Declarații» (§1157): the pen of «Ziua cursei» → «Declarații», asked of the registry by name (§318).
  declarations: ACTION_ICONS.declaration,
  // «Voluntari» (§839): the heart in the hand the event card's «Voluntari» box wears, asked of the registry by name (§318) — the panel table is the server's alone.
  volunteers: ACTION_ICONS.volunteers,
  tasks: ChecklistIcon,
  legal: GavelIcon,
  // «Setări» (§516): the sliders — «Configurație» (/devs) is one of its tabs, with no gear of its own in the bar since §520.
  settings: TuneIcon,
  // The club's news to the people who asked for it (§445): a paper, not an envelope.
  newsletter: NewspaperIcon,
  // «Magazin» (§687): the shop front the members' shop card already wore (§683).
  shop: StorefrontIcon,
  staff: GroupIcon,
  // «PR Kit» (§1015): the swatches and the brush of a brand's kit, asked of the registry by name (§318).
  prKit: ACTION_ICONS.prKit,
  // «SEO»: a chart under a magnifier, asked of the registry by name (§318).
  seo: ACTION_ICONS.seo,
};

/** The categories' glyphs: each is one of its own sections'. */
const GROUP_ICONS: Record<AdminGroup, ComponentType<SvgIconProps>> = { events: EventIcon, cms: ArticleIcon, legal: GavelIcon, club: TuneIcon };

/**
 * One category, drawn as a tab and never as a button (§360; the owner: «I do not like the subtabs/buttons»): the glyph and the word,
 * larger and bolder than the sections under it, the open one in the primary colour with an underline — styled from `aria-current`,
 * so the eye and a screen reader cannot be told different things. On a phone the glyph stands over the word and the four share the
 * width, so nothing scrolls and nothing wraps at 320 pixels.
 */
const GROUP_SX = {
  display: "flex",
  flexDirection: { xs: "column", sm: "row" },
  alignItems: "center",
  justifyContent: "center",
  gap: { xs: 0.25, sm: 1 },
  flex: { xs: "1 1 0", sm: "0 0 auto" },
  minHeight: 48,
  px: { xs: 0.5, sm: 2 },
  py: 0.5,
  borderBottom: 3,
  borderColor: "transparent",
  color: "text.secondary",
  fontSize: { xs: "0.8125rem", sm: "1rem" },
  fontWeight: 600,
  lineHeight: 1.25,
  whiteSpace: "nowrap",
  textDecoration: "none",
  "&:hover": { color: "text.primary", borderColor: "divider" },
  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: "-2px" },
  '&[aria-current="true"]': { color: "primary.main", borderColor: "primary.main" },
} as const;

/**
 * The backoffice navigation.
 *
 * Three bare text links used to be the whole of it, which on a phone is three words in a row
 * that nobody reads as navigation. This is a tab bar, and it is a Client Component for exactly
 * one reason: MUI's `Tabs` is one, and the active tab depends on the current path — which a
 * layout cannot know, because a layout in the App Router receives no pathname.
 *
 * The links are ordinary anchors with real `href`s, so this is full navigation rather than
 * client-side routing: the pages behind them are Server Components that read the session and the
 * database on every request, and a client-side transition would only add a router to keep in
 * step with them. It also means the backoffice still works with JavaScript disabled — the tabs
 * are anchors in the server HTML before any of this runs.
 *
 * The hrefs arrive already resolved for the active locale, because `getPathname` is a server
 * function and the caller is a Server Component.
 */
export default function AdminTabs({ items, groups }: { items: readonly AdminTab[]; /** The categories' words; without them the bar is one row. */ groups?: { label: string; names: Record<AdminGroup, string> } }) {
  const pathname = usePathname();

  // The longest matching href wins (`activeAdminTabHref`), so every part of a section — «Pagini» →
  // «Contact» included, `/admin/pages/contact` — keeps its section lit.
  const activeHref = activeAdminTabHref(items, pathname);
  const active = items.find((item) => item.href === activeHref);

  /*
    Many sections are two rows (`domain/admin-groups.ts`): the categories, then the open one's tabs. A category is a plain link to its first section
    the reader may open, so nothing here needs a script. A page of no section (none lit) opens the first category.
  */
  const grouped = groups ? groupTabs(items) : null;
  const openGroup = grouped?.find((entry) => active !== undefined && entry.items.includes(active)) ?? grouped?.[0];
  const shown = openGroup?.items ?? items;

  /**
   * The current tab, in view, on a phone (`DECISIONS.md` §79). MUI scrolls the selected tab
   * into view once, when it mounts; with nine tabs and a slow phone the fonts and the
   * hydration land later than that, and "Ziua cursei" sat off the right edge. This does it
   * again after hydration, and centres it, so a volunteer sees where they are.
   *
   * Only when the tab is not already wholly in view. Centring one that is moved the whole bar
   * after hydration — on a desktop too, once the Administrator's eleven tabs (§445's «Newsletter»)
   * overflowed it by a hundred pixels — and a click that landed mid-hydration pressed on one tab
   * and released on its neighbour, which navigates nowhere.
   */
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = root.current?.querySelector<HTMLElement>(".MuiTabs-scroller");
    if (!scroller) return;
    const centre = () => {
      const selected = root.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!selected) return;
      const bar = scroller.getBoundingClientRect();
      const tab = selected.getBoundingClientRect();
      if (tab.left >= bar.left - 1 && tab.right <= bar.right + 1) return;
      // The scroller's own `scrollLeft`, never `scrollIntoView`: that also scrolls the *page*
      // to bring the bar into view, which on a phone yanks the viewport away from whatever the
      // volunteer was about to tap (the e2e walk-in test caught it on 2026-09-18).
      scroller.scrollLeft = selected.offsetLeft - (scroller.clientWidth - selected.offsetWidth) / 2;
    };
    centre();
    // MUI draws its arrows after mount, once an IntersectionObserver has measured the overflow,
    // and that narrows the scroller by 88 px: centre again for the width the bar ends up with.
    const observer = new ResizeObserver(centre);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [active?.href]);

  return (
    <>
    {groups && grouped && (
      <Box component="nav" aria-label={groups.label} data-testid="admin-groups" sx={{ display: "flex", mb: 1, borderBottom: 1, borderColor: "divider" }}>
        {grouped.map((entry) => {
          const Icon = GROUP_ICONS[entry.group];
          const open = entry === openGroup;
          // The sign-ups' figure stays in sight from the other categories; inside its own it is on its tab.
          const figure = open ? undefined : entry.items.find((item) => item.section === "registrations")?.count;
          return (
            <Box key={entry.group} component="a" href={entry.items[0].href} aria-current={open ? "true" : undefined} sx={GROUP_SX}>
              <Icon fontSize="small" aria-hidden="true" />
              {/* As tall as the word alone, so the figure's pill moves no glyph. */}
              <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, height: "1.25em" }}>
                {groups.names[entry.group]} {figure ? <CountBadge count={figure} /> : null}
              </Box>
            </Box>
          );
        })}
      </Box>
    )}
    <Tabs
      ref={root}
      // `false` rather than a guess when nothing matches — a page under /admin that is not one
      // of these sections should light up no tab, and MUI warns about a value it cannot find.
      value={active?.href ?? false}
      variant="scrollable"
      // Arrows only while the tabs overflow (`auto`), and not on a phone (no `allowScrollButtonsMobile`):
      // eleven tabs overflow a laptop and nothing said that more sections hide past the edge (the owner,
      // 2026-10-11, amending §79). A thumb scrolls the bar; MUI's arrows re-laid the 320 px desk out after
      // mount, which §79 dropped them for. The arrows are pointer-only (MUI gives them no role and no tab
      // stop): a keyboard moves through the tablist with the arrow keys. A disabled one is invisible, not grey.
      scrollButtons="auto"
      // At 320px three tabs do not fit; scrolling them is right, and the divider makes it look
      // like the row it is rather than like clipped text.
      sx={{
        mb: 3,
        borderBottom: 1,
        borderColor: "divider",
        minHeight: 44,
        // 44 px wide: a thumb must hit the arrow (BR-REQ-041-01 criterion 6); MUI draws 40.
        "& .MuiTabs-scrollButtons": { width: 44, flexShrink: 0 },
      }}
    >
      {shown.map((item) => {
        const Icon = ICONS[item.section];
        return (
          <Tab
            key={item.href}
            value={item.href}
            /*
              The number is part of the label rather than a `<Badge>` (§255): a badge is
              absolutely positioned and would sit over the tab's own underline at 320 pixels,
              and this figure is read rather than noticed — "Înscrieri 42" is what somebody
              wants to see.
            */
            label={
              typeof item.count === "number" ? (
                <>
                  {item.label}{" "}
                  {/*
                    The figure in the club's secondary colour, as a filled pill: at a glance the
                    tab says how many are signed up without the number reading as part of the
                    word (the owner, 2026-09-22). Orange under dark ink is the one accent pair
                    `theme.ts` keeps identical in both schemes, so this needs no dark variant.
                  */}
                  <CountBadge count={item.count} hint={item.countHint} pills={item.countPills} />
                </>
              ) : (
                item.label
              )
            }
            icon={Icon ? <Icon fontSize="small" /> : undefined}
            iconPosition="start"
            component="a"
            href={item.href}
            // 12 px a side, not MUI's 16 (§1157): sixteen sections fit a laptop's window as fifteen did, and a 360 px phone draws the first three.
            sx={{ minHeight: 44, px: 1.5, textTransform: "none" }}
          />
        );
      })}
    </Tabs>
    </>
  );
}

/**
 * The figure's pill, and what it counts in the backoffice tooltip (§341, §277): the rule, then
 * one line per upcoming event. The pill is focusable and MUI's `describeChild`
 * makes the text its one description, so a keyboard or a screen reader reaches it; a tap opens
 * it on a phone.
 *
 * On «Înscrieri» the figure is everyone with a place (§632, amending §626's confirmed alone), and the
 * groups still in progress follow it as smaller pills — «Înscrieri [150] [✍ 16] [✉ 7] [⏳ 10]». They
 * are not links: the tab is already an anchor, and a link inside one is invalid HTML; the summary
 * strip's pills on the list page are the filters (§626). «Voluntari» reads the same way: everyone still
 * in, then those to confirm or place — «Voluntari [9] [⚙ 2]».
 */
function CountBadge({ count, hint, pills = [] }: { count: number; hint?: string; pills?: readonly CountPill[] }) {
  const drawn = COUNT_PILL_ORDER.flatMap((kind) => pills.filter((pill) => pill.kind === kind && pill.count > 0));
  const pill = (
    <>
      <Box
        component="span"
        sx={{
          bgcolor: "secondary.main",
          color: "secondary.contrastText",
          borderRadius: 5,
          px: 0.75,
          ml: 0.25,
          fontWeight: 700,
          fontSize: "0.75rem",
          lineHeight: 1.6,
        }}
      >
        {count}
      </Box>
      {/*
        The groups in progress (§626, §632; the owner: «pune pilluri cu iconițe și cu numerele»): the same
        pill's shape, outlined so each reads as a lesser figure, its glyph before the number. Each is one more
        word-wide chunk inside the tab, and the tab bar scrolls (`variant="scrollable"`), so at 320 pixels
        they lengthen the row and never the page — glyph and number only, the words are the name. Drawn
        only above zero.
      */}
      {drawn.map(({ kind, count: groupCount, label }) => {
        const { glyph: Glyph, testId } = COUNT_PILL_LOOK[kind];
        return (
          <Box
            key={kind}
            component="span"
            role="img"
            aria-label={label}
            data-testid={testId}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.25,
              border: 1,
              borderColor: "secondary.main",
              color: "text.primary",
              borderRadius: 5,
              px: 0.5,
              ml: 0.5,
              fontWeight: 700,
              fontSize: "0.75rem",
              lineHeight: 1.5,
              verticalAlign: "middle",
            }}
          >
            <Glyph aria-hidden="true" sx={{ fontSize: "0.875rem" }} />
            {groupCount}
          </Box>
        );
      })}
    </>
  );
  if (!hint) return pill;
  return (
    <Tooltip
      title={hint}
      // The pill keeps the number as its name; the text is its description.
      describeChild
      enterTouchDelay={0}
      leaveTouchDelay={readingTimeMs(hint)}
      arrow
      slotProps={{ tooltip: { sx: TOOLTIP_TEXT_SX } }}
    >
      <Box component="span" tabIndex={0} sx={{ display: "inline-flex" }}>
        {pill}
      </Box>
    </Tooltip>
  );
}
