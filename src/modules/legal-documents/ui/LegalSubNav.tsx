import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { canReadRegistrations, type StaffSubject } from "@/modules/staff-identity/domain/roles";
import { PANEL_GLYPHS } from "@/shared/ui/panel-glyphs";
import SubNav from "@/shared/ui/SubNav";

/**
 * «Documente legale»'s two halves (§1154): the club's texts, and what people signed — «Declarații semnate», the organizers'. The shared
 * `SubNav` (§360), hrefs resolved on the server because it takes strings, each tab with its picture (§813), as «Galerie» draws its own.
 *
 * Whoever may not read the registrations (§289) — the Redactor, Tehnic — reads the texts alone, and a row of one tab is no row: nothing
 * is drawn. The page behind the second tab refuses them all the same (BR-REQ-060-01).
 */
export default async function LegalSubNav({ locale, active, reader }: { locale: Locale; active: "texts" | "signed"; reader: StaffSubject }) {
  if (!canReadRegistrations(reader)) return null;
  const t = await getTranslations("Admin");
  const Texts = PANEL_GLYPHS.legal;
  const Signed = PANEL_GLYPHS.declaration;
  return (
    <SubNav
      label={t("legal.title")}
      items={[
        { href: getPathname({ locale, href: "/admin/legal" }), label: t("signedDeclarations.textsTab"), active: active === "texts", glyph: <Texts /> },
        { href: getPathname({ locale, href: "/admin/legal/declaratii" }), label: t("signedDeclarations.title"), active: active === "signed", glyph: <Signed /> },
      ]}
    />
  );
}
