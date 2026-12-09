import { CLUB_NAME } from "@/theme/brand";
import { LOGO_INK_HEX, type LogoGround, type LogoInk, type LogoShape } from "./domain/kit";
import { mm } from "./domain/sheets";
import { drawLogo, kitDocument } from "./draw";
import { type LogoVector, readLogoVector } from "./logo-vector";

/**
 * The logo as a vector PDF (§1015): one page exactly the size of the kit's SVG — 200 mm wide, as tall as its frame — and on it
 * the SVG's own paths, drawn by pdfkit's `doc.path()` under the file's translation, in the ink's colour, the margin around the
 * drawing kept. Nothing else on the page and no background: a print shop places it as it would the SVG. The white one is white
 * on a white page — it is meant for a dark ground — unless it is asked on the club's colour (§1046, `ground: "primary"`): then
 * the whole page is that colour first, as the `-on-primary` SVG's rectangle fills its frame.
 */
export async function renderLogoPdf(input: { shape: LogoShape; ink: LogoInk; ground?: LogoGround; generatedAt: Date }): Promise<Buffer> {
  const vector = await readLogoVector(input.shape, input.ink);
  const onPrimary = input.ground === "primary";
  return vectorPage(vector, {
    title: `${CLUB_NAME} — ${input.shape} (${input.ink}${onPrimary ? " on primary" : ""})`,
    ground: onPrimary ? LOGO_INK_HEX.primary : null,
    ink: LOGO_INK_HEX[input.ink],
    generatedAt: input.generatedAt,
  });
}

/**
 * A kept file of «PR Kit»'s private logo (§1097) as a vector PDF, the same page: the SVG's paths in their own colours and lines,
 * and the page filled first with its ground when the file has one (the white-on-blue file's full-frame rectangle).
 */
export async function renderUploadedLogoPdf(input: { vector: LogoVector; title: string; generatedAt: Date }): Promise<Buffer> {
  return vectorPage(input.vector, { title: `${CLUB_NAME} — ${input.title}`, ground: input.vector.ground ?? null, ink: LOGO_INK_HEX.black, generatedAt: input.generatedAt });
}

async function vectorPage(vector: LogoVector, page: { title: string; ground: string | null; ink: string; generatedAt: Date }): Promise<Buffer> {
  const { doc, finished } = await kitDocument({ title: page.title, generatedAt: page.generatedAt }, [mm(vector.widthMm), mm(vector.heightMm)]);
  if (page.ground) doc.rect(0, 0, mm(vector.widthMm), mm(vector.heightMm)).fill(page.ground);
  // The page is the frame at its written size, so the drawing sits where the SVG puts it: the frame's margin around it.
  const unit = vector.widthMm / vector.frame.width;
  drawLogo(
    doc,
    vector,
    { x: (vector.drawing.x - vector.frame.x) * unit, y: (vector.drawing.y - vector.frame.y) * unit, width: vector.drawing.width * unit, height: vector.drawing.height * unit },
    page.ink,
  );
  doc.end();
  return finished;
}
