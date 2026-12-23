/**
 * One picture at a time, over the whole server (§1129).
 *
 * `next/og` spends seconds of a small server's one processor on a picture, and memory it is slow to give back: six at once took the
 * copy on Azure from 300 MB to 780, and in turn the same six stay under 450 (measured 2026-12-23). So each picture waits
 * for the one before it: the event's two, the race numbers and the badges the backoffice shows by the dozen. One that fails keeps
 * nobody waiting, and one that hangs — an emoji it fetches from outside — holds its turn for `TURN_SECONDS` and no longer. On Vercel,
 * where a function draws for few requests, a picture hardly ever waits.
 *
 * The turn is on `globalThis`, not in module scope, because a production build gives each route its own instance of this module.
 */
export const TURN_SECONDS = 30;

const server = globalThis as { __brPictureTurn?: Promise<void> };

export async function drawnInTurn(draw: () => Promise<Response>): Promise<Response> {
  const before = server.__brPictureTurn;
  let leave = () => {};
  server.__brPictureTurn = new Promise<void>((resolve) => {
    leave = resolve;
  });
  await before;
  const tooLong = setTimeout(leave, TURN_SECONDS * 1000);
  try {
    const image = await draw();
    // Read whole here: `next/og` draws while its body is read, so a picture handed over unread would leave its turn before it was drawn.
    return new Response(await image.arrayBuffer(), { status: image.status, headers: image.headers });
  } finally {
    clearTimeout(tooLong);
    leave();
  }
}
