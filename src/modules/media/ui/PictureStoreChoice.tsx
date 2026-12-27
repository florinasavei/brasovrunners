"use client";

import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import { useId, useSyncExternalStore } from "react";
import { DEFAULT_PICTURE_STORE, PICTURE_STORES, parsePictureStore, type PictureStore } from "../picture-store";

/**
 * «Unde se păstrează: Cloudflare / Azure» beside an event's and an album's uploads (§1142), the twin of the quality choice next to it
 * (`ImageQualityChoice`): made where the picture is chosen, remembered until the tab is closed, one for every uploader on the page.
 * An album offers a third, «Google Photos», which uploads nothing: the uploader draws it.
 */
const SESSION_KEY = "br.pictureStore";
let inMemory: PictureStore = DEFAULT_PICTURE_STORE;
/** False once a write has thrown: what the browser holds is then older than the choice just made. */
let sessionWorks = true;
const listeners = new Set<() => void>();

/** Read at the press, for a handler kept from the first render (the text editor's paste and drop). */
export function readRememberedStore(): PictureStore {
  if (!sessionWorks) return inMemory;
  try {
    return parsePictureStore(window.sessionStorage.getItem(SESSION_KEY) ?? inMemory) ?? inMemory;
  } catch {
    return inMemory;
  }
}

export function rememberStore(next: PictureStore): void {
  inMemory = next;
  try {
    window.sessionStorage.setItem(SESSION_KEY, next);
    sessionWorks = true;
  } catch {
    sessionWorks = false;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type PictureStoreLabels = Record<PictureStore, string> & {
  legend: string;
  help: string;
  /** False while this environment has no container on Azure: the choice is greyed and `help` says why. */
  azureReady: boolean;
};

/** Where an upload goes: Cloudflare wherever the choice is not offered, or Azure is not ready, whatever was remembered. */
export function storeOfUpload(labels: PictureStoreLabels | undefined): PictureStore {
  return labels?.azureReady ? readRememberedStore() : DEFAULT_PICTURE_STORE;
}

export function usePictureStore(labels: PictureStoreLabels | undefined): PictureStore {
  const remembered = useSyncExternalStore(subscribe, readRememberedStore, () => DEFAULT_PICTURE_STORE);
  return labels?.azureReady ? remembered : DEFAULT_PICTURE_STORE;
}

export const GOOGLE_PHOTOS = "google";

export default function PictureStoreChoice({
  labels,
  disabled = false,
  google,
}: {
  labels: PictureStoreLabels;
  disabled?: boolean;
  /** An album's third answer: its photos are on Google Photos. */
  google?: { label: string; chosen: boolean; onChoose: (chosen: boolean) => void };
}) {
  const helpId = useId();
  const store = usePictureStore(labels);
  const radio = (value: string, label: string, off = false) => (
    // The whole row is the target (BR-REQ-041-01 criterion 6).
    <FormControlLabel key={value} value={value} control={<Radio size="small" />} label={label} disabled={disabled || off} sx={{ minHeight: 44, mr: 2 }} />
  );
  return (
    <FormControl component="fieldset" disabled={disabled} data-testid="picture-store" sx={{ minWidth: 0 }}>
      <FormLabel component="legend" sx={{ typography: "body2", fontWeight: 600 }}>
        {labels.legend}
      </FormLabel>
      {/* No `name`, as the quality's: each group is its own, and nothing rides along with the editor's form. */}
      <RadioGroup
        row
        value={google?.chosen ? GOOGLE_PHOTOS : store}
        aria-describedby={helpId}
        onChange={(event) => {
          const value = event.target.value;
          google?.onChoose(value === GOOGLE_PHOTOS);
          const next = value === GOOGLE_PHOTOS ? null : parsePictureStore(value);
          if (next) rememberStore(next);
        }}
      >
        {PICTURE_STORES.map((value) => radio(value, labels[value], value === "azure" && !labels.azureReady))}
        {google && radio(GOOGLE_PHOTOS, google.label)}
      </RadioGroup>
      <FormHelperText id={helpId} sx={{ mx: 0 }}>
        {labels.help}
      </FormHelperText>
    </FormControl>
  );
}
