"use client";

import { useEffect } from "react";
import { sendAdConversion } from "./ad-tag";

/**
 * One «Înscriere trimisă» for Google Ads (§1111), on the screen after the register form — and after a group run's declaration
 * is signed (§1117) and after «Vin și eu!» is sent (§1159) —, only under the visitor's «Accept». Google learns that one was sent and nothing about it: no name, no
 * address, no event's data. Draws nothing.
 */
export default function AdConversion({ tagId, label, screen }: { tagId: string; label: string; screen: string }) {
  useEffect(() => {
    sendAdConversion(tagId, label, screen);
  }, [tagId, label, screen]);
  return null;
}
