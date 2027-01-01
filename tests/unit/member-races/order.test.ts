import { describe, expect, it } from "vitest";
import { inOrder, RACE_ORDERS, readRaceOrder } from "@/modules/member-races/domain/order";

/** BR-REQ-041-01 (§1191) — the order a member reads the races they ran in, as the address asks for it. */
const race = (name: string, raceOn: string, km: number | null, resultSeconds: number | null = null, paceSeconds: number | null = null) => ({ name, raceOn, metres: km === null ? null : km * 1000, resultSeconds, paceSeconds });
const races = [
  race("semi", "2025-03-30", 21.1, 6000),
  race("cros", "2026-06-14", 5, 1300),
  race("fără nimic", "2026-07-01", null),
  race("munte", "2026-10-24", 21.1, 9000),
  // Its pace as they wrote it, the one they held: quicker than the time over the whole of it says.
  race("parc", "2024-09-01", 10, 3000, 250),
];
const names = (order: (typeof RACE_ORDERS)[number]) => inOrder(races, order).map(({ name }) => name);

describe("the order of «Curse alergate» (§1191)", () => {
  it("by the day, the distance or the pace; what is not written stands last, and of two alike the later is first", () => {
    expect(names("newest")).toEqual(["munte", "fără nimic", "cros", "semi", "parc"]);
    expect(names("oldest")).toEqual(["parc", "semi", "cros", "fără nimic", "munte"]);
    expect(names("longest")).toEqual(["munte", "semi", "parc", "cros", "fără nimic"]);
    expect(names("fastest")).toEqual(["parc", "cros", "semi", "munte", "fără nimic"]);
    // The list it was given stays as it was.
    expect(races[0].name).toBe("semi");
  });

  it("is read from the address, and nothing else is an order", () => {
    for (const order of RACE_ORDERS) expect(readRaceOrder(order)).toBe(order);
    for (const none of [undefined, "", "toString", ["newest"]]) expect(readRaceOrder(none)).toBeNull();
  });
});
