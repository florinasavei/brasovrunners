import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db/client";
import { failureKind } from "@/modules/jobs/retention";
import { watchAdapter, watchDoor } from "@/modules/watch/keys";
import { receiveWatchNews } from "@/modules/watch/service";

/**
 * Where a watch's maker brings what its people did (§1175): their runs, a box ticked or unticked, an end. The address itself is a secret
 * (`watchDoor`), and the message must be the maker's besides (`WatchAdapter.news`). Whatever is not written is not answered «yes», so
 * that it can be brought again.
 */
export const dynamic = "force-dynamic";

/** Far above any day's runs of everybody. */
const LARGEST = 5_000_000;
const only = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

function knows(door: string): boolean {
  const [ours, given] = [Buffer.from(watchDoor() ?? ""), Buffer.from(door)];
  return ours.length > 0 && ours.length === given.length && timingSafeEqual(ours, given);
}

export async function POST(request: Request, { params }: { params: Promise<{ door: string }> }): Promise<Response> {
  if (!knows((await params).door)) return only(404);
  const watch = watchAdapter();
  // The club's pair without its half of the code — the spare host: the maker waits for the site itself.
  if (!watch) return only(503);
  const text = await request.text();
  if (text.length > LARGEST) return only(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return only(400);
  }
  const news = watch.news(request.headers, body);
  if (news === null) return only(401);
  try {
    await receiveWatchNews(getDb(), watch, news, new Date());
  } catch (error) {
    console.error("[watch] news was not kept, and will be brought again", failureKind(error));
    return only(503);
  }
  return only(200);
}
