/**
 * «Anunț fixat» stays folded in the browser that folded it (§1080; the owner, 2026-12-07: «vreau ca acel "announcepent"
 * odata facut colapsed e browserul utilizatioului, sa tinem minte, sa nu-l tot afisam»). The notice is a native fold, open on
 * arrival while the club ticks «Arată textul întreg, deschis» (§1057). A visitor who folds it finds it folded on every later
 * visit to «Alergări». The title and its pin stay in sight: nobody can make the notice go (§1057), only fold its text. Opening
 * it again forgets the fold.
 *
 * Remembered in `localStorage`, one value: the mark of the notice folded (`noticeMark`). A notice the club changes has
 * another mark and arrives open again, so a new text is read before it is folded. Nothing about the visitor is kept, and
 * nothing leaves the browser. With scripts off, or storage refused, the notice arrives as the club set it, as before.
 *
 * Two readers, as a resized table's widths have (§652). `earlyFoldScript`, in the server's HTML right after the notice, folds
 * it where the parser meets it, before the first paint, so it never shows open and then closes. `SiteNoticeMemory`, the island
 * that writes that script, folds it on a page reached by a link inside the site, where no script in the page runs, and
 * remembers each fold and opening.
 */

/** The one value kept: the mark of the notice this browser folded. */
export const NOTICE_FOLDED_KEY = "br.siteNotice.folded";

/** The notice's mark (§1080): its title and its text in one language, hashed (FNV-1a, 32 bits). A changed notice has another. */
export function noticeMark(title: string, body: unknown): string {
  const text = `${title}\u0000${JSON.stringify(body)}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/**
 * The few lines written right after the notice (§1080): they find its fold by its title's id and close it when this browser
 * folded this very notice. Static text but for the id and the mark, both written as JSON strings. Any failure, a refused
 * storage among them, leaves the notice as the club set it.
 */
export function earlyFoldScript(titleId: string, mark: string): string {
  return (
    "(function(){try{" +
    `var d=document.getElementById(${JSON.stringify(titleId)});d=d&&d.closest("details");` +
    `if(d&&localStorage.getItem(${JSON.stringify(NOTICE_FOLDED_KEY)})===${JSON.stringify(mark)})d.open=false` +
    "}catch(e){}})()"
  );
}
