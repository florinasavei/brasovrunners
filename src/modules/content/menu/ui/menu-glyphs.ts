import ArticleIcon from "@mui/icons-material/Article";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import GroupsIcon from "@mui/icons-material/Groups";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlineOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import MailOutlineIcon from "@mui/icons-material/MailOutlined";
import PhotoLibraryIcon from "@mui/icons-material/PhotoLibrary";
import SpeedIcon from "@mui/icons-material/Speed";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import type { ComponentType } from "react";
import type { MenuSectionKey } from "../order";

/**
 * Each entry of the site's menu and its picture (§1191; the owner, 2027-01-01: «reține că îmi plac iconițele»): the same one in the header, in
 * the phone's ☰ and on «Ordinea meniului», where the club arranges them. A custom page is a page. One file per glyph (§90) and nothing of the
 * backoffice's table: every visitor's header reads this.
 */
const GLYPHS: Record<MenuSectionKey, ComponentType<SvgIconProps>> = {
  events: DirectionsRunIcon,
  calendar: CalendarMonthIcon,
  contact: MailOutlineIcon,
  gallery: PhotoLibraryIcon,
  team: GroupsIcon,
  faq: HelpOutlineIcon,
  tools: SpeedIcon,
  about: InfoOutlinedIcon,
};

export function menuGlyph(key: string): ComponentType<SvgIconProps> {
  return Object.hasOwn(GLYPHS, key) ? GLYPHS[key as MenuSectionKey] : ArticleIcon;
}
