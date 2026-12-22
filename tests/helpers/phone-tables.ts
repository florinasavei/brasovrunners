/**
 * The tables of a page drawn on the server (`renderToStaticMarkup`, its `<style>` tags kept), as a phone gets them: the name,
 * the widest row's columns, whether each row becomes a block there (`SeoFrame`'s `phoneColumns`), and the figures left without
 * their column's word where the others wear it (`data-label`).
 */
export function phoneTables(markup: string): { name: string; columns: number; stacked: boolean; wordless: number }[] {
  const css = [...markup.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((style) => style[1]).join("");
  const plain = markup.replace(/<style[\s\S]*?<\/style>/g, "");
  return [...plain.matchAll(/<table class="([^"]*)" aria-label="([^"]*)"[\s\S]*?<\/table>/g)].map(([table, classes, name]) => {
    const own = classes.split(" ").find((word) => word.startsWith("css-")) ?? "";
    const rows = table.split("<tr").slice(1);
    const figures = rows.flatMap((row) => row.split("<td").slice(2));
    const worded = figures.filter((cell) => cell.slice(0, cell.indexOf(">")).includes("data-label=")).length;
    return {
      name,
      columns: Math.max(...rows.map((row) => row.split(/<t[dh]\b/).length - 1)),
      stacked: new RegExp(`\\.${own} tr\\{[^}]*display:grid`).test(css),
      wordless: worded === 0 ? 0 : figures.length - worded,
    };
  });
}
