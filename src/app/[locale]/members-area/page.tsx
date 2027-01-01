import type { Metadata } from "next";
import RunsPage from "./runs/page";
import TrainingPage from "./training/page";
import { trainingTabShown } from "./zone";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The zone's own address (§1190), where the header, the sign-in and the members' page lead: its first tab, «Antrenamente», or
 * «Alergări de grup» while the privacy notice in force does not describe the plans. Drawn here, not redirected to, so nobody waits for
 * two pages to see one; each asserts the zone's door itself (`openZone`, BR-REQ-060-01).
 */
export default async function MembersAreaPage(props: Props) {
  return (await trainingTabShown(new Date())) ? TrainingPage(props) : RunsPage(props);
}
