import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * BR-REQ-101-01 criterion 8 (§1148) — a page waits for two files of the bucket, a route's profile (§802) and a saved copy (§281). The bucket's client
 * has no limit of its own, so the read brings one: asked here of the real client, against a server that never gives the file.
 */
const env = vi.hoisted(() => ({
  APP_ENV: "production",
  APP_BASE_URL: "https://site.example",
  STORAGE_MODE: "r2",
  R2_BUCKET: "b",
  R2_ENDPOINT: "",
  R2_ACCESS_KEY_ID: "x",
  R2_SECRET_ACCESS_KEY: "x",
  R2_PUBLIC_BASE_URL: "https://bucket.example",
}));
vi.mock("@/shared/config/env", () => ({ env }));

let server: Server;
afterEach(() => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
});

/** What the store says of a file from a bucket that behaves like this, the read's own limit cut to a moment; and the limit it had asked for. */
async function readFrom(answer: (response: ServerResponse) => void) {
  server = createServer((_, response) => answer(response));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  env.R2_ENDPOINT = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const limits: number[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    limits.push(ms);
    return timeout(100);
  });
  vi.resetModules();
  const { getStorage } = await import("@/modules/media/storage");
  return { file: await getStorage().get("production/route-gpx/a/traseu.gpx"), limits };
}

describe("§1148 a file the bucket never gives", () => {
  it("is given up when no answer comes, and reads as one that is not there", async () => {
    const { file, limits } = await readFrom(() => undefined);
    expect(file).toBeNull();
    expect(limits).toEqual([10_000]);
  });

  it("is given up when the answer stops in the middle", async () => {
    const { file } = await readFrom((response) => {
      response.writeHead(200, { "content-length": "1000" });
      response.write("half");
    });
    expect(file).toBeNull();
  });

  it("is read whole when the bucket gives it", async () => {
    const { file } = await readFrom((response) => response.end("the route"));
    expect(file?.toString()).toBe("the route");
  });
});
