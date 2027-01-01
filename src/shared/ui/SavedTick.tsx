"use client";

import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import { type ReactNode, useId, useOptimistic, useState, useTransition } from "react";
import { transportFailureOf } from "@/shared/forms/save-fallback";
import RunnerLoader from "./RunnerLoader";
import SubmitButton from "./SubmitButton";
import { CHECKBOX_TAP_TARGET } from "./tap-target";

/** What a tick that saves itself says: while it does, when the phone had no signal, and on the button of a page with no script. */
export type SavedTickWords = { saving: string; unsent: string; save: string };

/**
 * A real tick box that saves itself (§1188): the press is the change, with no button beside it and no page drawn again from its top. The tick
 * shows at once, with the club's runner beside it until the action — which asks for the page again, `refresh()` — has answered; then the
 * page's own word, `on`, takes over, so what the server refused goes back by itself. A press the phone had no signal for goes back too, and
 * says so. `lines` is what the tick means as it stands. With no script it is a plain form, with its button.
 *
 * Saved by its change and never by a submit: React empties a form once its action has answered, a ticked box too.
 */
export default function SavedTick({
  action,
  fields,
  name,
  on,
  lines,
  words,
  children,
  "data-testid": testId,
}: {
  action: (form: FormData) => Promise<void>;
  /** What the press is about, sent beside the tick. */
  fields: Readonly<Record<string, string>>;
  name: string;
  on: boolean;
  lines?: { on: string; off: string };
  words: SavedTickWords;
  children: ReactNode;
  "data-testid"?: string;
}) {
  const [ticked, tick] = useOptimistic(on);
  const [saving, start] = useTransition();
  const [unsent, setUnsent] = useState(false);
  const lineId = useId();
  const choose = () => {
    const next = !ticked;
    const form = new FormData();
    for (const [field, value] of Object.entries(fields)) form.set(field, value);
    if (next) form.set(name, "on");
    setUnsent(false);
    start(async () => {
      tick(next);
      try {
        await action(form);
      } catch (error) {
        if (!transportFailureOf(error)) throw error;
        setUnsent(true);
      }
    });
  };
  const line = unsent ? words.unsent : ticked ? lines?.on : lines?.off;
  return (
    <Box component="form" action={action} onSubmit={(event) => event.preventDefault()} aria-busy={saving || undefined} sx={{ minWidth: 0 }} data-testid={testId}>
      {Object.entries(fields).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <Box sx={{ display: "flex", alignItems: "center" }}>
        <FormControlLabel
          control={<Checkbox name={name} checked={ticked} onChange={choose} sx={CHECKBOX_TAP_TARGET} slotProps={{ input: { "aria-describedby": line ? lineId : undefined } }} />}
          label={children}
          sx={{ mr: 0.5, minWidth: 0, overflowWrap: "anywhere" }}
        />
        {/* Drawn with the page and its place kept, so a press moves nothing and adds no style (§371). */}
        <span role="status" style={{ display: "inline-flex", visibility: saving ? "visible" : "hidden" }}>
          <RunnerLoader size={18} label={saving ? words.saving : undefined} />
        </span>
      </Box>
      {line && (
        <Typography id={lineId} variant="body2" color={unsent ? "error" : "text.secondary"} role={unsent ? "alert" : undefined} sx={{ overflowWrap: "anywhere" }} data-testid="tick-line">
          {line}
        </Typography>
      )}
      <noscript>
        <SubmitButton label={words.save} pendingLabel={words.saving} variant="outlined" size="medium">
          <SaveIcon />
        </SubmitButton>
      </noscript>
    </Box>
  );
}
