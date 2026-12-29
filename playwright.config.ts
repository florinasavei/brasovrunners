import { defineConfig, devices } from "@playwright/test";
import { CLOUDFLARE_TEST_SECRET, CLOUDFLARE_TEST_SITE_KEY, TURNSTILE_E2E_PORT, TURNSTILE_E2E_URL } from "./tests/e2e/support/turnstile-server";

/**
 * End-to-end tests.
 *
 * Deliberately NOT part of `yarn check`. These need a running server and a real database;
 * `check` runs on every commit and in CI without either, and coupling them would mean no
 * commit is possible on a machine with no Docker. Run them with `yarn test:e2e`.
 *
 * AGENTS.md §20.4 and BR-REQ-041-01 criterion 8 require every journey to run under a mobile
 * viewport as well as desktop, so both projects below are mandatory rather than a nicety —
 * the phone is the design target (BR-BUS-041).
 */
/**
 * Below 32768 on purpose. The port was 47830, which sits inside Linux's ephemeral range
 * (32768–60999): on 2026-09-18 a CI run failed with `EADDRINUSE :::47830` before a single test
 * ran, because some outgoing connection in the same job — the database client, a package
 * fetch — had been handed 47830 as its local port, and `next start` could not bind it. A
 * port under the range cannot be handed out that way. Windows's range starts at 49152, which
 * is why it never happened on a laptop.
 */
/**
 * `E2E_DEV=1` runs the suite against `next dev` rather than a production build (§370) — for
 * `tests/e2e/dev-routes.spec.ts`, which exists because a page can work built and fail under
 * `yarn dev`. It gets a port of its own, 4784, so it never reuses a production server a routine
 * run left on 4783 and reports that server's answers as the development one's.
 */
const DEV = process.env.E2E_DEV === "1";
const PORT = Number(process.env.E2E_PORT ?? (DEV ? 4784 : 4783));
const baseURL = `http://localhost:${PORT}`;

/**
 * A second server over the same build and the same database, with the anti-bot check ON (§502).
 *
 * The suite's own server runs without Turnstile keys, on purpose: every form there is sent without
 * waiting for Cloudflare, and no spec depends on a third party. But the one defect that lived in
 * the wait itself — a press held for the token and never sent after the widget said «Success!» —
 * cannot show where there is no widget. So this one process renders it, with Cloudflare's own
 * published test keys (a site key that always passes and the secret that accepts only its dummy
 * token — public values from Cloudflare's testing page, never the club's). Only
 * `registration-turnstile.spec.ts` points at it. Not under `E2E_DEV`, which is about `next dev`.
 * The port, the keys and the spec's stand-in script are in `tests/e2e/support/turnstile-server.ts`.
 */

/** The suite's own server: every spec but one talks to it. */
const suiteServer = {
  // The production server, not `next dev`: this is the artefact that gets deployed, and
  // dev-only behaviour has hidden real bugs before. `E2E_DEV=1` is the one exception, and it
  // exists for the reverse case — a bug only `next dev` shows (§370).
  command: DEV ? `yarn next dev --port ${PORT}` : `yarn build && yarn start --port ${PORT}`,
  url: `${baseURL}/ro`,
  reuseExistingServer: !process.env.CI,
  // The build runs inside this wait. On 2026-11-17 two releases in a row stopped because one shard's build
  // passed three minutes (`Timed out waiting 180000ms from config.webServer`), the tests never ran: five.
  timeout: 300_000,
  env: {
    PORT: String(PORT),
    APP_BASE_URL: baseURL,
    /**
     * The footer's social marks render only when the club's addresses are configured, and
     * CI configures none — so the specs that measure the marks (`footer.spec.ts`: three 44px
     * targets, none over another, each taking its tap) had nothing to measure there. These
     * are placeholders on the networks' own hosts, never the club's handles; a value already
     * in the environment wins, since Next reads `.env.local` under what is set.
     */
    CLUB_FACEBOOK_URL: process.env.CLUB_FACEBOOK_URL || "https://www.facebook.com/e2e-club",
    CLUB_INSTAGRAM_URL: process.env.CLUB_INSTAGRAM_URL || "https://www.instagram.com/e2e-club",
    CLUB_STRAVA_URL: process.env.CLUB_STRAVA_URL || "https://www.strava.com/clubs/e2e-club",
    CLUB_YOUTUBE_URL: process.env.CLUB_YOUTUBE_URL || "https://www.youtube.com/@e2e-club",
    /**
     * A developer's own `.env.local` legitimately carries a real `NEON_API_KEY` and
     * `NEON_PROJECT_ID` — this same file backs `yarn build && yarn start` above — but the
     * suite must never call the real Neon API. `env.ts`'s `E2E_DISABLE_NEON` blanks both, the
     * same way `CLUB_*` above wins over `.env.local`: set here, before Next loads that file.
     */
    E2E_DISABLE_NEON: "true",
    /**
     * The weather forecast (§402) the same way: the suite's server answers every forecast with
     * one fixed hour (`weather/source.ts`, `stubForecast`) and never reaches Open-Meteo, so a
     * spec can read the row's words and a run does not depend on somebody else's API.
     */
    E2E_WEATHER_STUB: "true",
    /**
     * A save that carries a YouTube film fetches its poster from `i.ytimg.com`
     * (`modules/media/video-poster.ts`) — a real third party this suite's CI runner may have
     * no route to. `env.ts`'s `E2E_STUB_YOUTUBE_POSTER` swaps that one fetch for an
     * in-process fixture, the same shape as `E2E_DISABLE_NEON` above.
     */
    E2E_STUB_YOUTUBE_POSTER: "true",
    /**
     * Under CI's `APP_ENV=test` the server's store is a Map the specs cannot reach; this lets a
     * miss there read `.media/` on the disk, where `older-pictures.spec.ts` writes a picture as
     * the site stored one before §414 (`env.ts`, `E2E_FAKE_MEDIA_FROM_DISK`, §430).
     */
    E2E_FAKE_MEDIA_FROM_DISK: "true",
    /**
     * Under CI's `APP_ENV=test` the request that queues a message does not drain the outbox
     * (`notifications/drain.ts`); this makes the suite's server drain it as every deployed
     * environment and a laptop's `local` do, so a spec can read a sent message on `/devs` →
     * «Emailuri» (`family-registration.spec.ts`) and a link minted by a spec is not later
     * superseded by a send nobody expected (`env.ts`, `E2E_DRAIN_OUTBOX`).
     */
    E2E_DRAIN_OUTBOX: "true",
  },
};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,

  /**
   * **One worker in CI, and the reason is the fixture rather than the machine (§212.)**
   *
   * Several suites drive the *same* featured event — `ensureRegistrationIsOpen` sets its mode,
   * its window and its fifty places, and then a spec registers somebody against it. Run in
   * parallel against one database, two workers interleave: one opens registration while another
   * is submitting, or fills the last place another is counting. The symptom is a handful of
   * specs that pass alone and fail together, which is the most expensive kind of red.
   *
   * The honest fix is a fixture per worker — an event of its own, created and torn down — and
   * that is a change to every backoffice spec's setup rather than a line here. Until then CI
   * runs them one at a time and says so, because a suite nobody trusts is worse than a slow one.
   *
   * It costs less than it used to: since §209 a pull request runs one viewport rather than two,
   * so serial-desktop is roughly what parallel-both-projects cost before.
   *
   * The wall clock is bought back across machines instead (§431): CI splits the suite with
   * `--shard=i/n` over several runners, each with its own PostgreSQL seeded from nothing, and
   * this one worker is per shard — the isolation this comment is about holds inside each.
   */
  workers: process.env.CI ? 1 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The HTML report is what the failure artifact uploads; "github" alone writes nothing to
  // disk, which is why the first failing runs had "no valid artifacts" and no trace to read.
  // "list" prints each test and its time as it ends: where a run that hangs is standing, and what the
  // shards' weights are measured from (`PWTEST_SHARD_WEIGHTS`, .github/workflows/docs-check.yml).
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",

  use: {
    baseURL,
    trace: "on-first-retry",
    // Claude Code on the web ships its own Chromium and cannot download Playwright's;
    // scripts/cloud-setup.sh names it here (§501). Unset everywhere else.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },

  projects: [
    {
      // 320px is the narrowest viewport BR-REQ-041-01 criterion 1 names. Pixel 5 is 393px,
      // so the width is overridden rather than trusting a device preset to be narrow enough.
      // The screen too: since Chrome 159 (Playwright 1.65) a picture's `sizes` in `vw` is chosen
      // against the emulated screen, so a 393px screen behind a 320px viewport took a rung too
      // wide (`gallery.spec.ts`). A real phone's screen is as wide as its viewport.
      name: "mobile",
      use: { ...devices["Pixel 5"], viewport: { width: 320, height: 720 }, screen: { width: 320, height: 720 } },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: DEV
    ? suiteServer
    : [
        suiteServer,
        {
          // After the suite's server, which builds: Playwright starts these one after the other, so
          // this one serves the build that one just made. Locally a server already on the port is
          // reused as it is — another worktree's, built from another branch — so a second checkout
          // running e2e at the same time sets its own `E2E_PORT` and `E2E_TURNSTILE_PORT`.
          command: `yarn start --port ${TURNSTILE_E2E_PORT}`,
          url: `${TURNSTILE_E2E_URL}/ro`,
          reuseExistingServer: !process.env.CI,
          timeout: 180_000,
          env: {
            ...suiteServer.env,
            PORT: String(TURNSTILE_E2E_PORT),
            APP_BASE_URL: TURNSTILE_E2E_URL,
            TURNSTILE_SITE_KEY: CLOUDFLARE_TEST_SITE_KEY,
            TURNSTILE_SECRET_KEY: CLOUDFLARE_TEST_SECRET,
          },
        },
      ],
});
