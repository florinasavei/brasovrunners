import { describe, expect, it } from "vitest";
import { SEO_IDEAS_SHOWN, seoIdeas, type SeoIdeaRow } from "@/modules/seo/ideas";

const row = (query: string, position: number, impressions: number, clicks = 0, page = "/a"): SeoIdeaRow => ({ query, page, clicks, impressions, ctr: impressions ? clicks / impressions : 0, position });

describe("§1143 «Ce poți îmbunătăți»: the searches a small change can help", () => {
  it("names what is shown too far down and what is shown at the top but not pressed, the most seen first", () => {
    const ideas = seoIdeas([row("alergare", 14, 40), row("cros", 3, 200, 2), row("numele clubului", 1.3, 500, 300)]);
    expect(ideas.map((idea) => [idea.query, idea.kind])).toEqual([["cros", "unpressed"], ["alergare", "near"]]);
  });

  it("says nothing of a search seen too few times, out of reach, or without a place", () => {
    expect(seoIdeas([row("rar", 8, 9), row("departe", 20.1, 400), row("sus, rar", 2, 29), row("fără loc", 0, 90)])).toEqual([]);
  });

  it("judges a search by the page shown most, and keeps the list short", () => {
    expect(seoIdeas([row("cros", 12, 15, 0, "/b"), row("cros", 2, 80, 20, "/a")])).toEqual([]);
    expect(seoIdeas(Array.from({ length: 30 }, (_, i) => row(`c${i}`, 9, 100 + i)))).toHaveLength(SEO_IDEAS_SHOWN);
  });
});
