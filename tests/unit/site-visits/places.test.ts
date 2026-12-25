import { describe, expect, it } from "vitest";
import { countryIn, placeName } from "@/modules/site-visits/domain/places";

/**
 * §1138 — a place as Azure names it and as the club reads it. The names on the left were read back from the club's own Application
 * Insights on 2026-12-25, for addresses in those places (`docs/AZURE.md`, Part 7).
 */
describe("§1138 the names of the places visits come from", () => {
  it("gives a Romanian town and county the letters Azure leaves out", () => {
    for (const [azure, written] of [
      ["Brasov", "Brașov"],
      ["Bucuresti", "București"],
      ["Constanta", "Constanța"],
      ["Galati", "Galați"],
      ["Iasi", "Iași"],
      ["Mures", "Mureș"],
      ["Targu Mures", "Târgu Mureș"],
      ["Sacele", "Săcele"],
      ["Sfantu Gheorghe", "Sfântu Gheorghe"],
      ["Intorsura Buzaului", "Întorsura Buzăului"],
      ["Caras-Severin", "Caraș-Severin"],
    ]) {
      expect(placeName(azure, "Romania"), azure).toBe(written);
    }
    expect(placeName("Chisinau", "Moldova")).toBe("Chișinău");
  });

  it("leaves every other name as it came", () => {
    for (const name of ["Cluj-Napoca", "Sibiu", "Codlea", "Dolj", "Praha", "Muenchen", "San Jose", "Hlavni Mesto Praha", ""]) expect(placeName(name, "Romania"), name).toBe(name);
    // Another country's place of the same spelling keeps its own.
    expect([placeName("Arges", "Spain"), placeName("Mures", "France")]).toEqual(["Arges", "Mures"]);
  });

  it("says a country in the reader's language", () => {
    for (const [azure, ro, en] of [
      ["Romania", "România", "Romania"],
      ["Hungary", "Ungaria", "Hungary"],
      ["Austria", "Austria", "Austria"],
      ["Germany", "Germania", "Germany"],
      ["Czechia", "Cehia", "Czechia"],
      ["Moldova", "Republica Moldova", "Moldova"],
      ["United Kingdom", "Regatul Unit", "United Kingdom"],
      ["United States", "Statele Unite ale Americii", "United States"],
      ["Bosnia and Herzegovina", "Bosnia și Herțegovina", "Bosnia & Herzegovina"],
      ["Turkey", "Turcia", "Türkiye"],
    ]) {
      expect([countryIn("ro", azure), countryIn("en", azure)], azure).toEqual([ro, en]);
    }
  });

  it("leaves a country it does not know as Azure wrote it", () => {
    expect(countryIn("ro", "Atlantis")).toBe("Atlantis");
  });
});
