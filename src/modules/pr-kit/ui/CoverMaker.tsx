"use client";

import Box from "@mui/material/Box";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useEffect, useId, useRef, useState } from "react";
import { COVER_MARGIN, coverLayout, FACEBOOK_COVER } from "@/modules/pr-kit/domain/kit";
import { canvasPng, saveFile } from "@/shared/ui/canvas-png";
import GlyphButton from "@/shared/ui/GlyphButton";

/** A control a thumb must hit (BR-REQ-041-01 criterion 6). */
const TARGET_SX = { minHeight: 44, minWidth: 44 } as const;

type Props = {
  /** The kit's white logo on the club's colour, from `public/brand/kit/`: the site's own address, so the canvas can be saved. */
  logo: string;
  /** The club's colour, filling the cover. */
  ground: string;
  /** The PNG's name: `coverFileName()`. */
  fileName: string;
  /** The catalogue's words, from the page: the picture's name, the slider's, the button's and the button's whole name. */
  words: { picture: string; margin: string; download: string; downloadLabel: string };
};

/**
 * «PR Kit» → the Facebook cover (the owner, 2026-12-11, the cover in use: «still looks cropped, I need to be able to set extra
 * padding»): the cover drawn on a canvas at its full 1640 × 624 and shown at most as wide as Facebook shows it on a computer;
 * the slider sets the margin left and right of the logo (`coverLayout`) and the picture follows at once; «PNG» saves the canvas
 * as it is (`saveFile`, the calendar picture's way, §855). The logo is the kit's own SVG, which a browser draws as a vector at
 * the size it lands at.
 */
export default function CoverMaker({ logo, ground, fileName, words }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useId();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [margin, setMargin] = useState<number>(COVER_MARGIN.start);

  useEffect(() => {
    let cancelled = false;
    const picture = new Image();
    picture.src = logo;
    // A logo that cannot load leaves the plain colour and the button off: nothing to say.
    void picture
      .decode()
      .then(() => {
        if (!cancelled) setImage(picture);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [logo]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.fillStyle = ground;
    context.fillRect(0, 0, FACEBOOK_COVER.width, FACEBOOK_COVER.height);
    if (!image) return;
    const { x, y, width, height } = coverLayout(margin, { width: image.naturalWidth, height: image.naturalHeight });
    context.drawImage(image, x, y, width, height);
  }, [ground, image, margin]);

  async function download() {
    const file = await canvasPng(canvas.current);
    if (file) saveFile(file, fileName);
  }

  return (
    <Stack spacing={1.5} data-testid="pr-kit-cover-maker" sx={{ maxWidth: 820 }}>
      <Box
        component="canvas"
        ref={canvas}
        width={FACEBOOK_COVER.width}
        height={FACEBOOK_COVER.height}
        role="img"
        aria-label={words.picture}
        sx={{ display: "block", width: "100%", height: "auto", borderRadius: 1, bgcolor: ground }}
      />
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 2, alignItems: { sm: "center" } }}>
        <Box sx={{ flexGrow: 1, minWidth: 0, px: 1 }}>
          <Typography id={label} variant="body2">
            {words.margin}: {margin}
          </Typography>
          <Slider
            aria-labelledby={label}
            value={margin}
            min={COVER_MARGIN.min}
            max={COVER_MARGIN.max}
            step={COVER_MARGIN.step}
            onChange={(_event, value) => setMargin(Array.isArray(value) ? value[0] : value)}
            data-testid="pr-kit-cover-margin"
          />
        </Box>
        <GlyphButton
          icon="download"
          variant="outlined"
          size="small"
          onClick={() => void download()}
          disabled={!image}
          aria-label={words.downloadLabel}
          data-testid="pr-kit-cover-download"
          sx={{ ...TARGET_SX, flexShrink: 0, alignSelf: { xs: "flex-start", sm: "center" } }}
        >
          {words.download}
        </GlyphButton>
      </Stack>
    </Stack>
  );
}
