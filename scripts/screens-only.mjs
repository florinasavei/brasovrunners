#!/usr/bin/env node
/**
 * Which road a change takes to production (§1197): `screens` when it only changes what a person sees (words, colours, layout),
 * `long` for anything else. On the road for screens everything `yarn check` runs, and the build, still pass before the change
 * is published; only the browser tests wait until after it, on `main` (`.github/workflows/docs-check.yml`).
 *
 * Usage: node scripts/screens-only.mjs <before> <after>     two commits; prints the road and, when it is the long one, why
 *
 * The owner's yes (2 January 2027) is for screens alone: what touches registrations, emails, the database or the legal texts
 * keeps the long road. So a file is a screen only when it is named here; one nobody named is not, and neither is one that
 * cannot be read. `docs-check.yml` runs the copy of the branch a change goes into, never the change's own.
 */
import { execFileSync } from "node:child_process";
import process from "node:process";
import { pathToFileURL } from "node:url";

/** What nobody is served as code: the documents, the tests, a branch's release facts, pictures and fonts. */
const NOT_SERVED = [/^[^/]+\.(md|txt)$/, /^docs\//, /^tests\//, /^\.release\//, /^public\/.+\.(png|jpe?g|webp|avif|svg|ico|ttf|woff2|txt)$/];

/** The modules whose `ui/` folders are screens. Any other module's goes the long way until it is added here. */
const SCREEN_MODULES =
  "ad-measurement|appearance|club-todo|contact|content|deadlines|design|diagnostics|event-todos|events|feedback|home|media|member-connections|member-races|member-workouts|membership|pr-kit|results|runner-profile|seo|site-visits|strava|tools|training|watch|weather";

/** What draws: the theme (never the signed PDF's), the shared pieces, a module's own, the pages. */
const DRAWS = [
  /^src\/theme\/(?!pdf\/)/,
  /^src\/shared\/ui\/.+\.tsx?$/,
  new RegExp(`^src/modules/(?:${SCREEN_MODULES})/(?:.+/)?ui/.+\\.tsx?$`),
  /^src\/app\/\[locale\]\/.+\.tsx$/,
];

/** Pages that are more than a screen: the frame around every page, the legal texts, signing in, asking to join. */
const KEPT_PAGES = /^src\/app\/\[locale\]\/(?:layout\.tsx$|legal\/|sign-in\/|admin\/(?:legal|acord)\/|members-area\/join\/)/;

/** The code that registers somebody, signs for them or writes to them: a screen that draws from it goes the long way. */
const REACHES = /from\s+["']@\/modules\/(registrations|notifications|newsletter|action-tokens|participants|signed-declarations)\//;

/** What a screen does besides drawing: who may open it, where it sends them, which action its press calls. */
const DOES = [
  /\b(?:require|assert|can|may)[A-Z]\w*\([^)]*\)/g,
  /\b(?:redirect|permanentRedirect|notFound|forbidden|unauthorized)\([^)]*\)/g,
  /import\s+\{[^}]*\}\s+from\s+["'][^"']*actions["']/g,
];

const IN_THE_BROWSER = /^\s*["']use client["']/m;
const CATALOGUE = /^(?:club\/)?messages\/[a-z]+\.json$/;
/** Words that say by their key that they are about a registration, an email or a legal text. */
const KEPT_WORDS = /registr|declarat|consent|legal|privacy|mail|outbox|newsletter|invitation/i;

/** Whether a file only took the new release's name: a landing writes it into files it does not otherwise change (`ship.mjs`'s example). */
function sameButForBaseline(read) {
  const [before, after] = [read("before"), read("after")].map((text) => text?.replace(/BR-V\d+\.\d+-\d{4}-\d{2}-\d{2}/g, "BR-V"));
  return before !== undefined && before === after;
}

/** The keys whose value differs between two catalogues, as `Group.key`; a list counts as one value. */
export function changedKeys(before, after, path = "") {
  const isGroup = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
  if (!isGroup(before) || !isGroup(after)) return JSON.stringify(before) === JSON.stringify(after) ? [] : [path];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].flatMap((key) => changedKeys(before[key], after[key], path ? `${path}.${key}` : key));
}

/**
 * Why one changed file is no screen, or null when it is one.
 *
 * @param {string} file
 * @param {(side: "before" | "after") => string | null} read the file's text on one side, null where it does not exist
 */
export function whyLong(file, read) {
  if (NOT_SERVED.some((pattern) => pattern.test(file)) || sameButForBaseline(read)) return null;
  const before = read("before");
  const after = read("after");
  if (CATALOGUE.test(file)) {
    const kept = changedKeys(JSON.parse(before ?? "{}"), JSON.parse(after ?? "{}")).filter((key) => KEPT_WORDS.test(key));
    return kept.length > 0 ? `words about registrations, emails or legal texts (${kept.slice(0, 3).join(", ")})` : null;
  }
  if (!DRAWS.some((pattern) => pattern.test(file))) return "not a screen";
  if (KEPT_PAGES.test(file)) return "the frame of every page, a legal text or a way in";
  const sides = [before ?? "", after ?? ""];
  // Every form on the site is made of these, the registration's too, and only a browser says whether they still work.
  if (file.startsWith("src/shared/ui/") && sides.some((text) => IN_THE_BROWSER.test(text))) return "a shared piece that runs in the browser";
  const reached = sides.map((text) => REACHES.exec(text)?.[1]).find(Boolean);
  if (reached) return `draws from ${reached}`;
  const [did, does] = sides.map((text) => DOES.flatMap((pattern) => text.match(pattern) ?? []).sort().join("\n"));
  return did === does ? null : "who may open it, where it sends, or what a press calls";
}

/** The road of a whole change, and every file that keeps it long. No file at all is long: nothing was understood. */
export function roadOf(files, read) {
  const reasons = files.flatMap((file) => {
    const why = whyLong(file, (side) => read(side, file));
    return why ? [`${file}: ${why}`] : [];
  });
  // Nobody waits to see a change of the tests alone, and running them is the whole of it.
  const seen = files.some((file) => CATALOGUE.test(file) || DRAWS.some((pattern) => pattern.test(file)));
  if (!seen && files.some((file) => file.startsWith("tests/") && !sameButForBaseline((side) => read(side, file)))) reasons.push("only tests changed, so they run first");
  return { road: files.length > 0 && reasons.length === 0 ? "screens" : "long", reasons };
}

/** The files two commits differ in, and a reader of both sides. A renamed file is one gone and one come. */
function between(before, after) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
  const parts = git("diff", "--name-status", "--no-renames", "-z", before, after).split("\0").filter(Boolean);
  const status = new Map(parts.flatMap((part, i) => (i % 2 === 1 ? [[part, parts[i - 1]]] : [])));
  const missing = { before: "A", after: "D" };
  const read = (side, file) => (status.get(file) === missing[side] ? null : git("show", `${side === "before" ? before : after}:${file}`));
  return { files: [...status.keys()], read };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [before, after] = process.argv.slice(2);
  if (!before || !after) {
    console.error("Usage: node scripts/screens-only.mjs <before> <after>");
    process.exit(1);
  }
  const { files, read } = between(before, after);
  const { road, reasons } = roadOf(files, read);
  console.log(road);
  for (const reason of reasons.slice(0, 10)) console.log(`  ${reason}`);
  if (reasons.length > 10) console.log(`  and ${reasons.length - 10} more`);
}
