"use client";

import DeleteIcon from "@mui/icons-material/Delete";
import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { prepareImageUpload } from "@/modules/media/browser-shrink";
import FilePickButton from "@/shared/ui/FilePickButton";

export type RacePictureWords = Record<"label" | "choose" | "change" | "takeOff" | "busy" | "kept" | "failed" | "tooMany" | "help", string>;

/**
 * A race's one picture (§1176): shrunk in the browser as every picture of the site is, sent at once, and put on the race by the form's
 * own save — so the page keeps what is typed while it goes up. What is sent and never saved is swept.
 */
export default function RacePictureField({ picture, words }: { picture: { assetId: string; webUrl: string } | null; words: RacePictureWords }) {
  const [chosen, setChosen] = useState(picture);
  const [state, setState] = useState<"still" | "busy" | "kept" | "failed" | "tooMany">("still");

  async function send(file: File) {
    setState("busy");
    try {
      const prepared = await prepareImageUpload(file);
      const body = new FormData();
      body.append("file", prepared.blob, "picture.webp");
      const response = await fetch("/api/members/race-picture", { method: "POST", body });
      if (response.status === 429) return setState("tooMany");
      if (!response.ok) return setState("failed");
      const { assetId, src } = (await response.json()) as { assetId: string; src: string };
      setChosen({ assetId, webUrl: src });
      setState("kept");
    } catch {
      setState("failed");
    }
  }

  return (
    <Box data-testid="race-picture">
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {words.label}
      </Typography>
      <input type="hidden" name="pictureAssetId" value={chosen?.assetId ?? ""} />
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a stored variant, as every picture of the site */}
        {chosen && <img src={chosen.webUrl} alt="" width={96} height={120} style={{ objectFit: "cover", borderRadius: 8 }} />}
        <FilePickButton label={chosen ? words.change : words.choose} accept="image/jpeg,image/png,image/webp" disabled={state === "busy"} onPick={(file) => void send(file)} />
        {chosen && state !== "busy" && (
          <MuiLink component="button" type="button" onClick={() => (setChosen(null), setState("still"))} sx={{ minHeight: 44, display: "inline-flex", alignItems: "center", gap: 0.5 }}>
            <DeleteIcon aria-hidden="true" fontSize="small" />
            {words.takeOff}
          </MuiLink>
        )}
      </Box>
      <FormHelperText role="status" error={state === "failed" || state === "tooMany"}>
        {state === "still" ? words.help : words[state]}
      </FormHelperText>
    </Box>
  );
}
