/**
 * A picture drawn in the browser, saved by the browser: the calendar's «Salvează ca imagine» (§855) and the «PR Kit»'s
 * Facebook cover draw on a `<canvas>` and hand the reader a PNG — no server, no upload.
 */

/**
 * The canvas as a PNG, or null without one. `toBlob` answers through its callback and returns nothing: a `??` after it
 * resolved null at once, so «Descarcă PNG» and «Distribuie» did nothing (the owner, 2026-10-27).
 */
export function canvasPng(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    if (!canvas) {
      resolve(null);
      return;
    }
    canvas.toBlob(resolve, "image/png");
  });
}

/** A file the browser saves under `fileName`, as a download link pressed for the reader. */
export function saveFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  // In the document while it is pressed: an anchor outside it is not followed by every browser.
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
