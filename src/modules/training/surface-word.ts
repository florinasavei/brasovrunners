import { catalogueOf } from "@/i18n/catalogue";
import type { EventSurface } from "@/modules/events/domain/event-type";

/**
 * «Asfalt», «Trail», «Mixt»: what a workout is run on (§1189), in the events' own words — one place says each (§564). Server only: it reads the
 * whole catalogue.
 */
export const surfaceWord = (surface: EventSurface, locale: string): string => catalogueOf(locale).Event.surface[surface];
