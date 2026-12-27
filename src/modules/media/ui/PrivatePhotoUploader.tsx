"use client";

import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MAX_ORIGINAL_BYTES } from "@/modules/media/limits";
import GlyphButton from "@/shared/ui/GlyphButton";
import UploadProgress, { type UploadProgressLabels, useUploadRun } from "./UploadProgress";

/**
 * Photos into «Poze private» (§1145), each file sent as it is: nothing is drawn smaller first, which is what the gallery's own uploader is
 * for. On the list the album is typed here — one that exists takes them beside its others — and its page opens once all are in.
 */
export default function PrivatePhotoUploader({
  album,
  albumsHref,
  labels,
}: {
  /** The album that is open; null on the list. */
  album: string | null;
  albumsHref: string;
  labels: UploadProgressLabels & { choose: string; albumName: string; albumNameHelp: string; albumNameFirst: string };
}) {
  const router = useRouter();
  const files = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [nameless, setNameless] = useState(false);
  const { run, busy, start } = useUploadRun();

  function choose() {
    const named = album !== null || name.trim() !== "";
    setNameless(!named);
    if (named) files.current?.click();
    else nameField.current?.focus();
  }

  async function upload(chosen: File[]) {
    // The album as the server wrote it: what was typed, without what an address cannot carry.
    let kept: string | null = null;
    const failed = await start(chosen, async (file) => {
      if (file.size > MAX_ORIGINAL_BYTES) return false;
      const response = await fetch(`/api/admin/private-photos?${new URLSearchParams({ album: album ?? name, photo: file.name })}`, { method: "POST", body: file });
      if (response.ok) kept = ((await response.json()) as { album: string }).album;
      return response.ok;
    });
    if (files.current) files.current.value = "";
    if (album === null && kept !== null && failed.length === 0) router.push(`${albumsHref}?${new URLSearchParams({ album: kept })}`);
    else router.refresh();
  }

  return (
    <Box>
      {album === null && (
        <TextField
          inputRef={nameField}
          label={labels.albumName}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={nameless}
          helperText={nameless ? labels.albumNameFirst : labels.albumNameHelp}
          disabled={busy}
          fullWidth
          sx={{ mb: 1.5, maxWidth: 480, display: "block" }}
          slotProps={{ htmlInput: { maxLength: 80 } }}
        />
      )}
      <input
        ref={files}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        style={{ display: "none" }}
        onChange={(event) => {
          if (event.target.files && event.target.files.length > 0) void upload(Array.from(event.target.files));
        }}
      />
      <GlyphButton icon="upload" variant="contained" disabled={busy} onClick={choose} sx={{ minHeight: 44 }}>
        {labels.choose}
      </GlyphButton>
      {run && <UploadProgress run={run} labels={labels} />}
    </Box>
  );
}
