"use client";

import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { type ChangeEvent, useState } from "react";
import { type FixedPreset, presetCrop } from "@/modules/content/rich-text/domain/picture-frame";
import type { ImageCrop } from "@/modules/content/rich-text/domain/schema";
import ImageCropBox, { type ImageCropLabels } from "@/modules/content/rich-text/ui/ImageCropBox";
import GalleryPicker, { type GalleryPickerLabels } from "@/modules/media/ui/GalleryPicker";
import ImageQualityChoice, { type ImageQualityLabels, useImageQuality } from "@/modules/media/ui/ImageQualityChoice";
import {
  type ChosenFacts,
  type ChosenFactsLabels,
  describeChosenImage,
  describeStoredImage,
  type StoredFacts,
  type StoredFactsLabels,
} from "@/modules/media/ui/stored-facts";
import PictureStoreChoice, { type PictureStoreLabels, storeOfUpload } from "@/modules/media/ui/PictureStoreChoice";
import { uploadPicture } from "@/modules/media/ui/upload-picture";
import { recalledJson, useRecall } from "@/shared/forms/recall";
import GlyphButton from "@/shared/ui/GlyphButton";
import { readTeamPhotoCrop } from "../photo-crop";
import TeamPhotoImage from "./TeamPhotoImage";

export type TeamPhotoLabels = {
  legend: string;
  choose: string;
  replace: string;
  remove: string;
  uploading: string;
  failed: string;
  none: string;
  help: string;
  /** Quality labels (§414). */
  quality: ImageQualityLabels;
  /** «Unde se păstrează» (§1142), where the caller offers it: an event's cover. */
  store?: PictureStoreLabels;
  /** «Din galerie» and its picker's words (§485). */
  fromGallery: string;
  gallery: GalleryPickerLabels;
  /** §454, §541. */
  crop: ImageCropLabels;
  /** §437, §414. */
  chosen: ChosenFactsLabels;
  stored: StoredFactsLabels;
  /** "Din galerie: {name}, {width} × {height} px." (§485). */
  picked: string;
};

/** The card's photo: id, the master the crop box draws over, the small file, its size. */
export type TeamPhotoValue = { id: string; src: string; preview: string; width: number; height: number };

type Props = {
  photo: TeamPhotoValue | null;
  crop: ImageCrop | null;
  labels: TeamPhotoLabels;
  /** Distinguishes two of these on one page (a card's form and the "add" form). */
  inputId: string;
  /**
   * The stem of the three hidden fields' names — `photo` gives `photoAssetId`, `photoCrop`,
   * `photoPicture`. Another stem lets a second picture field share a form with the first (the shop's
   * «Ghid de mărimi», `sizeGuide`, inside the product's form).
   */
  fieldPrefix?: string;
  /** A new picture starts whole, with the free crop shape, instead of at its largest square — for a drawing that must not lose its edges (the size guide). */
  wholePicture?: boolean;
  /**
   * No crop box and no crop: the picture is drawn by its own frame's rule — the home page's photo strip
   * (§714), whose square tiles show each picture's middle. The crop field posts empty.
   */
  noCrop?: boolean;
  /**
   * The shape a new picture starts in and the crop box rests on, when it is not a person's square —
   * an event's cover starts at its largest 16∶9, the card's own frame (§454, the facelift's phase 2).
   */
  shape?: FixedPreset;
};

/** A person's photo starts as a square (§541); the crop box offers §454's other shapes. */
export const TEAM_PHOTO_SHAPE = "1:1" as const;

/** The crop a newly chosen photograph starts with: its largest square, in the middle. */
export function initialTeamCrop(intrinsic: { width: number; height: number }): ImageCrop | null {
  return presetCrop(TEAM_PHOTO_SHAPE, intrinsic);
}

/**
 * A card's photograph (§459, §541) through the shared `uploadPicture`: quality, «Din galerie»
 * (§485), then the crop box. The id and crop go in hidden fields; nothing is kept until the form
 * saves, and an unkept upload is swept after a week (§73). The crop is four fractions the page
 * draws; the file is never touched (§241). Recalled after a refused save (§315).
 */
export default function TeamPhotoField(props: Props) {
  const recall = useRecall();
  return <PhotoField key={recall.generation} {...props} />;
}

const EMPTY: TeamPhotoValue = { id: "", src: "", preview: "", width: 0, height: 0 };

/** The recalled picture, or the card's own: only a whole value is taken back. */
function recalledPhoto(raw: string | undefined, id: string | undefined, fallback: TeamPhotoValue | null): TeamPhotoValue {
  if (id === undefined) return fallback ?? EMPTY;
  if (id === "") return EMPTY;
  const value = recalledJson(raw, null) as Partial<TeamPhotoValue> | null;
  if (value && typeof value.src === "string" && typeof value.preview === "string" && Number(value.width) > 0 && Number(value.height) > 0) {
    return { id, src: value.src, preview: value.preview, width: Number(value.width), height: Number(value.height) };
  }
  return fallback && fallback.id === id ? fallback : { ...EMPTY, id };
}

function PhotoField({ photo: initial, crop: initialCrop, labels, inputId, fieldPrefix = "photo", wholePicture = false, noCrop = false, shape = TEAM_PHOTO_SHAPE }: Props) {
  const recall = useRecall();
  const idName = `${fieldPrefix}AssetId`;
  const cropName = `${fieldPrefix}Crop`;
  const pictureName = `${fieldPrefix}Picture`;
  const [photo, setPhoto] = useState<TeamPhotoValue>(() => recalledPhoto(recall.value(pictureName), recall.value(idName), initial));
  const [crop, setCrop] = useState<ImageCrop | null>(() => {
    const recalled = recall.value(cropName);
    if (recalled === undefined) return initialCrop;
    const read = readTeamPhotoCrop(recalled);
    return read === "invalid" ? null : read;
  });
  const [state, setState] = useState<"idle" | "uploading" | "failed">("idle");
  const [galleryOpen, setGalleryOpen] = useState(false);
  // Shared with every other uploader on the page (§414).
  const [quality, setQuality] = useImageQuality();
  const [chosen, setChosen] = useState<ChosenFacts | null>(null);
  const [stored, setStored] = useState<StoredFacts | null>(null);
  const [picked, setPicked] = useState<{ name: string; width: number; height: number } | null>(null);
  const named = recall.named(idName);
  const lang = typeof document === "undefined" ? "ro" : document.documentElement.lang || "ro";
  const sized = photo.id !== "" && photo.width > 0 && photo.height > 0;

  /** A new photo starts at its largest square (§541), or at its largest `shape` when the field was given one. */
  const take = (next: TeamPhotoValue) => {
    setPhoto(next);
    setCrop(!wholePicture && !noCrop && next.width > 0 && next.height > 0 ? presetCrop(shape, next) : null);
  };

  const onChoose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same file chosen twice in a row must still fire a change.
    event.target.value = "";
    if (!file) return;
    setState("uploading");
    setChosen(null);
    setStored(null);
    setPicked(null);
    try {
      const uploaded = await uploadPicture(file, setChosen, quality, storeOfUpload(labels.store));
      take({ id: uploaded.assetId, src: uploaded.src, preview: uploaded.src, width: uploaded.width, height: uploaded.height });
      setStored(uploaded.stored ?? null);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  const remove = () => {
    setPhoto(EMPTY);
    setCrop(null);
    setChosen(null);
    setStored(null);
    setPicked(null);
  };

  return (
    <Box component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
      <Typography component="legend" variant="subtitle2" sx={{ mb: 1 }}>
        {labels.legend}
      </Typography>
      <input type="hidden" name={idName} value={photo.id} />
      <input type="hidden" name={cropName} value={photo.id && crop ? JSON.stringify(crop) : ""} />
      <input
        type="hidden"
        name={pictureName}
        value={photo.id ? JSON.stringify({ src: photo.src, preview: photo.preview, width: photo.width, height: photo.height }) : ""}
      />
      <Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
        {photo.id && photo.preview ? (
          // At 96 px: the crop in its shape, or the default square — a drawing with no crop (`wholePicture`) whole, in its own ratio.
          sized && wholePicture && !crop ? (
            // eslint-disable-next-line @next/next/no-img-element -- the club's own stored thumbnail, drawn whole
            <img
              src={photo.preview}
              alt=""
              data-testid={`${inputId}-preview`}
              width={photo.width}
              height={photo.height}
              style={{ width: "auto", height: "auto", maxWidth: 96, maxHeight: 96, objectFit: "contain", borderRadius: 8, display: "block" }}
            />
          ) : sized ? (
            <TeamPhotoImage src={photo.preview} photo={{ width: photo.width, height: photo.height, crop }} width={96} radius={8} testId={`${inputId}-preview`} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- the club's own stored picture, size unknown
            <img src={photo.preview} alt="" width={96} height={96} style={{ width: 96, height: 96, objectFit: "cover", objectPosition: "50% 25%", borderRadius: 8, display: "block" }} />
          )
        ) : (
          <Typography variant="body2" color="text.secondary">
            {labels.none}
          </Typography>
        )}
        <GlyphButton
          id={recall.idOf(idName)}
          htmlFor={inputId}
          icon={photo.id ? "replace" : "upload"}
          variant="outlined"
          disabled={state === "uploading"}
          sx={{ minHeight: 44 }}
        >
          {state === "uploading" ? labels.uploading : photo.id ? labels.replace : labels.choose}
          <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onChoose} />
        </GlyphButton>
        <GlyphButton
          icon="gallery"
          variant="outlined"
          disabled={state === "uploading"}
          aria-expanded={galleryOpen}
          onClick={() => setGalleryOpen((open) => !open)}
          sx={{ minHeight: 44 }}
        >
          {labels.fromGallery}
        </GlyphButton>
        {photo.id && (
          <GlyphButton icon="delete" variant="text" color="error" sx={{ minHeight: 44 }} onClick={remove}>
            {labels.remove}
          </GlyphButton>
        )}
      </Stack>
      {galleryOpen && (
        <Box sx={{ mt: 1, border: 1, borderColor: "divider", borderRadius: 1 }}>
          <GalleryPicker
            onPick={(picture) => {
              // The master for the crop box, the small file for the preview.
              take({ id: picture.id, src: picture.src, preview: picture.thumb, width: picture.width, height: picture.height });
              setChosen(null);
              setStored(null);
              setPicked({ name: picture.name, width: picture.width, height: picture.height });
              setState("idle");
              setGalleryOpen(false);
            }}
            onClose={() => setGalleryOpen(false)}
            labels={labels.gallery}
            testId={`${inputId}-gallery`}
          />
        </Box>
      )}
      <Box sx={{ mt: 1 }}>
        <ImageQualityChoice value={quality} onChange={setQuality} labels={labels.quality} disabled={state === "uploading"} />
        {labels.store && <PictureStoreChoice labels={labels.store} disabled={state === "uploading"} />}
      </Box>
      {chosen && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} aria-live="polite" data-testid={`${inputId}-chosen`}>
          {describeChosenImage(chosen, labels.chosen, lang)}
        </Typography>
      )}
      {state === "idle" && stored && photo.id && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} aria-live="polite" data-testid={`${inputId}-stored`}>
          {describeStoredImage(stored, labels.stored, lang)}
        </Typography>
      )}
      {state === "idle" && picked && photo.id && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} aria-live="polite" data-testid={`${inputId}-picked`}>
          {labels.picked.replace("{name}", picked.name).replace("{width}", String(picked.width)).replace("{height}", String(picked.height))}
        </Typography>
      )}
      <Typography
        variant="caption"
        color={state === "failed" || named ? "error" : "text.secondary"}
        role={state === "failed" ? "alert" : undefined}
        sx={{ display: "block", mt: 0.5 }}
      >
        {state === "failed" ? labels.failed : named && recall.fieldError ? recall.fieldError : labels.help}
      </Typography>
      {/* The crop box (§454, §485), at most a phone's width so the photo never outgrows the screen. */}
      {sized && !noCrop && (
        <Box sx={{ mt: 1.5, maxWidth: 360 }} data-testid={`${inputId}-crop`}>
          <ImageCropBox
            key={`${photo.src}@${photo.width}x${photo.height}`}
            src={photo.src}
            intrinsic={{ width: photo.width, height: photo.height }}
            crop={crop}
            onChange={setCrop}
            resting={wholePicture ? "free" : shape}
            labels={labels.crop}
            testId={`${inputId}-crop-surface`}
          />
        </Box>
      )}
    </Box>
  );
}
