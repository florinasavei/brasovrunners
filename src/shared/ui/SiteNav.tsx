"use client";

import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { useTranslations } from "next-intl";
import { useSelectedLayoutSegments } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { prefetchFor } from "@/i18n/prefetch";
import { pageMenuKey, sortByMenuOrder } from "@/modules/content/menu/order";
import { menuGlyph } from "@/modules/content/menu/ui/menu-glyphs";
import { DURATION, EASE, HOVER_OK } from "@/theme/motion";
import { useSignedIn } from "./use-signed-in";

/**
 * The platform's own sections, in the default order — «Evenimente · Calendar · Contact · Echipa ·
 * Întrebări frecvente» (§537, after §251), then the club's own pages. Since §571 that is only the
 * order of an entry the club has not placed: the club's one order (`order`, «Pagini» → «Ordinea
 * meniului») sorts the sections and the pages together, the row and the ☰ menu alike, and the rule
 * that stood between the two groups is gone — the menu is one list.
 *
 * The gallery sits with them rather than with the club's pages, because it is a section this
 * application ships and not something an organizer wrote — and it is offered only when a
 * published album exists (`showGallery`): a section with nothing behind it is a signpost to an
 * empty room. It keeps its slot just before «Echipa». The members' zone is not a section of the
 * menu: since §591 it is a link in the footer's fold (`SiteFooter`), and since §1177 the row's right end
 * leads a signed-in reader straight into it. "Scrie-ne" (BR-REQ-070-04, §149) is offered only while the page has
 * something to offer (`showContact`): the form, or the club's address as a link.
 */
const SECTIONS = [
  { segment: "events", href: "/events" },
  // The club's month, on its own page since §251: the front page is "what is on next", and a
  // grid of squares belongs a press away rather than above the next run.
  { segment: "calendar", href: "/calendar" },
  // Third, as the owner asked (§262 already wanted it on a phone's row beside the first two).
  { segment: "contact", href: "/contact" },
  { segment: "gallery", href: "/gallery" },
  // «Echipa» (§459): a page this application ships, like the gallery, so it sits with the
  // sections and not with the club's pages — offered while a card is on the site (`showTeam`).
  { segment: "team", href: "/team" },
  // «Întrebări frecvente» (§525): another page this application ships, offered while a question is
  // on the site (`showFaq`).
  { segment: "faq", href: "/faq" },
  // «Unelte» (the pace calculator first): a page this application ships, offered while it is published with a tool on
  // it (`showTools`, §926) — the club switches it off like «Întrebări frecvente».
  { segment: "tools", href: "/tools" },
  // «Despre noi» (§1063): who the club is, a page this application ships — offered while it is published (`showAbout`).
  { segment: "about", href: "/about" },
] as const;

/** A custom page in the menu: its id is its key in the club's order (`page:<id>`), its slug its address. */
export type NavPage = { id: string; slug: string; title: string };

type Href = ComponentProps<typeof Link>["href"];
/**
 * A row entry, keyed as the club's order names it: a section by its name, a page as `page:<id>`.
 * The rule between the sections and the pages (§251) went with §571: one order, one list.
 */
type Item = { key: string; href: Href; label: string; current: boolean };

/**
 * The site's sections, in the header, on every page — and, when they do not all fit on the
 * row, the rest of them in a menu.
 *
 * Until this existed the only way out of an event page was the logo — a convention people know
 * rather than a signpost people read. Somebody who landed on `/ro/evenimente/tura-pe-tampa`
 * from a search had nothing telling them the site has a list of events at all.
 *
 * ## Why this is a Client Component
 *
 * Originally for `aria-current` alone: marking the section you are in is what separates
 * navigation from a row of links, and it needs to know where you are.
 * `useSelectedLayoutSegments` runs during the server render too, so the anchors carry real
 * `href`s in the HTML and every link works with JavaScript switched off — the same reasoning
 * `LocaleSwitcher` already documents.
 *
 * Since 2026-09-17 it also measures. The club's standing pages are one entry each, in the order
 * the club put them, and there is no limit on how many an organizer publishes — so on any width
 * the row can run out of room. Until now it scrolled sideways behind a hidden scrollbar, which
 * the owner read as "the buttons don't fit". Now the row shows what fits and folds the rest
 * into one "More" button (the "priority+" pattern): every entry is rendered, each is measured,
 * and the first N whose widths — plus the button, when there is a rest — fit the container stay
 * on the row. A `ResizeObserver` on the container and on every entry re-runs the sum when the
 * viewport or a label changes, so a rotation or a late font moves entries in or out of the menu.
 *
 * Measuring, not a breakpoint, because the break depends on how many pages the club has and
 * how long their titles are — two things no breakpoint can know.
 *
 * ## What is hidden, and how
 *
 * A folded entry stays in the DOM, absolutely positioned and `visibility: hidden`, so it keeps
 * a measurable width and can come back without a re-render of its content. It is
 * `aria-hidden` and out of the tab order; the same destination is reachable through the menu,
 * which is a real `<a>` per entry (`MenuItem component={Link}`), so nothing is a menu-only
 * route. The server render has every entry on the row and the button hidden; the first layout
 * effect corrects that before paint. With JavaScript off, the row keeps the sideways scroll it
 * always had, so no page is unreachable.
 *
 * The segment is the *folder* under `[locale]`, so it is `events` whether the visitor is on
 * `/ro/evenimente` or `/en/events`. That is why the comparison needs no localized path and
 * cannot drift when a slug is translated (`AGENTS.md` §9.2). Segments rather than one segment: a
 * standing page is two deep (`pages` then its slug), and comparing only the first would mark
 * every page as the current one.
 *
 * ## Why the list is so short
 *
 * Because it is honest. Events is the section this site is built around; the legal pages live in
 * the footer, where legal links belong. Articles and galleries are still M5, and a nav item
 * pointing at a route that 404s is worse than one that is missing. The club's own standing pages
 * arrive as a prop from `SiteHeader` — a Server Component that can read them — rather than as a
 * constant somebody has to remember to edit (BR-REQ-050-03).
 */
export default function SiteNav({
  pages = [],
  showGallery = false,
  showTeam = false,
  showFaq = false,
  showContact = false,
  showTools = false,
  showAbout = false,
  order = [],
  children,
}: {
  pages?: readonly NavPage[];
  showGallery?: boolean;
  showTeam?: boolean;
  showFaq?: boolean;
  showContact?: boolean;
  /** «Unelte» on the site (§926): published with a tool on it (`toolsOnSite`), as the page itself asks. */
  showTools?: boolean;
  /** «Despre noi» on the site (§1063): published (`aboutOnSite`), as the page itself asks. */
  showAbout?: boolean;
  /** The club's stored order, keys first to last (§571); an entry it does not name keeps its default place after them. */
  order?: readonly string[];
  /**
   * What a public header puts at the row's right end, as the nav's children, before the ☰ (§708). Inside the nav so
   * the measurement below subtracts its room and the ☰ stays the row's last item (§699). Nothing passes it today:
   * «Vino cu noi» was its one child under «Aspectul nou» and left the header (§724); the slot stays for the next.
   */
  children?: ReactNode;
}) {
  const t = useTranslations("Site.nav");
  const segments = useSelectedLayoutSegments();
  const selected = segments[0];

  const defaultOrder: Item[] = [
    ...SECTIONS.filter(
      (section) =>
        (section.segment !== "gallery" || showGallery) &&
        (section.segment !== "team" || showTeam) &&
        (section.segment !== "faq" || showFaq) &&
        (section.segment !== "contact" || showContact) &&
        (section.segment !== "tools" || showTools) &&
        (section.segment !== "about" || showAbout),
    ).map((section) => ({
      key: section.segment,
      href: section.href as Href,
      label: t(section.segment),
      current: selected === section.segment,
    })),
    ...pages.map((page) => ({
      key: pageMenuKey(page.id),
      href: { pathname: "/pages/[slug]", params: { slug: page.slug } } as Href,
      label: page.title,
      current: selected === "pages" && segments[1] === page.slug,
    })),
  ];
  // The club's order (§571): the one merge rule the backoffice card shows, so the card is the menu.
  const items = sortByMenuOrder(defaultOrder, (item) => item.key, order);

  const navRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLElement>(null);
  const trailingRef = useRef<HTMLElement>(null);
  /*
    The trailing group is the public header's: inside the backoffice shell (`/admin`, `/devs`, both
    rendering `BackofficeShell`) it is not drawn at all — not even as the look's `display: none` DOM —
    so a staff page's row is the one it always was. The layout above cannot know the route without
    turning every static public page dynamic, so the choice is made here, where the segments are.
  */
  const inBackoffice = selected === "admin" || selected === "devs";
  const offersChildren = Boolean(children) && !inBackoffice;
  /*
    «Zona membrilor» (§1177; the owner, 2026-12-31: «Când sunt logat vreau aici în header zona membrilor, să accesez mai ușor»): in the same
    place, on every page, the backoffice's too — whoever works there is a member first. Only for a reader who has a session, so a
    stranger's row is the one it was; the group is drawn only while it holds something, since an empty one would still take a gap.
  */
  const signedIn = useSignedIn();
  const hasTrailing = offersChildren || signedIn;
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  // Everything, until measured: the server render and a no-JavaScript reader get the whole row.
  const [visibleCount, setVisibleCount] = useState(items.length);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const measure = () => {
      const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
      // Fractional widths: `offsetWidth` rounds each entry, and a row of rounded widths can sum
      // to a pixel more than the row, which is one entry clipped on its last letter.
      const width = (el: HTMLElement | null) => el?.getBoundingClientRect().width ?? 0;
      // The trailing group's room (zero where it is not drawn, or its children are `display: none` outside the look's scope).
      const trailingWidth = width(trailingRef.current);
      const available = nav.clientWidth - (trailingWidth > 0 ? trailingWidth + gap : 0);
      const widths = itemRefs.current.slice(0, items.length).map(width);
      const more = width(moreRef.current);

      let used = 0;
      let count = 0;
      for (; count < widths.length; count++) {
        const withThis = used + (count > 0 ? gap : 0) + widths[count];
        // Room for the button must be kept unless this is the last entry: if anything after it
        // fails to fit, the button appears, and then this entry must still fit beside it.
        const reserve = count < widths.length - 1 ? gap + more : 0;
        if (withThis + reserve > available) break;
        used = withThis;
      }
      setVisibleCount((previous) => (previous === count ? previous : count));
    };

    measure();
    // A marker for tests: the first measurement has run, so the row is what a reader sees.
    nav.dataset.measured = "true";
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    for (const el of itemRefs.current) if (el) observer.observe(el);
    if (trailingRef.current) observer.observe(trailingRef.current);
    return () => observer.disconnect();
  }, [items.length, hasTrailing]);

  const overflow = items.slice(visibleCount);
  const currentIsFolded = overflow.some((item) => item.current);
  const close = () => setAnchor(null);

  return (
    <Box
      component="nav"
      ref={navRef}
      aria-label={t("label")}
      sx={{
        display: "flex",
        alignItems: "center",
        // Tight on a phone: every pixel between the lockup and the language is a pixel of the
        // first section, which the owner wants on the row before the menu ("mobile first").
        gap: { xs: 0.5, sm: 2 },
        // A step under the body size (§158): the sections are wayfinding, not reading. Two
        // steps under it on a phone (§262): 14 pixels instead of 15 is some fifteen pixels
        // across three labels, and the row is measured — so those pixels are spent on whether
        // "Contact" is on it or in the menu, not on making the words smaller for their own sake.
        fontSize: { xs: "0.875rem", sm: "1rem" },
        flexWrap: "nowrap",
        minWidth: 0,
        position: "relative",
        // Scrolls only without JavaScript; with it, what does not fit is folded away.
        overflowX: "auto",
        // The current section is marked with a 2px underline; without room for it the
        // container clips it away exactly on the entry it is meant to identify.
        pb: "2px",
        scrollbarWidth: "none",
        "&::-webkit-scrollbar": { display: "none" },
        "& > *": { flexShrink: 0 },
      }}
    >
      {items.map((item, index) => {
        const folded = index >= visibleCount;
        const Glyph = menuGlyph(item.key);
        return (
          <Box
            key={item.key}
            component="span"
            ref={(el: HTMLElement | null) => {
              itemRefs.current[index] = el;
            }}
            aria-hidden={folded || undefined}
            sx={folded ? FOLDED : undefined}
          >
            {/*
              inline-flex so the anchor's box is the 44px entry, not a line of text. The contact
              form is rendered per request, so it is not prefetched (§549).
            */}
            <Link
              href={item.href}
              prefetch={prefetchFor(item.href)}
              style={{ textDecoration: "none", display: "inline-flex" }}
              tabIndex={folded ? -1 : 0}
            >
              <Box component="span" aria-current={item.current ? "page" : undefined} sx={entrySx(item.current)}>
                {/* From `lg` up (§1191): below it a picture's width would put an entry of the row behind the menu (§262), which shows every one. */}
                <Glyph aria-hidden="true" sx={{ display: { xs: "none", lg: "inline-block" }, fontSize: 20, mr: 0.5 }} />
                {item.label}
              </Box>
            </Link>
          </Box>
        );
      })}

      {/*
        The button sits at the row's right edge at every width (§699, the owner 2026-10-10: "the
        hamburger all the way to the right"): an auto margin takes the free room and the entries
        stay left beside the logo. A margin is outside `getBoundingClientRect().width`, so the
        measurement above does not count it, and a folded button is out of the flow.
      */}
      {hasTrailing && (
        <Box component="span" ref={trailingRef} sx={{ ml: "auto", display: "flex", alignItems: "center", gap: { xs: 0, sm: 0.5 } }}>
          {offersChildren && children}
          {signedIn && (
            // Rendered per request, so never prefetched (§549). The mark alone on a phone, where the words would take a section's place.
            <Link href="/members-area" prefetch={false} aria-label={t("membersZone")} data-testid="nav-members-area" style={{ textDecoration: "none", display: "inline-flex" }}>
              <Box
                component="span"
                aria-current={selected === "members-area" ? "page" : undefined}
                sx={{ ...entrySx(selected === "members-area"), justifyContent: "center", gap: 0.75, minWidth: 44 }}
              >
                <AccountCircleOutlinedIcon aria-hidden sx={{ fontSize: 22 }} />
                <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                  {t("membersZone")}
                </Box>
              </Box>
            </Link>
          )}
        </Box>
      )}
      <Box component="span" ref={moreRef} sx={overflow.length === 0 ? FOLDED : hasTrailing ? undefined : { ml: "auto" }}>
        <Button
          id="site-nav-more"
          // The accessible name in every width; on a phone the visible label is the glyph.
          aria-label={t("more")}
          aria-haspopup="menu"
          aria-expanded={anchor ? "true" : undefined}
          aria-controls={anchor ? "site-nav-more-menu" : undefined}
          onClick={(event: MouseEvent<HTMLElement>) => setAnchor(event.currentTarget)}
          tabIndex={overflow.length === 0 ? -1 : 0}
          sx={{
            ...entrySx(currentIsFolded),
            textTransform: "none",
            fontSize: "inherit",
            borderRadius: 0,
            minWidth: 0,
            // MUI's button padding on top of the entry's 44px made this the tallest thing on
            // the row, and the row the tallest thing in the header. The same box as an entry.
            py: 0,
            "&:hover": { color: "text.primary", bgcolor: "transparent" },
          }}
        >
          {/*
            "Meniu ▾" from `sm` up; on a phone the ☰ glyph alone, which is the convention there
            and 40px narrower — the difference between the first section fitting on the row at
            320px and not. Both drawn with text: no icon package (AGENTS.md §1.5).
          */}
          <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
            {t("more")}
          </Box>
          <Box
            component="span"
            aria-hidden="true"
            sx={{ ml: 0.5, fontSize: "0.75em", display: { xs: "none", sm: "inline" } }}
          >
            ▾
          </Box>
          <Box
            component="span"
            aria-hidden="true"
            sx={{ display: { xs: "inline", sm: "none" }, fontSize: "1.25em", lineHeight: 1 }}
          >
            ☰
          </Box>
        </Button>
      </Box>

      <Menu
        id="site-nav-more-menu"
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        slotProps={{ list: { "aria-labelledby": "site-nav-more" } }}
      >
        {overflow.map((item) => {
          const Glyph = menuGlyph(item.key);
          return (
            <MenuItem key={item.key} component={Link} href={item.href} prefetch={prefetchFor(item.href)} selected={item.current} onClick={close} sx={{ minHeight: 44 }}>
              <Glyph aria-hidden="true" sx={{ fontSize: 22, mr: 1.5, color: "primary.main" }} />
              {item.label}
            </MenuItem>
          );
        })}
      </Menu>
    </Box>
  );
}

/** Out of the flow and invisible, but still laid out, so its width can be read back. */
const FOLDED = { position: "absolute", visibility: "hidden", pointerEvents: "none" } as const;

/**
 * One entry on the row, with the current one underlined — not colour alone (BR-REQ-041-01).
 *
 * The underline is a pseudo-element scaled from the left, so it slides in under the pointer
 * and is simply there on the current entry. The transparent border beneath it keeps the box
 * the height it always was (44px plus the line), so the row does not move when the line does.
 * Hover is behind `HOVER_OK`: on a phone `:hover` sticks after a tap.
 */
function entrySx(current: boolean) {
  return {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    // BR-REQ-041-01 criterion 6: a target a thumb can hit, on the phone this site is mostly
    // read on.
    minHeight: 44,
    px: { xs: 0.25, sm: 0.5 },
    color: current ? "text.primary" : "text.secondary",
    fontWeight: current ? 700 : 500,
    borderBottom: 2,
    borderColor: "transparent",
    transition: `color ${DURATION.fast}ms ${EASE}`,
    "&::after": {
      content: '""',
      position: "absolute",
      left: { xs: 2, sm: 4 },
      right: { xs: 2, sm: 4 },
      bottom: -2,
      height: 2,
      bgcolor: "primary.main",
      transform: current ? "scaleX(1)" : "scaleX(0)",
      transformOrigin: "left",
      transition: `transform ${DURATION.base}ms ${EASE}`,
      "@media (prefers-reduced-motion: reduce)": { transition: "none" },
    },
    [HOVER_OK]: {
      "&:hover": { color: "text.primary" },
      "&:hover::after": { transform: "scaleX(1)" },
    },
  } as const;
}
