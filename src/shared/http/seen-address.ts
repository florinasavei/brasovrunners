/**
 * The visitor's address where the site runs on Azure App Service (§1127, `docs/AZURE.md` Part 3), which names its site to the process.
 *
 * Azure keeps whatever the visitor wrote in `x-forwarded-for` and adds, last, what it saw itself, with the port: «198.51.100.1,
 * 203.0.113.7:51234». So the first entry there, the one a signature keeps (§771) and the bot check sends, is anybody's to choose, and
 * only the last is the host's word. Anywhere else this is null and the header stands as it came: Vercel writes it whole.
 */
export function addressAzureSaw(forwardedFor: string | null): string | null {
  const seen = process.env.WEBSITE_SITE_NAME ? forwardedFor?.split(",").at(-1)?.trim() : undefined;
  if (!seen) return null;
  const [, bracketed, plain] = /^(?:\[(.+)\]|([\d.]+))(?::\d+)?$/.exec(seen) ?? [];
  return bracketed ?? plain ?? seen;
}
