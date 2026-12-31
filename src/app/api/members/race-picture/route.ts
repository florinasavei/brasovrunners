import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { MAX_UPLOAD_BYTES } from "@/modules/media/images";
import { MEMBER_PICTURE_NAME, MEMBER_PICTURES_WAITING_MAX, memberPicturesWaiting } from "@/modules/media/references";
import { uploadBodyImage } from "@/modules/media/service";
import { isAzureStoreReady, isStorageConfigured } from "@/modules/media/storage";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import { isDomainError } from "@/shared/errors/domain-error";

/** Ten encodes at the most, as the backoffice's upload (`/api/admin/media`). */
export const maxDuration = 60;

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

/**
 * A member's picture for a race of theirs (§1176): the file alone, kept on Azure wherever the club has a place there (§1180; the owner,
 * 2026-12-31: «vezi ca pozele să fie în azure blob»), else as every picture of the site; the race's own save puts it on the race, and asks
 * whose it is. An account of the club's only, a few waiting at a time, and nothing before the privacy notice in
 * force describes it (BR-REQ-053-01).
 */
export async function POST(request: Request): Promise<Response> {
  if (env.STAFF_AUTH_MODE === "disabled") return refuse(404, "NOT_FOUND");
  // The session's cookie goes with a press on this site alone; asked again, for a file is written.
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return refuse(403, "FORBIDDEN");
  const account = await getCurrentAccount();
  if (!account || !canOpenMembersZone(account)) return refuse(401, "FORBIDDEN");
  const db = getDb();
  if (!(await noticeDescribesRunnerProfile(db, new Date()))) return refuse(403, "FORBIDDEN");
  if (!isStorageConfigured()) return refuse(503, "STORAGE_UNCONFIGURED");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 10_000) return refuse(413, "VALIDATION_ERROR");
  if ((await memberPicturesWaiting(db, account.id)) >= MEMBER_PICTURES_WAITING_MAX) return refuse(429, "CONFLICT");

  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) return refuse(400, "VALIDATION_ERROR");
  if (file.size > MAX_UPLOAD_BYTES) return refuse(413, "VALIDATION_ERROR");
  try {
    const { assetId, src } = await uploadBodyImage(db, { actorId: account.id, file: Buffer.from(await file.arrayBuffer()), originalFilename: MEMBER_PICTURE_NAME, store: isAzureStoreReady() ? "azure" : "cloudflare" });
    return NextResponse.json({ assetId, src }, { status: 201 });
  } catch (error) {
    if (isDomainError(error)) return refuse(400, error.code);
    throw error;
  }
}
