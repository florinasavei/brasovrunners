import { describe, expect, it, vi } from "vitest";
import { allowsRuns, allowsWriting, createStravaClient, isRun, StravaError } from "@/infrastructure/strava/strava-client";

/** BR-REQ-053-01 (§1172) — what is asked of Strava, what is read of its answer, and which refusal means that the person ended the link. */
type Asked = { url: string; init: RequestInit };

function clientAnswering(...answers: Array<{ status?: number; body?: unknown } | Error>) {
  const asked: Asked[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const answer = answers[asked.length - 1];
    if (answer instanceof Error) throw answer;
    return new Response(answer.body === undefined ? "" : JSON.stringify(answer.body), { status: answer.status ?? 200 });
  });
  return { asked, strava: createStravaClient({ clientId: "12345", clientSecret: "a-secret", fetchImpl: fetchImpl as unknown as typeof fetch }) };
}

const posted = ({ init }: Asked) => Object.fromEntries(init.body as URLSearchParams);
const kind = (expected: StravaError["kind"]) => expect.objectContaining({ kind: expected });
const invalid = (resource: string) => ({ message: "Bad Request", errors: [{ resource, field: "x", code: "invalid" }] });

describe("Strava, asked for one athlete's own activities (§1172)", () => {
  it("sends the person to Strava's own page with the one permission it needs, and never the secret", () => {
    const url = new URL(clientAnswering().strava.authorizeUrl({ state: "sealed", callback: "https://example.test/api/strava/callback" }));
    expect(`${url.origin}${url.pathname}`).toBe("https://www.strava.com/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: "12345", redirect_uri: "https://example.test/api/strava/callback", response_type: "code", approval_prompt: "auto", scope: "activity:read", state: "sealed" });
    expect(url.href).not.toContain("a-secret");
  });

  it("asks to write there too only when it is told to (§1199)", () => {
    const scope = (writing: boolean) => new URL(clientAnswering().strava.authorizeUrl({ state: "sealed", callback: "https://example.test/api/strava/callback", writing })).searchParams.get("scope");
    expect([false, true].map(scope)).toEqual(["activity:read", "activity:read,activity:write"]);
  });

  it("reads which boxes were left ticked", () => {
    expect(["read,activity:read", "activity:read activity:write"].map(allowsRuns)).toEqual([true, true]);
    expect([null, "", "read", "read,activity:write"].map(allowsRuns)).toEqual([false, false, false, false]);
    expect([null, "read,activity:read", "read,activity:read,activity:write"].map(allowsWriting)).toEqual([false, false, true]);
  });

  it("changes a code and a refresh key for new keys", async () => {
    const keys = { access_token: "access-1", refresh_token: "refresh-1", expires_at: 1_800_000_000, athlete: { id: 7, firstname: "Ana" } };
    const { strava, asked } = clientAnswering({ body: keys }, { body: keys });
    expect(await strava.exchange("the-code")).toEqual({ access: "access-1", refresh: "refresh-1", expiresAt: 1_800_000_000 });
    await strava.renew("refresh-0");
    expect(asked.map(({ url }) => url)).toEqual(["https://www.strava.com/oauth/token", "https://www.strava.com/oauth/token"]);
    expect(asked.map(posted)).toEqual([
      { client_id: "12345", client_secret: "a-secret", grant_type: "authorization_code", code: "the-code" },
      { client_id: "12345", client_secret: "a-secret", grant_type: "refresh_token", refresh_token: "refresh-0" },
    ]);
  });

  it("only a refused refresh key says the person ended the link", async () => {
    const { strava } = clientAnswering(
      { status: 400, body: invalid("RefreshToken") },
      { status: 401, body: invalid("Application") },
      { status: 400, body: invalid("AuthorizationCode") },
      { status: 400 },
      { status: 429, body: {} },
      { status: 503 },
      new TypeError("fetch failed"),
      { body: { access_token: "only-this" } },
    );
    await expect(strava.renew("r")).rejects.toEqual(kind("ended"));
    // Our own pair wrong is ours to mend: read as the person's, it would delete everybody's link.
    await expect(strava.renew("r")).rejects.toEqual(kind("refused"));
    await expect(strava.exchange("c")).rejects.toEqual(kind("refused"));
    await expect(strava.renew("r")).rejects.toEqual(kind("refused"));
    await expect(strava.renew("r")).rejects.toEqual(kind("busy"));
    for (let i = 0; i < 3; i += 1) await expect(strava.renew("r")).rejects.toEqual(kind("unavailable"));
  });

  it("keeps of each what the page says, whatever the sport (§1195), and nothing of a map or a pulse", async () => {
    const run = (over: object) => ({ id: 1, id_str: "1", name: "Tură", type: "Run", sport_type: "Run", start_date_local: "2026-12-29T07:10:00Z", distance: 8213.4, moving_time: 2705, device_name: "Garmin Forerunner 265", map: { summary_polyline: "secret-route" }, average_heartrate: 151, start_latlng: [45.6, 25.5], ...over });
    const { strava, asked } = clientAnswering({
      body: [
        run({ id: Number("90071992547409931"), id_str: "90071992547409931", visibility: "everyone" }),
        run({ id: 2, id_str: "2", sport_type: "Ride", name: "Pe bicicletă" }),
        // A hidden start is one second past midnight: the day is still right.
        run({ id: 3, id_str: undefined, sport_type: "TrailRun", name: "Tâmpa", start_date_local: "2026-12-28T00:00:01Z", device_name: null, visibility: "followers_only" }),
        run({ id: 4, id_str: "4", sport_type: "VirtualRun", name: null, distance: 0, moving_time: 0, device_name: " ", visibility: "a word of next year's" }),
        { broken: true },
        ...[5, 6, 7].map((id) => run({ id, id_str: String(id) })),
      ],
    });
    const all = await strava.activities("access-1");
    expect(asked[0].url).toBe("https://www.strava.com/api/v3/athlete/activities?per_page=60");
    expect(asked[0].init.headers).toEqual({ authorization: "Bearer access-1" });
    // All it answered with (§1178): a workout looks among them for its own, and the card shows the last of each sport.
    expect(all).toHaveLength(7);
    expect(all.slice(0, 4)).toEqual([
      { id: "90071992547409931", sport: "run", name: "Tură", day: "2026-12-29", metres: 8213, seconds: 2705, device: "Garmin Forerunner 265", url: "https://www.strava.com/activities/90071992547409931", seenBy: "everyone" },
      { id: "2", sport: "ride", name: "Pe bicicletă", day: "2026-12-29", metres: 8213, seconds: 2705, device: "Garmin Forerunner 265", url: "https://www.strava.com/activities/2", seenBy: null },
      { id: "3", sport: "trail", name: "Tâmpa", day: "2026-12-28", metres: 8213, seconds: 2705, device: null, url: "https://www.strava.com/activities/3", seenBy: "followers_only" },
      { id: "4", sport: "run", name: "", day: "2026-12-29", metres: null, seconds: null, device: null, url: "https://www.strava.com/activities/4", seenBy: null },
    ]);
    // What Strava does not say is not guessed (§1189).
    expect(all[4].seenBy).toBeNull();
  });

  it("names each sport in the site's few words; one Strava adds tomorrow is another sport, never a run (§1195)", async () => {
    const named = { Run: "run", VirtualRun: "run", TrailRun: "trail", WeightTraining: "gym", Workout: "gym", Crossfit: "gym", Yoga: "yoga", Pilates: "yoga", MountainBikeRide: "ride", Swim: "swim", Hike: "hike", Walk: "hike", BackcountrySki: "ski", Badminton: "other", "A sport of next year's": "other" };
    const { strava } = clientAnswering({ body: Object.keys(named).map((sport_type, id) => ({ id, name: "", sport_type, start_date_local: "2026-12-29T07:10:00Z", distance: 0, moving_time: 3600 })) });
    const all = await strava.activities("a");
    expect(all.map(({ sport }) => sport)).toEqual(Object.values(named));
    expect(all.filter(isRun).map(({ sport }) => sport)).toEqual(["run", "run", "trail"]);
  });

  it("reads what stands under one activity and puts the whole of it back, and nothing else of it (§1199)", async () => {
    const { strava, asked } = clientAnswering({ body: { id: 2, description: "Frig.", map: { polyline: "secret-route" } } }, { body: { id: 2, description: null } }, { body: { id: 2 } }, { status: 404 }, { status: 401 });
    expect(await strava.description("access-1", "2")).toBe("Frig.");
    expect(await strava.description("access-1", "2")).toBe("");
    await strava.describe("access-1", "2", "Frig.\n\nȘi încă un rând.");
    expect(asked.map(({ url, init }) => [init.method ?? "GET", url])).toEqual([["GET", "https://www.strava.com/api/v3/activities/2"], ["GET", "https://www.strava.com/api/v3/activities/2"], ["PUT", "https://www.strava.com/api/v3/activities/2"]]);
    expect(asked[2].init.headers).toEqual({ authorization: "Bearer access-1", "content-type": "application/json" });
    expect(JSON.parse(asked[2].init.body as string)).toEqual({ description: "Frig.\n\nȘi încă un rând." });
    await expect(strava.describe("a", "2", "x")).rejects.toEqual(kind("unavailable"));
    await expect(strava.description("a", "2")).rejects.toEqual(kind("ended"));
  });

  it("an access key Strava no longer takes, and a silence, are told apart", async () => {
    const { strava } = clientAnswering({ status: 401 }, { status: 500 });
    await expect(strava.activities("a")).rejects.toEqual(kind("ended"));
    await expect(strava.activities("a")).rejects.toEqual(kind("unavailable"));
  });

  it("ends a link with the application's own pair", async () => {
    const { strava, asked } = clientAnswering({}, { status: 503 });
    await strava.revoke("refresh-1");
    expect(asked[0].url).toBe("https://www.strava.com/oauth/revoke");
    expect(asked[0].init.headers).toEqual({ authorization: `Basic ${btoa("12345:a-secret")}` });
    expect(posted(asked[0])).toEqual({ token: "refresh-1", token_type_hint: "refresh_token" });
    await expect(strava.revoke("refresh-1")).rejects.toEqual(kind("unavailable"));
  });
});
