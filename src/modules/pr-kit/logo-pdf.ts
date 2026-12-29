import { CLUB_NAME } from "@/theme/brand";
import { LOGO_INK_HEX, type LogoGround, type LogoInk, type LogoStyle, type LogoPiece } from "./domain/kit";
import { mm } from "./domain/sheets";
import { drawLogo, kitDocument } from "./draw";
import { readLogoVector } from "./logo-vector";

/**
 * The logo as a vector PDF (§1015): one page exactly the size of the kit's SVG — 200 mm wide, as tall as its frame — and on it
 * the SVG's own paths in their own colours and lines (§1098), drawn by pdfkit's `doc.path()`, the designer's margin around the
 * drawing kept. Nothing else on the page and no background: a print shop places it as it would the SVG. The white one is white
 * on a white page — it is meant for a dark ground — unless it is asked on the club's colour (§1046, `ground: "primary"`): then
 * the whole page is filled first with that file's own ground, as its rectangle fills its frame.
 */
export async function renderLogoPdf(input: { shape: LogoPiece; ink: LogoInk; ground?: LogoGround; style?: LogoStyle; generatedAt: Date }): Promise<Buffer> {
  const ground = input.ground ?? "none";
  const vector = await readLogoVector(input.shape, input.ink, ground, input.style ?? "colour");
  const { doc, finished } = await kitDocument(
    { title: `${CLUB_NAME} — ${input.shape} (${input.ink}${input.style === "mono" ? ", mono" : ""}${ground === "primary" ? " on primary" : ""})`, generatedAt: input.generatedAt },
    [mm(vector.widthMm), mm(vector.heightMm)],
  );
  if (vector.ground) doc.rect(0, 0, mm(vector.widthMm), mm(vector.heightMm)).fill(vector.ground);
  // The page is the frame at its written size, so the drawing sits where the SVG puts it: the frame's margin around it.
  const unit = vector.widthMm / vector.frame.width;
  drawLogo(
    doc,
    vector,
    { x: (vector.drawing.x - vector.frame.x) * unit, y: (vector.drawing.y - vector.frame.y) * unit, width: vector.drawing.width * unit, height: vector.drawing.height * unit },
    LOGO_INK_HEX[input.ink],
  );
  doc.end();
  return finished;
}
