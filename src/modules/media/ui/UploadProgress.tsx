"use client";

import Box from "@mui/material/Box";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import { type ReactNode, useState } from "react";

export type UploadRun = { done: number; total: number; failed: string[] };

export type UploadProgressLabels = {
  /** With `{done}` and `{total}`. */
  uploading: string;
  /** With `{total}`: how many went up. */
  done: string;
  /** With `{names}`. */
  failed: string;
};

/**
 * Photos sent one after another, a request each, so that one that fails is one that is named and the rest go on: the gallery's uploader
 * and the private archive's (§1145). `send` answers whether the photo was taken; one that throws was not. The run gives back the names
 * that failed.
 */
export function useUploadRun() {
  const [run, setRun] = useState<UploadRun | null>(null);

  async function start(files: readonly File[], send: (file: File) => Promise<boolean>): Promise<string[]> {
    const failed: string[] = [];
    setRun({ done: 0, total: files.length, failed });
    for (const [index, file] of files.entries()) {
      if (!(await send(file).catch(() => false))) failed.push(file.name);
      setRun({ done: index + 1, total: files.length, failed: [...failed] });
    }
    return failed;
  }

  return { run, busy: run !== null && run.done < run.total, start };
}

/** How far the run is and, at its end, how many went up and which did not. `children`: what the uploader says of its last photo. */
export default function UploadProgress({ run, labels, children }: { run: UploadRun; labels: UploadProgressLabels; children?: ReactNode }) {
  return (
    <Box sx={{ mt: 1.5, maxWidth: 480 }} aria-live="polite">
      <Typography variant="body2" color="text.secondary">
        {run.done < run.total
          ? labels.uploading.replace("{done}", String(run.done)).replace("{total}", String(run.total))
          : labels.done.replace("{total}", String(run.total - run.failed.length))}
      </Typography>
      <LinearProgress variant="determinate" value={(run.done / run.total) * 100} sx={{ mt: 0.5 }} />
      {children}
      {run.failed.length > 0 && (
        <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
          {labels.failed.replace("{names}", run.failed.join(", "))}
        </Typography>
      )}
    </Box>
  );
}
