#!/usr/bin/env node
/**
 * The club's Azure as `infra/` writes it (`infra/README.md`): what differs, and with `--apply`, making Azure so.
 *
 *   yarn infra qa                    dry run: what Azure would change; changes nothing
 *   yarn infra qa --apply            changes it; production wants `--yes` as well, as its migrations do
 *   yarn infra practice --apply      a whole new copy of the site, once infra/practice.bicepparam is written
 *
 * After Bicep it makes what Bicep cannot, and only where it is missing, so a run cut short is run again: the site's own role and
 * database with its migrations, the first settings of a site that has none, and GitHub's environment `azure-<name>`. Those settings
 * are the copy's own address, database and keys and no provider's: it sends no email and nobody can sign in, until the owner says.
 *
 * The account is the club's own: AZURE_CONFIG_DIR and AZURE_SUBSCRIPTION_ID in `.env.local`, and any other subscription is refused.
 * No password is printed or put among a command's words. A new copy's are written to `.env.local` before anything uses them.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { readClub } from "./club-files.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** Where Azure keeps the record of a deployment; nothing runs there, and it can never change for the same name. */
const RECORDS = "germanywestcentral";
const CLUB_FACTS = ["CLUB_LEGAL_NAME", "CLUB_REGISTRATION_NUMBER", "CLUB_REGISTERED_ADDRESS", "CLUB_FACEBOOK_URL", "CLUB_INSTAGRAM_URL", "CLUB_STRAVA_URL", "CLUB_YOUTUBE_URL"];

function fail(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

/** The one reason under Azure's layers of «a deployment failed». */
export function reasonOf(text) {
  const reasons = [...text.matchAll(/"code": ?"([^"]+)", ?"message": ?"([^"]+)"/g)];
  return reasons.at(-1)?.slice(1).join(": ") ?? (text.trim().slice(-1500) || "no answer");
}

/** One `az` command, its JSON back. Through a shell, because on Windows `az` is a script: every word given here is ours, without a space. */
function az(...words) {
  const run = spawnSync(["az", ...words, "--only-show-errors", "--output", "json"].join(" "), { shell: true, cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  if (run.status !== 0) fail(`az ${words.slice(0, 3).join(" ")} refused.\n  ${reasonOf(run.stderr ?? "")}\n  What was made stays: run it again.`);
  return JSON.parse(run.stdout.slice(run.stdout.search(/[{[]/)));
}

function gh(args, input) {
  const run = spawnSync("gh", args, { cwd: ROOT, encoding: "utf8", input });
  if (run.status !== 0) fail(`gh ${args.slice(0, 2).join(" ")} refused: ${(run.stderr || "is it installed?").trim()}`);
  return run.stdout;
}

/** One question to Azure itself; null where the thing does not exist. */
async function arm(token, method, path, version, body) {
  const answer = await fetch(`https://management.azure.com${path}?api-version=${version}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (answer.status === 404) return null;
  if (!answer.ok) fail(`Azure answered ${answer.status} to ${method} ${path.split("/providers/").pop()}`);
  return answer.json();
}

/** Azure asks a password for a capital, a small letter and a digit: the first three are that, the forty after them are chance. */
const newSecret = () => `aA1${randomBytes(30).toString("base64url")}`;

/** A value of the copy's own: from `.env.local`, or made now and written there first. */
function kept(name, make) {
  if (!process.env[name]) {
    process.env[name] = make();
    appendFileSync(".env.local", `\n${name}=${process.env[name]}\n`);
  }
  return process.env[name];
}

/** What Azure gives by itself and reports although the file leaves it alone: a database server's disk and copies, and a word of Windows on a Linux site. */
const GIVEN_BY_AZURE = /flexibleServers\S+ {2}properties\.(replica|replicationRole|dataEncryption|storage\.(iops|tier|type))$|siteConfig\.netFrameworkVersion$/;

/**
 * Azure's answer to «what would change», as lines. Three things it reports are not changes: a value it gave by itself, one it works
 * out only while it runs (written «[…]»), and the site's configuration, which it cannot see: `running` is that, read apart.
 */
export function differences(whatIf, running = {}) {
  const lines = [...(whatIf.potentialChanges ?? []), ...(whatIf.diagnostics ?? [])].map((unknown) => `unknown  ${unknown.message ?? unknown.resourceId}`);
  const leaves = (delta, at = "") =>
    (delta ?? []).flatMap((change) => {
      const path = at ? `${at}.${change.path}` : change.path;
      return change.children?.length ? leaves(change.children, path) : [{ ...change, path }];
    });
  for (const { changeType, resourceId, delta } of whatIf.changes ?? []) {
    if (["NoChange", "Ignore"].includes(changeType)) continue;
    const where = resourceId.split("/resourceGroups/").pop().replace("/providers/", "  ");
    if (changeType !== "Modify") {
      lines.push(`${changeType.toLowerCase()}  ${where}`);
      continue;
    }
    for (const { path, propertyChangeType, before, after } of leaves(delta)) {
      const seen = running[path.split("properties.siteConfig.")[1]] ?? before;
      if (propertyChangeType === "NoEffect" || (typeof after === "string" && after.startsWith("["))) continue;
      if (GIVEN_BY_AZURE.test(`${where}  ${path}`) || JSON.stringify(seen) === JSON.stringify(after)) continue;
      lines.push(`modify  ${where}  ${path}: ${JSON.stringify(seen)} → ${JSON.stringify(after)}`);
    }
  }
  return lines;
}

/** Why an `--apply` does not go on, or null: nothing written here removes anything, and what Azure cannot foresee is for a person to look at. */
export function refusalOf(environment, flags, lines) {
  if (lines.some((line) => /^(delete|unknown|unsupported)/.test(line))) return "Nothing is changed: a line above is not one this command makes.";
  if (environment === "production" && !flags.includes("--yes")) return "Nothing is changed. Production wants the lines above read first, then --apply --yes.";
  return null;
}

/** The site's own role and database, which sorts by PostgreSQL's own `C.UTF-8`: Azure can make a database, but not that one. */
async function makeDatabase(host, slug, admin, passwords) {
  const role = `${slug}_app`;
  const as = async (database, work) => {
    const client = new pg.Client({ host, user: admin, password: passwords.admin, database, ssl: true, connectionTimeoutMillis: 10_000 });
    await client.connect();
    try {
      return await work((sql, values) => client.query(sql, values));
    } finally {
      await client.end();
    }
  };
  // A new server's door opens within five minutes of its rule.
  for (let left = 30; ; left--) {
    try {
      await as("postgres", (query) => query("select 1"));
      break;
    } catch (error) {
      if (left === 0) throw error;
      await new Promise((done) => setTimeout(done, 10_000));
    }
  }
  // The slug is a word of small letters and the password of letters, digits, «-» and «_»: nothing here has a quote in it.
  await as("postgres", async (query) => {
    const known = (await query("select 1 from pg_roles where rolname = $1", [role])).rowCount > 0;
    await query(`${known ? "alter" : "create"} role "${role}" login password '${passwords.site}'`);
    await query(`grant "${role}" to "${admin}" with set true`);
    await query(`create database "${slug}" owner "${role}" template template0 encoding 'UTF8' locale_provider builtin builtin_locale 'C.UTF-8' locale 'C.UTF-8'`);
    await query(`alter database "${slug}" set default_text_search_config = 'pg_catalog.simple'`);
    await query(`alter database "${slug}" set timezone = 'GMT'`);
  });
  await as(slug, (query) => query(`alter schema public owner to "${role}"`));
}

/** GitHub's side of its way in: an environment open to one branch, with what the workflow needs to find the site. */
function makeGithubEnvironment(name, branch, values) {
  const at = `repos/{owner}/{repo}/environments/${name}`;
  gh(["api", "-X", "PUT", at, "--input", "-"], JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } }));
  gh(["api", "-X", "POST", `${at}/deployment-branch-policies`, "-f", `name=${branch}`]);
  for (const [key, value] of Object.entries(values)) if (value) gh(["secret", "set", key, "--env", name], value);
}

async function main() {
  const [environment, ...flags] = process.argv.slice(2);
  if (!/^[a-z]{2,10}$/.test(environment ?? "")) fail("Usage: yarn infra <environment> [--apply]");
  const file = `infra/${environment}.bicepparam`;
  if (!existsSync(path.join(ROOT, file))) fail(`There is no ${file}: a new copy starts with that file (infra/README.md).`);

  const subscription = process.env.AZURE_SUBSCRIPTION_ID;
  const signedIn = az("account", "get-access-token");
  if (!subscription || signedIn.subscription !== subscription) fail("Not the club's subscription. Set AZURE_CONFIG_DIR and AZURE_SUBSCRIPTION_ID in .env.local, then `az login`: docs/AZURE.md § Access.");
  const ask = (...question) => arm(signedIn.accessToken, ...question);

  const { slug, shortName } = readClub();
  const own = `AZURE_PG_${environment.toUpperCase()}`;
  const group = `/subscriptions/${subscription}/resourceGroups/rg-${slug}-${environment}/providers`;
  const site = `${group}/Microsoft.Web/sites/app-${slug}-${environment}`;
  const servers = await ask("GET", `${group}/Microsoft.DBforPostgreSQL/flexibleServers`, "2025-08-01");
  const apply = flags.includes("--apply");
  // Only a server that does not exist yet is given a password (a dry run's is thrown away): given to one that does, it would change it, and no
  // dry run would say so.
  process.env.INFRA_DATABASE_PASSWORD = servers?.value.length ? "" : apply ? kept(`${own}_ADMIN_PASSWORD`, newSecret) : newSecret();

  const running = await ask("GET", `${site}/config/web`, "2025-03-01");
  const answer = az("deployment", "sub", "what-if", "--name", `infra-${environment}`, "--location", RECORDS, "--parameters", file, "--no-pretty-print");
  if (answer.status !== "Succeeded") fail(`Azure could not say what it would change: ${reasonOf(JSON.stringify(answer.error ?? answer.status))}`);
  const found = differences(answer, running?.properties);
  console.log(found.length ? `\n  ${environment}: Azure would do this.\n\n${found.map((line) => `    ${line}`).join("\n")}\n` : `\n  ${environment}: Azure is as written.\n`);
  if (!apply) return;
  const refusal = refusalOf(environment, flags, found);
  if (refusal) fail(refusal);

  console.log(`  Making it so${servers?.value.length ? "" : "; a new copy takes about ten minutes"}.`);
  const { outputs } = az("deployment", "sub", "create", "--name", `infra-${environment}`, "--location", RECORDS, "--parameters", file).properties;
  const address = outputs.site.value;
  const host = outputs.database.value;

  const databases = await ask("GET", `${group}/Microsoft.DBforPostgreSQL/flexibleServers/${host.split(".")[0]}/databases`, "2025-08-01");
  if (!databases.value.some(({ name }) => name === slug)) {
    const passwords = { admin: kept(`${own}_ADMIN_PASSWORD`, newSecret), site: kept(`${own}_APP_PASSWORD`, newSecret) };
    const url = Object.assign(new URL(`postgresql://${host}:5432/${slug}?sslmode=require`), { username: `${slug}_app`, password: passwords.site });
    kept(`DATABASE_URL_${environment.toUpperCase()}`, () => url.href);
    await makeDatabase(host, slug, `${shortName.toLowerCase()}admin`, passwords);
    const migrated = spawnSync(process.execPath, ["scripts/db-migrate.mjs", environment, "--yes"], { cwd: ROOT, stdio: "inherit" });
    if (migrated.status !== 0) fail(`The database is made but its tables are not: yarn db:migrate:env ${environment} --yes`);
  }

  const facts = Object.fromEntries(CLUB_FACTS.filter((name) => process.env[name]).map((name) => [name, process.env[name]]));
  const settings = (await ask("POST", `${site}/config/appsettings/list`, "2025-03-01")).properties;
  if (!settings.APP_BASE_URL) {
    // Azure replaces the whole list with the one it is sent, so what is there goes back with it.
    await ask("PUT", `${site}/config/appsettings`, "2025-03-01", {
      properties: {
        ...settings,
        ...facts,
        APP_ENV: environment === "production" ? "production" : "qa",
        APP_BASE_URL: address,
        AUTH_URL: address,
        AUTH_SECRET: newSecret(),
        JOB_SECRET: newSecret(),
        DATABASE_URL: process.env[`DATABASE_URL_${environment.toUpperCase()}`],
        SCM_DO_BUILD_DURING_DEPLOYMENT: "false",
        WEBSITES_CONTAINER_START_TIME_LIMIT: "600",
      },
    });
    console.log("  Its first settings are sent.");
  }

  const secrets = spawnSync("gh", ["secret", "list", "--env", `azure-${environment}`, "--json", "name", "--jq", ".[].name"], { cwd: ROOT, encoding: "utf8" });
  if (!(secrets.stdout ?? "").split(/\s+/).includes("AZURE_APP")) {
    makeGithubEnvironment(`azure-${environment}`, environment === "production" ? "main" : "qa", {
      ...facts,
      APP_BASE_URL: address,
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      AZURE_TENANT_ID: signedIn.tenant,
      AZURE_SUBSCRIPTION_ID: subscription,
      AZURE_GROUP: `rg-${slug}-${environment}`,
      AZURE_CLIENT_ID: outputs.githubClient.value,
      AZURE_APP: `app-${slug}-${environment}`,
    });
    console.log(`  GitHub may send it releases: gh workflow run azure-site.yml --ref qa -f copy=${environment} -f now=true`);
  }
  console.log(`\n  ${environment}: done. ${address}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
