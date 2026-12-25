import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * §1126 — `/api/visits`, where a public page says it was opened: what it passes on, after answering, and to whom it says nothing.
 */
const state = vi.hoisted(() => ({ connection: undefined as string | undefined, later: [] as (() => unknown)[] }));
const CONNECTION = "InstrumentationKey=11111111-2222-3333-4444-555555555555;IngestionEndpoint=https://region-1.in.example.test/;ApplicationId=66666666-7777-8888-9999-000000000000";

vi.mock("next/server", () => ({ after: (task: () => unknown) => state.later.push(task) }));
vi.mock("@/shared/config/env", () => ({
  env: {
    get APPLICATIONINSIGHTS_CONNECTION_STRING() {
      return state.connection;
    },
    APP_BASE_URL: "https://club.example.org",
    APP_ENV: "qa",
  },
}));

const route = await import("@/app/api/visits/route");

const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1";
const opened = (body: string, headers: Record<string, string> = {}) =>
  new Request("https://club.example.org/api/visits", {
    method: "POST",
    body,
    headers: { "user-agent": BROWSER, "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.7", cookie: "session=secret", "accept-language": "ro", ...headers },
  });

const sent = vi.fn<typeof fetch>(async () => Response.json({ itemsAccepted: 1 }));

beforeEach(() => {
  state.connection = CONNECTION;
  state.later = [];
  sent.mockClear();
  vi.stubGlobal("fetch", sent);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The answer, then what the host runs after it. */
async function post(request: Request) {
  const answer = await route.POST(request);
  expect(sent).not.toHaveBeenCalled();
  for (const task of state.later) await task();
  return answer;
}

describe("§1126 the address a page tells it was opened", () => {
  it("answers at once with nothing, then passes on the page and its source, and nothing of the reader's request", async () => {
    const answer = await post(opened('{"page":"/ro/evenimente","start":{"source":"google"}}'));
    expect(answer.status).toBe(204);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
    const [url, init] = sent.mock.calls[0];
    expect(url).toBe("https://region-1.in.example.test/v2/track");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    const message = String(init?.body);
    expect(JSON.parse(message)[0].data.baseData.properties).toEqual({ page: "/ro/evenimente", source: "google" });
    expect(JSON.parse(message)[0].tags).toEqual({ "ai.cloud.role": "site-qa", "ai.location.ip": "0.0.0.0", "ai.session.id": expect.any(String) });
    for (const secret of ["203.0.113.7", "secret", "iPhone", "Safari"]) expect(message).not.toContain(secret);
  });

  it("§1138 asks for a visit's town only when its page does, in a second request with the reader's address and nothing else", async () => {
    // As the club's host writes it: whatever the reader claimed, then the address it saw itself, with the port.
    vi.stubEnv("WEBSITE_SITE_NAME", "the-clubs-site");
    const answer = await post(opened('{"page":"/ro/evenimente","start":{"source":"google"},"place":true}', { "x-forwarded-for": "198.51.100.1, 203.0.113.7:51234" }));
    expect([answer.status, await answer.text()]).toEqual([204, ""]);
    expect(sent).toHaveBeenCalledTimes(2);
    const messages = sent.mock.calls.map(([, init]) => String(init?.body));
    const [view, place] = messages;
    expect(JSON.parse(view)).toHaveLength(1);
    expect(JSON.parse(view)[0].data.baseData.properties).toEqual({ page: "/ro/evenimente", source: "google" });
    expect(view).not.toContain("203.0.113.7");
    expect(JSON.parse(place)).toHaveLength(1);
    expect(JSON.parse(place)[0]).toMatchObject({ tags: { "ai.cloud.role": "site-qa", "ai.location.ip": "203.0.113.7" }, data: { baseData: { name: "visit-place" } } });
    expect(JSON.parse(place)[0].time).toMatch(/:00:00\.000Z$/);
    for (const other of ["evenimente", "google", "198.51.100.1", "51234", "secret", "iPhone", "Safari", "session"]) expect(place).not.toContain(other);
  });

  it("§1138 asks for none on a page inside a visit, when the host cannot tell the reader's address, or from a browser that does not say whose page is asking", async () => {
    await post(opened('{"page":"/ro/evenimente","place":true}'));
    expect(sent).not.toHaveBeenCalled();
    state.later = [];
    await post(opened('{"page":"/ro","start":{"source":"direct"},"place":true}', { "x-forwarded-for": "unknown" }));
    expect(sent).toHaveBeenCalledTimes(1);
    expect(String(sent.mock.calls[0][1]?.body)).toContain('"0.0.0.0"');
    state.later = [];
    sent.mockClear();
    const old = opened('{"page":"/ro","start":{"source":"direct"},"place":true}');
    old.headers.delete("sec-fetch-site");
    await post(old);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(String(sent.mock.calls[0][1]?.body)).toContain('"0.0.0.0"');
  });

  it("§1133 gives a visit's number to Azure alone: the same reader's next visit has another, a page inside one none, and the browser is told nothing", async () => {
    const numbers: (string | undefined)[] = [];
    for (const body of ['{"page":"/ro","start":{"source":"google"}}', '{"page":"/ro/evenimente"}', '{"page":"/ro","start":{"source":"google"}}']) {
      state.later = [];
      sent.mockClear();
      const answer = await post(opened(body));
      const number: string | undefined = JSON.parse(String(sent.mock.calls[0][1]?.body))[0].tags["ai.session.id"];
      numbers.push(number);
      expect([answer.status, await answer.text()]).toEqual([204, ""]);
      expect([...answer.headers.keys()].sort()).toEqual(["cache-control", "x-robots-tag"]);
    }
    const [first, inside, next] = numbers;
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(inside).toBeUndefined();
    expect(next).toMatch(/^[0-9a-f-]{36}$/);
    expect(next).not.toBe(first);
  });

  it("gives the same empty answer and passes on nothing for another site's page, a program, or a message that is not ours", async () => {
    for (const request of [
      opened('{"page":"/ro"}', { "sec-fetch-site": "cross-site" }),
      opened('{"page":"/ro"}', { "sec-fetch-site": "none" }),
      opened('{"page":"/ro"}', { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" }),
      opened('{"page":"/ro/inscrieri/ale-mele/abc123"}'),
      opened('{"page":"/ro/admin"}'),
      opened("not json"),
      opened(""),
      opened(`{"page":"/ro"}${" ".repeat(5000)}`),
    ]) {
      expect((await post(request)).status).toBe(204);
      expect(sent).not.toHaveBeenCalled();
    }
  });

  it("stops reading a message that never ends, whatever length it says it has", async () => {
    let given = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        given += 1;
        controller.enqueue(new TextEncoder().encode(" ".repeat(200)));
      },
    });
    const request = new Request("https://club.example.org/api/visits", {
      method: "POST",
      body: endless,
      headers: { "user-agent": BROWSER, "sec-fetch-site": "same-origin", "content-length": "14" },
      duplex: "half",
    } as RequestInit);
    const answer = await post(request);
    expect(answer.status).toBe(204);
    expect(sent).not.toHaveBeenCalled();
    expect(given).toBeLessThan(10);
    // What was not read would stand in the way of the connection's next request.
    expect(answer.headers.get("connection")).toBe("close");
  });

  it("passes on so many pages in a minute and no more, so a flood is held before it can cost anything", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T15:00:00Z") });
    try {
      const flood = async (pages: number) => {
        state.later = [];
        for (let page = 0; page < pages; page += 1) expect((await route.POST(opened('{"page":"/ro"}'))).status).toBe(204);
        return state.later.length;
      };
      // What is no page of ours takes nobody's place.
      await route.POST(opened('{"page":"/ro/admin"}'));
      expect(await flood(500)).toBe(300);
      expect(await flood(5)).toBe(0);
      vi.setSystemTime(new Date("2026-12-22T15:01:00Z"));
      expect(await flood(5)).toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it("passes on nothing while the club's Application Insights is not set", async () => {
    state.connection = undefined;
    expect((await post(opened('{"page":"/ro"}'))).status).toBe(204);
    expect(sent).not.toHaveBeenCalled();
  });

  it("has no GET: opening the address does nothing", () => {
    expect(Object.keys(route).filter((name) => /^(GET|PUT|PATCH|DELETE|HEAD)$/.test(name))).toEqual([]);
  });
});
