import type { getTranslations } from "next-intl/server";

export type ProfileWords = Awaited<ReturnType<typeof getTranslations<"RunnerProfile">>>;
