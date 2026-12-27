"use server";

import { redirect } from "next/navigation";
import { flashOutcome } from "@/shared/feedback/flash";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import type { EditorialStatus } from "@/modules/staff-identity/domain/roles";
import {
  createAlbum,
  deleteAlbum,
  deletePhoto,
  saveAlbum,
  setCover,
  transitionAlbum,
} from "@/modules/content/gallery/service";
import { albumNameOf, deletePrivateAlbum, deletePrivatePhoto, photoAddressOf } from "@/modules/media/private-photos";
import { deleteMediaAsset } from "@/modules/media/references";
import { canKeepPrivatePhotos } from "@/modules/staff-identity/domain/roles";
import { requireStaff, requireStaffCapability } from "@/modules/staff-identity/session";
import { DomainError, isDomainError } from "@/shared/errors/domain-error";
import { type FormOutcome, refused } from "@/shared/forms/outcome";

/**
 * The gallery's Server Actions (BR-REQ-054-01): the same shape as the standing pages' — read
 * the form, call the service, redirect to the outcome. Photos are the exception: they arrive
 * through `/api/admin/gallery/[id]/photos`, one request each, because a Server Action's body is
 * the wrong place for a file the uploader may send fifty of.
 */

function toLocale(value: FormDataEntryValue | null): Locale {
  return value === "en" ? "en" : "ro";
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function outcomeOf(error: unknown): { error: string } {
  return { error: isDomainError(error) ? error.code : "UNKNOWN" };
}

async function backTo(path: string, outcome: { error?: string; saved?: string }): Promise<never> {
  await flashOutcome(outcome);
  const query = outcome.error ? `error=${outcome.error}` : `saved=${outcome.saved ?? "1"}`;
  redirect(`${path}${path.includes("?") ? "&" : "?"}${query}#admin-alert`);
}

function albumPath(locale: Locale, id: string): string {
  return getPathname({ locale, href: { pathname: "/admin/gallery/[id]", params: { id } } });
}

function readFields(form: FormData) {
  return {
    takenOn: text(form, "takenOn"),
    eventId: text(form, "eventId"),
    externalUrl: text(form, "externalUrl"),
    translations: Object.fromEntries(
      routing.locales.map((locale) => [
        locale,
        {
          slug: text(form, `translations.${locale}.slug`),
          title: text(form, `translations.${locale}.title`),
          description: text(form, `translations.${locale}.description`),
        },
      ]),
    ),
  };
}

/** A new album. A refusal comes back with every box still filled (`DECISIONS.md` §315). */
export async function createAlbumAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  let albumId: string;
  try {
    const actor = await requireStaff();
    const album = await createAlbum(getDb(), { actor, fields: readFields(form) });
    albumId = album.id;
  } catch (error) {
    return refused(error, form);
  }
  // Straight to the album, where the photos go in.
  await flashOutcome({ saved: "albumCreated" });
  redirect(`${albumPath(locale, albumId)}?saved=created#admin-alert`);
}

export async function saveAlbumAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const albumId = text(form, "albumId");
  try {
    const actor = await requireStaff();
    await saveAlbum(getDb(), {
      actor,
      albumId,
      expectedVersion: Number(text(form, "expectedVersion")),
      fields: readFields(form),
    });
  } catch (error) {
    return refused(error, form);
  }
  return backTo(albumPath(locale, albumId), { saved: "album" });
}

export async function transitionAlbumAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const albumId = text(form, "albumId");
  let outcome: { error?: string; saved?: string };
  try {
    const actor = await requireStaff();
    await transitionAlbum(getDb(), {
      actor,
      albumId,
      expectedVersion: Number(text(form, "expectedVersion")),
      to: text(form, "to") as EditorialStatus,
    });
    outcome = { saved: text(form, "to") };
  } catch (error) {
    outcome = outcomeOf(error);
  }
  return backTo(albumPath(locale, albumId), outcome);
}

export async function deletePhotoAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const albumId = text(form, "albumId");
  let outcome: { error?: string; saved?: string };
  try {
    const actor = await requireStaff();
    await deletePhoto(getDb(), { actor, itemId: text(form, "itemId") });
    outcome = { saved: "photoRemoved" };
  } catch (error) {
    outcome = outcomeOf(error);
  }
  return backTo(albumPath(locale, albumId), outcome);
}

export async function setCoverAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("uiLocale"));
  const albumId = text(form, "albumId");
  let outcome: { error?: string; saved?: string };
  try {
    const actor = await requireStaff();
    await setCover(getDb(), { actor, albumId, itemId: text(form, "itemId") });
    outcome = { saved: "cover" };
  } catch (error) {
    outcome = outcomeOf(error);
  }
  return backTo(albumPath(locale, albumId), outcome);
}

export async function deleteAlbumAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const albumId = text(form, "albumId");
  try {
    const actor = await requireStaff();
    await deleteAlbum(getDb(), { actor, albumId });
  } catch (error) {
    return backTo(albumPath(locale, albumId), outcomeOf(error));
  }
  await flashOutcome({ saved: "albumDeleted" });
  redirect(`${getPathname({ locale, href: "/admin/gallery" })}?saved=deleted#admin-alert`);
}

/**
 * Delete a stored picture from the pictures page (`DECISIONS.md` §73). Refused while it is
 * used anywhere — the page says where — so nothing published can lose its picture.
 */
export async function deletePictureAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const locale = toLocale(form.get("uiLocale"));
  const path = getPathname({ locale, href: "/admin/gallery/pictures" });
  try {
    const actor = await requireStaff();
    await deleteMediaAsset(getDb(), { actor, assetId: text(form, "assetId") });
  } catch (error) {
    const outcome = outcomeOf(error);
    return backTo(path, outcome.error === "VALIDATION_ERROR" ? { error: "PICTURE_IN_USE" } : outcome);
  }
  return backTo(path, { saved: "deleted" });
}

/** «Poze private» (§1145): one photograph out of the archive, and back to the album it was in. */
export async function deletePrivatePhotoAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  const album = text(form, "album");
  return privateOutcome(form, "photoRemoved", { pathname: "/admin/gallery/private", query: { album } }, async () => {
    const address = photoAddressOf(album, text(form, "photo"));
    if (!address) throw new DomainError("NOT_FOUND", "no photograph has that address");
    await deletePrivatePhoto(address);
  });
}

/** A whole private album, with everything in it, and back to the list. */
export async function deletePrivateAlbumAction(_previous: FormOutcome | null, form: FormData): Promise<FormOutcome | null> {
  return privateOutcome(form, "privateAlbumDeleted", { pathname: "/admin/gallery/private" }, async () => {
    const album = albumNameOf(text(form, "album"));
    if (!album) throw new DomainError("NOT_FOUND", "no album has that name");
    await deletePrivateAlbum(album);
  });
}

/** Both of them: the Administrators' alone, and a refusal of Azure's in the log, for the page has no words for its reasons. */
async function privateOutcome(
  form: FormData,
  saved: string,
  href: { pathname: "/admin/gallery/private"; query?: { album: string } },
  press: () => Promise<void>,
): Promise<never> {
  let outcome: { error?: string; saved?: string } = { saved };
  try {
    await requireStaffCapability(canKeepPrivatePhotos);
    await press();
  } catch (error) {
    if (!isDomainError(error)) console.error("[private-photos] a deletion did not go through", error);
    outcome = outcomeOf(error);
  }
  return backTo(getPathname({ locale: toLocale(form.get("uiLocale")), href }), outcome);
}
