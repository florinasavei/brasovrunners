#!/usr/bin/env node
/**
 * Open every page of the sitemap once, so that nobody waits for it to be made (`docs/AZURE.md` Part 3, `DECISIONS.md` §1147).
 *
 * Usage: node scripts/warm.mjs <base-url>
 *
 * The server keeps a public page once it has made it (§549), and a release starts with none kept. Whoever opened each one first
 * waited for it: 1.3 seconds at the middle and 4.2 at the most, against 0.15 for a kept one (2026-12-27), and that first reader is
 * often a search engine's crawler, which reads fewer pages of a slow site.
 *
 * One page at a time, with a pause between them: it is a small server with visitors on it. Four minutes at most; what is left is
 * made at its first visit, as before. A page that does not answer is counted and said, and never fails a release.
 */

import process from "node:process";
import { pathToFileURL } from "node:url";

const TIMEOUT_MS = 20_000;

/** The sitemap's pages as paths: it names them on the site's own domain, and the copy is asked on its own address. */
export function pathsOf(sitemap) {
  return [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname);
}

export async function warm(baseUrl, { pauseMs = 500, budgetMs = 4 * 60_000 } = {}) {
  const open = async (path) => {
    const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return body;
  };

  const paths = pathsOf(await open("/sitemap.xml"));
  const started = Date.now();
  const opened = [];
  const failed = [];
  for (const path of paths) {
    if (Date.now() - started > budgetMs) break;
    const asked = Date.now();
    try {
      await open(path);
      opened.push({ path, ms: Date.now() - asked });
    } catch (error) {
      failed.push(`${path}: ${error.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return { pages: paths.length, opened, failed, seconds: Math.round((Date.now() - started) / 1000) };
}

async function main() {
  const [baseUrl] = process.argv.slice(2);
  if (!baseUrl) throw new Error("Usage: node scripts/warm.mjs <base-url>");

  const { pages, opened, failed, seconds } = await warm(baseUrl);
  const slowest = opened.reduce((worst, page) => (page.ms > worst.ms ? page : worst), { path: "none", ms: 0 });
  console.log(`  ${opened.length} of ${pages} pages opened in ${seconds} s; the slowest was ${slowest.path}, ${slowest.ms} ms.`);
  for (const line of failed) console.log(`  not opened: ${line}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("\n  The pages were not opened:", error instanceof Error ? error.message : error, "\n");
    process.exit(1);
  });
}
