"use client";

import BirthDateField from "@/modules/registrations/ui/BirthDateField";
import { useRecall } from "@/shared/forms/recall";
import { FIRST_DAY, LAST_DAY } from "../domain/week";

export type DayFieldProps = {
  name: string;
  /** For a form that keeps no ids of its own (`RecallProvider`). */
  id?: string;
  label: string;
  /** `YYYY-MM-DD`, or "". */
  defaultValue: string;
  help?: string;
  locale: string;
  size?: "small" | "medium";
};

/**
 * The registration form's own box (§561, §578), for any day: the bounds are the calendar's, and the words under it are the day alone,
 * «Luni, 4 ianuarie 2027» — so the last day it takes stands where a race's day would, and no age is said. Filled again after a refusal (§315).
 */
export default function DayFieldIsland({ name, id, label, defaultValue, help, locale, size, words }: DayFieldProps & { words: { placeholder: string; unreadable: string; picker: string } }) {
  const recall = useRecall();
  const named = recall.named(name);
  return (
    <BirthDateField
      key={recall.generation}
      id={id ?? recall.idOf(name)}
      name={name}
      label={label}
      required
      defaultValue={recall.value(name) ?? defaultValue}
      error={named}
      errorText={named && recall.fieldError ? recall.fieldError : undefined}
      help={help}
      min={FIRST_DAY}
      max={LAST_DAY}
      eventDay={LAST_DAY}
      echoTemplate="{date}"
      locale={locale}
      placeholder={words.placeholder}
      unreadable={words.unreadable}
      tooYoung={words.unreadable}
      picker={{ label: words.picker }}
      autoComplete="off"
      size={size}
      fullWidth
    />
  );
}
