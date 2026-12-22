import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { niceCeiling, type TrendPoint } from "../trend";

/**
 * One measure of «Evoluția» (§1124) as a line: the period before in grey, the chosen period in the club's blue, a dashed
 * line where one becomes the other. Drawn on the server, no script and no library: an SVG stretched to the width
 * (`preserveAspectRatio="none"`, every stroke `non-scaling-stroke` so it stays 2 pixels), the scale's figures and the
 * dates in HTML beside it so they never stretch. Hovering a day or a week shows it through the point's own `<title>`;
 * the figures themselves are the breakdown «Pe zile» under it, which is this chart's table. «Vizitatori» draws its visits
 * and its opened pages with it too (§1126), with a table of its own in the fold under them.
 *
 * One measure a chart: clicks and impressions differ by a hundred times, and two scales on one chart would let either
 * line say anything (the page draws one under the other).
 */

const WIDTH = 1000;
const HEIGHT = 100;
/** The plot's height in pixels; the SVG stretches its 100 units to it. */
const PLOT_PX = 120;
/** Room on the left for the scale's figures. */
const GUTTER_PX = 44;

const NOW = "var(--mui-palette-primary-main)";
const BEFORE = "var(--mui-palette-grey-500)";
const GRID = "var(--mui-palette-divider)";

type Props<Measure extends string> = {
  points: readonly TrendPoint<Measure>[];
  measure: Measure;
  /** The chart's name, «Clicuri pe zi». */
  name: string;
  /** The words a point says on hover, «Dum., 14 dec.: 12 clicuri». */
  tip: (point: TrendPoint<Measure>) => string;
  /** A figure on the scale. */
  figure: (value: number) => string;
  /** A date under the line, short. */
  date: (iso: string) => string;
  "data-testid"?: string;
};

export function SeoTrendChart<Measure extends string>({ points, measure, name, tip, figure, date, "data-testid": testId }: Props<Measure>) {
  if (points.length === 0) return null;
  const values = points.map((point) => point[measure]);
  const top = niceCeiling(Math.max(...values));
  const x = (index: number) => (points.length === 1 ? WIDTH / 2 : (index * WIDTH) / (points.length - 1));
  const y = (value: number) => HEIGHT - (value / top) * HEIGHT;
  const line = (from: number, to: number) =>
    points
      .slice(from, to + 1)
      .map((point, offset) => `${offset === 0 ? "M" : "L"}${x(from + offset).toFixed(1)},${y(point[measure]).toFixed(1)}`)
      .join(" ");

  const firstNow = points.findIndex((point) => !point.before);
  const hasBefore = firstNow !== 0;
  const hasNow = firstNow !== -1;
  const lastIndex = points.length - 1;
  // The two lines meet: the grey one runs on to the chosen period's first point.
  const beforePath = hasBefore ? line(0, hasNow ? firstNow : lastIndex) : "";
  const nowPath = hasNow ? line(firstNow, lastIndex) : "";
  const nowArea = hasNow && lastIndex > firstNow ? `${nowPath} L${x(lastIndex).toFixed(1)},${HEIGHT} L${x(firstNow).toFixed(1)},${HEIGHT} Z` : "";
  const boundaryX = hasBefore && hasNow ? (x(firstNow - 1) + x(firstNow)) / 2 : null;
  const boundaryShare = boundaryX === null ? null : boundaryX / WIDTH;
  // A date under the dashed line only where it cannot sit on the first or the last.
  const boundaryLabelled = boundaryShare !== null && boundaryShare > 0.18 && boundaryShare < 0.82;
  const slot = WIDTH / points.length;

  return (
    <Stack spacing={0.5} data-testid={testId}>
      <Typography variant="subtitle2" component="h3">
        {name}
      </Typography>
      <Box sx={{ position: "relative", height: PLOT_PX, pl: `${GUTTER_PX}px` }}>
        {[top, top / 2, 0].map((value, row) => (
          <Typography
            key={row}
            component="span"
            variant="caption"
            color="text.secondary"
            aria-hidden
            sx={{ position: "absolute", left: 0, width: GUTTER_PX - 8, textAlign: "right", top: `${row * 50}%`, transform: "translateY(-50%)", lineHeight: 1 }}
          >
            {figure(value)}
          </Typography>
        ))}
        <Box
          component="svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={name}
          sx={{ display: "block", width: "100%", height: "100%", overflow: "visible", "& .hit:hover": { fill: NOW, fillOpacity: 0.08 } }}
        >
          <line x1={0} x2={WIDTH} y1={0} y2={0} stroke={GRID} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} stroke={GRID} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={WIDTH} y1={HEIGHT} y2={HEIGHT} stroke={GRID} vectorEffect="non-scaling-stroke" />
          {boundaryX !== null && (
            <line x1={boundaryX} x2={boundaryX} y1={0} y2={HEIGHT} stroke={BEFORE} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          )}
          {nowArea && <path d={nowArea} fill={NOW} fillOpacity={0.1} stroke="none" />}
          {beforePath && <path d={beforePath} fill="none" stroke={BEFORE} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          {nowPath && <path d={nowPath} fill="none" stroke={NOW} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          {points.map((point, index) => (
            <rect key={point.from} className="hit" x={x(index) - slot / 2} y={0} width={slot} height={HEIGHT} fill="transparent">
              <title>{tip(point)}</title>
            </rect>
          ))}
        </Box>
      </Box>
      {/* Three dates side by side are wider than a phone: there the middle one is a line lower. */}
      <Box sx={{ position: "relative", height: { xs: boundaryLabelled ? 36 : 18, sm: 18 }, ml: `${GUTTER_PX}px`, "& > span": { position: "absolute", whiteSpace: "nowrap" } }} aria-hidden>
        <Typography component="span" variant="caption" color="text.secondary" sx={{ left: 0 }}>
          {date(points[0].from)}
        </Typography>
        {boundaryLabelled && (
          <Typography component="span" variant="caption" sx={{ top: { xs: 18, sm: 0 }, left: `${(boundaryShare ?? 0) * 100}%`, transform: "translateX(-50%)", fontWeight: 500 }}>
            {date(points[firstNow].from)}
          </Typography>
        )}
        <Typography component="span" variant="caption" color="text.secondary" sx={{ right: 0 }}>
          {date(points[lastIndex].to)}
        </Typography>
      </Box>
    </Stack>
  );
}

/** The key under both charts: which colour is which period, each beside its swatch. */
export function SeoTrendKey({ before, now }: { before: string; now: string }) {
  const swatch = (colour: string) => <Box component="span" aria-hidden sx={{ display: "inline-block", width: 16, height: 2, bgcolor: colour, verticalAlign: "middle", mr: 0.75 }} />;
  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 2, rowGap: 0.5 }}>
      <Typography variant="caption" color="text.secondary">
        {swatch(BEFORE)}
        {before}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {swatch(NOW)}
        {now}
      </Typography>
    </Stack>
  );
}
