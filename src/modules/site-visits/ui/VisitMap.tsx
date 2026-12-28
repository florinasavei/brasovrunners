import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { HOVER_OK } from "@/theme/motion";
import { type Drawn, HEAT_SHADES, heatSteps, inkOn, type Outline } from "../domain/map";

/**
 * A map of where visits came from (§1155), the more of them the stronger the colour: Romania by county, the world by country. Drawn on the server
 * from the outlines of `site-visits/maps/`, no script and no library, like «Evoluția» (`SeoTrendChart`). A place says its name and its visits
 * under a mouse; with `numbers` its visits are written on it, in HTML over the drawing so that a phone's are as large as a computer's. The
 * table beside it has the same figures for whoever sees no map.
 */

const HEAT = "var(--mui-palette-primary-main)";
const LAND = "var(--mui-palette-divider)";
const SURFACE = "var(--mui-palette-background-paper)";

/** A long number on a small county reaches over its neighbours on a phone: the colour it stands on goes round it. */
const haloOf = (shade: number) => {
  const around = inkOn(shade) === "text-primary" ? SURFACE : HEAT;
  return [1, 1, 2, 2].map((blur) => `0 0 ${blur}px ${around}`).join(", ");
};

/** A place too small to be drawn: a line of no length with round ends, as wide on a phone as on a computer. */
const DOT_PX = 9;
const dotOf = ({ at = [] }: Outline) => `M${at.join(" ")}h.01`;

type Props = {
  size: { width: number; height: number };
  drawn: readonly Drawn[];
  empty: readonly Outline[];
  /** What the map is of, «România, pe județe»: with every place's words, all a screen reader is told. */
  label: string;
  /** The words of a place, «Olt: 3 vizite». */
  tip: (place: Drawn) => string;
  figure: (visits: number) => string;
  /** The key's own words: what is counted, and the colour of a place with none. */
  words: { visits: string; none: string };
  /** Whether each place has its visits written on it. */
  numbers?: boolean;
  maxWidth: number;
  "data-testid"?: string;
};

export default function VisitMap({ size, drawn, empty, label, tip, figure, words, numbers = false, maxWidth, "data-testid": testId }: Props) {
  const steps = heatSteps(Math.max(0, ...drawn.map(({ visits }) => visits)));
  const shadeOf = (visits: number) => steps.find(({ to }) => visits <= to)?.shade ?? 0;
  const swatch = (background: string, opacity = 1) => (
    <Box component="span" aria-hidden sx={{ flex: "none", width: 14, height: 14, borderRadius: 0.5, background, opacity }} />
  );

  return (
    <Stack spacing={1} data-testid={testId}>
      <Box
        sx={{
          position: "relative",
          width: "100%",
          maxWidth,
          "& > span": { position: "absolute", transform: "translate(-50%, -50%)", typography: "caption", lineHeight: 1, fontWeight: 700, pointerEvents: "none" },
        }}
      >
        <Box
          component="svg"
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-label={`${label}: ${drawn.map(tip).join("; ")}`}
          sx={{
            display: "block",
            width: "100%",
            height: "auto",
            "& path": { stroke: SURFACE, strokeWidth: 1, strokeLinejoin: "round", strokeLinecap: "round", vectorEffect: "non-scaling-stroke", fillRule: "evenodd" },
            [HOVER_OK]: { "& .place:hover path:first-of-type": { stroke: "var(--mui-palette-text-primary)" } },
          }}
        >
          <path d={empty.map(({ d }) => d ?? "").join("")} style={{ fill: LAND }} />
          {drawn.map((place) => (
            <g key={place.is.join(" ")} className="place">
              <title>{tip(place)}</title>
              {place.d ? (
                <path d={place.d} style={{ fill: HEAT, fillOpacity: HEAT_SHADES[shadeOf(place.visits)] }} />
              ) : (
                <>
                  <path d={dotOf(place)} style={{ strokeWidth: DOT_PX + 3 }} />
                  <path d={dotOf(place)} style={{ strokeWidth: DOT_PX, stroke: HEAT, strokeOpacity: HEAT_SHADES[shadeOf(place.visits)] }} />
                </>
              )}
            </g>
          ))}
        </Box>
        {numbers &&
          drawn.map(({ is, at, visits }) =>
            at ? (
              <span
                key={is.join(" ")}
                aria-hidden
                style={{
                  left: `${((at[0] / size.width) * 100).toFixed(2)}%`,
                  top: `${((at[1] / size.height) * 100).toFixed(2)}%`,
                  color: `var(--mui-palette-${inkOn(shadeOf(visits))})`,
                  textShadow: haloOf(shadeOf(visits)),
                }}
              >
                {figure(visits)}
              </span>
            ) : null,
          )}
      </Box>
      <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 1.5, rowGap: 0.5, typography: "caption", color: "text.secondary", "& > span": { display: "inline-flex", alignItems: "center", gap: 0.5 } }}>
        <span>{words.visits}:</span>
        {steps.map(({ from, to, shade }) => (
          <span key={to}>
            {swatch(HEAT, HEAT_SHADES[shade])}
            {from === to ? figure(to) : `${figure(from)}–${figure(to)}`}
          </span>
        ))}
        <span>
          {swatch(LAND)}
          {words.none}
        </span>
      </Stack>
    </Stack>
  );
}
