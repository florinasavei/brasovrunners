import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { differences, githubHas, reasonOf, refusalOf, refusedName } from "../../../scripts/infra.mjs";

/**
 * §1130 — `yarn infra`: the club's Azure as `infra/` writes it. Azure's own answer to «what would change» reports several things that are
 * not changes; a dry run that cried wolf on each of them would hide the day somebody really changed something by hand.
 */
const GROUP = "/subscriptions/0/resourceGroups/rg-club-qa";
const SITE = `${GROUP}/providers/Microsoft.Web/sites/app-club-qa`;
const SERVER = `${GROUP}/providers/Microsoft.DBforPostgreSQL/flexibleServers/psql-club-qa`;
const modify = (resourceId: string, ...delta: object[]) => ({ changes: [{ changeType: "Modify", resourceId, delta }] });
const property = (at: string, before: unknown, after: unknown, propertyChangeType = "Modify") => ({ path: at, propertyChangeType, before, after });

describe("yarn infra: what Azure would change (§1130)", () => {
  it("says what would be made or removed, and nothing of what stays", () => {
    const changes = [
      { changeType: "Create", resourceId: SITE },
      { changeType: "Delete", resourceId: SERVER },
      { changeType: "NoChange", resourceId: `${SITE}/basicPublishingCredentialsPolicies/scm` },
      { changeType: "Ignore", resourceId: `${GROUP}/providers/Microsoft.Web/certificates/one` },
    ];
    expect(differences({ changes })).toEqual([
      "create  rg-club-qa  Microsoft.Web/sites/app-club-qa",
      "delete  rg-club-qa  Microsoft.DBforPostgreSQL/flexibleServers/psql-club-qa",
    ]);
  });

  it("says what Azure could not foresee, so that nobody takes its silence for «nothing»", () => {
    const answer = { changes: [], potentialChanges: [{ resourceId: SITE }], diagnostics: [{ level: "Warning", message: "The deployment was not expanded." }] };
    expect(differences(answer)).toEqual([`unknown  ${SITE}`, "unknown  The deployment was not expanded."]);
  });

  it("names a changed value by its whole path, however deep Azure nests it", () => {
    const nested = { path: "properties", propertyChangeType: "Modify", children: [{ path: "storage", propertyChangeType: "Modify", children: [property("storageSizeGB", 64, 32)] }] };
    expect(differences(modify(SERVER, nested))).toEqual([
      "modify  rg-club-qa  Microsoft.DBforPostgreSQL/flexibleServers/psql-club-qa  properties.storage.storageSizeGB: 64 → 32",
    ]);
  });

  it("compares the site's configuration with the one it runs with, which Azure's answer calls missing", () => {
    const answer = modify(SITE, property("properties.siteConfig.minTlsVersion", null, "1.2", "Create"), property("properties.siteConfig.ftpsState", null, "Disabled", "Create"));
    expect(differences(answer, { minTlsVersion: "1.2", ftpsState: "Disabled" })).toEqual([]);
    expect(differences(answer, { minTlsVersion: "1.0", ftpsState: "Disabled" })).toEqual([
      'modify  rg-club-qa  Microsoft.Web/sites/app-club-qa  properties.siteConfig.minTlsVersion: "1.0" → "1.2"',
    ]);
  });

  it("passes over what Azure gives by itself, and over whose a right is, which it knows only as it runs", () => {
    const given = modify(SERVER, property("properties.storage.iops", 120, null, "Delete"), property("properties.replicationRole", "Primary", null, "Delete"));
    expect(differences(given)).toEqual([]);
    const files = `${GROUP}/providers/Microsoft.Storage/storageAccounts/stclub/blobServices/default`;
    expect(differences(modify(files, property("properties.deleteRetentionPolicy.allowPermanentDelete", false, null, "Delete")))).toEqual([]);
    expect(differences(modify(`${files}/containers/private-photos`, property("properties.publicAccess", "Blob", "None"))), "a door somebody opened by hand").toHaveLength(1);
    const right = `${SITE}/providers/Microsoft.Authorization/roleAssignments/one`;
    expect(differences(modify(right, property("properties.principalId", "a", "[reference('b').principalId]"), property("properties.principalType", null, "x", "NoEffect")))).toEqual([]);
  });

  it("passes over a portal page's text, which Azure never gives back, and says when its mark changed", () => {
    const page = `${GROUP}/providers/Microsoft.Insights/workbooks/one`;
    expect(differences(modify(page, property("properties.serializedData", null, "{}"), property("tags.text", "a", "b")))).toEqual([
      'modify  rg-club-qa  Microsoft.Insights/workbooks/one  tags.text: "a" → "b"',
    ]);
  });

  it("says what somebody added by hand and would be taken away, and anything else Azure knows only as it runs", () => {
    expect(differences(modify(SERVER, property("properties.maintenanceWindow", { dayOfWeek: 1 }, null, "Delete")))).toEqual([
      'remove  rg-club-qa  Microsoft.DBforPostgreSQL/flexibleServers/psql-club-qa  properties.maintenanceWindow: {"dayOfWeek":1}',
    ]);
    expect(differences(modify(SITE, property("identity", { type: "SystemAssigned" }, "[reference('b')]")))).toEqual([
      'unknown  rg-club-qa  Microsoft.Web/sites/app-club-qa  identity: {"type":"SystemAssigned"}',
    ]);
  });
});

describe("yarn infra --apply: what stops it (§1130)", () => {
  it("wants a second word for production, as its migrations do", () => {
    expect(refusalOf("production", ["--apply"], ["modify  one"])).toMatch(/^Nothing is changed/);
    expect(refusalOf("production", ["--apply", "--yes"], ["modify  one"])).toBeNull();
    expect(refusalOf("qa", ["--apply"], ["create  one", "modify  two"])).toBeNull();
  });

  it("never goes on over a line that removes something or that Azure could not foresee, whatever it is told", () => {
    for (const line of ["delete  one", "remove  one", "unknown  one", "unsupported  one"]) expect(refusalOf("qa", ["--apply", "--yes"], [line]), line).toMatch(/^Nothing is changed/);
  });
});

describe("yarn infra --apply: GitHub's environment (§1130)", () => {
  it("is made only where GitHub says there is none: a lost connection would write over the live site's address and key", () => {
    expect(githubHas({ status: 0, stdout: "APP_BASE_URL\nAZURE_APP\n", stderr: "" })).toBe(true);
    expect(githubHas({ status: 0, stdout: "APP_BASE_URL\n", stderr: "" }), "one cut short is finished").toBe(false);
    expect(githubHas({ status: 1, stdout: "", stderr: "failed to get secrets: HTTP 404: Not Found (https://api.github.com/)" })).toBe(false);
    for (const stderr of ["error connecting to api.github.com", "HTTP 502: Bad Gateway", "HTTP 403: API rate limit exceeded", ""]) expect(githubHas({ status: 1, stdout: "", stderr }), stderr).toBeNull();
    expect(githubHas({ status: null, stdout: undefined, stderr: undefined }), "gh is not installed").toBeNull();
  });
});

describe("yarn infra <name>: which name is one to make (§1130)", () => {
  const file = (name: string) => `using 'environment.bicep'\r\n\r\nparam environment = '${name}'\r\n`;

  it("takes a copy whose own file says its name", () => {
    expect(refusedName("spare", file("spare"))).toBeNull();
  });

  it("refuses one without a file, and a file copied from another environment, which it would change instead", () => {
    expect(refusedName("spare", undefined)).toMatch(/There is no infra\/spare\.bicepparam/);
    expect(refusedName("spare", file("production"))).toMatch(/has to say: param environment = 'spare'/);
    expect(refusedName("spare", `// param environment = 'spare'\n${file("qa")}`)).toMatch(/has to say/);
  });

  it("refuses the group every environment uses, with the keys' vault in it, and this computer's own database", () => {
    for (const name of ["shared", "local"]) expect(refusedName(name, file(name)), name).toMatch(/is not a copy's name/);
  });
});

describe("yarn infra: why Azure said no (§1130)", () => {
  it("gives the one reason under the layers of «a deployment failed», and any other answer as it is", () => {
    const inner = { code: "RegionalAllocationFailed", message: "We do not have sufficient capacity." };
    const layers = { code: "DeploymentFailed", target: "/subscriptions/0", message: "At least one failed.", details: [{ code: "ResourceDeploymentFailure", target: "/x", message: "Failed.", details: [inner] }] };
    expect(reasonOf(`ERROR: ${JSON.stringify(layers)}`)).toBe("RegionalAllocationFailed: We do not have sufficient capacity.");
    expect(reasonOf("ERROR: Please run 'az login'\n")).toBe("ERROR: Please run 'az login'");
    expect(reasonOf("")).toBe("no answer");
  });
});

describe("yarn infra --apply: a new site's first settings", () => {
  it("let the team sign in at whichever of the site's addresses they opened, and tie the sign-in to none (§1133)", () => {
    const script = readFileSync(path.join(process.cwd(), "scripts", "infra.mjs"), "utf8").replace(/\/\/ .*$/gm, "");
    expect(script).toContain('AUTH_TRUST_HOST: "true"');
    expect(script).not.toContain("AUTH_URL");
  });
});

describe("infra/: what must never be written there (§1130)", () => {
  const files = readdirSync(path.join(process.cwd(), "infra")).filter((name) => /\.bicep(param)?$/.test(name));
  const code = (name: string) => readFileSync(path.join(process.cwd(), "infra", name), "utf8").replace(/\/\/.*$/gm, "");

  it("each environment's file says its own name", () => {
    const environments = files.filter((name) => name.endsWith(".bicepparam")).map((name) => name.replace(".bicepparam", ""));
    expect(environments).toEqual(expect.arrayContaining(["production", "qa"]));
    for (const name of environments) expect(refusedName(name, readFileSync(path.join(process.cwd(), "infra", `${name}.bicepparam`), "utf8")), name).toBeNull();
  });

  it("what the privacy notice promises, what is free only once, what Azure would bill, and what is bound by hand", () => {
    expect(code("site.bicep"), "no cookie of Azure's").toContain("clientAffinityEnabled: false");
    expect(code("site.bicep"), "how long the site's console is kept (§1155)").toContain("httpLogs: { fileSystem: { enabled: true, retentionInDays: 1,");
    expect(code("database.bicep"), "how long a copy outlives a deletion").toContain("backupRetentionDays: 14");
    expect(code("database.bicep"), "a server that exists keeps its password").toContain("administratorLoginPassword: this.exists() || empty(password) ? null : password");
    expect(files.filter((name) => /^param alerts = true/m.test(code(name))), "ten figures are watched for nothing, and these are eight").toEqual(["production.bicepparam"]);
    for (const name of files) expect(code(name), name).not.toMatch(/diagnosticSettings|webtests|hostName(Bindings|SslStates)|Microsoft\.Web\/certificates/i);
    expect(code("pictures.bicep"), "how long a deleted private photograph can be brought back").toContain("private ? { enabled: true, days: 7 } : { enabled: false }");
  });

  it("the private photographs are open to nobody, at the account and at the container, and their account is never the public one (§1145)", () => {
    const place = code("pictures.bicep");
    expect(place).toContain("allowBlobPublicAccess: !private");
    expect(place).toContain("publicAccess: private ? 'None' : 'Blob'");
    expect(place).toContain("allowSharedKeyAccess: false");
    expect(place).toContain("st${private ? 'p' : ''}");
    expect(code("environment.bicep")).toMatch(/module archive 'pictures\.bicep' = if \(privatePhotos && visits\) \{[^}]*?writerName: names\.reader\s+private: true/);
  });

  it("no list of the site's settings: Azure would replace the whole one it has, keys and all, with it", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const name of files) expect(code(name), name).not.toMatch(/appSettings|connectionStrings/i);
  });

  it("no password: a parameter that holds one is secure, and its value comes from the environment", () => {
    for (const name of files) {
      for (const [, value] of code(name).matchAll(/^param \w*[pP]assword\w*(?: string)? = (.*)$/gm)) expect(value, name).toMatch(/^(''|readEnvironmentVariable\('INFRA_DATABASE_PASSWORD', ''\))$/);
    }
  });
});
