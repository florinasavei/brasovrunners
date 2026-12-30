"use client";

import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteIcon from "@mui/icons-material/Delete";
import RepeatIcon from "@mui/icons-material/Repeat";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { recalledJson, useRecall } from "@/shared/forms/recall";
import PressButton from "@/shared/ui/PressButton";
import { formatPace, looksLikeSteps, parsePace, REPEAT_MAX, STEP_KINDS, STEP_NOTE_MAX, type StepKind, type WorkoutItem } from "../domain/workout";

/**
 * «Pașii» in the coach's form (§1162) and in a member's own (§1171): rows added with a press — a step or a repeat — moved and taken out, a repeat holding
 * its own rows. An island because rows are added and moved before anything is saved; it posts one hidden box, `steps`, the
 * JSON the save checks (`workoutStepsSchema`). A number that cannot be read marks its box and keeps the form from posting
 * (`setCustomValidity` through `error` and `required`), so nothing typed is dropped in silence.
 */
export type StepUnit = "min" | "s" | "km" | "m" | "button";
type Row =
  | { id: number; type: "step"; kind: StepKind; amount: string; unit: StepUnit; from: string; to: string; note: string }
  | { id: number; type: "repeat"; times: string; rows: Row[] };

export type StepsEditorLabels = {
  kind: string;
  kinds: Record<StepKind, string>;
  amount: string;
  unit: string;
  units: Record<StepUnit, string>;
  paceFrom: string;
  paceTo: string;
  paceHelp: string;
  note: string;
  times: string;
  repeat: string;
  addStep: string;
  addRepeat: string;
  up: string;
  down: string;
  remove: string;
  empty: string;
  wrong: string;
};

/** A glyph alone, a thumb wide; its name is the button's `aria-label`. */
const GLYPH_ONLY_SX = { minWidth: 44, px: 0 } as const;

let nextId = 1;
const blankStep = (kind: StepKind = "run"): Row => ({ id: nextId++, type: "step", kind, amount: "", unit: kind === "run" ? "km" : "min", from: "", to: "", note: "" });

function rowOf(item: WorkoutItem): Row {
  if (item.type === "repeat") return { id: nextId++, type: "repeat", times: String(item.times), rows: item.items.map(rowOf) };
  const { length } = item;
  const [amount, unit]: [string, StepUnit] =
    length.by === "button"
      ? ["", "button"]
      : length.by === "time"
        ? length.seconds % 60 === 0
          ? [String(length.seconds / 60), "min"]
          : [String(length.seconds), "s"]
        : length.metres >= 1000 && length.metres % 100 === 0
          ? [String(length.metres / 1000).replace(".", ","), "km"]
          : [String(length.metres), "m"];
  return { id: nextId++, type: "step", kind: item.kind, amount, unit, from: item.pace ? formatPace(item.pace.from) : "", to: item.pace && item.pace.to !== item.pace.from ? formatPace(item.pace.to) : "", note: item.note ?? "" };
}

function numberOf(typed: string): number | null {
  const text = typed.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) && Number(text) > 0 ? Number(text) : null;
}

/** The rows as the save reads them; a box that cannot be read becomes `null` and the server refuses it by name. */
function itemOf(row: Row): unknown {
  if (row.type === "repeat") return { type: "repeat", times: numberOf(row.times), items: row.rows.map(itemOf) };
  const amount = numberOf(row.amount);
  const length =
    row.unit === "button"
      ? { by: "button" }
      : row.unit === "min" || row.unit === "s"
        ? { by: "time", seconds: amount === null ? null : Math.round(amount * (row.unit === "min" ? 60 : 1)) }
        : { by: "distance", metres: amount === null ? null : Math.round(amount * (row.unit === "km" ? 1000 : 1)) };
  const from = parsePace(row.from) ?? (row.from.trim() === "" ? undefined : null);
  const to = parsePace(row.to) ?? (row.to.trim() === "" ? undefined : null);
  const pace = from === undefined && to === undefined ? null : { from: from === undefined ? to : from, to: to === undefined ? from : to };
  return { type: "step", kind: row.kind, length, pace, note: row.note.trim() || null };
}

/** `rows` with the row of this id changed, moved or gone, wherever it sits. */
function changed(rows: Row[], id: number, change: (row: Row) => Row): Row[] {
  return rows.map((row) => (row.id === id ? change(row) : row.type === "repeat" ? { ...row, rows: changed(row.rows, id, change) } : row));
}
function without(rows: Row[], id: number): Row[] {
  return rows.filter((row) => row.id !== id).map((row) => (row.type === "repeat" ? { ...row, rows: without(row.rows, id) } : row));
}
function moved(rows: Row[], id: number, by: -1 | 1): Row[] {
  const at = rows.findIndex((row) => row.id === id);
  if (at === -1) return rows.map((row) => (row.type === "repeat" ? { ...row, rows: moved(row.rows, id, by) } : row));
  const to = at + by;
  if (to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

export default function WorkoutStepsEditor({ steps, labels }: { steps: readonly WorkoutItem[]; labels: StepsEditorLabels }) {
  const recall = useRecall();
  // A refusal hands the rows back as posted; one the reader cannot parse falls back to the workout's own.
  const recalled = recall.value("steps");
  const posted: unknown = recalled === undefined ? steps : recalledJson(recalled, steps);
  return <Editor key={recall.generation} start={looksLikeSteps(posted) ? posted : steps} labels={labels} />;
}

function Editor({ start, labels }: { start: readonly WorkoutItem[]; labels: StepsEditorLabels }) {
  const [rows, setRows] = useState<Row[]>(() => start.map(rowOf));
  return (
    <Box data-testid="workout-steps-editor">
      <input type="hidden" name="steps" value={JSON.stringify(rows.map(itemOf))} />
      <Rows rows={rows} depth={0} labels={labels} setRows={setRows} add={(row) => setRows([...rows, row])} />
    </Box>
  );
}

function Rows({ rows, depth, labels, setRows, add }: { rows: Row[]; depth: 0 | 1 | 2; labels: StepsEditorLabels; setRows: (change: (all: Row[]) => Row[]) => void; add: (row: Row) => void }) {
  return (
    <Box sx={{ display: "grid", gap: 1 }}>
      {rows.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          {labels.empty}
        </Typography>
      )}
      {rows.map((row, index) => (
        <Paper key={row.id} variant="outlined" sx={{ p: { xs: 1, sm: 1.5 }, ...(row.type === "repeat" ? { borderLeftWidth: 4, borderLeftColor: "primary.main" } : {}) }} role="group" aria-label={`${row.type === "repeat" ? labels.repeat : labels.kinds[row.kind]} ${index + 1}`}>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "flex-start" }}>
            {row.type === "repeat" ? (
              <TextField
                size="small"
                label={labels.times}
                value={row.times}
                required
                error={row.times !== "" && !(Number(row.times) >= 2 && Number(row.times) <= REPEAT_MAX)}
                onChange={(event) => setRows((all) => changed(all, row.id, (was) => ({ ...was, times: event.target.value }) as Row))}
                slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]{1,2}", maxLength: 2 } }}
                sx={{ width: 130 }}
              />
            ) : (
              <StepBoxes row={row} labels={labels} change={(next) => setRows((all) => changed(all, row.id, (was) => ({ ...was, ...next }) as Row))} />
            )}
            <Box sx={{ display: "flex", ml: "auto" }}>
              <PressButton icon={ArrowUpwardIcon} aria-label={labels.up} disabled={index === 0} onClick={() => setRows((all) => moved(all, row.id, -1))} sx={GLYPH_ONLY_SX} />
              <PressButton icon={ArrowDownwardIcon} aria-label={labels.down} disabled={index === rows.length - 1} onClick={() => setRows((all) => moved(all, row.id, 1))} sx={GLYPH_ONLY_SX} />
              <PressButton icon={DeleteIcon} aria-label={labels.remove} onClick={() => setRows((all) => without(all, row.id))} sx={GLYPH_ONLY_SX} />
            </Box>
          </Box>
          {row.type === "repeat" && (
            <Box sx={{ mt: 1 }}>
              <Rows
                rows={row.rows}
                depth={depth === 0 ? 1 : 2}
                labels={labels}
                setRows={setRows}
                add={(next) => setRows((all) => changed(all, row.id, (was) => (was.type === "repeat" ? { ...was, rows: [...was.rows, next] } : was)))}
              />
            </Box>
          )}
        </Paper>
      ))}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        <PressButton icon={AddIcon} variant="outlined" size="small" onClick={() => add(blankStep(depth === 0 && rows.length === 0 ? "warmup" : "run"))}>
          {labels.addStep}
        </PressButton>
        {depth < 2 && (
          <PressButton icon={RepeatIcon} variant="outlined" size="small" onClick={() => add({ id: nextId++, type: "repeat", times: "", rows: [blankStep("run"), blankStep("rest")] })}>
            {labels.addRepeat}
          </PressButton>
        )}
      </Box>
    </Box>
  );
}

function StepBoxes({ row, labels, change }: { row: Extract<Row, { type: "step" }>; labels: StepsEditorLabels; change: (next: Partial<Extract<Row, { type: "step" }>>) => void }) {
  const wrongPace = (typed: string) => typed.trim() !== "" && parsePace(typed) === null;
  return (
    <>
      <TextField select size="small" label={labels.kind} value={row.kind} onChange={(event) => change({ kind: event.target.value as StepKind })} sx={{ flex: "1 1 130px", maxWidth: 190 }}>
        {STEP_KINDS.map((kind) => (
          <MenuItem key={kind} value={kind}>
            {labels.kinds[kind]}
          </MenuItem>
        ))}
      </TextField>
      {row.unit !== "button" && (
        <TextField
          size="small"
          label={labels.amount}
          value={row.amount}
          required
          error={row.amount !== "" && numberOf(row.amount) === null}
          onChange={(event) => change({ amount: event.target.value })}
          slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 6, pattern: "[0-9]+([.,][0-9]+)?", title: labels.wrong } }}
          sx={{ width: 84 }}
        />
      )}
      <TextField select size="small" label={labels.unit} value={row.unit} onChange={(event) => change({ unit: event.target.value as StepUnit })} sx={{ flex: "0 1 130px", minWidth: 100 }}>
        {(["min", "s", "km", "m", "button"] as const).map((unit) => (
          <MenuItem key={unit} value={unit}>
            {labels.units[unit]}
          </MenuItem>
        ))}
      </TextField>
      {row.kind === "run" && (
        <Box sx={{ display: "flex", gap: 1 }} title={labels.paceHelp}>
          {(["from", "to"] as const).map((side) => (
            <TextField
              key={side}
              size="small"
              label={side === "from" ? labels.paceFrom : labels.paceTo}
              placeholder={side === "from" ? "4:30" : "4:45"}
              value={row[side]}
              error={wrongPace(row[side])}
              onChange={(event) => change({ [side]: event.target.value })}
              slotProps={{ htmlInput: { maxLength: 5, pattern: "[0-9]{1,2}[:.,][0-5][0-9]", title: labels.paceHelp } }}
              sx={{ width: 104 }}
            />
          ))}
        </Box>
      )}
      <TextField size="small" label={labels.note} value={row.note} onChange={(event) => change({ note: event.target.value })} slotProps={{ htmlInput: { maxLength: STEP_NOTE_MAX } }} sx={{ flex: "2 1 160px" }} />
    </>
  );
}
