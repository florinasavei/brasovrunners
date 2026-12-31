"use client";

import CheckIcon from "@mui/icons-material/Check";
import IosShareIcon from "@mui/icons-material/IosShare";
import { useState } from "react";
import { copyText } from "@/modules/content/member-codes/ui/copy-text";
import PressButton from "@/shared/ui/PressButton";
import type { Sending } from "../sent-workout";

const COPIED_FOR_MS = 4000;

/**
 * «Distribuie» on a workout (§1181): on a phone its own share sheet, on a computer the words and the link on the clipboard, said on the
 * button. `navigator.share` is called in the press itself, with nothing awaited before it (§140).
 */
export default function SendWorkout({ sending, label, named, copiedLabel }: { sending: Sending; label: string; named: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <PressButton
      icon={copied ? CheckIcon : IosShareIcon}
      variant="text"
      size="small"
      aria-label={copied ? copiedLabel : named}
      aria-live="polite"
      sx={{ gap: 1, px: 1.75, borderRadius: "22px" }}
      onClick={async () => {
        if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
          navigator.share(sending).catch(() => {
            /* the person closed the sheet; nothing to say */
          });
          return;
        }
        if ((await copyText(`${sending.text}\n${sending.url}`, null)) !== "copied") return;
        setCopied(true);
        window.setTimeout(() => setCopied(false), COPIED_FOR_MS);
      }}
      data-testid="send-workout"
    >
      {copied ? copiedLabel : label}
    </PressButton>
  );
}
