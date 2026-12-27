import { getTranslations } from "next-intl/server";
import { isAzureStoreReady } from "../storage";
import type { PictureStoreLabels } from "./PictureStoreChoice";

/** The words of «Unde se păstrează» for an event's and an album's uploads (§1142), and whether Azure can be chosen here. */
export async function pictureStoreLabels(): Promise<PictureStoreLabels> {
  const t = await getTranslations("Admin");
  const azureReady = isAzureStoreReady();
  return {
    legend: t("gallery.storeLegend"),
    cloudflare: t("gallery.storeCloudflare"),
    azure: t("gallery.storeAzure"),
    help: azureReady ? t("gallery.storeHelp") : t("gallery.storeAzureMissing"),
    azureReady,
  };
}
