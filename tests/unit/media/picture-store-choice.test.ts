import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PictureStoreChoice, { type PictureStoreLabels, rememberStore, storeOfUpload } from "@/modules/media/ui/PictureStoreChoice";

/** BR-REQ-054-01 (§1142) — «Unde se păstrează», beside an upload. */
const labels = (azureReady: boolean): PictureStoreLabels => ({ legend: "Unde", cloudflare: "Cloudflare", azure: "Azure", help: "h", azureReady });
const radios = (html: string) => [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([tag]) => tag);

describe("where an upload goes (§1142)", () => {
  it("starts on Cloudflare, with Azure greyed until its place is made", () => {
    const [cloudflare, azure] = radios(renderToStaticMarkup(createElement(PictureStoreChoice, { labels: labels(false) })));
    expect(cloudflare).toContain("checked");
    expect(azure).toContain("disabled");
    expect(radios(renderToStaticMarkup(createElement(PictureStoreChoice, { labels: labels(true) })))[1]).not.toContain("disabled");
  });

  it("offers Google Photos only to an album, and opens on it for an album that is a link", () => {
    const google = { label: "Google Photos", chosen: true, onChoose: () => {} };
    const drawn = radios(renderToStaticMarkup(createElement(PictureStoreChoice, { labels: labels(true), google })));
    expect(drawn).toHaveLength(3);
    expect(drawn[2]).toContain("checked");
  });

  it("sends the remembered choice only where it was offered and Azure is ready", () => {
    rememberStore("azure");
    expect(storeOfUpload(labels(true))).toBe("azure");
    expect(storeOfUpload(labels(false))).toBe("cloudflare");
    expect(storeOfUpload(undefined)).toBe("cloudflare");
  });
});
