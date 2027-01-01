import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import Box from "@mui/material/Box";
import type { DayState } from "./CalendarParts";
import KindMark, { type Kind } from "./KindMark";
import PutByMark, { type PutBy } from "./PutBy";

/** One thing of a day in a line (§1190): what it is, its name, who put it there — `put`, in the words of whoever reads —, what is said of it, and its tick once it is done. */
export default function DayLine({ kind, title, by, put, facts, state, testId }: { kind: Kind; title: string; by: PutBy; put: string; facts: string; state: DayState; testId?: string }) {
  return (
    <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }} data-testid={testId}>
      <KindMark kind={kind} size={32} />
      <Box component="span" sx={{ minWidth: 0, flexGrow: 1 }}>
        <Box component="span" sx={{ ...TWO_LINES_SX, fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, ...(state === "skipped" ? { color: "text.secondary", textDecoration: "line-through" } : {}) }}>
          {title}
        </Box>
        <Box component="span" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0.25, mt: 0.25, fontSize: "0.8125rem", color: "text.secondary" }}>
          <PutByMark by={by}>{put}</PutByMark>
          {facts && <span>{facts}</span>}
        </Box>
      </Box>
      {(state === "done" || state === "partly") && <CheckCircleIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />}
    </Box>
  );
}

/** A name takes a second line where the first is a phone's, and only past that the «…». */
const TWO_LINES_SX = { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", overflowWrap: "anywhere" } as const;
