import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { BACKOFFICE_CLIENT_MESSAGES, pickMessages } from "@/i18n/client-messages";
import { SAVE_FALLBACK_COOKIE } from "@/shared/forms/save-fallback";
import SaveFallbackNotice from "@/shared/forms/SaveFallbackNotice";

/**
 * The coaches' pages save through the backoffice's form (`ActionForm`, §315, §436), whose island reads words the public pages
 * do not carry (§353): the same nested provider as `/admin`'s layout, here alone, so no visitor pays for them (§1162). It
 * asserts nothing: a layout is not re-run between its pages, so every page opens the coaches' door itself (`openCoachZone`).
 */
export default async function CoachLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const messages = await getMessages({ locale });
  const savedTheSimpleWay = (await cookies()).get(SAVE_FALLBACK_COOKIE)?.value === "1";
  return (
    <NextIntlClientProvider messages={pickMessages(messages, BACKOFFICE_CLIENT_MESSAGES)} formats={null}>
      <SaveFallbackNotice shown={savedTheSimpleWay} />
      {children}
    </NextIntlClientProvider>
  );
}
