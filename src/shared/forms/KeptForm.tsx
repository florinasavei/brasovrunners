"use client";

import Alert from "@mui/material/Alert";
import { type ReactNode, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { openFoldsAround } from "@/shared/ui/fold";
import type { ActionFormAction, RefusalMessages } from "./ActionForm";
import { keptValuesOf } from "./outcome";
import { RecallProvider } from "./recall";
import { transportFailureOf } from "./save-fallback";

/** The answer to a press that never reached the server. */
const UNSENT = "UNSENT";

/**
 * `ActionForm`'s one promise — a refused save comes back with every box as typed (§315) — for a page outside the backoffice
 * (§1171). `ActionForm` itself brings the staff's glyph table (§318), words read in the browser (§353) and a link to the
 * staff's network page; this one says the server's sentence, names the boxes, and asks nothing. A press the phone had no
 * signal for is an answer too: React empties a form whose action ended, so what was typed is handed back with the reason.
 */
export default function KeptForm({
  action,
  messages,
  children,
  "data-testid": testId,
}: {
  action: ActionFormAction;
  /** `errors` holds only the codes this action answers with: the whole list is the backoffice's. */
  messages: Pick<RefusalMessages, "errors" | "fields" | "fieldsIntro" | "fieldError"> & { unsent: string };
  children: ReactNode;
  "data-testid"?: string;
}) {
  const summary = useRef<HTMLDivElement>(null);
  const kept: ActionFormAction = async (previous, form) => {
    try {
      return await action(previous, form);
    } catch (error) {
      if (!transportFailureOf(error)) throw error;
      return { error: UNSENT, fields: [], values: keptValuesOf(form) };
    }
  };
  // The server renders the Server Action itself: that is what writes the fields a plain POST needs, with no script.
  const [state, send] = useActionState(typeof window === "undefined" ? action : kept, null);
  // A number that changes with every answer, so each box is drawn again from what was typed (`useKeptForm`'s pattern).
  const [answered, setAnswered] = useState({ state, generation: 0 });
  if (answered.state !== state) setAnswered({ state, generation: answered.generation + 1 });
  const { fieldError } = messages;
  const recall = useMemo(() => ({ values: state?.values ?? null, fields: state?.fields ?? [], generation: answered.generation, fieldError }), [state, answered.generation, fieldError]);
  useEffect(() => {
    if (state?.error) summary.current?.focus();
  }, [state]);
  return (
    // A required box in a closed fold cannot take the browser's focus: its folds open first (§350).
    <form action={send} data-testid={testId} onInvalidCapture={(event) => openFoldsAround(event.target as HTMLElement)}>
      <RecallProvider value={recall}>
        {state?.error && (
          <Alert ref={summary} severity="error" tabIndex={-1} sx={{ mb: 2, scrollMarginTop: 16 }} data-testid="form-refusal">
            {[state.error === UNSENT ? messages.unsent : (messages.errors[state.error] ?? state.error), ...(state.fields.length > 0 ? [messages.fieldsIntro, state.fields.map((name) => messages.fields[name] ?? name).join(", ")] : [])].join(" ")}
          </Alert>
        )}
        {children}
      </RecallProvider>
    </form>
  );
}
