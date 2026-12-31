"use client";

import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import Button from "@mui/material/Button";

/** The file picker as a button, for a public page: its input inside, in the reader's language and reached by the keyboard. The backoffice has `GlyphButton htmlFor`. */
export default function FilePickButton({ label, accept, disabled, onPick }: { label: string; accept: string; disabled?: boolean; onPick: (file: File) => void }) {
  return (
    <Button component="label" variant="outlined" disabled={disabled} startIcon={<AddPhotoAlternateIcon />} sx={{ minHeight: 44, "&:focus-within": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 } }}>
      {label}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // The same file may be chosen again after a failure.
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
    </Button>
  );
}
