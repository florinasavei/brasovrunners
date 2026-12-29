import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LegalDocumentKey } from "@/db/schema/legal-documents";

/**
 * §1094 — «Semnează declarația» on the cards follows the page's own rule (`DeclarationOffer`, §393): offered by the organizer, still
 * signable, and both its kind of text and the privacy notice approved and in force in the page's language. The texts are the public
 * cache's reads, stood in for here by the set of keys that are in force.
 */
const inForce = vi.hoisted(() => new Set<LegalDocumentKey>());
const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/modules/public-cache/reads", () => ({
  cachedCurrentApprovedDocument: async (key: LegalDocumentKey, locale: string) => {
    asked.push(`${key}:${locale}`);
    return inForce.has(key) ? { id: `${key}-v1`, body: { sections: [] } } : undefined;
  },
}));
const { readDeclarationDoors } = await import("@/modules/group-run-declarations/doors");

const NOW = new Date("2026-12-09T10:00:00.000Z");
const run = (id: string, values: Partial<{ surface: string | null; offersGroupRunDeclaration: boolean; eventStatus: string; startsAt: Date | null; type: string }> = {}) => ({
  id,
  type: "GROUP_RUN",
  surface: "ASPHALT",
  offersGroupRunDeclaration: true,
  eventStatus: "SCHEDULED",
  startsAt: new Date("2026-12-16T16:30:00.000Z"),
  ...values,
});

beforeEach(() => {
  inForce.clear();
  asked.length = 0;
});

describe("§1094 the cards' «Semnează declarația»", () => {
  it("names a run that offers it only while its text and the privacy notice are in force", async () => {
    const runs = [run("asphalt"), run("trail", { surface: "TRAIL" })];
    expect(await readDeclarationDoors(runs, "ro", NOW)).toEqual(new Set());
    inForce.add("GROUP_RUN_DECLARATION_ASPHALT");
    // No privacy notice: the signature takes an address and an identity document, so no button anywhere.
    expect(await readDeclarationDoors(runs, "ro", NOW)).toEqual(new Set());
    inForce.add("PRIVACY_NOTICE");
    expect(await readDeclarationDoors(runs, "ro", NOW)).toEqual(new Set(["asphalt"]));
    inForce.add("GROUP_RUN_DECLARATION_TRAIL");
    expect(await readDeclarationDoors(runs, "en", NOW)).toEqual(new Set(["asphalt", "trail"]));
  });

  it("never names a run that does not offer it, a cancelled one, one past its start's grace or one with no date", async () => {
    inForce.add("GROUP_RUN_DECLARATION_ASPHALT").add("PRIVACY_NOTICE");
    const runs = [
      run("not-offered", { offersGroupRunDeclaration: false }),
      run("cancelled", { eventStatus: "CANCELLED" }),
      run("over", { startsAt: new Date(NOW.getTime() - 61 * 60_000) }),
      run("undated", { startsAt: null }),
      run("no-surface", { surface: null }),
    ];
    expect(await readDeclarationDoors(runs, "ro", NOW)).toEqual(new Set());
    // Within the hour after the start it can still be signed (§393).
    expect(await readDeclarationDoors([run("just-started", { startsAt: new Date(NOW.getTime() - 30 * 60_000) })], "ro", NOW)).toEqual(new Set(["just-started"]));
  });

  it("reads nothing while no run offers it, and each kind of text once", async () => {
    await readDeclarationDoors([run("a", { offersGroupRunDeclaration: false })], "ro", NOW);
    expect(asked).toEqual([]);
    inForce.add("GROUP_RUN_DECLARATION_ASPHALT").add("PRIVACY_NOTICE");
    await readDeclarationDoors([run("a"), run("b"), run("c")], "ro", NOW);
    expect(asked.sort()).toEqual(["GROUP_RUN_DECLARATION_ASPHALT:ro", "PRIVACY_NOTICE:ro"]);
  });
});
