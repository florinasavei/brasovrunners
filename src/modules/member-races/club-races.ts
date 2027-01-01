import { dayKey } from "@/modules/events/domain/calendar";
import type { ClubRace } from "./service";

type ListedEvent = { id: string; type: string; eventStatus: string; title: string; startsAt: Date; timezone: string; slug: string; locationName: string | null; distanceMeters: number | null };

/** The club's own races among the site's upcoming events (§1162), soonest first: what a member picks instead of typing. */
export function clubRacesOf(upcoming: readonly ListedEvent[]): Array<ClubRace & { slug: string }> {
  return upcoming
    .filter((event) => event.type === "RACE" && event.eventStatus !== "CANCELLED")
    .map((event) => ({ id: event.id, name: event.title.slice(0, 200), raceOn: dayKey(event.startsAt, event.timezone), place: event.locationName, metres: event.distanceMeters || null, slug: event.slug }))
    .sort((a, b) => a.raceOn.localeCompare(b.raceOn));
}
