import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Build identity, resolved here because this file runs during the build and the values it
 * needs — the git checkout, the working tree — exist then and not at runtime. Next inlines
 * anything under `env`, so the deployed bundle carries the answers rather than the tools.
 *
 * Nothing here may throw: a shallow clone, a source archive with no `.git`, or a host that
 * strips git all produce an unknown value, and an unknown value renders as "dev" rather than
 * failing a build over a badge.
 */
function git(...args: string[]): string | undefined {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

/**
 * The migration this build expects the database to be on.
 *
 * Read from Drizzle's own journal, which is the same file the migrator writes its bookkeeping
 * from, so there is no second place to keep in sync. `/api/health` compares it against what the
 * database says has been applied, which is what turns "the landing page 500s" into "the database
 * is one migration behind this build" (`DECISIONS.md` §31).
 */
function readMigrationHead(): { tag: string; when: string } {
  try {
    const journal = JSON.parse(
      readFileSync(new URL("./src/db/migrations/meta/_journal.json", import.meta.url), "utf8"),
    ) as { entries?: Array<{ tag: string; when: number }> };
    const head = journal.entries?.at(-1);
    return head ? { tag: head.tag, when: String(head.when) } : { tag: "", when: "" };
  } catch {
    return { tag: "", when: "" };
  }
}

/**
 * The documentation baseline, read from the top heading of CHANGELOG.md — the same value
 * `docs:check` already forces to agree across every root document, so this reads the one
 * source rather than adding a second place to keep in sync.
 */
function readBaseline(): string {
  try {
    const changelog = readFileSync(new URL("./CHANGELOG.md", import.meta.url), "utf8");
    return /^## (BR-V\S+)/m.exec(changelog)?.[1] ?? "";
  } catch {
    return "";
  }
}

// Vercel exposes the commit it built from; a local build asks git directly.
const commitSha = process.env.VERCEL_GIT_COMMIT_SHA ?? git("rev-parse", "HEAD") ?? "";
// The commit's own date, not the build's: "last updated" means when the code changed, and a
// rebuild of an unchanged commit should not claim the site was updated today.
const commitDate = git("log", "-1", "--format=%cI") ?? "";
const migrationHead = readMigrationHead();

/**
 * Which **deployment** this is — deliberately not which commit.
 *
 * `BUILD_COMMIT` cannot answer "is this tab running the code that is deployed now?", because
 * this club redeploys the same commit with changed environment variables and that is a
 * genuinely different deployment: a Turnstile key arriving, `CONTACT_FORM_TO` being set,
 * `EMAIL_DELIVERY_MODE` changing. The commit is identical and the running site is not.
 *
 * So the identity is the commit *and* the host's own deployment identity, hashed together.
 * Hashed for three reasons. It is opaque, so the answer `/api/build-id` serves to every visitor
 * leaks nothing about the host — `VERCEL_URL` is a deployment hostname, and `AGENTS.md` §8
 * keeps hostnames out of what this repository says. It is a fixed twelve characters, so the
 * comparison never has to reason about length. And it is deterministic, which a build
 * timestamp would not be: `next build` evaluates this file in more than one process, and a
 * wall clock read twice can disagree, which would inline two different identities into two
 * different chunks of the same build.
 *
 * Empty when there is nothing to derive it from — a source archive with no `.git` on a host
 * that is not Vercel. Empty means "never raise the notice" (`shared/ui/new-build.ts`), which
 * is the only honest answer: an identity that cannot change cannot detect a change.
 */
function readDeploymentIdentity(): string {
  /**
   * `VERCEL_DEPLOYMENT_ID` is the deployment's own id; `VERCEL_URL` is its unique hostname,
   * documented as available during the build, so it is the fallback. Neither is a dependency:
   * BR-REQ-101-01 requires this app to run on any Node host honouring `PORT`, and there the
   * commit alone answers — nobody rebuilds a laptop to change a variable and then expects to
   * be told about it.
   */
  const deployment = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_URL ?? "";
  if (!commitSha && !deployment) return "";
  return createHash("sha256").update(`${commitSha}\n${deployment}`).digest("hex").slice(0, 12);
}

/**
 * The copy of the site on Azure App Service (§1127, `docs/AZURE.md` Part 3) runs Next's own small server, with only the packages it
 * uses. Asked for by its build alone (`.github/workflows/azure-site.yml`): Vercel packs the functions itself and never sets this.
 */
const STANDALONE = process.env.BUILD_STANDALONE === "1";

/**
 * What the copy's own build adds to every answer (§1127). The browser's promise to come back over HTTPS alone, for the two years Vercel's
 * front sends by itself. And at any address but the club's — the one Azure gave the copy, where it waits for the domain — a word to
 * the search engines to keep nothing: the same pages a second time. The address is the build's, as `robots.txt` and `llms.txt` are.
 */
function standaloneHeaders() {
  const { club } = standaloneAddress();
  return [
    { source: "/:path*", headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] },
    { source: "/:path*", missing: [{ type: "host" as const, value: `(?:www\\.)?${club}` }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
  ];
}

/** «www.» before the club's address leads to the address itself, for good, as Vercel's own setting does (§1128): Azure has none, and there it would be a second site. */
function standaloneRedirects() {
  const { club, origin } = standaloneAddress();
  return [{ source: "/:path*", has: [{ type: "host" as const, value: `www\\.${club}` }], destination: `${origin}/:path*`, permanent: true }];
}

/** The address the copy answers for: whole, and its name as a pattern, which is how Next compares a host. */
function standaloneAddress() {
  if (!process.env.APP_BASE_URL) throw new Error("BUILD_STANDALONE=1 needs APP_BASE_URL, the address the copy answers for");
  const { origin, hostname } = new URL(process.env.APP_BASE_URL);
  return { origin, club: hostname.replaceAll(".", "\\.") };
}

/**
 * The types of a commit are read once (§1194): by `yarn check:static`, and by the one build of the `checks` job, which also reads the types Next
 * writes for the routes. The fourteen builds of the browser tests and the site's own build are of that same commit, and the reading was
 * 84 of their 90 seconds. A build by hand, with no variable, reads them as ever.
 */
const TYPES_CHECKED = process.env.TYPES_CHECKED === "1";

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: TYPES_CHECKED },
  /**
   * Inlined at build time and read by `src/shared/config/build-info.ts`. Not secrets: a
   * commit hash and a date, on a build whose source the club owns.
   */
  env: {
    BUILD_BASELINE: readBaseline(),
    BUILD_COMMIT: commitSha.slice(0, 7),
    BUILD_COMMITTED_AT: commitDate,
    BUILD_ID: readDeploymentIdentity(),
    BUILD_MIGRATION_TAG: migrationHead.tag,
    BUILD_MIGRATION_WHEN: migrationHead.when,
  },

  // Nothing host-specific belongs here. The app must run with `yarn build && yarn start`
  // on any Node host honouring PORT (BR-REQ-101-01); Vercel is an adapter, not a dependency.

  /**
   * The legal-document PDF (`modules/legal-documents/pdf.ts`). `pdfkit` is left as a real
   * package rather than bundled, and the two Roboto weights and the logo it reads from
   * `src/theme/pdf/` are traced into the route's serverless function explicitly — a file read
   * with `fs` at runtime is invisible to the bundler, and a function shipped without its font
   * renders nothing. Only that route pays for any of it.
   */
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/api/admin/legal/**": ["./src/theme/pdf/*"],
    // The event's share card reads the lockup, the mountains and its fonts at runtime (§609).
    "/[locale]/events/[slug]/share-image": ["./public/brand/logo*.svg", "./src/theme/pdf/*"],
    "/[locale]/events/[slug]/opengraph-image": ["./public/brand/logo*.svg", "./src/theme/pdf/*"],
    // The picture under a runner's link: the white lockup and the fonts (§1180).
    "/[locale]/runners/[address]/share-image/[version]": ["./src/theme/pdf/*"],
    "/[locale]/runners/[address]": ["./src/theme/pdf/*"],
    // `/devs/docs/<name>` reads the repository's Markdown at runtime (`modules/diagnostics/repo-docs.ts`).
    "/[locale]/devs/docs/**": ["./*.md", "./docs/*.md"],
    // `/admin/tasks`'s "Aplicația" / "The app" panel reads `docs/QUEUE.md` the same way (§397).
    "/[locale]/admin/tasks/**": ["./docs/QUEUE.md"],
    // «PR Kit» (§1015): the logo's files, read by a name chosen at runtime, and the font its PDFs set their words in.
    "/api/admin/pr-kit/**": ["./public/brand/kit/*", "./src/theme/pdf/Roboto-*.ttf"],
  },

  /**
   * The sitemap's shared-cache lifetime (§549): it is made per request (`app/sitemap.ts` says why it
   * cannot be static), so the CDN is told to keep it an hour and serve it once more while it is made
   * again. The same file for every crawler, never a person's; nothing else is named here — every
   * other public response is static, and its lifetime is Next's own (`public-cache/page-lifetime.ts`).
   */
  async headers() {
    return [
      { source: "/sitemap.xml", headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" }] },
      ...(STANDALONE ? standaloneHeaders() : []),
    ];
  },

  // `next dev` otherwise appends a block to AGENTS.md and re-adds it on every run.
  // AGENTS.md is one of the six synchronized root documents: it carries the baseline marker,
  // docs:check verifies it, and AGENTS.md §1.4 governs who may edit it. A tool rewriting it
  // on every dev run produces permanent uncommitted churn in a governed file. The advice in
  // that block is worth keeping, so it lives in CLAUDE.md, which is the agent entry point.
  agentRules: false,

  ...(STANDALONE ? { output: "standalone" as const, redirects: async () => standaloneRedirects() } : {}),
};

// Looks for src/i18n/request.ts by default.
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
