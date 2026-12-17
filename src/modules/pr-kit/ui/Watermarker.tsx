"use client";

import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useId, useRef, useState } from "react";
import {
  WATERMARK_OPACITY,
  WATERMARK_PLACES,
  WATERMARK_SIZE,
  type WatermarkPlace,
  watermarkFileName,
  watermarkLayout,
} from "@/modules/pr-kit/domain/watermark";
import { saveFile } from "@/shared/ui/canvas-png";
import GlyphButton from "@/shared/ui/GlyphButton";

/** A control a thumb must hit (BR-REQ-041-01 criterion 6). */
const TARGET_SX = { minHeight: 44, minWidth: 44 } as const;

/** The JPEG's quality: a photo, not a drawing. */
const JPEG_QUALITY = 0.92;

type Props = {
  /** The kit's logos to choose from: their name and their SVG under `public/brand/kit/`, the white one first. */
  logos: ReadonlyArray<{ name: string; src: string }>;
  words: {
    choose: string;
    none: string;
    picture: string;
    logo: string;
    place: string;
    places: Record<WatermarkPlace, string>;
    size: string;
    opacity: string;
    download: string;
    downloadLabel: string;
  };
};

/** An image decoded from an address (an object URL or the kit's SVG), or null if it cannot be. */
async function load(src: string): Promise<HTMLImageElement | null> {
  const picture = new Image();
  picture.src = src;
  try {
    await picture.decode();
    return picture;
  } catch {
    return null;
  }
}

/**
 * «PR Kit» → «Watermark» (§1115; the owner, 2026-12-17): a photo from the reader's own device, the club's logo laid on it, saved back
 * as a JPEG — all in the browser's memory. The photo is never uploaded and nothing is stored: the object URL is revoked as
 * soon as the photo is decoded. Where the logo lands is `watermarkLayout`, a pure function a server function can reuse.
 */
export default function Watermarker({ logos, words }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ids = { file: useId(), size: useId(), opacity: useId() };
  const [photo, setPhoto] = useState<{ image: HTMLImageElement; name: string } | null>(null);
  const [logoSrc, setLogoSrc] = useState(logos[0]?.src ?? "");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [place, setPlace] = useState<WatermarkPlace>("bottom-right");
  const [size, setSize] = useState<number>(WATERMARK_SIZE.start);
  const [opacity, setOpacity] = useState<number>(WATERMARK_OPACITY.start);

  useEffect(() => {
    let cancelled = false;
    void load(logoSrc).then((image) => {
      if (!cancelled) setLogo(image);
    });
    return () => {
      cancelled = true;
    };
  }, [logoSrc]);

  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (!target || !context || !photo) return;
    const { image } = photo;
    target.width = image.naturalWidth;
    target.height = image.naturalHeight;
    context.globalAlpha = 1;
    context.drawImage(image, 0, 0);
    if (!logo) return;
    const box = watermarkLayout({ width: image.naturalWidth, height: image.naturalHeight }, { width: logo.naturalWidth, height: logo.naturalHeight }, { place, size, opacity });
    context.globalAlpha = box.alpha;
    context.drawImage(logo, box.x, box.y, box.width, box.height);
    context.globalAlpha = 1;
  }, [photo, logo, place, size, opacity]);

  async function choose(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = await load(url);
    URL.revokeObjectURL(url);
    if (image) setPhoto({ image, name: file.name });
  }

  function download() {
    if (!canvas.current || !photo) return;
    canvas.current.toBlob(
      (file) => {
        if (file) saveFile(file, watermarkFileName(photo.name));
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  }

  return (
    <Stack spacing={1.5} data-testid="pr-kit-watermark" sx={{ maxWidth: 820 }}>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, alignItems: { sm: "center" } }}>
        <GlyphButton icon="upload" htmlFor={ids.file} variant="outlined" size="small" sx={{ ...TARGET_SX, alignSelf: "flex-start" }}>
          {words.choose}
        </GlyphButton>
        <input
          id={ids.file}
          hidden
          type="file"
          accept="image/*"
          data-testid="pr-kit-watermark-file"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
          {photo ? photo.name : words.none}
        </Typography>
      </Stack>

      <Box
        component="canvas"
        ref={canvas}
        role="img"
        aria-label={words.picture}
        sx={{ display: photo ? "block" : "none", width: "100%", height: "auto", borderRadius: 1, border: 1, borderColor: "divider" }}
      />

      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 2 }}>
        <TextField select size="small" label={words.logo} value={logoSrc} onChange={(event) => setLogoSrc(event.target.value)} sx={{ minWidth: 220 }}>
          {logos.map((option) => (
            <MenuItem key={option.src} value={option.src}>
              {option.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label={words.place} value={place} onChange={(event) => setPlace(event.target.value as WatermarkPlace)} sx={{ minWidth: 180 }}>
          {WATERMARK_PLACES.map((option) => (
            <MenuItem key={option} value={option}>
              {words.places[option]}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 2, alignItems: { sm: "center" } }}>
        <Box sx={{ flexGrow: 1, minWidth: 0, px: 1 }}>
          <Typography id={ids.size} variant="body2">
            {words.size}: {size}%
          </Typography>
          <Slider aria-labelledby={ids.size} value={size} min={WATERMARK_SIZE.min} max={WATERMARK_SIZE.max} step={WATERMARK_SIZE.step} onChange={(_event, value) => setSize(Array.isArray(value) ? value[0] : value)} />
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0, px: 1 }}>
          <Typography id={ids.opacity} variant="body2">
            {words.opacity}: {opacity}%
          </Typography>
          <Slider aria-labelledby={ids.opacity} value={opacity} min={WATERMARK_OPACITY.min} max={WATERMARK_OPACITY.max} step={WATERMARK_OPACITY.step} onChange={(_event, value) => setOpacity(Array.isArray(value) ? value[0] : value)} />
        </Box>
        <GlyphButton
          icon="download"
          variant="outlined"
          size="small"
          onClick={download}
          disabled={!photo || !logo}
          aria-label={words.downloadLabel}
          data-testid="pr-kit-watermark-download"
          sx={{ ...TARGET_SX, flexShrink: 0, alignSelf: { xs: "flex-start", sm: "center" } }}
        >
          {words.download}
        </GlyphButton>
      </Stack>
    </Stack>
  );
}
