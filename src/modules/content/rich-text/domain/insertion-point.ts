/**
 * Where a new picture or film goes in a text (§1144): **after** the block that is selected whole, never over it. A picture just put in
 * stays selected — its panel is open — and Tiptap's own insert replaces what is selected, so the second picture took the first one's
 * place (the owner, 2026-12-27: «nu pot pune 2 poze la descriere»). «Înlocuiește» (§673) is the one way to replace a picture. Anywhere
 * else — a caret, some words selected — the insert goes where it always did.
 *
 * Pure, with no Tiptap import: ProseMirror's `NodeSelection` is the one selection that carries a `node`.
 */
export function insertionPoint(selection: { from: number; to: number }): number | { from: number; to: number } {
  return "node" in selection ? selection.to : { from: selection.from, to: selection.to };
}
