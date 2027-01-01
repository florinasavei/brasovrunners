"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { prepareImageUpload } from "@/modules/media/browser-shrink";
import GalleryPicker, { type GalleryPickerLabels, type StoredPicture } from "@/modules/media/ui/GalleryPicker";
import ImageQualityChoice, { type ImageQualityLabels, useImageQuality } from "@/modules/media/ui/ImageQualityChoice";
import {
  type ChosenFacts,
  type ChosenFactsLabels,
  chosenFactsOf,
  describeChosenImage,
  describeStoredImage,
  type StoredFacts,
  type StoredFactsLabels,
} from "@/modules/media/ui/stored-facts";
import UploadProgress, { useUploadRun } from "@/modules/media/ui/UploadProgress";
import { ACTION_ICONS } from "@/shared/ui/action-icons";

// A client island, so it makes the element itself (§318).
const UploadGlyph = ACTION_ICONS.upload;
const GalleryGlyph = ACTION_ICONS.gallery;
const EditGlyph = ACTION_ICONS.edit;

/**
 * Photos in, from a phone. A client island because only the browser can shrink a 3–8 MB photo
 * below Vercel's 4.5 MB request limit before sending (`browser-shrink.ts`, §176); one request per
 * photo. The server re-checks and builds its own ladder (§414). The quality choice (§414, §437) is
 * remembered for the session. Without JavaScript the control does nothing.
 */
export default function PhotoUploader({
  uploadUrl,
  albumId,
  onGooglePhotos,
  labels,
}: {
  uploadUrl: string;
  /** The album (§485): its picker offers «Acest album» beside «Toate». */
  albumId: string;
  /** The album is a link to Google Photos and holds no photo of its own (§1050, §1142): it opens on that answer. */
  onGooglePhotos: boolean;
  labels: {
    choose: string;
    uploading: string;
    done: string;
    failed: string;
    quality: ImageQualityLabels;
    /** «Unde stau pozele» (§1142): on the site, or in an album of their own on Google Photos. */
    place: { legend: string; here: string; google: string; note: string; goToLink: string };
    chosen: ChosenFactsLabels;
    stored: StoredFactsLabels;
    /** «Din galerie» (§485) words, raw with `{name}`. */
    fromGallery: string;
    gallery: GalleryPickerLabels;
    galleryAdded: string;
    galleryAlready: string;
    galleryFailed: string;
  };
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  /** The pictures added from the gallery in this sitting, marked in the picker; and what the last press did. */
  const [added, setAdded] = useState<string[]>([]);
  const [galleryNote, setGalleryNote] = useState<{ text: string; failed: boolean } | null>(null);

  /** A stored picture into this album via the upload route (§485); the picker stays open. */
  async function addFromGallery(picture: StoredPicture) {
    const body = new FormData();
    body.append("assetId", picture.id);
    try {
      const response = await fetch(uploadUrl, { method: "POST", body });
      if (!response.ok) throw new Error(String(response.status));
      const answer = (await response.json()) as { added?: boolean };
      setAdded((list) => (list.includes(picture.id) ? list : [...list, picture.id]));
      setGalleryNote({ text: (answer.added ? labels.galleryAdded : labels.galleryAlready).replace("{name}", picture.name), failed: false });
      router.refresh();
    } catch {
      setGalleryNote({ text: labels.galleryFailed.replace("{name}", picture.name), failed: true });
    }
  }
  const { run, busy, start } = useUploadRun();
  const [lastStored, setLastStored] = useState<StoredFacts | null>(null);
  /** The photo going up now, or the last one (§437). */
  const [lastChosen, setLastChosen] = useState<ChosenFacts | null>(null);
  const [quality, setQuality] = useImageQuality();
  const [google, setGoogle] = useState(onGooglePhotos);

  /** The album's own field, in the form below: the link is saved there, with the rest of the album. */
  function goToLink() {
    const field = document.querySelector<HTMLInputElement>('input[name="externalUrl"]');
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  }

  async function upload(files: FileList) {
    setLastChosen(null);
    await start(Array.from(files), async (file) => {
      // Cleared per file, so a failed file never shows the previous one's facts (§495).
      setLastStored(null);
      const body = new FormData();
      // Named after the original, so the server records the original name (§414, §437).
      const prepared = await prepareImageUpload(file, quality, (chosen) => setLastChosen({ name: file.name, chosen }));
      setLastChosen(chosenFactsOf(file.name, prepared));
      body.append("file", prepared.blob, file.name.replace(/\.[^.]+$/, "") + ".webp");
      body.append("originalFilename", file.name);
      body.append("quality", quality);
      const response = await fetch(uploadUrl, { method: "POST", body });
      if (!response.ok) return false;
      const answer = (await response.json()) as { stored?: StoredFacts };
      if (answer.stored) setLastStored(answer.stored);
      return true;
    });
    if (inputRef.current) inputRef.current.value = "";
    // Re-render the Server Component page with the new photos.
    router.refresh();
  }

  return (
    <Box>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        id="photo-upload"
        style={{ display: "none" }}
        onChange={(event) => {
          if (event.target.files && event.target.files.length > 0) void upload(event.target.files);
        }}
      />
      <FormControl component="fieldset" disabled={busy} data-testid="album-place" sx={{ minWidth: 0, mb: 1 }}>
        <FormLabel component="legend" sx={{ typography: "body2", fontWeight: 600 }}>
          {labels.place.legend}
        </FormLabel>
        {/* No `name`, as the quality's: nothing rides along with the album's form. The whole row is the target (BR-REQ-041-01 criterion 6). */}
        <RadioGroup row value={google ? "google" : "here"} onChange={(event) => setGoogle(event.target.value === "google")}>
          <FormControlLabel value="here" control={<Radio size="small" />} label={labels.place.here} sx={{ minHeight: 44, mr: 2 }} />
          <FormControlLabel value="google" control={<Radio size="small" />} label={labels.place.google} sx={{ minHeight: 44, mr: 2 }} />
        </RadioGroup>
      </FormControl>
      {google && (
        <Box data-testid="album-google-photos">
          <Typography variant="body2" sx={{ mb: 1 }}>
            {labels.place.note}
          </Typography>
          <Button variant="contained" onClick={goToLink} startIcon={<EditGlyph fontSize="small" />} sx={{ minHeight: 44 }}>
            {labels.place.goToLink}
          </Button>
        </Box>
      )}
      <Box sx={{ display: google ? "none" : "flex", flexWrap: "wrap", alignItems: "flex-start", columnGap: 3, rowGap: 1 }}>
        <Button component="label" htmlFor="photo-upload" variant="contained" disabled={busy} startIcon={<UploadGlyph fontSize="small" />} sx={{ minHeight: 44 }}>
          {labels.choose}
        </Button>
        <Button
          variant="outlined"
          disabled={busy}
          aria-expanded={galleryOpen}
          onClick={() => setGalleryOpen((open) => !open)}
          startIcon={<GalleryGlyph fontSize="small" />}
          sx={{ minHeight: 44 }}
        >
          {labels.fromGallery}
        </Button>
        <ImageQualityChoice value={quality} onChange={setQuality} labels={labels.quality} disabled={busy} />
      </Box>
      {galleryOpen && !google && (
        <Box sx={{ mt: 1.5, border: 1, borderColor: "divider", borderRadius: 1, maxWidth: 640 }}>
          <GalleryPicker onPick={(picture) => void addFromGallery(picture)} onClose={() => setGalleryOpen(false)} picked={added} scope={{ kind: "album", id: albumId }} opensHere={false} labels={labels.gallery} testId="album-gallery-picker" />
        </Box>
      )}
      {galleryNote && (
        <Typography variant="body2" color={galleryNote.failed ? "error" : "text.secondary"} sx={{ mt: 0.5 }} aria-live="polite" data-testid="album-gallery-note">
          {galleryNote.text}
        </Typography>
      )}
      {run && (
        <UploadProgress run={run} labels={labels}>
          {lastChosen && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-testid="photo-chosen">
              {describeChosenImage(lastChosen, labels.chosen, document.documentElement.lang || "ro")}
            </Typography>
          )}
          {!busy && lastStored && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-testid="photo-stored">
              {describeStoredImage(lastStored, labels.stored, document.documentElement.lang || "ro")}
            </Typography>
          )}
        </UploadProgress>
      )}
    </Box>
  );
}
