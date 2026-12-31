"use client";

import CheckIcon from "@mui/icons-material/Check";
import IosShareIcon from "@mui/icons-material/IosShare";
import { useState } from "react";
import { copyText } from "@/modules/content/member-codes/ui/copy-text";
import PressButton from "@/shared/ui/PressButton";

/** What leaves: a title for the sheet, the words, and the address they end with. */
export type Sending = { title: string; text: string; url: string };

const COPIED_FOR_MS = 4000;

/**
 * «Distribuie» on a workout or on a plan (§1181, §1182): on a phone its own share sheet, on a computer the words and the link on the clipboard, said on the
 * button. `navigator.share` is called in the press itself, with nothing awaited before it (§140).
 */
export default function SendButton({ sending, label, named, copiedLabel, variant = "text" }: { sending: Sending; label: string; named: string; copiedLabel: string; variant?: "text" | "outlined" }) {
  const [copied, setCopied] = useState(false);
  return (
    <PressButton
      icon={copied ? CheckIcon : IosShareIcon}
      variant={variant}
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
      data-testid="send"
    >
      {copied ? copiedLabel : label}
    </PressButton>
  );
}
