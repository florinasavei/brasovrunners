"use client";

import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { type ChangeEvent, useState } from "react";
import GlyphButton from "@/shared/ui/GlyphButton";

/** The file input's id: the button is a label for it, so it opens the picker with no script. */
const ARCHIVE_FILE_ID = "pr-kit-logo-archive";

/**
 * «Încarcă arhiva logo-ului» (§1096): the house's picker (`ImportFilePicker`) — `GlyphButton` as a label for a hidden file input —
 * and the form's one submit, posting the zip to `/api/admin/pr-kit/logo-archive`. The form posts with scripts off too; the chosen
 * file's name under the button is the only thing that needs a script. The page draws it for the Administrators alone, and the
 * route asserts it again.
 */
export default function LogoArchiveUpload({
  locale,
  words,
}: {
  locale: string;
  words: { choose: string; chooseAgain: string; none: string; submit: string };
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  function onChoose(event: ChangeEvent<HTMLInputElement>) {
    setFileName(event.target.files?.[0]?.name ?? null);
  }
  return (
    <Stack component="form" method="post" action="/api/admin/pr-kit/logo-archive" encType="multipart/form-data" spacing={1} sx={{ alignItems: "flex-start" }} data-testid="pr-kit-logo-upload">
      <input type="hidden" name="locale" value={locale} />
      <GlyphButton htmlFor={ARCHIVE_FILE_ID} icon="upload" variant="outlined" sx={{ minHeight: 44 }}>
        {fileName ? words.chooseAgain : words.choose}
        <input id={ARCHIVE_FILE_ID} type="file" name="archive" accept=".zip,application/zip" hidden onChange={onChoose} data-testid="pr-kit-logo-archive" />
      </GlyphButton>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
        {fileName ?? words.none}
      </Typography>
      <GlyphButton type="submit" icon="save" variant="contained" sx={{ minHeight: 44 }}>
        {words.submit}
      </GlyphButton>
    </Stack>
  );
}
