"use client";

import CheckIcon from "@mui/icons-material/Check";
import IosShareIcon from "@mui/icons-material/IosShare";
import Box from "@mui/material/Box";
import { useState } from "react";
import { copyText } from "@/modules/content/member-codes/ui/copy-text";
import PressButton from "@/shared/ui/PressButton";

/** What leaves: a title for the sheet, the words, and the address they end with. */
export type Sending = { title: string; text: string; url: string };

const COPIED_FOR_MS = 4000;

const LINK_BOX_SX = { flex: "1 0 100%", width: 1, minWidth: 0, minHeight: 44, px: 1.5, border: 1, borderColor: "divider", borderRadius: "12px", bgcolor: "background.paper", color: "text.primary", font: "inherit", fontSize: "1rem", textOverflow: "ellipsis" } as const;

/**
 * «Distribuie» on a workout or on a plan (§1181, §1182): on a phone its own share sheet, on a computer the words and the link on the clipboard, said on the
 * button. `navigator.share` is called in the press itself, with nothing awaited before it (§140). Either way the link then stands under the
 * button (§1189; the owner: «să-mi arăți link-ul, nu doar să copiezi!»), in a box that selects all of it at a touch.
 */
export default function SendButton({ sending, label, named, tip, copiedLabel, linkLabel, variant = "text" }: { sending: Sending; label: string; named: string; tip?: string; copiedLabel: string; linkLabel: string; variant?: "text" | "outlined" }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <>
      <PressButton
        icon={copied ? CheckIcon : IosShareIcon}
        variant={variant}
        size="small"
        aria-label={copied ? copiedLabel : named}
        title={tip}
        aria-live="polite"
        sx={{ gap: 1, px: 1.75, borderRadius: "22px" }}
        onClick={async () => {
          setShown(true);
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
      {/* Drawn from the start and hidden: a press adds no style to the page (§371). */}
      <Box component="input" type="text" readOnly hidden={!shown} value={sending.url} aria-label={linkLabel} onFocus={(event) => event.currentTarget.select()} sx={LINK_BOX_SX} data-testid="send-link" />
    </>
  );
}
