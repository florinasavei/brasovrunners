import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { canKeepPrivatePhotos, type StaffSubject } from "@/modules/staff-identity/domain/roles";
import { PANEL_GLYPHS, type PanelGlyphName } from "@/shared/ui/panel-glyphs";
import SubNav from "@/shared/ui/SubNav";

/**
 * The Galerie tab's halves: the albums, every stored picture and, for whoever may open them, the private originals (§1145). The shared
 * `SubNav` (§360); hrefs resolved on the server because `SubNav` takes strings. Each tab wears its picture, drawn here
 * on the server into `SubNav`, a Server Component end to end (§318 as amended, §813).
 */
type GalleryTab = "albums" | "pictures" | "private";

const TAB_GLYPH = {
  albums: { glyph: "albums" },
  pictures: { glyph: "pictures" },
  private: { glyph: "privatePhotos" },
} as const satisfies Record<GalleryTab, { glyph: PanelGlyphName }>;

function drawGlyph(tab: GalleryTab) {
  const Glyph = PANEL_GLYPHS[TAB_GLYPH[tab].glyph];
  return <Glyph />;
}

export default async function GallerySubNav({ locale, active, reader }: { locale: Locale; active: GalleryTab; reader: StaffSubject }) {
  const t = await getTranslations("Admin");

  return (
    <SubNav
      label={t("gallery.title")}
      items={[
        { href: getPathname({ locale, href: "/admin/gallery" }), label: t("gallery.tabAlbums"), active: active === "albums", glyph: drawGlyph("albums") },
        { href: getPathname({ locale, href: "/admin/gallery/pictures" }), label: t("gallery.tabPictures"), active: active === "pictures", glyph: drawGlyph("pictures") },
        ...(canKeepPrivatePhotos(reader)
          ? [{ href: getPathname({ locale, href: "/admin/gallery/private" }), label: t("privatePhotos.title"), active: active === "private", glyph: drawGlyph("private") }]
          : []),
      ]}
    />
  );
}
