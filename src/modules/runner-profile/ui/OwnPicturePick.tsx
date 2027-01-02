"use client";

import FormHelperText from "@mui/material/FormHelperText";
import { useState, useTransition } from "react";
import { sendMemberPicture } from "@/modules/media/send-member-picture";
import { transportFailureOf } from "@/shared/forms/save-fallback";
import FilePickButton from "@/shared/ui/FilePickButton";

export type OwnPictureWords = Record<"pick" | "busy" | "kept" | "failed" | "tooMany" | "help", string>;

/** One's own picture, chosen, sent and put beside one's name at one press (§1196): a race's waits for the form's save, this one has no form. `has`: the page was drawn with one. */
export default function OwnPicturePick({ action, has, locale, words }: { /** Whether it was kept. */ action: (form: FormData) => Promise<boolean>; has: boolean; locale: string; words: OwnPictureWords }) {
  const [answer, setAnswer] = useState<"kept" | "failed" | "tooMany" | null>(null);
  const [busy, start] = useTransition();
  const put = (file: File) =>
    start(async () => {
      const sent = await sendMemberPicture(file);
      if (typeof sent === "string") return setAnswer(sent);
      const form = new FormData();
      form.set("uiLocale", locale);
      form.set("pictureAssetId", sent.assetId);
      try {
        setAnswer((await action(form)) ? "kept" : "failed");
      } catch (error) {
        if (!transportFailureOf(error)) throw error;
        setAnswer("failed");
      }
    });
  // Taken off since, it is no longer kept.
  const state = busy ? "busy" : answer === "kept" && !has ? "help" : (answer ?? "help");
  return (
    <>
      <FilePickButton label={words.pick} accept="image/jpeg,image/png,image/webp" disabled={busy} onPick={put} />
      <FormHelperText role="status" error={state === "failed" || state === "tooMany"} sx={{ flexBasis: "100%", order: 1, m: 0 }}>
        {words[state]}
      </FormHelperText>
    </>
  );
}
