import Box from "@mui/material/Box";

/** «AP» for Ana Pop: the first letters of the first and the last of their names. */
export const initialsOf = (name: string): string => {
  const names = name.trim().split(/\s+/).filter(Boolean);
  return [...new Set([names[0], names.at(-1)])].map((one) => (one ? [...one][0] : "")).join("").toUpperCase();
};

const SIZES = {
  small: { width: 28, height: 28, fontSize: "0.6875rem" },
  medium: { width: { xs: 44, sm: 56 }, height: { xs: 44, sm: 56 }, fontSize: { xs: "1rem", sm: "1.25rem" } },
  large: { width: { xs: 64, sm: 80 }, height: { xs: 64, sm: 80 }, fontSize: { xs: "1.5rem", sm: "1.875rem" } },
} as const;
export type InitialsSize = keyof typeof SIZES;

/**
 * Who it is about, as a round mark beside their name: the members' zone (§1171, §1194) and a runner's own page (§1178) — their own `picture`, where
 * they put one (§1196), else their initials. The name says it, so no screen reader does.
 */
export default function Initials({ of: name, picture, size = "medium" }: { of: string; picture?: string | null; size?: InitialsSize }) {
  return (
    <Box aria-hidden="true" sx={{ ...SIZES[size], borderRadius: "50%", overflow: "hidden", display: "grid", placeItems: "center", flexShrink: 0, bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored variant, as every picture of the site
        <img src={picture} alt="" decoding="async" style={FILLS} />
      ) : (
        initialsOf(name)
      )}
    </Box>
  );
}

/** The circle whole; of a tall picture its upper part, where a face is. */
const FILLS = { width: "100%", height: "100%", minHeight: 0, objectFit: "cover", objectPosition: "50% 25%" } as const;
