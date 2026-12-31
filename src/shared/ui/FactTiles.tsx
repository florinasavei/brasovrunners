import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

export type Fact = { label: string; value: string; note?: string };

/** Figures side by side, each under its name: «Evidența mea» (§1171) and a race its member wants to run (§1180). Up to three fit a phone's row; four stand two by two. */
export default function FactTiles({ facts }: { facts: readonly Fact[] }) {
  const across = (most: number) => `repeat(${Math.min(facts.length, most)}, minmax(0, 1fr))`;
  return (
    <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: across(facts.length > 3 ? 2 : 3), sm: across(4) }, gap: 1 }}>
      {facts.map(({ label, value, note }) => (
        <Box key={label} sx={{ px: { xs: 0.75, sm: 1.5 }, py: { xs: 1, sm: 1.5 }, borderRadius: "12px", bgcolor: "action.hover" }}>
          <Typography component="dt" variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.3, fontSize: { xs: "0.6875rem", sm: "0.75rem" }, whiteSpace: "nowrap" }}>
            {label}
          </Typography>
          <Box component="dd" sx={{ m: 0 }}>
            <Typography component="span" sx={{ display: "block", fontSize: { xs: "1.125rem", sm: "1.5rem" }, fontWeight: 700, lineHeight: 1.3, color: "primary.main", whiteSpace: "nowrap" }}>
              {value}
            </Typography>
            {note && (
              <Typography component="span" variant="caption" sx={{ display: "block", lineHeight: 1.3 }}>
                {note}
              </Typography>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  );
}
