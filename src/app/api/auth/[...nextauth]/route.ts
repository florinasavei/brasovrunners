import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { atTheVisitorsAddress } from "@/modules/staff-identity/sign-in-address";

export const GET = (request: NextRequest) => handlers.GET(atTheVisitorsAddress(request));
export const POST = (request: NextRequest) => handlers.POST(atTheVisitorsAddress(request));
