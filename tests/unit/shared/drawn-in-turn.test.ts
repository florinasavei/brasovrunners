import { afterEach, describe, expect, it, vi } from "vitest";
import { drawnInTurn, TURN_SECONDS } from "@/shared/drawn-in-turn";

/**
 * One picture at a time over the whole server (§1129; `AGENTS.md` §16, the platform's limits): several drawn at once filled the small
 * server's memory. What is proven is the turn itself — nobody draws beside another, and nobody waits for one that failed or hangs.
 */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A picture whose body is drawn while it is read, as `next/og`'s is: `log` says when it began and when it was whole. */
function picture(name: string, log: string[]) {
  let finish = () => {};
  const drawn = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const draw = async () => {
    log.push(`${name} begins`);
    const body = new ReadableStream({
      async start(controller) {
        await drawn;
        log.push(`${name} is whole`);
        controller.enqueue(new TextEncoder().encode(name));
        controller.close();
      },
    });
    return new Response(body, { headers: { "Content-Type": "image/png" } });
  };
  return { draw, finish: () => finish() };
}

afterEach(() => vi.useRealTimers());

describe("§1129 pictures are drawn one at a time", () => {
  it("begins the second only once the first is drawn whole, and hands each its own bytes and headers", async () => {
    const log: string[] = [];
    const [first, second] = [picture("first", log), picture("second", log)];
    const answers = [drawnInTurn(first.draw), drawnInTurn(second.draw)];
    await settle();
    expect(log).toEqual(["first begins"]);
    second.finish();
    await settle();
    expect(log).toEqual(["first begins"]);
    first.finish();
    const [one, two] = await Promise.all(answers);
    expect(log).toEqual(["first begins", "first is whole", "second begins", "second is whole"]);
    expect([await one.text(), await two.text()]).toEqual(["first", "second"]);
    expect(two.headers.get("content-type")).toBe("image/png");
    // The callers write their own headers on it: the saved file's name, how long a browser keeps it.
    two.headers.set("Cache-Control", "private, no-store");
    expect(two.headers.get("cache-control")).toBe("private, no-store");
  });

  it("keeps nobody waiting for one that failed", async () => {
    const log: string[] = [];
    const next = picture("next", log);
    next.finish();
    const failed = drawnInTurn(async () => {
      throw new Error("no such font");
    });
    const answer = drawnInTurn(next.draw);
    await expect(failed).rejects.toThrow("no such font");
    expect(await (await answer).text()).toBe("next");
  });

  it("lets the next one in when a drawing hangs, after the turn's time", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const log: string[] = [];
    const [hung, next] = [picture("hung", log), picture("next", log)];
    next.finish();
    void drawnInTurn(hung.draw);
    const answer = drawnInTurn(next.draw);
    await vi.advanceTimersByTimeAsync(TURN_SECONDS * 1000 - 1);
    expect(log).toEqual(["hung begins"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await answer).text()).toBe("next");
    hung.finish();
  });
});
