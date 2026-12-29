#!/usr/bin/env node
/**
 * The club's Azure as `infra/` writes it (`infra/README.md`): what differs, and with `--apply`, making Azure so.
 *
 *   yarn infra qa                    dry run: what would change; changes nothing
 *   yarn infra qa --apply            changes it; production wants `--yes` as well, as its migrations do
 *   yarn infra practice --apply      a whole new copy of the site, once infra/practice.bicepparam is written
 *
 * After Bicep it makes what Bicep cannot, only where it is missing, so a run cut short is run again: the site's own role and database, a
 * copy's tables, GitHub's environment `azure-<name>` and, last, the first settings of a site that has none. Those are its own address,
 * database and keys and no provider's: a new copy sends no email and nobody can sign in, until the owner says.
 *
 * The account is the club's own: AZURE_CONFIG_DIR and AZURE_SUBSCRIPTION_ID in `.env.local`, and any other subscription is refused.
 * No password is printed or put among a command's words. A new copy's are written to `.env.local` before anything uses them.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { readClub } from "./club-files.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** Where Azure keeps the record of a deployment; nothing runs there, and it can never change for the same name. */
const RECORDS = "germanywestcentral";
const CLUB_FACTS = ["CLUB_LEGAL_NAME", "CLUB_REGISTRATION_NUMBER", "CLUB_REGISTERED_ADDRESS", "CLUB_FACEBOOK_URL", "CLUB_INSTAGRAM_URL", "CLUB_STRAVA_URL", "CLUB_YOUTUBE_URL"];
/** The club's own two. Their tables come with their data, or by the gated workflow (AGENTS.md §7.6), and never from this computer's branch. */
const REAL = ["qa", "production"];

function fail(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

/** Why this name is not one to make, or null. `written` is its file: one copied from another environment would change that one. */
export function refusedName(environment, written) {
  if (["shared", "local"].includes(environment)) return `«${environment}» is not a copy's name: it is ${environment === "shared" ? "the group every environment uses" : "this computer's own database"}.`;
  if (!written) return `There is no infra/${environment}.bicepparam: a new copy starts with that file (infra/README.md).`;
  if (!written.split(/\r?\n/).includes(`param environment = '${environment}'`)) return `infra/${environment}.bicepparam has to say: param environment = '${environment}'`;
  return null;
}

/** The one reason under Azure's layers of «a deployment failed». */
export function reasonOf(text) {
  const reasons = [...text.matchAll(/"code": ?"([^"]+)", ?"message": ?"([^"]+)"/g)];
  return reasons.at(-1)?.slice(1).join(": ") ?? (text.trim().slice(-1500) || "no answer");
}

/** One `az` command, its JSON back. Through a shell, because on Windows `az` is a script: every word given here is ours, without a space. */
function az(...words) {
  const run = spawnSync(["az", ...words, "--only-show-errors", "--output", "json"].join(" "), { shell: true, cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  if (run.status !== 0) fail(`az ${words.slice(0, 3).join(" ")} refused.\n  ${reasonOf(run.stderr ?? "")}${words.includes("create") ? "\n  What was made stays: run it again." : ""}`);
  return JSON.parse(run.stdout.slice(run.stdout.search(/[{[]/)));
}

function gh(args, input) {
  const run = spawnSync("gh", args, { cwd: ROOT, encoding: "utf8", input });
  if (run.status !== 0) fail(`gh ${args.slice(0, 2).join(" ")} refused: ${(run.stderr || "is it installed?").trim()}`);
  return run.stdout;
}

/** One question to Azure itself; null where the thing does not exist. */
async function arm(token, method, path, version, body) {
  const asked = () =>
    fetch(`https://management.azure.com${path}?api-version=${version}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  const answer = await asked().catch(asked); // the connection of the last question is one Azure has closed, after the minutes a deployment takes
  if (answer.status === 404) return null;
  if (!answer.ok) fail(`Azure answered ${answer.status} to ${method} ${path.split("/providers/").pop()}. Run it again.`);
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

/** The password of something that exists already: a new one would only lock everybody out. */
const known = (name) => process.env[name] || fail(`${name} is not in .env.local, and what it opens exists already. The club's key vault has it, or the computer that made it.`);

/** What Azure gives by itself and reports although the file leaves it alone, the one number it knows only as it runs: whose a right is,
 * and the text of a portal page, which it never gives back (`overview.bicep` carries a mark of it in a tag). */
const NOT_A_CHANGE = /flexibleServers\S+ {2}properties\.(replica|replicationRole|dataEncryption|storage\.(iops|type))$|siteConfig\.netFrameworkVersion$|roleAssignments\S+ {2}properties\.principalId$|workbooks\S+ {2}properties\.serializedData$|storageAccounts\S+ {2}properties\.(deleteRetentionPolicy\.allowPermanentDelete|defaultEncryptionScope|denyEncryptionScopeOverride)$/;

/**
 * Azure's answer to «what would change», as lines. The site's configuration it cannot see: `running` is that, read apart. What it cannot
 * foresee is a line too, or its silence would be taken for «nothing».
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
      if (propertyChangeType === "NoEffect" || NOT_A_CHANGE.test(`${where}  ${path}`) || JSON.stringify(seen) === JSON.stringify(after)) continue;
      const kind = typeof after === "string" && after.startsWith("[") ? "unknown" : propertyChangeType === "Delete" ? "remove" : "modify";
      lines.push(`${kind}  ${where}  ${path}: ${JSON.stringify(seen)}${kind === "modify" ? ` → ${JSON.stringify(after)}` : ""}`);
    }
  }
  return lines;
}

/** Why an `--apply` does not go on, or null: these files remove nothing, and what Azure cannot foresee is for a person to look at. */
export function refusalOf(environment, flags, lines) {
  if (lines.some((line) => /^(delete|remove|unknown|unsupported)/.test(line))) return "Nothing is changed: a line above takes something away, or Azure cannot foresee it. Write it in the file, or take it off by hand, then run this again.";
  if (environment === "production" && !flags.includes("--yes")) return "Nothing is changed. Production wants the lines above read first, then --apply --yes.";
  return null;
}

/** Has GitHub this copy's environment? Null when it did not say: taken for «no», that would write over the live site's address and key. */
export function githubHas({ status, stdout, stderr }) {
  if (status === 0) return (stdout ?? "").split(/\s+/).includes("AZURE_APP");
  return /HTTP 404/.test(stderr ?? "") ? false : null;
}

/** The site's own role and database, which sorts by PostgreSQL's own `C.UTF-8`: Azure can make a database, but not that one. */
async function makeDatabase(host, slug, admin, own) {
  const role = `${slug}_app`;
  const as = async (database, work) => {
    const client = new pg.Client({ host, user: admin, password: known(`${own}_ADMIN_PASSWORD`), database, ssl: true, connectionTimeoutMillis: 10_000 });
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
      if (left === 0 || error.code === "28P01") fail(`The database server does not let ${admin} in: ${error.message}. Its password is ${own}_ADMIN_PASSWORD in .env.local.`);
      await new Promise((done) => setTimeout(done, 10_000));
    }
  }
  await as("postgres", async (query) => {
    const missing = async (sql, name) => (await query(sql, [name])).rowCount === 0;
    // Never the password of a role that exists: the site, GitHub and the spare on Vercel use it.
    if (await missing("select 1 from pg_roles where rolname = $1", role)) await query(`create role "${role}" login password ${pg.escapeLiteral(kept(`${own}_APP_PASSWORD`, newSecret))}`);
    await query(`grant "${role}" to "${admin}" with set true`);
    if (await missing("select 1 from pg_database where datname = $1", slug)) {
      await query(`create database "${slug}" owner "${role}" template template0 encoding 'UTF8' locale_provider builtin builtin_locale 'C.UTF-8' locale 'C.UTF-8'`);
    }
    await query(`alter database "${slug}" set default_text_search_config = 'pg_catalog.simple'`);
    await query(`alter database "${slug}" set timezone = 'GMT'`);
  });
  await as(slug, (query) => query(`alter schema public owner to "${role}"`));
}

/** GitHub's side of its way in: an environment open to one branch, with what the workflow needs to find the site. AZURE_APP last: it says the rest is there. */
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
  const refused = refusedName(environment, existsSync(path.join(ROOT, file)) && readFileSync(path.join(ROOT, file), "utf8"));
  if (refused) fail(refused);

  const subscription = process.env.AZURE_SUBSCRIPTION_ID;
  const signIn = () => az("account", "get-access-token");
  let signedIn = signIn();
  if (!subscription || signedIn.subscription !== subscription) fail("Not the club's subscription. Set AZURE_CONFIG_DIR and AZURE_SUBSCRIPTION_ID in .env.local, then `az login`: docs/AZURE.md § Access.");
  const ask = (...question) => arm(signedIn.accessToken, ...question);

  const { slug, shortName } = readClub();
  const real = REAL.includes(environment);
  const branch = environment === "production" ? "main" : "qa";
  const own = `AZURE_PG_${environment.toUpperCase()}`;
  const group = `/subscriptions/${subscription}/resourceGroups/rg-${slug}-${environment}/providers`;
  const site = `${group}/Microsoft.Web/sites/app-${slug}-${environment}`;

  // 1. What Bicep would change. The question is given a password to throw away: a server that would be made has to have one.
  const running = await ask("GET", `${site}/config/web`, "2025-03-01");
  process.env.INFRA_DATABASE_PASSWORD = newSecret();
  const answer = az("deployment", "sub", "what-if", "--name", `infra-${environment}`, "--location", RECORDS, "--parameters", file, "--no-pretty-print");
  if (answer.status !== "Succeeded") fail(`Azure could not say what it would change: ${reasonOf(JSON.stringify(answer.error ?? answer.status))}`);
  const changes = differences(answer, running?.properties);

  // 2. What this command would make after it.
  const server = answer.changes.find(({ changeType, resourceId }) => changeType !== "Ignore" && /\/flexibleServers\/[^/]+$/.test(resourceId));
  const newServer = server.changeType === "Create";
  const databases = newServer ? null : await ask("GET", `${server.resourceId}/databases`, "2025-08-01");
  const settings = (await ask("POST", `${site}/config/appsettings/list`, "2025-03-01"))?.properties ?? {};
  const unfinished = !settings.APP_BASE_URL;
  const noDatabase = !databases?.value.some(({ name }) => name === slug);
  const tables = !real && (noDatabase || unfinished);
  const lacking = CLUB_FACTS.filter((name) => !process.env[name]);
  const then = [
    noDatabase && `the site's own database, empty${real ? ": its tables come with its data" : ""}`,
    tables && "every table it lacks, from the branch you stand on",
    unfinished && `the site's first settings${lacking.length ? ` without ${lacking.join(", ")}, which .env.local does not have` : ""}, and GitHub's environment azure-${environment} where there is none`,
  ].filter(Boolean);

  const lines = [...changes, ...then.map((step) => `then  ${step}`)];
  console.log(lines.length ? `\n  ${environment}: this would be done.\n\n${lines.map((line) => `    ${line}`).join("\n")}\n` : `\n  ${environment}: Azure is as written.\n`);
  if (newServer) console.log("  A copy costs about €29 a month, €0.04 an hour, from the hour it exists until it is removed.\n");
  if (!flags.includes("--apply")) return;
  const refusal = refusalOf(environment, flags, lines);
  if (refusal) fail(refusal);

  // 3. Azure. With nothing to change nothing is written: a site told again what it already is may be started again.
  if (changes.length) {
    // Only a server that does not exist yet is given its password: given to one that does, it would change it, and no dry run would say so.
    process.env.INFRA_DATABASE_PASSWORD = newServer ? kept(`${own}_ADMIN_PASSWORD`, newSecret) : "";
    console.log(`  Making it so${newServer ? ": about ten minutes" : ""}.`);
    az("deployment", "sub", "create", "--name", `infra-${environment}`, "--location", RECORDS, "--parameters", file);
    signedIn = signIn(); // the first sign-in may have run out meanwhile
  }
  const host = (await ask("GET", server.resourceId, "2025-08-01")).properties.fullyQualifiedDomainName;
  const address = `https://${(await ask("GET", site, "2025-03-01")).properties.defaultHostName}`;

  // 4. The database, and a copy's tables.
  if (noDatabase || tables) await makeDatabase(host, slug, `${shortName.toLowerCase()}admin`, own);
  const databaseUrl = () => Object.assign(new URL(`postgresql://${host}:5432/${slug}?sslmode=require`), { username: `${slug}_app`, password: known(`${own}_APP_PASSWORD`) }).href;
  if (tables) {
    const line = `DATABASE_URL_${environment.toUpperCase()}`;
    if (URL.parse(kept(line, databaseUrl))?.hostname !== host) fail(`${line} in .env.local is another server's. Give that line another name, then run this again.`);
    const migrated = spawnSync(process.execPath, ["scripts/db-migrate.mjs", environment, "--yes"], { cwd: ROOT, stdio: "inherit" });
    if (migrated.status !== 0) fail("The database is made but its tables are not. Run it again.");
  }

  // 5. GitHub's way in. What it holds for the club's own two is the club's address and a key, so it is never written twice.
  const facts = Object.fromEntries(CLUB_FACTS.filter((name) => process.env[name]).map((name) => [name, process.env[name]]));
  const client = (await ask("GET", `${group}/Microsoft.ManagedIdentity/userAssignedIdentities/id-${slug}-${environment}-deploy`, "2024-11-30")).properties.clientId;
  const has = githubHas(spawnSync("gh", ["secret", "list", "--env", `azure-${environment}`, "--json", "name", "--jq", ".[].name"], { cwd: ROOT, encoding: "utf8" }));
  if (has === null) fail(`GitHub does not say what azure-${environment} holds. Run it again.`);
  if (has) gh(["secret", "set", "AZURE_CLIENT_ID", "--env", `azure-${environment}`], client); // an identity made again has another number
  else if (!unfinished) console.log(`  GitHub has no azure-${environment}, so no release can reach this site: SETUP.md § 51, step 5.`);
  else {
    makeGithubEnvironment(`azure-${environment}`, branch, {
      ...facts,
      APP_BASE_URL: address,
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      AZURE_TENANT_ID: signedIn.tenant,
      AZURE_SUBSCRIPTION_ID: subscription,
      AZURE_GROUP: `rg-${slug}-${environment}`,
      AZURE_CLIENT_ID: client,
      AZURE_APP: `app-${slug}-${environment}`,
    });
  }

  // 6. The first settings, last: a site that has them is a finished one.
  if (unfinished) {
    await ask("PUT", `${site}/config/appsettings`, "2025-03-01", {
      properties: {
        ...facts,
        APP_ENV: environment === "production" ? "production" : "qa",
        APP_BASE_URL: address,
        AUTH_TRUST_HOST: "true", // the team signs in at the server's own address and at the club's; AUTH_URL would allow one alone (§1133)
        AUTH_SECRET: newSecret(),
        JOB_SECRET: newSecret(),
        DATABASE_URL: databaseUrl(),
        SCM_DO_BUILD_DURING_DEPLOYMENT: "false",
        WEBSITES_CONTAINER_START_TIME_LIMIT: "600",
        ...settings, // Azure replaces the whole list with this one, so what is there goes back with it
      },
    });
    console.log(`\n  Its first settings are sent. Now the site itself:\n\n    gh workflow run azure-site.yml --ref ${branch} -f copy=${environment} -f now=true`);
  }
  console.log(`\n  ${environment}: done. ${address}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
