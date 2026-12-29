import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";

export const dynamic = "force-dynamic";

/**
 * «SEO»'s gate, above the `loading.tsx` of its two tabs rather than inside it (§54, the shape of «Echipa»'s): once the loading sign has
 * left, a `notFound()` is a 200 with the not-found page in it, and BR-REQ-060-01 asks for a refusal. Each page asserts the same again.
 */
export default async function SeoSectionLayout({ children }: { children: ReactNode }) {
  const actor = await requireStaff();
  if (!canReadSeo(actor.role)) notFound();

  return <>{children}</>;
}
