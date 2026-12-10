/**
 * The «PR Kit»'s logo reader in the tests (§1097, §1098): a made-up logo file in the shape the club's own take — groups carrying the
 * fill, a dashed stroked path, a hidden group, a ground for the file on colour — drawn as two rectangles and a line.
 */

/** The blue the made-up logo is drawn in, as a logo file writes it. */
export const SYNTHETIC_BLUE = "#1f4fb4";

/** A small SVG in the shape the club's logo files take: groups carrying the fill, a dashed stroked path, a ground for the blue one. */
export function syntheticSvg(colour: "albastru" | "alb" | "negru" | "fundal-albastru"): string {
  const ink = colour === "albastru" ? SYNTHETIC_BLUE : colour === "negru" ? "#000000" : "#ffffff";
  const ground = colour === "fundal-albastru" ? `<rect x="0" y="0" width="200" height="60" fill="${SYNTHETIC_BLUE}"/>` : "";
  const trail = colour === "fundal-albastru" ? "#000000" : ink;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60" width="200mm" height="60mm">',
    "<title>made-up logo</title>",
    ground,
    `<g fill="${ink}"><path d="M10 10H60V50H10Z"/><path d="M80 10H120V50H80Z" fill-rule="evenodd"/></g>`,
    `<path d="M130 50L190 10" fill="none" stroke="${trail}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 4" stroke-dashoffset="-3"/>`,
    '<g display="none"><path d="M0 0H200V60H0Z"/></g>',
    "</svg>",
  ].join("");
}
