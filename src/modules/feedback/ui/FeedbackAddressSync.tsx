"use client";

import { useEffect } from "react";
import { readTypedDate } from "@/shared/forms/pickers/wall-values";
import { ADDRESS_QUERY } from "../domain/event-picker";
import { writeChoiceToAddress } from "./feedback-address";

/**
 * Writes the event and the day a person picks into the address (§716): the event's native select, when the
 * list is short or before the filtering island runs, and the day's box, typed day first (§1185). It draws
 * nothing: two listeners on the form it sits in. The filtering island writes its own choice.
 */
export default function FeedbackAddressSync({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const onChange = ({ target }: Event) => {
      if (target instanceof HTMLSelectElement && target.name === "event") writeChoiceToAddress({ [ADDRESS_QUERY.event]: target.value });
    };
    // `input`, which the box's mask and its calendar both send; a half-typed day is no choice yet.
    const onInput = ({ target }: Event) => {
      if (!(target instanceof HTMLInputElement) || target.name !== "date") return;
      const day = readTypedDate(target.value);
      if (day || target.value === "") writeChoiceToAddress({ [ADDRESS_QUERY.date]: day });
    };
    form.addEventListener("change", onChange);
    form.addEventListener("input", onInput);
    return () => {
      form.removeEventListener("change", onChange);
      form.removeEventListener("input", onInput);
    };
  }, [formId]);
  return null;
}
