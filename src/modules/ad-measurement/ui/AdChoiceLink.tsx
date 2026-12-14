"use client";

import { usePathname } from "next/navigation";
import { adTagAllowedOn } from "../domain/pages";
import { AD_CHOICE_EVENT } from "./ad-tag";

/**
 * «Cookie-uri și reclame» in the footer's fold (§1111): opens the consent banner again, so the answer is changed as easily as
 * it was given. Only where the banner may be asked (`adTagAllowedOn`); with scripts off nothing ever loads, and it does
 * nothing either.
 */
export default function AdChoiceLink({ label }: { label: string }) {
  const pathname = usePathname();
  if (!adTagAllowedOn(pathname)) return null;
  return (
    <a
      href="#"
      data-testid="footer-ad-choice"
      onClick={(event) => {
        event.preventDefault();
        window.dispatchEvent(new Event(AD_CHOICE_EVENT));
      }}
    >
      {label}
    </a>
  );
}
