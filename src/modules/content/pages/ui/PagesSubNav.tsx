import ArticleIcon from "@mui/icons-material/Article";
import CardMembershipIcon from "@mui/icons-material/CardMembership";
import GroupsIcon from "@mui/icons-material/Groups";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import MailOutlinedIcon from "@mui/icons-material/MailOutlined";
import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { ReactNode } from "react";
import { ACTION_ICONS } from "@/shared/ui/action-icons";
import SubNav from "@/shared/ui/SubNav";
import { PAGES_ROW_ROUTE, type PagesRowEntry } from "../pages-row";

/**
 * The Pagini tab's row (§459, §524, §525), in two groups: «Pagini standard» (Contact, Echipa,
 * Întrebări frecvente, Membri — the members' two texts as one page, §524 —, Unelte, Despre noi, §1063, and Statistici, §1134) and
 * «Pagini personalizate». Every entry is under `/admin/pages` (`PAGES_ROW_ROUTE`) and gated by
 * `canReadContent`, like its page; `active` comes from `pagesRowEntryOf` (unit-tested). Hrefs are
 * resolved on the server because `SubNav` (§360) takes strings.
 */
/** «Unelte»'s glyph, asked of `action-icons.ts` by name (§318): the speed dial its public page wears. */
const ToolsGlyph = ACTION_ICONS.tools;
/** «Despre noi»'s (§1063), the same way. */
const AboutGlyph = ACTION_ICONS.about;
/** «Statistici»'s (§1134), the same way: a line going up. */
const StatisticsGlyph = ACTION_ICONS.statistics;

export default async function PagesSubNav({ locale, active }: { locale: Locale; active: PagesRowEntry }) {
  const t = await getTranslations("Admin");
  const standard = t("pages.groupStandard");
  const custom = t("pages.groupCustom");
  const entry = (key: PagesRowEntry, label: string, group: string, glyph: ReactNode) => ({
    href: getPathname({ locale, href: PAGES_ROW_ROUTE[key] }),
    label,
    active: active === key,
    group,
    glyph,
  });

  return (
    <SubNav
      label={t("pages.title")}
      items={[
        entry("contact", t("pages.tabContact"), standard, <MailOutlinedIcon />),
        entry("team", t("pages.tabTeam"), standard, <GroupsIcon />),
        entry("faq", t("pages.tabFaq"), standard, <HelpOutlineIcon />),
        entry("members", t("pages.tabMembers"), standard, <CardMembershipIcon />),
        entry("tools", t("pages.tabTools"), standard, <ToolsGlyph />),
        entry("about", t("pages.tabAbout"), standard, <AboutGlyph />),
        entry("statistics", t("statisticsPage.title"), standard, <StatisticsGlyph />),
        entry("pages", t("pages.tabPages"), custom, <ArticleIcon />),
      ]}
    />
  );
}
