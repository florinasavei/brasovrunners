import { CLUB_COUNTY, CLUB_LOCALITY } from "@/modules/events/domain/place";
import { COUNTRY_CODES } from "@/modules/registrations/countries";
import { foldForSearch } from "@/modules/registrations/country-search";
import { countryName } from "@/modules/registrations/names";

/**
 * The places visits come from (§1138; the owner, 2026-12-25: «aș vrea să văd și din ce orașe sunt și ce locații»), by the names Azure gives
 * them. It knows a place from the reader's internet address alone, so it is where that connection is registered and not where the
 * reader stands. Pure.
 */

/** The message that asks Azure for one (`application-insights.ts`), and the name `report.ts` reads the answers back by. */
export const PLACE_EVENT = "visit-place";

/**
 * Azure writes Romanian names with no diacritics: the club's own town and county, out of its file (§882), the other counties, then the towns
 * a visit is likely to come from, as they are written here.
 */
const ROMANIAN_NAMES = [
  CLUB_LOCALITY,
  CLUB_COUNTY,
  ...["Argeș", "Bacău", "Bistrița-Năsăud", "Botoșani", "Brăila", "București", "Buzău", "Călărași", "Caraș-Severin", "Constanța"],
  ...["Dâmbovița", "Galați", "Ialomița", "Iași", "Maramureș", "Mehedinți", "Mureș", "Neamț", "Sălaj", "Timiș", "Vâlcea"],
  ...["Bușteni", "Dumbrăvița", "Făgăraș", "Hălchiu", "Hărman", "Întorsura Buzăului", "Măieruș", "Râșnov", "Săcele", "Sânpetru", "Șercaia"],
  ...["Tărlungeni", "Târgu Secuiesc", "Vama Buzăului", "Zărnești"],
  ...["Bârlad", "Bistrița", "Câmpina", "Câmpulung", "Curtea de Argeș", "Focșani", "Mediaș", "Năvodari", "Onești", "Pașcani", "Petroșani"],
  ...["Piatra Neamț", "Pitești", "Ploiești", "Popești-Leordeni", "Rădăuți", "Râmnicu Sărat", "Râmnicu Vâlcea", "Reșița", "Sebeș", "Sfântu Gheorghe"],
  ...["Sighetu Marmației", "Sighișoara", "Târgoviște", "Târgu Jiu", "Târgu Mureș", "Târnăveni", "Timișoara", "Zalău", "Chișinău"],
];
const AS_WRITTEN = new Map(ROMANIAN_NAMES.map((name) => [foldForSearch(name), name]));

/** Where they are the names of such places: «Arges» is a town in Spain too, and «Mures» one in France. */
const NAMED_IN_ROMANIAN: ReadonlySet<string> = new Set(["Romania", "Moldova"]);

/** A town's or a county's name, a Romanian one with its own letters; the country as Azure names it. */
export function placeName(name: string, country: string): string {
  return (NAMED_IN_ROMANIAN.has(country) && AS_WRITTEN.get(foldForSearch(name))) || name;
}

/** «Bosnia and Herzegovina» and «Bosnia & Herzegovina» are one country. */
const sameCountry = (name: string) => foldForSearch(name).replace(/&/g, "and");

/** Two that Azure and the platform call by different names. */
const OTHER_NAMES: readonly (readonly [string, string])[] = [["turkey", "TR"], ["hong kong", "HK"]];

let codes: ReadonlyMap<string, string> | undefined;

/** A country in the reader's language, out of the English name Azure gives it; one the platform does not know stays as it came. */
export function countryIn(locale: "ro" | "en", english: string): string {
  codes ??= new Map([...COUNTRY_CODES.map((code) => [sameCountry(countryName(code, "en")), code] as const), ...OTHER_NAMES]);
  const code = codes.get(sameCountry(english));
  return code ? countryName(code, locale) : english;
}
