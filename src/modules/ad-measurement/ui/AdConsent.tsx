"use client";

import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { usePathname } from "next/navigation";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import SubmitButton from "@/shared/ui/SubmitButton";
import { adTagAllowedOn } from "../domain/pages";
import { AD_CHOICE_EVENT, type AdConsentAnswer, ensureAdTag, readAdConsent, withdrawAdTag, writeAdConsent } from "./ad-tag";

/** The banner's own news: an answer given in this tab, which `storage` events never carry. */
const ANSWER_EVENT = "br:ad-consent";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(ANSWER_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(ANSWER_EVENT, onChange);
  };
}

type Words = { label: string; text: string; privacy: string; accept: string; refuse: string };

/**
 * The consent banner for the club's Google Ads measurement (§1111), drawn by the layout only while `GOOGLE_ADS_TAG_ID` is set
 * and the privacy notice in force names `{{adMeasurement}}`.
 *
 * Asked once, on a page where the tag may load (`adTagAllowedOn`): «Refuz» and «Accept» side by side, the same size, so
 * refusing is as easy as accepting, and the privacy notice one press away. Under «Accept» Google's tag loads on every page
 * where it may; under «Refuz», or with no answer, nothing does. The footer's «Cookie-uri și reclame» opens it again
 * (`AdChoiceLink`). Nothing is drawn on the server: the answer lives in the browser, and a banner drawn for everybody and
 * taken away after hydration would flash at the visitors who already answered.
 */
export default function AdConsent({ tagId, privacyHref, words }: { tagId: string; privacyHref: string; words: Words }) {
  const pathname = usePathname();
  const allowed = adTagAllowedOn(pathname);
  const answer = useSyncExternalStore(subscribe, readAdConsent, () => "unknown" as const);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(AD_CHOICE_EVENT, open);
    return () => window.removeEventListener(AD_CHOICE_EVENT, open);
  }, []);

  useEffect(() => {
    if (allowed && answer === "granted") ensureAdTag(tagId);
  }, [allowed, answer, tagId]);

  if (!allowed || answer === "unknown" || (answer !== null && !reopened)) return null;

  const choose = (next: AdConsentAnswer) => {
    writeAdConsent(next);
    if (next === "denied") withdrawAdTag();
    setReopened(false);
    window.dispatchEvent(new Event(ANSWER_EVENT));
  };
  const answerWith = (event: FormEvent<HTMLFormElement>, next: AdConsentAnswer) => {
    event.preventDefault();
    choose(next);
  };

  return (
    <Paper
      component="section"
      role="region"
      aria-label={words.label}
      elevation={6}
      data-testid="ad-consent"
      sx={{ position: "fixed", insetInline: 8, bottom: 8, zIndex: 1300, mx: "auto", maxWidth: 640, p: 2 }}
    >
      <Stack spacing={1.5}>
        <Box>
          {/*
            A block for each line of the text, never one paragraph (§1147). The note is drawn after the page's scripts, and as one
            paragraph it was the largest text on a phone's screen: a browser, and Google's speed score with it, then counts the page
            as shown only when the note is, 4 seconds in on a slow phone instead of 0.9.
          */}
          {words.text.split("\n").map((line) => (
            <Typography key={line} variant="body2">
              {line}
            </Typography>
          ))}
          <MuiLink href={privacyHref} variant="body2">
            {words.privacy}
          </MuiLink>
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "flex-end" }}>
          {/*
            The house's SubmitButton (§694), each in a form of its own that answers in the browser and posts nothing; its two
            glyphs imported by name, never the backoffice registry (`action-icons.ts` stays off public pages, §318).
          */}
          <form data-testid="ad-consent-refuse" onSubmit={(event) => answerWith(event, "denied")}>
            <SubmitButton label={words.refuse} pendingLabel={words.refuse} glyph={CloseIcon} variant="outlined" />
          </form>
          <form data-testid="ad-consent-accept" onSubmit={(event) => answerWith(event, "granted")}>
            <SubmitButton label={words.accept} pendingLabel={words.accept} glyph={CheckIcon} variant="outlined" />
          </form>
        </Box>
      </Stack>
    </Paper>
  );
}
