import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { brandAssetsLock, brandColours, clubConfig } from "./brand-assets-lock.mjs";
import { KIT_DIR, KIT_PNG_WIDTH, iconSvg, inPixels, kitColours, kitFileName, kitGrounds, kitShapes, kitStyles, kitSvg, partSvg } from "./brand-kit.mjs";

/**
 * `yarn brand:assets` — the club's lockup as the rasters the PDFs and the emails need (`DECISIONS.md` §174): pdfkit
 * draws no SVG and many mail clients refuse it. Flattened onto white, since an alpha PNG in a PDF
 * composites badly on some viewers and printers. Run after changing the SVG source or the palette in
 * `club/club.json`; the outputs are committed so `next build` needs no native dependency.
 *
 * Its colours are the club's (§885): the palette's `tints.emailBand` behind the white lockup (the primary
 * when a club leaves it out), the primary's ink for the glyph, read from `club/club.json`; white is the page's. It ends by writing `club/assets.lock.json` —
 * each source's sha256 and those colours — which `tests/unit/theme/brand-assets-lock.test.ts` holds the
 * sources to, so a changed source without a rebuild fails the tests. `--lock-only` writes the lock alone,
 * for a change that moved nothing the rasters are drawn from.
 *
 * It also writes the «PR Kit»'s logo files (§1015, `brand-kit.mjs`): the whole logo and its emblem in the primary, white
 * and black, as the club's own SVGs with a printed size and 4000-pixel PNGs, in `public/brand/kit/`, locked by their sha256;
 * and the browser tab's icons (§1098): `src/app/icon.svg`, the emblem as it is, and `src/app/favicon.ico`, its 16, 32 and 48
 * pixel PNGs in one ICO; and `src/app/apple-icon.png`, the emblem on white at 180 pixels — a phone's home screen, and the
 * `logo` of the club's structured data.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const colours = brandColours(root);
const lockOnly = process.argv.includes("--lock-only");

const OUTPUTS = [
  {
    source: "public/brand/logo.svg",
    target: "src/theme/pdf/logo.png",
    width: 1200,
    // No alpha: see above. White, because a PDF page is white.
    background: "#ffffff",
  },
  {
    source: "public/brand/logo-white.svg",
    target: "public/brand/logo-white-email.png",
    width: 720,
    // For a message that still wants a blue band; the card's header is white since §189. No template links it
    // any more, but delivered emails do, so it stays in public/; its band is the club's `tints.emailBand`.
    background: colours.emailBand,
    // Those emails size it 180 × 74: the first logo's frame, kept, the lockup fitted inside it, never squashed (§1098).
    canvas: { height: 297, inner: { width: 720, height: 297 } },
  },
  {
    source: "public/brand/logo.svg",
    target: "public/brand/logo-email.png",
    width: 720,
    // The lockup on white, the email card's header (§189); no alpha, which dark themes composite badly.
    background: "#ffffff",
    // Delivered emails size it 180 × 74, as the one above (§1098).
    canvas: { height: 297, inner: { width: 720, height: 297 } },
  },
  {
    source: "public/brand/logo.svg",
    target: "public/brand/logo-email-banner.png",
    width: 1200,
    background: "#ffffff",
    /*
      The email's letterhead, edge to edge (§239): the white band is the picture itself, the
      600-pixel card at 2×, because a dark-theme client re-colours a cell but not a PNG.
    */
    canvas: { height: 340, inner: { width: 620, height: 210 } },
  },
  {
    source: "public/brand/logo-white.svg",
    target: "src/theme/pdf/logo-white.png",
    width: 720,
    /*
      The one output with alpha: a bib's band is the event's colour (§173). Written as 8-bit RGBA
      (`palette: false`), never indexed: pdfkit composites an indexed PNG's `tRNS` badly.
    */
    background: null,
  },
  {
    source: "public/brand/email-cannot-come.svg",
    target: "public/brand/email-cannot-come.png",
    /*
      The glyph before «Nu mai pot ajunge» in every email about a live registration (§558): the
      manage page's cancel glyph (`EventBusy`) in the club's ink blue, drawn at 20 px, so 2× here.
      With alpha, so it sits on the button's white and on a dark theme's re-coloured one alike.
      Its fill is the club's primary ink, whatever the source file says (§885).
    */
    width: 40,
    background: null,
    fill: colours.primaryInk,
  },
  {
    source: "public/brand/email-reconfirm.svg",
    target: "public/brand/email-reconfirm.png",
    /*
      The glyph before «Vin» on an organizer's message that asks (the decision «Cere reconfirmarea»): the manage page's
      «Da, vin la cursă» glyph (`EventAvailable`) in white, on the button filled with the club's ink blue — drawn at
      20 px, so 2× here. With alpha, so it sits on the fill and on a dark theme's re-coloured one alike. White whatever
      the palette: it is the button's text colour, not the club's.
    */
    width: 40,
    background: null,
  },
];

for (const { source, target, width, background, canvas, fill } of lockOnly ? [] : OUTPUTS) {
  const text = await readFile(path.join(root, source), "utf8");
  const svg = Buffer.from(fill ? text.replace(/fill="#[0-9a-fA-F]{6}"/g, `fill="${fill}"`) : text);
  const raster = canvas
    ? // A banner: the lockup fitted in its box, centred on the full canvas.
      sharp(
        await sharp(svg, { density: 600 })
          .resize({ width: canvas.inner.width, height: canvas.inner.height, fit: "inside" })
          .png()
          .toBuffer(),
      ).resize({
        width,
        height: canvas.height,
        fit: "contain",
        background,
      })
    : sharp(svg, { density: 600 }).resize({ width, fit: "inside" });
  if (background) raster.flatten({ background });
  const png = await raster.png({ compressionLevel: 9, palette: background !== null }).toBuffer();
  await writeFile(path.join(root, target), png);
  const { width: w, height: h, hasAlpha } = await sharp(png).metadata();
  console.log(`${path.basename(target)}: ${w}x${h}, alpha ${hasAlpha ? "yes" : "no"}, ${(png.byteLength / 1024).toFixed(1)} KiB`);
}

/*
  Square copies of the white logo, in `public/brand/square/` (the owner, 2026-11-03: «I need to add padding to the
  logos and make them square so I can add them to youtube and so on, as a watermark»): the source inside a padded
  square, clipped to its crop, as an SVG and as PNGs — 150 × 150 with alpha (a video watermark), 800 × 800 with alpha,
  and 800 × 800 on the club's band (`tints.emailBand`, an avatar). Twice: the whole logo, and its emblem alone (the
  mark's own white file, `logo.mark.onDark`, §1098), which still reads at 150 pixels where the words do not.
*/
const SQUARES = [
  { name: "logo-white-square", source: "public/brand/logo-white.svg", pad: 0.1 },
  { name: "logo-white-emblem-square", source: `public${clubConfig(root).logo.mark.onDark}`, pad: 0.06 },
];
if (!lockOnly) {
  await rm(path.join(root, "public/brand/square"), { recursive: true, force: true });
  await mkdir(path.join(root, "public/brand/square"), { recursive: true });
}
for (const { name, source, pad } of lockOnly ? [] : SQUARES) {
  const text = (await readFile(path.join(root, source), "utf8")).replace(/<\?xml[^>]*>/, "");
  const box = text.match(/viewBox="([^"]+)"/)[1];
  const [, , w, h] = box.trim().split(/[\s,]+/).map(Number);
  const side = 1000;
  const scale = (side * (1 - 2 * pad)) / Math.max(w, h);
  const inner = text
    .replace(/viewBox="[^"]+"/, `viewBox="${box}"`)
    .replace(/<svg\b/, `<svg x="${(side - w * scale) / 2}" y="${(side - h * scale) / 2}" width="${w * scale}" height="${h * scale}"`);
  const square = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">${inner}</svg>\n`;
  await writeFile(path.join(root, `public/brand/square/${name}.svg`), square);
  for (const [suffix, size, background] of [["-150", 150, null], ["-800", 800, null], ["-800-on-band", 800, colours.emailBand]]) {
    const raster = sharp(Buffer.from(square), { density: 300 }).resize(size, size);
    if (background) raster.flatten({ background });
    const png = await raster.png({ compressionLevel: 9 }).toBuffer();
    await writeFile(path.join(root, `public/brand/square/${name}${suffix}.png`), png);
    console.log(`${name}${suffix}.png: ${size}x${size}, ${(png.byteLength / 1024).toFixed(1)} KiB`);
  }
}

/*
  The channels' banners, in `public/brand/banner/` (§NNN; the owner, 2026-12-14: «I also want a facebook and youtube banner
  but for here in the repo», «same as the watermark for youtube»): the white lockup (`logo.lockup.onDark`) on the primary, its
  ink (`logo.lockup.ink`) fitted inside the part every screen shows, centred. The trail, its waypoints and the altitude are
  black, as the designer's own file on blue has them (`BANNER_BLACK`): a group the drawing does not name stays as it is, so a
  fork's logo is drawn as its club drew it. YouTube's 2560 × 1440, whose middle 1546 × 423 is all a phone shows; Facebook's
  1640 × 624 — the frame «PR Kit»'s cover is drawn in (`FACEBOOK_COVER`) — the logo 760 wide, the slider's start there
  (`COVER_MARGIN.start`, 440 a side), inside the middle a phone shows. Named from the slug, as the kit's files are.
*/
const BANNER_BLACK = ["trail", "waypoint-b", "waypoint-v", "waypoint-r", "altitude-960"];
const BANNERS = [
  { kind: "youtube-banner", width: 2560, height: 1440, box: { width: 1546 * 0.85, height: 423 * 0.85 } },
  { kind: "facebook-cover", width: 1640, height: 624, box: { width: 1640 - 2 * 440, height: 624 } },
];
if (!lockOnly) {
  const club = clubConfig(root);
  await rm(path.join(root, "public/brand/banner"), { recursive: true, force: true });
  await mkdir(path.join(root, "public/brand/banner"), { recursive: true });
  const text = BANNER_BLACK.reduce(
    // A stroked group turns its stroke black, a filled one its fill.
    (svg, id) =>
      svg.replace(new RegExp(`<g id="${id}"([^>]*)>`), (_, attributes) =>
        attributes.includes("stroke=")
          ? `<g id="${id}"${attributes.replace(/stroke="[^"]*"/, 'stroke="#000000"')}>`
          : `<g id="${id}"${attributes.replace(/\s*fill="[^"]*"/, "")} fill="#000000">`,
      ),
    (await readFile(path.join(root, "public", club.logo.lockup.onDark), "utf8")).replace(/<\?xml[^>]*>/, ""),
  );
  const [, , inkWidth, inkHeight] = club.logo.lockup.ink.split(/[\s,]+/).map(Number);
  for (const { kind, width, height, box } of BANNERS) {
    const scale = Math.min(box.width / inkWidth, box.height / inkHeight);
    const [w, h] = [inkWidth * scale, inkHeight * scale];
    const inner = text
      .replace(/viewBox="[^"]+"/, `viewBox="${club.logo.lockup.ink}"`)
      .replace(/<svg\b/, `<svg x="${(width - w) / 2}" y="${(height - h) / 2}" width="${w}" height="${h}" overflow="visible"`);
    const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${colours.primary}"/>${inner}</svg>\n`;
    const png = await sharp(Buffer.from(banner)).png({ compressionLevel: 9 }).toBuffer();
    const name = `${club.slug}-${kind}-${width}x${height}.png`;
    await writeFile(path.join(root, "public/brand/banner", name), png);
    console.log(`${name}: ${(png.byteLength / 1024).toFixed(1)} KiB`);
  }
}

/*
  The «PR Kit»'s logo files (§1015; the owner, 2026-11-20: «also put them in the backoffice website and call it "PR Kit" so we
  can download it at any time»), in `public/brand/kit/`: the whole logo and its emblem, each in the palette's primary, in white
  and in black — the club's own SVG, 200 mm wide with its height written out, and a transparent PNG 4000 pixels wide drawn from
  it; the white one also on the primary (§1046, `kitGrounds`). Named from the club's slug. The folder is emptied first, so a
  slug or a shape that changed leaves no file behind. `brand-kit.mjs` says which source each file is.
*/
if (!lockOnly) {
  const club = clubConfig(root);
  await rm(path.join(root, KIT_DIR), { recursive: true, force: true });
  await mkdir(path.join(root, KIT_DIR), { recursive: true });
  const primaryHex = kitColours(club.palette).find(({ key }) => key === "primary").hex;
  const read = (file) => (file ? readFile(path.join(root, "public", file), "utf8") : Promise.resolve(null));
  for (const { key: shape, drawing, part } of kitShapes(club.logo.parts)) {
    const files = club.logo[drawing];
    // A part of the lockup (§1119) is each of the lockup's own files without what the part hides.
    const cut = (svg) => (svg && part ? partSvg(svg, part) : svg);
    const [src, onDark, onPrimary] = (await Promise.all([read(files.src), read(files.onDark), read(files.onPrimary)])).map(cut);
    for (const { key: colour } of kitColours(club.palette)) {
      for (const ground of kitGrounds(colour)) {
        for (const style of kitStyles(colour)) {
          const groundHex = ground === "primary" ? primaryHex : null;
          const svg = kitSvg({ src, onDark, onPrimary }, colour, ground, primaryHex, style);
          await writeFile(path.join(root, KIT_DIR, kitFileName(club.slug, shape, colour, "svg", ground, style)), svg);
          // Drawn from the same SVG sized in pixels (`inPixels`): KIT_PNG_WIDTH wide whatever the renderer makes of a millimetre.
          // On a ground, flattened onto it too, so a rounded last row of pixels is never left half transparent.
          const raster = sharp(Buffer.from(inPixels(svg, KIT_PNG_WIDTH)));
          const png = await (groundHex === null ? raster : raster.flatten({ background: groundHex })).png({ compressionLevel: 9 }).toBuffer();
          const pngName = kitFileName(club.slug, shape, colour, "png", ground, style);
          await writeFile(path.join(root, KIT_DIR, pngName), png);
          const { width: w, height: h } = await sharp(png).metadata();
          console.log(`${pngName}: ${w}x${h}, ${(png.byteLength / 1024).toFixed(1)} KiB`);
        }
      }
    }
  }
}

/*
  The browser tab's icons (§1098): `src/app/icon.svg` — a Next file convention nothing imports — is the emblem's icon drawing
  (`brand-kit.mjs#iconSvg`: the file without what `logo.mark.icon` hides, in its square), and `src/app/favicon.ico` holds it
  at 16, 32 and 48 pixels, each a PNG in the ICO (Windows Vista's format, read by every browser since), for the clients that
  ask for `/favicon.ico` before they read the page.
*/
if (!lockOnly) {
  const club = clubConfig(root);
  const emblem = iconSvg(await readFile(path.join(root, "public", club.logo.mark.src), "utf8"), club.logo.mark.icon);
  await writeFile(path.join(root, "src/app/icon.svg"), emblem);
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(
    sizes.map((size) =>
      sharp(Buffer.from(emblem), { density: 300 })
        .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 9 })
        .toBuffer(),
    ),
  );
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(pngs[index].length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += pngs[index].length;
  });
  await writeFile(path.join(root, "src/app/favicon.ico"), Buffer.concat([header, ...pngs]));
  console.log(`icon.svg and favicon.ico: the emblem, ${sizes.join(", ")} px`);

  /*
    `src/app/apple-icon.png` — Next's file convention for `<link rel="apple-touch-icon">`: what an iPhone puts on its home
    screen and in a shared link, which without it asked for `/apple-touch-icon.png` and got a 404. Opaque, on white — iOS
    paints a transparent corner black — 180 pixels, the size iOS asks for, the emblem inside a 20-pixel margin, since iOS
    rounds the corners. The same file is the club's `logo` in its structured data (`structured-data.ts`), which a search
    engine wants as a bitmap of at least 112 pixels that reads on white.
  */
  const appleSize = 180;
  const appleInner = 140;
  const appleIcon = await sharp(
    await sharp(Buffer.from(emblem), { density: 600 })
      .resize(appleInner, appleInner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .png()
      .toBuffer(),
  )
    .extend({
      top: (appleSize - appleInner) / 2,
      bottom: (appleSize - appleInner) / 2,
      left: (appleSize - appleInner) / 2,
      right: (appleSize - appleInner) / 2,
      background: "#ffffff",
    })
    .flatten({ background: "#ffffff" })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(path.join(root, "src/app/apple-icon.png"), appleIcon);
  console.log(`apple-icon.png: the emblem on white, ${appleSize}x${appleSize}, ${(appleIcon.byteLength / 1024).toFixed(1)} KiB`);
}

await writeFile(path.join(root, "club/assets.lock.json"), `${JSON.stringify(brandAssetsLock(root), null, 2)}\n`);
console.log("club/assets.lock.json: the sources and colours the rasters were built from");
