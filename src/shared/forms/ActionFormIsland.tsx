"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import { type CSSProperties, type FormEvent, type ReactNode, useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ConfirmDialog, { type ConfirmAnswer } from "@/shared/feedback/ConfirmDialog";
import {
  choiceAnswer,
  type ConfirmSpec,
  emailOptOutAnswer,
  emailOptOutFields,
  fillFromForm,
  optionAnswer,
  optionFields,
  pickConfirm,
  resolveAlso,
  resolveBodyCount,
  resolveChangedFields,
  resolveChangedRows,
  resolveEmailCount,
  resolvePlaceChanges,
  tickAnswer,
} from "@/shared/feedback/notice";
import { useToast } from "@/shared/feedback/toast-context";
import { openFoldsAround, REVEAL_EVENT } from "@/shared/ui/fold";
import { CONFIRM_CANCEL_EVENT } from "./confirm-cancel";
import { fieldId, type FormOutcome } from "./outcome";
import { RecallProvider } from "./recall";
import { describeSubmission, replayNatively, transportFailureOf } from "./save-fallback";
import SaveBlockedNotice from "./SaveBlockedNotice";

/**
 * Bring a box into view wherever it sits (§350): every closed fold around it opened, and the
 * language tab that holds it — if any — brought forward by the strip itself (`REVEAL_EVENT`
 * bubbles up to it). The event editor puts a box three folds and a tab deep, and a box the reader
 * cannot see is a box the browser cannot focus.
 */
export function revealField(element: HTMLElement | null): void {
  if (!element) return;
  openFoldsAround(element);
  element.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }));
}

/** What the summary says, already translated: a Server Component passes strings, never `t`. */
export type RefusalMessages = {
  /** `Admin.errors.<code>`, for every code an action can return. */
  errors: Readonly<Record<string, string>>;
  /** The label of every box the form can name, by its `name` attribute. */
  fields: Readonly<Record<string, string>>;
  /** "The fields to check:" — above the list of links. */
  fieldsIntro: string;
  /** "Check this field." — under a box the refusal named. */
  fieldError: string;
  /** "What you typed is still in the boxes." — the one sentence the owner asked for. */
  kept: string;
  /**
   * The same, after a CONFLICT: the boxes still hold what was typed, but "send again" would meet
   * the same stale version — the colleague's save has to be loaded first, so the sentence says
   * to copy what is needed before reloading.
   */
  keptConflict: string;
};

/**
 * The words a refused box is named by: the label under the exact name, then unindexed
 * (`event.schedule[].date`), then the panel the name belongs to (`event.bibDesign` for
 * `event.bibDesign.numberScale`), then the name. Shared with the editor's preview before saving
 * (§579), which names the boxes the save would refuse in the same words.
 */
export function fieldLabelOf(labels: Readonly<Record<string, string>>, name: string): string {
  const unindexed = name.replace(/\[\d+\]/g, "[]");
  for (const candidate of [name, unindexed]) if (labels[candidate]) return labels[candidate];
  const parts = unindexed.split(".");
  while (parts.length > 1) {
    parts.pop();
    const shorter = labels[parts.join(".")];
    if (shorter) return shorter;
  }
  return name;
}

export type ActionFormAction = (state: FormOutcome | null, form: FormData) => Promise<FormOutcome | null>;

export const REFUSAL_SUMMARY_ID = "form-refusal";

/**
 * A refusal's sentence with the action's words in its placeholders (`FormOutcome.errorValues`).
 *
 * The catalogue reaches this island raw (`refusalMessages` reads `t.raw("errors")`: a function
 * cannot cross from a Server Component), so `{age}` is still `{age}` here — the same template
 * the bulk bar and the photo uploader fill themselves. A placeholder the action did not fill is
 * left as it is rather than blanked, so a missing value is visible instead of a sentence with a
 * hole in it.
 */
function sentenceFor(template: string, values: Readonly<Record<string, string>> | undefined): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

/**
 * What a kept form holds between its presses (§315, §371, §436): the Server Action's outcome
 * (`useActionState`), the action as the browser runs it — a transport failure caught and offered the
 * simple way rather than thrown (§436) —, the generation islands key on, and the recall its boxes
 * read. `ActionFormIsland` holds it for the form it draws; `DetachedActionFormIsland` (§763) for a
 * form whose boxes are drawn inside another form's markup. One hook, so the two cannot drift.
 *
 * `form` is the `<form>` element's ref and `pressed` is called from its `submit` with the button
 * behind it: «Trimite pe calea simplă» sends the form again with that button.
 */
export function useKeptForm(action: ActionFormAction, fieldError: string, scope: string | undefined) {
  const form = useRef<HTMLFormElement>(null);
  // The button behind the last submit: «Trimite pe calea simplă» sends it again with the form (§436).
  const lastSubmitter = useRef<HTMLElement | null>(null);
  // The network refused the save; the simple way is offered, never taken on its own (§436).
  const [blocked, setBlocked] = useState(false);
  // The press that just ended never got its answer: its boxes are not to be emptied (§1185, below).
  const unanswered = useRef(false);

  /*
    The action as the browser runs it (§436). A transport failure is caught here, before React
    would throw it into the error boundary and take the form — and everything typed in it — off the
    page. It sends nothing: it returns the state as it was and draws the notice, whose button is the
    person's decision to send the form again (`sendSimple`).
  */
  const guardedAction: ActionFormAction = async (previous, data) => {
    unanswered.current = false;
    try {
      return await action(previous, data);
    } catch (error) {
      if (!transportFailureOf(error) || !form.current) throw error;
      unanswered.current = true;
      setBlocked(true);
      return previous;
    }
  };

  /*
    React empties a form when its action ends, whatever came of it (`form.reset()`): every box goes back to what the page
    gave it. After a refusal the page gives it the recalled value (§315); after a stopped save there is nothing to recall,
    so the boxes went back to how the page opened — under «Ce ai completat a rămas», and with «Trimite pe calea simplă»
    about to send them so (§1185). That one reset is called off, which keeps a chosen file too; a `reset` can be. Heard on
    the element itself: React runs it inside its own commit, when its handlers are deaf.
  */
  useEffect(() => {
    const element = form.current;
    const keep = (event: Event) => {
      if (unanswered.current) event.preventDefault();
      unanswered.current = false;
    };
    element?.addEventListener("reset", keep);
    return () => element?.removeEventListener("reset", keep);
  }, []);

  // The notice's button: the form as it stands now, with the button that was pressed.
  const sendSimple = useCallback(async (): Promise<boolean> => {
    const element = form.current;
    if (!element) return false;
    return replayNatively(describeSubmission(element, lastSubmitter.current));
  }, []);
  // A press: remember its button, and let it answer the old notice — offered again if this one is blocked too.
  const pressed = useCallback((submitter: HTMLElement | null) => {
    lastSubmitter.current = submitter;
    setBlocked(false);
  }, []);
  // The server renders the Server Action itself: that is what writes the no-JavaScript fields.
  const [state, formAction, pending] = useActionState(typeof window === "undefined" ? action : guardedAction, null);
  const toast = useToast();

  // "It worked" without a redirect: the notice, after the answer painted — never in the press.
  useEffect(() => {
    if (state?.notice) toast.show(state.notice);
  }, [state, toast]);

  // A number that changes with every answer, derived during render so the server and the
  // client agree on it: islands with state of their own key on it and re-mount from the
  // recalled values. The "storing information from previous renders" pattern from React's own
  // documentation, not an effect — an effect would paint the old values first.
  const [tracked, setTracked] = useState<{ state: FormOutcome | null; generation: number }>({ state, generation: 0 });
  if (tracked.state !== state) setTracked({ state, generation: tracked.generation + 1 });

  /*
    **One value per answer, not one per render (§371).** A press re-renders this component before
    anything is sent: `useActionState` marks its action pending the moment the form submits, in
    the same task as the press. A value built inline was a new object on that render, so every box
    that reads the recall — every `RecallField`, picker, select, rich-text editor and fold of the
    event editor, a few hundred MUI components — re-rendered too, for nothing: the answer had not
    changed. That was the whole of the owner's "blocked UI updates for 352ms" (1.5–2 s on a phone
    at 4× CPU), measured by `tests/e2e/perf/inp.spec.ts`. Memoised on what the value is made of,
    the press re-renders the buttons that show "Se salvează…" and nothing else; an answer from the
    server still changes it, and every box still re-mounts from the recalled values (§315).
  */
  const recall = useMemo(
    () => ({ values: state?.values ?? null, fields: state?.fields ?? [], generation: tracked.generation, fieldError, scope }),
    [state, tracked.generation, fieldError, scope],
  );

  return useMemo(
    () => ({ form, lastSubmitter, state, formAction, pending, blocked, sendSimple, pressed, recall }),
    [state, formAction, pending, blocked, sendSimple, pressed, recall],
  );
}

/**
 * The refusal's summary (§47): focusable, first above the boxes, naming each box as a link to it —
 * and, when it arrives, the boxes it names brought into view and the summary focused. Drawn by
 * `ActionFormIsland` first in its form, and by `DetachedFields` first above a detached form's boxes.
 */
export function RefusalSummary({ state, messages, scope }: { state: FormOutcome; messages?: RefusalMessages; scope?: string }) {
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!state.error) return;
    // The boxes the refusal names first, in order — a strip answers the first of a pass, so the
    // first named box's tab is the one on top (§350): the event editor's boxes start closed, and
    // a named box the reader cannot see is a refusal they cannot act on.
    for (const name of state.fields) revealField(document.getElementById(fieldId(name, scope)));
    // The folds around the form (§336): backoffice folds start closed, and an element in
    // a closed `<details>` cannot take focus. Normally the person opened it to press and it is
    // still open; this is for whatever closed it in between.
    openFoldsAround(summary.current);
    summary.current?.focus();
  }, [state, scope]);
  const labelOf = (name: string): string => fieldLabelOf(messages?.fields ?? {}, name);
  if (!state.error) return null;
  return (
    <Alert
      ref={summary}
      id={scope ? `${REFUSAL_SUMMARY_ID}-${scope}` : REFUSAL_SUMMARY_ID}
      severity="error"
      tabIndex={-1}
      sx={{ mb: 3, scrollMarginTop: 16 }}
      data-testid="form-refusal"
    >
      <AlertTitle>{sentenceFor(messages?.errors[state.error] ?? state.error, state.errorValues)}</AlertTitle>
      {state.fields.length > 0 && (
        <Box component="p" sx={{ m: 0 }}>
          {messages?.fieldsIntro}
        </Box>
      )}
      {state.fields.length > 0 && (
        <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
          {state.fields.map((name) => (
            <li key={name}>
              <Link
                href={`#${fieldId(name, scope)}`}
                color="inherit"
                // The box may be folded away or behind a tab: open its way before the
                // browser scrolls to the fragment (§350).
                onClick={() => revealField(document.getElementById(fieldId(name, scope)))}
              >
                {labelOf(name)}
              </Link>
            </li>
          ))}
        </Box>
      )}
      <Box component="p" sx={{ m: 0, mt: state.fields.length > 0 ? 1 : 0 }}>
        {state.error === "CONFLICT" ? messages?.keptConflict : messages?.kept}
      </Box>
    </Alert>
  );
}

/**
 * A backoffice form whose refusal comes back with every box still filled (`DECISIONS.md` §315).
 *
 * The one client island a form needs for this, and it holds one thing: the outcome the Server
 * Action returned. `useActionState` is what makes it work with JavaScript off — on a plain POST
 * the server runs the action and renders the page with the returned state, so the summary and
 * the recalled values are in the HTML — and with JavaScript on, the same state arrives without a
 * navigation, so the URL carries nothing (§14.5) and the browser stays where it was.
 *
 * The children are the page's own Server Components, rendered as they always were; the fields
 * among them read the recalled values through `RecallProvider`. A successful action redirects
 * from inside itself and this component never sees it.
 *
 * The summary is §47's: focusable, first in the form, naming each field as a link to its box.
 * A label for an indexed box (`event.schedule[2].date`) falls back to its unindexed name.
 *
 * ## Asking first, and saying it worked (§384)
 *
 * `confirm` puts the one `ConfirmDialog` in front of the submit: the `submit` event is caught,
 * the form as it stands is read (with the submitter, so a two-verb form asks the right question),
 * the first spec whose `when` conditions hold is shown, and nothing is sent until its button is
 * pressed — which calls `requestSubmit()` with the same submitter, so React's action receives
 * exactly the fields the first press would have. `preventDefault()` on the submit is what stops
 * React from running the action (`react-dom`'s form-action listener checks `defaultPrevented`).
 * A spec that matches nothing lets the submit through: the event save asks only when the notice
 * box is ticked or the status was set to cancelled. Without JavaScript there is no dialog and
 * the form posts, because every rule that matters is the server's (BR-REQ-060-01).
 *
 * A state the action *returns* with a `notice` reaches the toast provider from an effect, after
 * the answer painted (§371); an action that redirects flashes its notice instead (`flash.ts`).
 * A refusal is never a toast — it is the summary below.
 *
 * ## A save a network refused (§436)
 *
 * On the server this renders the Server Action itself, so React writes the hidden fields of the
 * no-JavaScript form. In the browser the action is wrapped: a failure of the *transport* — the call
 * never got an answer, or the answer was a proxy's block page rather than the action's
 * (`transportFailureOf`) — is caught and nothing is thrown: the boxes keep what was typed and
 * `SaveBlockedNotice` offers ONE button, «Trimite pe calea simplă», which sends the same form as a
 * plain browser POST (`replayNatively`) with the boxes as they stand and the button that was
 * pressed. Nothing is sent again on its own: a transport failure does not prove the server did not
 * run the action, and a cancel, an erase or a message sent twice happens twice (`save-fallback.ts`).
 * Anything else — a refusal (a returned state), a redirect, a server error — goes exactly where it
 * went before. `actionKey` is what the server wrapper (`ActionForm.tsx`) stamps so the page's HTML
 * can be searched for this form (`action-key.ts`).
 */
export default function ActionFormIsland({
  action,
  actionKey,
  messages,
  confirm,
  children,
  scope,
  ...formProps
}: {
  action: ActionFormAction;
  /** The Server Action's key (`actionKeyOf`), stamped by `ActionForm.tsx`; absent when it has none. */
  actionKey?: string;
  /**
   * The refusal summary's words. Absent on a form whose action never returns a refusal — a
   * button and hidden fields, which redirect with `?error=` as they always did — so a list of
   * fifty rows does not ship the error catalogue fifty times.
   */
  messages?: RefusalMessages;
  /** Ask before sending: one dialog, or the first of several whose `when` the form meets. */
  confirm?: ConfirmSpec | readonly ConfirmSpec[];
  children: ReactNode;
  /**
   * A prefix for the ids of this form's boxes and of its summary, for a form that shares its
   * page with another posting the same names (`fieldId`). Absent on a page with one form.
   */
  scope?: string;
  id?: string;
  className?: string;
  /** A form a "⋮" menu submits by id: rendered, never seen. */
  hidden?: boolean;
  style?: CSSProperties;
  "data-testid"?: string;
}) {
  // The outcome, the guarded action, the blocked save's notice and the recall (`useKeptForm`).
  const { form, state, formAction, blocked, sendSimple, pressed, recall } = useKeptForm(action, messages?.fieldError ?? "", scope);

  // The question on screen, with the button that asked it — the submitter, replayed on "yes".
  const [asking, setAsking] = useState<{ spec: ConfirmSpec; submitter: HTMLElement | null } | null>(null);
  // The email's answers' fields (§976): drawn below as hidden `on`, so a press posts the field whichever question it met.
  const optOutFields = useMemo(() => emailOptOutFields(confirm), [confirm]);
  // The questions' optional boxes (§956, `ConfirmSpec.option`): each a hidden input the page drew empty, answered `on` or empty.
  const optionalFields = useMemo(() => optionFields(confirm), [confirm]);
  // The one submit that follows a "yes": let it through, then ask again next time.
  const confirmed = useRef(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // The button behind this press, and a new press answers the old notice (§436).
    pressed(((event.nativeEvent as SubmitEvent).submitter ?? null) as HTMLElement | null);
    if (!confirm) return;
    if (confirmed.current) {
      confirmed.current = false;
      return;
    }
    const element = event.currentTarget;
    const submitter = ((event.nativeEvent as SubmitEvent).submitter ?? null) as HTMLElement | null;
    // A press let through unasked sends the person's email (§976): no earlier question's «… fără email» rides along —
    // and it is the narrower press (§956): no earlier question's optional tick rides along either.
    const unasked = () => {
      for (const field of optOutFields) {
        const input = element.elements.namedItem(field);
        if (input instanceof HTMLInputElement) input.value = "on";
      }
      for (const field of optionalFields) {
        const input = element.elements.namedItem(field);
        if (input instanceof HTMLInputElement) input.value = "";
      }
    };
    let data: FormData;
    try {
      data = submitter ? new FormData(element, submitter) : new FormData(element);
    } catch {
      data = new FormData(element);
    }
    const spec = pickConfirm(confirm, (field) => {
      const value = data.get(field);
      return typeof value === "string" ? value : null;
    });
    if (!spec) return unasked();
    const valuesOf = (field: string) => data.getAll(field).filter((value): value is string => typeof value === "string");
    // A body that counts the ticks (§532): with none ticked, nothing to ask — the server refuses.
    const ticked = resolveBodyCount(spec, valuesOf);
    if (!ticked) return unasked();
    // A body naming the fields the press changes (§645): none changed, nothing to ask — the server says so.
    const named = resolveChangedFields(ticked, (field) => {
      const value = data.get(field);
      return typeof value === "string" ? value : null;
    });
    if (!named) return unasked();
    const valueOf = (field: string) => {
      const value = data.get(field);
      return typeof value === "string" ? value : null;
    };
    // A form of many rows (§1047, «Salvează tot clasamentul»): the rows the press changes, a line each; none changed, nothing to ask.
    const rowed = resolveChangedRows(named, valueOf, data.keys());
    if (!rowed) return unasked();
    // The event editor's place settings (§914): each change and what it does; none changed, a dialog only for them asks nothing.
    const placed = resolvePlaceChanges(rowed, valueOf);
    if (!placed) return unasked();
    event.preventDefault();
    // A series save's email line, summed over the dates ticked at this press (§384); the lines of a typed list counted.
    const counted = resolveEmailCount(placed, valuesOf);
    // The quieter lines true of this press alone: the offers a raised capacity sends, the window's re-sent links.
    const said = resolveAlso(counted, valueOf);
    // A list's chosen line, in the words the screen shows: «Termen nou: joi, 19 nov., 14:42.» («La retrimitere»).
    const chosenOf = (field: string) => {
      const list = element.elements.namedItem(field);
      return list instanceof HTMLSelectElement ? (list.selectedOptions[0]?.textContent ?? null) : null;
    };
    // A typed value named in the sentence (§511): «Limita nouă: 100 ore-CU.», «Pleacă 1 email către {firstName} {lastName}…».
    const resolved = fillFromForm(said, valueOf, chosenOf);
    setAsking({ spec: resolved, submitter });
  };

  const answer = (which: "confirm" | "alternative", given: ConfirmAnswer) => {
    const pending = asking;
    setAsking(null);
    const element = form.current;
    if (!pending || !element) return;
    const write = (field: string, value: string) => {
      const input = element.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.value = value;
    };
    // A two-way question (§540): the answer is the hidden field's value, set before the form is sent.
    const chosen = choiceAnswer(pending.spec, which);
    if (chosen) write(chosen.field, chosen.value);
    // A box ticked in the dialog (§888): its hidden input carries the tick to the action; the dialog let nothing through unticked.
    const ticked = which === "confirm" ? tickAnswer(pending.spec) : null;
    if (ticked) write(ticked.field, ticked.value);
    // The email's answer (§976): every opt-out of this form back to `on`, then this question's — «… fără email» `off` —, so a
    // dialog without the choice (the club's refusal, which always tells the person) never sends an earlier press's «fără email».
    for (const field of optOutFields) write(field, "on");
    const optedOut = emailOptOutAnswer(pending.spec, given.emailOff);
    if (optedOut) write(optedOut.field, optedOut.value);
    // The question's optional box (§956): every such field of this form back to empty, then this question's answer —
    // `on` only when the reader ticked it and confirmed, so an earlier press's tick never widens this one.
    for (const field of optionalFields) write(field, "");
    const optional = optionAnswer(pending.spec, which === "confirm" && given.optionOn);
    if (optional) write(optional.field, optional.value);
    confirmed.current = true;
    // The same submitter, so a button's own `formAction` and `name=value` still travel (§287).
    const button = pending.submitter;
    const ownButton = (button instanceof HTMLButtonElement || button instanceof HTMLInputElement) && button.form === element;
    if (ownButton) element.requestSubmit(button);
    else element.requestSubmit();
  };

  // «Anulează»: nothing is sent, and a control that changed before the question — the «Lista ascunsă»
  // radio (§647) — hears it on the form and shows the server's state again.
  const cancelAsking = () => {
    setAsking(null);
    form.current?.dispatchEvent(new Event(CONFIRM_CANCEL_EVENT));
  };

  /*
    A required box inside a closed fold or behind a hidden tab (§350): the browser fires
    `invalid` on each box it refuses and then focuses the first — which it cannot do while the box
    is out of view. Caught here, during the event, before the browser looks for something to
    focus: the same moment `LocaleTabPanels` has always used for its own tabs.
  */
  const onInvalidCapture = (event: FormEvent<HTMLFormElement>) => {
    revealField(event.target as HTMLElement);
  };

  return (
    // `data-action-key` and `data-action-form` are `ACTION_KEY_ATTRIBUTE` and `ACTION_FORM_ATTRIBUTE` (§436).
    <form ref={form} action={formAction} {...formProps} data-action-key={actionKey} data-action-form="" onInvalidCapture={onInvalidCapture} onSubmit={onSubmit}>
      <RecallProvider value={recall}>
        {blocked && <SaveBlockedNotice onSend={sendSimple} />}
        {state?.error && <RefusalSummary state={state} messages={messages} scope={scope} />}
        {children}
      </RecallProvider>
      {/* The email's choice: `on` as drawn — and as posted without JavaScript, which asks nothing — until «… fără email» says `off`. */}
      {optOutFields.map((field) => (
        <input key={field} type="hidden" name={field} defaultValue="on" />
      ))}
      {/* The question, drawn only while it is asked: fifty hidden row forms cost no dialog DOM. */}
      {asking && (
        <ConfirmDialog
          spec={asking.spec}
          open
          onCancel={cancelAsking}
          onConfirm={(given) => answer("confirm", given)}
          // A two-way question (§540): the quiet answer beside the primary one, never on Enter.
          alternative={asking.spec.choice ? { label: asking.spec.choice.alternativeLabel, onClick: (given) => answer("alternative", given) } : null}
        />
      )}
    </form>
  );
}
