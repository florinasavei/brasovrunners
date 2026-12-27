import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pathsOf, warm } from "../../../scripts/warm.mjs";

/**
 * §1147 — the pages of a release, opened once each by the workflow that sent it (`scripts/warm.mjs`), so that no reader and no
 * crawler waits for one to be made. What matters: the copy's own address is asked and never the domain the sitemap names, one page
 * at a time, and a page that fails is said and stops nothing.
 */
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url><loc>https://club.example.test/ro/evenimente</loc><xhtml:link rel="alternate" hreflang="en" href="https://club.example.test/en/events" /></url>
<url><loc>https://club.example.test/ro/evenimente/tura-pe-tampa</loc></url>
<url><loc>https://club.example.test/en/events</loc></url>
</urlset>`;

let server: Server | undefined;
afterEach(() => new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined))));

/** A site of three pages, which notes what it was asked and how many questions it had open at once. */
async function site(answer: (url: string) => number = () => 200) {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  server = createServer((request, response) => {
    open += 1;
    most = Math.max(most, open);
    asked.push(request.url ?? "");
    setTimeout(() => {
      open -= 1;
      response.statusCode = request.url === "/sitemap.xml" ? 200 : answer(request.url ?? "");
      response.end(request.url === "/sitemap.xml" ? SITEMAP : "<html></html>");
    }, 5);
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked, most: () => most };
}

describe("§1147 the pages are opened once after a release", () => {
  it("reads the pages' own paths from the sitemap, and not the other language's links beside them", () => {
    expect(pathsOf(SITEMAP)).toEqual(["/ro/evenimente", "/ro/evenimente/tura-pe-tampa", "/en/events"]);
  });

  it("opens each page once, on the address it was given, one at a time", async () => {
    const { base, asked, most } = await site();
    const result = await warm(base, { pauseMs: 0 });
    expect(asked).toEqual(["/sitemap.xml", "/ro/evenimente", "/ro/evenimente/tura-pe-tampa", "/en/events"]);
    expect(most()).toBe(1);
    expect(result).toMatchObject({ pages: 3, failed: [] });
    expect(result.opened.map((page) => page.path)).toEqual(["/ro/evenimente", "/ro/evenimente/tura-pe-tampa", "/en/events"]);
  });

  it("says which page failed and goes on with the next", async () => {
    const { base } = await site((url) => (url === "/ro/evenimente/tura-pe-tampa" ? 500 : 200));
    const result = await warm(base, { pauseMs: 0 });
    expect(result.failed).toEqual(["/ro/evenimente/tura-pe-tampa: HTTP 500"]);
    expect(result.opened).toHaveLength(2);
  });

  it("stops when its time is up and leaves the rest to their first visit", async () => {
    const { base } = await site();
    const result = await warm(base, { pauseMs: 0, budgetMs: -1 });
    expect(result).toMatchObject({ pages: 3, opened: [], failed: [] });
  });

  it("is the last step of production's release, after the smoke, and can never turn it red", () => {
    const workflow = readFileSync(path.resolve(__dirname, "../../../.github/workflows/azure-site.yml"), "utf8").replace(/\r\n/g, "\n");
    const step = workflow.slice(workflow.indexOf("- name: Open every page once"));
    expect(workflow.indexOf("yarn smoke")).toBeGreaterThan(-1);
    expect(workflow.indexOf("- name: Open every page once")).toBeGreaterThan(workflow.indexOf("yarn smoke"));
    expect(step.match(/^ {6}- /gm)).toBeNull();
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain("github.ref_name == 'main'");
    expect(step).toContain('node scripts/warm.mjs "$COPY"');
  });
});
