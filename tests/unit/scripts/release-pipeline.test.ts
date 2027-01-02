import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createClock, formatDuration, waitForRun } from "../../../scripts/ship-checks.mjs";

/**
 * §504 — the release pipeline tests one tree once. `docs-check.yml` records a tree that passed
 * everything and skips the heavy jobs on a run of the same tree; a pull request runs the whole
 * suite on fourteen shards; `yarn ship` waits on a run by its status and times its own steps.
 * Since 2026-10-20 `yarn check` runs as two kinds of job — `checks` (`yarn check:static`, the build)
 * and four `unit` shards (`yarn test --shard=i/4`) — whose joint verdict is the one check `docs-check`:
 * the same command as the hook's, cut into runners, never into other commands (BR-REQ-090-02).
 * §1197 — a change of screens alone is published before its browser tests, cut into more runners, and recorded under a name of
 * its own (`later`, `checked`, `screens-tree`); which changes those are is `screens-only.test.ts`'s.
 *
 * GitHub cannot run here, so the workflow is held to the lines that make it safe: a skip only by a
 * job's condition (a skipped *workflow* stays "Pending" on a required check, a skipped *job*
 * reports "Success"), never a skip when the record is missing or the gate itself failed, and a
 * record trusted only from this workflow on this repository's own branches.
 */
const workflow = readFileSync(".github/workflows/docs-check.yml", "utf8").replace(/\r\n/g, "\n");

/** One job's block: from its `  name:` line to the next job's. */
function job(name: string): string {
  const jobs = workflow.slice(workflow.indexOf("\njobs:\n"));
  const start = jobs.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = jobs.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z0-9-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const SKIP_WHEN_CHECKED = "if: ${{ !cancelled() && needs.tested-tree.outputs.tested != 'true' && needs.tested-tree.outputs.checked != 'true' }}";
const SKIP_WHEN_TESTED_OR_LATER = "if: ${{ !cancelled() && needs.tested-tree.outputs.tested != 'true' && needs.tested-tree.outputs.later != 'true' }}";

describe("§504 docs-check: one tree, tested once", () => {
  it("always runs as a workflow — no path or branch filter on a pull request — and asks for no write", () => {
    expect(workflow).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[qa, main\]\n/m);
    expect(workflow).not.toMatch(/paths(-ignore)?:|branches-ignore:/);
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n(?: {2}#.*\n)* {2}actions: read\n\n/m);
    expect(workflow).not.toMatch(/: write\b/);
  });

  it("keeps the two check names ship and branch protection read, each the verdict of its jobs", () => {
    // The hook's `yarn check` is `check:static` followed by `test`: CI runs exactly those two — and, beside them in the
    // `checks` job, the fork check (§882), which `yarn test` cannot run because it reads a made-up club's folder. The road
    // for screens runs `check:static`'s own two parts on two runners (§1197, `screens-only.test.ts`).
    expect(job("checks")).toMatch(/run: yarn check:static\n/);
    expect(job("unit")).toContain("run: yarn test --shard=${{ matrix.shard }}/$SHARD_TOTAL");
    expect(workflow.match(/run: yarn (check|test)\b[^\n]*/g)).toEqual(["run: yarn check:static", "run: yarn test:fork", "run: yarn test --shard=${{ matrix.shard }}/$SHARD_TOTAL", "run: yarn test:concurrency", "run: yarn test:e2e --shard=${{ matrix.shard }}/$SHARD_TOTAL"]);
    expect(job("docs-check")).toContain("needs: [tested-tree, checks, unit]");
    expect(job("docs-check")).toContain("if: always()");
    expect(job("e2e")).toContain("needs: [tested-tree, e2e-shard]");
    expect(job("e2e")).toContain("if: always()");
    // A `name:` on either job would rename the required check.
    expect(job("docs-check")).not.toMatch(/^ {4}name:/m);
    expect(job("e2e")).not.toMatch(/^ {4}name:/m);
    // A failed lookup must not turn a green run red.
    expect(job("tested-tree")).toMatch(/^ {4}continue-on-error: true$/m);
  });

  it("names the tree it tested and trusts only this workflow's record from this repository", () => {
    const gate = job("tested-tree");
    expect(gate).toContain("tree=$(git rev-parse 'HEAD^{tree}')");
    expect(gate).toContain("actions/artifacts?name=$1-$tree");
    expect(gate).toContain("if run=$(recorded tested-tree); then");
    expect(gate).toContain("if run=$(recorded screens-tree); then");
    expect(gate).toContain(".expired == false");
    // Trusted for 24 hours at most: the e2e seed builds its events relative to today.
    expect(gate).toContain("(.created_at | fromdateiso8601) > (now - 86400)");
    expect(gate).toContain(".workflow_run.head_repository_id == .workflow_run.repository_id");
    expect(gate).toContain("select(.head_repository.id == .repository.id) | .path");
    expect(gate).toMatch(/\.github\/workflows\/docs-check\.yml\|\.github\/workflows\/docs-check\.yml@\*\)/);
    // Any failure of the lookup is "not tested": the failure mode is a full run.
    expect(gate).toContain('2>/dev/null) || runs=""');
    expect(gate.match(/tested=true/g)).toHaveLength(1);
    // The record of the road for screens says «checked», never «tested»: the browser tests have not run.
    expect(gate.match(/checked=true/g)).toHaveLength(1);
    expect(gate.indexOf("recorded screens-tree")).toBeLessThan(gate.indexOf("checked=true"));
    // By hand, the whole run again.
    expect(gate).toContain('if [ "$FULL" = "true" ]');
  });

  it("skips the heavy jobs only by their own condition, and runs them if the gate failed", () => {
    for (const [name, condition] of [
      ["checks", SKIP_WHEN_CHECKED],
      ["unit", SKIP_WHEN_CHECKED],
      ["e2e-shard", SKIP_WHEN_TESTED_OR_LATER],
    ]) {
      expect(job(name)).toContain("needs: tested-tree");
      expect(job(name)).toContain(condition);
    }
  });

  it("calls docs-check green only when the static checks and every unit shard passed, now or before on this tree", () => {
    expect(job("docs-check")).toContain(
      'test "${{ needs.tested-tree.outputs.tested }}" = "true" || test "${{ needs.tested-tree.outputs.checked }}" = "true" || { test "${{ needs.checks.result }}" = "success" && test "${{ needs.unit.result }}" = "success"; }',
    );
    const unit = job("unit");
    // Four beside the browser shards; twelve where those run after publishing. The total is the matrix's own, so a shard is never left out.
    expect(unit).toContain("shard: ${{ fromJSON(needs.tested-tree.outputs.later == 'true' && '[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]' || '[1, 2, 3, 4]') }}");
    expect(unit).toContain("name: unit ${{ matrix.shard }}/${{ strategy.job-total }}");
    expect(unit).toContain("SHARD_TOTAL: ${{ strategy.job-total }}\n");
    expect(job("checks")).toContain("part: ${{ fromJSON(needs.tested-tree.outputs.later == 'true' && '[\"types\", \"lint\", \"build\"]' || '[\"all\"]') }}");
    expect(unit).toContain("fail-fast: false");
    // PGlite runs PostgreSQL in process: no database service on these runners.
    expect(unit).not.toContain("services:");
  });

  it("calls e2e green without shards only when the tree was already tested, or its screens are tested after they are published", () => {
    expect(job("e2e")).toContain(
      'test "${{ needs.tested-tree.outputs.tested }}" = "true" || test "${{ needs.tested-tree.outputs.later }}" = "true" || test "${{ needs.e2e-shard.result }}" = "success"',
    );
  });

  it("records the tree only when yarn check and every shard passed, and a failed record fails nothing", () => {
    const record = job("record-tested-tree");
    expect(record).toContain("needs: [tested-tree, docs-check, e2e-shard]");
    expect(record).toContain("needs.docs-check.result == 'success' && (needs.e2e-shard.result == 'success' || (needs.tested-tree.outputs.later == 'true' && needs.tested-tree.outputs.checked != 'true'))");
    // «tested-tree» is written only after every browser shard passed; without them the record is «screens-tree» (§1197).
    expect(record).toContain("name: ${{ needs.e2e-shard.result == 'success' && 'tested-tree' || 'screens-tree' }}-${{ needs.tested-tree.outputs.tree }}");
    expect(record).toMatch(/uses: actions\/upload-artifact@v7\n\s+continue-on-error: true\n/);
    // The record expires after a day, the shortest GitHub keeps one; never the old fortnight.
    expect(record).toMatch(/^\s+retention-days: 1$/m);
    expect(workflow.match(/retention-days: (\d+)/g)).toEqual(["retention-days: 7", "retention-days: 1"]);
  });

  it("runs the whole suite, both projects, on fourteen shards on every run — a pull request included", () => {
    const shards = job("e2e-shard");
    expect(shards).toContain("shard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]");
    expect(shards).toContain("name: e2e ${{ matrix.shard }}/14");
    expect(shards).toContain("SHARD_TOTAL: 14\n");
    expect(shards).toContain("run: yarn test:e2e --shard=${{ matrix.shard }}/$SHARD_TOTAL");
    // One weight a shard, or Playwright refuses to run: they make the shards equal in minutes, not in tests.
    expect(shards.match(/PWTEST_SHARD_WEIGHTS: "([\d:]+)"/)?.[1].split(":")).toHaveLength(14);
    expect(shards).not.toContain("--project");
    expect(shards).not.toContain("github.event_name");
    expect(shards).toMatch(/- run: yarn test:concurrency\n\s+if: matrix\.shard == 1\n/);
  });

  // 84 of a build's 90 seconds, fifteen times over on one commit (§1194).
  it("reads a commit's types once: in `checks`, whose build reads the routes' own too, and in none of the other builds", () => {
    const config = readFileSync("next.config.ts", "utf8");
    expect(config).toContain('const TYPES_CHECKED = process.env.TYPES_CHECKED === "1";');
    expect(config).toContain("typescript: { ignoreBuildErrors: TYPES_CHECKED },");
    expect(job("checks")).toContain("run: yarn check:static\n");
    expect(job("checks")).toContain("run: yarn build || ");
    expect(job("checks")).toMatch(/- name: Build\n {8}if: matrix\.part == 'all' \|\| matrix\.part == 'build'\n/);
    expect(job("checks")).not.toMatch(/^ +TYPES_CHECKED:/m);
    expect(job("e2e-shard")).toMatch(/^ {6}TYPES_CHECKED: "1"$/m);
    expect(workflow.match(/^ +TYPES_CHECKED:/gm)).toHaveLength(1);
    const site = readFileSync(".github/workflows/azure-site.yml", "utf8").replace(/\r\n/g, "\n");
    expect(site).toMatch(/^ {10}TYPES_CHECKED: "1"\n {8}run: yarn build$/m);
  });
});

describe("§504 ship: waiting on one run by its status", () => {
  const readings = (list: Array<{ status: string; conclusion?: string | null } | null>) => {
    let i = 0;
    const slept: number[] = [];
    return {
      read: () => list[Math.min(i++, list.length - 1)],
      sleep: async (seconds: number) => {
        slept.push(seconds);
      },
      reads: () => i,
      slept,
    };
  };

  it("waits for the run to appear and then to complete, whatever the conclusion reads meanwhile", async () => {
    // A rerun reads its previous conclusion while queued: only "completed" ends the wait.
    const r = readings([null, null, { status: "queued", conclusion: "failure" }, { status: "in_progress" }, { status: "completed", conclusion: "success" }]);
    expect(await waitForRun(r.read, { sleep: r.sleep, every: 15 })).toMatchObject({ status: "completed", conclusion: "success" });
    expect(r.reads()).toBe(5);
    expect(r.slept).toEqual([15, 15, 15, 15]);
  });

  it("reads gh's upper-case states too, and an empty conclusion is not success", async () => {
    const r = readings([{ status: "COMPLETED", conclusion: "FAILURE" }]);
    expect(await waitForRun(r.read, { sleep: r.sleep })).toMatchObject({ status: "completed", conclusion: "failure" });
    const blank = readings([{ status: "completed", conclusion: null }]);
    expect(await waitForRun(blank.read, { sleep: blank.sleep })).toMatchObject({ status: "completed", conclusion: "" });
  });

  it("gives up on a run that never appears, and on one that never completes", async () => {
    const none = readings([null]);
    expect(await waitForRun(none.read, { sleep: none.sleep, maxMissing: 3 })).toEqual({ status: "missing" });
    expect(none.reads()).toBe(3);

    const stuck = readings([{ status: "in_progress" }]);
    expect(await waitForRun(stuck.read, { sleep: stuck.sleep, polls: 4 })).toEqual({ status: "timeout", run: { status: "in_progress" } });
    expect(stuck.slept).toHaveLength(3);
  });

  it("lets the caller act on a waiting run — the migration's approval — before it completes", async () => {
    const seen: string[] = [];
    const r = readings([{ status: "waiting" }, { status: "in_progress" }, { status: "completed", conclusion: "success" }]);
    await waitForRun(r.read, { sleep: r.sleep, onRead: (run) => void seen.push(String(run.status)) });
    expect(seen).toEqual(["waiting", "in_progress"]);
  });
});

describe("§504 ship: the clock it keeps of itself", () => {
  it("formats minutes and seconds without wrapping into hours", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65_400)).toBe("1:05");
    expect(formatDuration(62 * 60_000 + 7_000)).toBe("62:07");
    expect(formatDuration(-5)).toBe("0:00");
  });

  it("times each step to the next one's start, and the whole", () => {
    let t = 1_000;
    const clock = createClock(() => t);
    clock.step("batch PR #1");
    t += 12 * 60_000;
    clock.step("qa run");
    t += 90_000;
    clock.end();
    t += 5_000;
    expect(clock.summary()).toEqual({
      steps: [
        { name: "batch PR #1", ms: 12 * 60_000 },
        { name: "qa run", ms: 90_000 },
      ],
      totalMs: 12 * 60_000 + 95_000,
    });
    expect(clock.report()).toEqual(["  batch PR #1   12:00", "  qa run         1:30", "  total         13:35"]);
  });

  it("says each step's time the moment it ends, not only at the end", () => {
    let t = 0;
    const said: string[] = [];
    const clock = createClock(() => t, (s) => said.push(`${s.name} ${formatDuration(s.ms)}`));
    clock.step("batch PR #1");
    t += 60_000;
    expect(said).toEqual([]);
    clock.step("qa run");
    expect(said).toEqual(["batch PR #1 1:00"]);
    t += 9 * 60_000 + 10_000;
    clock.end();
    expect(said).toEqual(["batch PR #1 1:00", "qa run 9:10"]);
    clock.end();
    expect(said).toHaveLength(2);
  });

  it("counts a step still open at a stop, and says it stopped there", () => {
    let t = 0;
    const clock = createClock(() => t);
    clock.step("release PR");
    t += 61_000;
    expect(clock.summary().steps).toEqual([{ name: "release PR", ms: 61_000, open: true }]);
    expect(clock.report()[0]).toBe("  release PR    1:01  (stopped here)");
  });
});
