import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PANEL_GLYPHS, type PanelGlyphName } from "@/shared/ui/panel-glyphs";
import SubNav from "@/shared/ui/SubNav";

/** «SEO»'s two halves (§1126), each its own page: what Google knows of the site, and the visits it had. */
const TABS = {
  google: { route: "/admin/seo", glyph: "seoTotals" },
  visits: { route: "/admin/seo/visits", glyph: "visits" },
} as const satisfies Record<string, { route: string; glyph: PanelGlyphName }>;

type SeoTab = keyof typeof TABS;

/**
 * The row between them (`SubNav`, §360). Both are for whoever reads «SEO» (`canReadSeo`), so the row asks nothing. The words come
 * from the page, which has its translator already.
 */
export default function SeoTabs({ locale, active, words }: { locale: Locale; active: SeoTab; words: (key: "label" | SeoTab) => string }) {
  return (
    <SubNav
      label={words("label")}
      fits
      items={(Object.keys(TABS) as SeoTab[]).map((tab) => {
        const Glyph = PANEL_GLYPHS[TABS[tab].glyph];
        return { href: getPathname({ locale, href: TABS[tab].route }), label: words(tab), active: tab === active, glyph: <Glyph /> };
      })}
    />
  );
}
