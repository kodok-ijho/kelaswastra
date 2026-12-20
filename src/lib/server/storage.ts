import 'server-only';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env, manualTransferConfig } from './config';
import { db, maybe, must } from './supabase';
import { HttpError } from './auth';
import { detectProofMime, PROOF_MIME_EXT } from '../domain/rules';
import type { Actor, Asset } from '../types';
import { requireEditor } from './auth';
const client = () =>
  new S3Client({
    region: 'auto',
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    endpoint: `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env('R2_ACCESS_KEY_ID'),
      secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    },
  });
const bucket = (kind: 'public' | 'private') =>
  env(kind === 'public' ? 'R2_PUBLIC_BUCKET' : 'R2_PRIVATE_BUCKET');
export function publicUrl(key: string) {
  return `${env('R2_PUBLIC_URL').replace(/\/$/, '')}/${key.split('/').map(encodeURIComponent).join('/')}`;
}
export const VIDEO_SIGNED_TTL = 2700;
export const PRIVATE_SIGNED_TTL = 900;

export async function signedRead(asset: Asset, ttl = PRIVATE_SIGNED_TTL, download = false) {
  const maxTtl = asset.kind === 'video' && !download ? VIDEO_SIGNED_TTL : PRIVATE_SIGNED_TTL;
  return getSignedUrl(
    client(),
    new GetObjectCommand({
      Bucket: bucket(asset.bucket_kind),
      Key: asset.object_key,
      ...(download
        ? {
            ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(asset.filename)}`,
          }
        : {}),
    }),
    { expiresIn: Math.max(1, Math.min(ttl, maxTtl)) },
  );
}
export async function uploadStart(
  actor: Actor,
  input: {
    courseId: string;
    kind: 'video' | 'attachment' | 'cover';
    filename: string;
    contentType: string;
    size: number;
  },
) {
  await requireEditor(actor, input.courseId);
  const rules = {
    video: { types: ['video/mp4'], max: 2 * 1024 ** 3 },
    attachment: { types: ['application/pdf'], max: 20 * 1024 ** 2 },
    cover: { types: ['image/jpeg', 'image/png', 'image/webp'], max: 10 * 1024 ** 2 },
  };
  const rule = rules[input.kind];
  if (!rule.types.includes(input.contentType) || input.size > rule.max)
    throw new HttpError(
      400,
      'Format atau ukuran berkas tidak didukung. Video: MP4 2 GB; lampiran: PDF 20 MB; sampul: JPG/PNG/WebP 10 MB.',
    );
  const id = crypto.randomUUID(),
    kind = input.kind === 'cover' ? 'public' : 'private';
  const ext =
    input.kind === 'video'
      ? 'mp4'
      : input.kind === 'attachment'
        ? 'pdf'
        : input.contentType.split('/')[1];
  const key = `courses/${input.courseId}/${id}.${ext}`;
  const multipart = input.size > 20 * 1024 ** 2;
  const uploadId = multipart
    ? (
        await client().send(
          new CreateMultipartUploadCommand({
            Bucket: bucket(kind),
            Key: key,
            ContentType: input.contentType,
          }),
        )
      ).UploadId
    : null;
  try {
    must(
      await db().from('assets').insert({
        id,
        course_id: input.courseId,
        owner_id: actor.id,
        object_key: key,
        bucket_kind: kind,
        kind: input.kind,
        filename: input.filename,
        content_type: input.contentType,
        size_bytes: input.size,
        upload_id: uploadId,
      }),
    );
  } catch (error) {
    if (uploadId)
      await client().send(
        new AbortMultipartUploadCommand({ Bucket: bucket(kind), Key: key, UploadId: uploadId }),
      );
    throw error;
  }
  const url = multipart
    ? null
    : await getSignedUrl(
        client(),
        new PutObjectCommand({ Bucket: bucket(kind), Key: key, ContentType: input.contentType }),
        { expiresIn: 900 },
      );
  return { id, multipart, url, partSize: 10 * 1024 ** 2 };
}
export async function ownedUpload(actor: Actor, id: string) {
  const asset: Asset = must(await db().from('assets').select('*').eq('id', id).single());
  await requireEditor(actor, asset.course_id);
  if (asset.status !== 'uploading') throw new HttpError(400, 'Unggahan sudah ditutup.');
  return asset;
}
export async function uploadPart(actor: Actor, id: string, part: number) {
  const a = await ownedUpload(actor, id);
  if (!a.upload_id) throw new HttpError(400, 'Unggahan bukan multipart.');
  return {
    url: await getSignedUrl(
      client(),
      new UploadPartCommand({
        Bucket: bucket(a.bucket_kind),
        Key: a.object_key,
        UploadId: a.upload_id,
        PartNumber: part,
      }),
      { expiresIn: 900 },
    ),
  };
}
export async function uploadComplete(
  actor: Actor,
  id: string,
  parts: { PartNumber: number; ETag: string }[],
  duration?: number,
) {
  const a = await ownedUpload(actor, id);
  if (a.kind === 'video' && (!duration || duration <= 0 || duration > 8 * 3600))
    throw new HttpError(400, 'Durasi video tidak valid.');
  if (a.upload_id) {
    if (
      parts.length !== Math.ceil(a.size_bytes / (10 * 1024 ** 2)) ||
      parts.some((p, i) => p.PartNumber !== i + 1)
    )
      throw new HttpError(400, 'Bagian unggahan belum lengkap.');
    await client().send(
      new CompleteMultipartUploadCommand({
        Bucket: bucket(a.bucket_kind),
        Key: a.object_key,
        UploadId: a.upload_id,
        MultipartUpload: { Parts: parts },
      }),
    );
  }
  const head = await client().send(
    new HeadObjectCommand({ Bucket: bucket(a.bucket_kind), Key: a.object_key }),
  );
  if (head.ContentLength !== a.size_bytes || head.ContentType !== a.content_type)
    throw new HttpError(400, 'Berkas yang tersimpan tidak sesuai.');
  must(
    await db()
      .from('assets')
      .update({ status: 'ready', duration_seconds: a.kind === 'video' ? duration : null })
      .eq('id', id),
  );
  return { id, url: a.kind === 'cover' ? publicUrl(a.object_key) : null, filename: a.filename };
}
export async function uploadAbort(actor: Actor, id: string) {
  const a = await ownedUpload(actor, id);
  if (a.upload_id)
    await client()
      .send(
        new AbortMultipartUploadCommand({
          Bucket: bucket(a.bucket_kind),
          Key: a.object_key,
          UploadId: a.upload_id,
        }),
      )
      .catch(() => {});
  await client().send(
    new DeleteObjectCommand({ Bucket: bucket(a.bucket_kind), Key: a.object_key }),
  );
  must(await db().from('assets').update({ status: 'aborted' }).eq('id', id));
}
export function normalizeAssetFilename(rawName: string, fallbackExt?: string) {
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]+/g, '-')
    .trim();
  if (!cleaned) throw new HttpError(400, 'Nama berkas tidak boleh kosong.');
  const ext = fallbackExt?.replace(/^\./, '').toLowerCase();
  const displayExt = ext === 'jpeg' ? 'jpg' : ext;
  const lower = cleaned.toLowerCase();
  const hasMatchingExt =
    !!ext &&
    (lower.endsWith(`.${ext}`) ||
      (ext === 'jpeg' && lower.endsWith('.jpg')) ||
      (ext === 'jpg' && lower.endsWith('.jpeg')));
  const withExt = displayExt && !hasMatchingExt ? `${cleaned}.${displayExt}` : cleaned;
  if (withExt.length > 200) throw new HttpError(400, 'Nama berkas maksimal 200 karakter.');
  return withExt;
}
export async function readyAsset(actor: Actor, id: string) {
  const a: Asset | null = maybe(await db().from('assets').select('*').eq('id', id).maybeSingle());
  if (!a || a.status !== 'ready') throw new HttpError(404, 'Berkas tidak ditemukan.');
  await requireEditor(actor, a.course_id);
  return a;
}
export async function renameAsset(actor: Actor, id: string, rawName: string) {
  const a = await readyAsset(actor, id);
  const ext = a.object_key.includes('.') ? a.object_key.split('.').pop() : undefined;
  const filename = normalizeAssetFilename(rawName, ext);
  must(await db().from('assets').update({ filename }).eq('id', a.id));
  must(
    await db()
      .from('audit_logs')
      .insert({
        actor_id: actor.id,
        action: 'asset.renamed',
        entity_id: a.id,
        detail: { previous: a.filename, filename },
      }),
  );
  return { id: a.id, filename };
}
export async function deleteAsset(actor: Actor, id: string) {
  const a = await readyAsset(actor, id);
  const [videoRef, attachRef, coverRef] = await Promise.all([
    db().from('lesson_contents').select('lesson_id').eq('video_asset_id', a.id).limit(1),
    db().from('lesson_attachments').select('lesson_id').eq('asset_id', a.id).limit(1),
    a.kind === 'cover'
      ? db()
          .from('course_versions')
          .select('id')
          .eq('course_id', a.course_id)
          .eq('cover_url', publicUrl(a.object_key))
          .limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (must(videoRef).length || must(attachRef).length || must(coverRef).length)
    throw new HttpError(
      409,
      'Berkas masih dipakai oleh pelajaran atau sampul kelas (termasuk versi terbit/lama). Lepaskan dulu dan simpan draf sebelum menghapus.',
    );
  await client().send(
    new DeleteObjectCommand({ Bucket: bucket(a.bucket_kind), Key: a.object_key }),
  );
  must(await db().from('assets').delete().eq('id', a.id));
  must(
    await db()
      .from('audit_logs')
      .insert({
        actor_id: actor.id,
        action: 'asset.deleted',
        entity_id: a.id,
        detail: { filename: a.filename, kind: a.kind, size_bytes: a.size_bytes },
      }),
  );
  return { ok: true, id: a.id };
}

export const PROOF_SIGNED_TTL = 180;

export function proofExtension(filename: string) {
  const clean = filename.trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  return idx > 0 ? clean.slice(idx + 1) : '';
}

export function validateProofDeclaration(input: {
  filename: string;
  contentType: string;
  size: number;
  maxBytes?: number;
}) {
  const maxBytes = input.maxBytes ?? manualTransferConfig().maxProofBytes;
  const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
  const mime = input.contentType as keyof typeof PROOF_MIME_EXT;
  const allowedExts = PROOF_MIME_EXT[mime];
  const ext = proofExtension(input.filename);
  if (!allowedExts || !ext || !allowedExts.includes(ext)) {
    throw new HttpError(
      400,
      'Format bukti transfer harus JPG, PNG, WebP, atau PDF yang sesuai dengan ekstensi berkas.',
    );
  }
  if (!Number.isInteger(input.size) || input.size <= 0 || input.size > maxBytes) {
    throw new HttpError(400, `Ukuran bukti transfer maksimal ${maxMb} MB.`);
  }
  return { mime, ext: ext === 'jpeg' ? 'jpg' : ext };
}

export async function startManualProofUpload(params: {
  userId: string;
  orderId: string;
  attempt: number;
  filename: string;
  contentType: string;
  size: number;
}) {
  const { mime, ext } = validateProofDeclaration(params);
  const key = `payment-proofs/${params.userId}/${params.orderId}/${params.attempt}-${crypto.randomUUID()}.${ext}`;
  const url = await getSignedUrl(
    client(),
    new PutObjectCommand({
      Bucket: bucket('private'),
      Key: key,
      ContentType: mime,
    }),
    { expiresIn: 300 },
  );
  return { objectKey: key, url, contentType: mime, attempt: params.attempt };
}

export async function verifyStoredProof(objectKey: string, maxBytes?: number) {
  const limit = maxBytes ?? manualTransferConfig().maxProofBytes;
  const privateBucket = bucket('private');
  let head;
  try {
    head = await client().send(new HeadObjectCommand({ Bucket: privateBucket, Key: objectKey }));
  } catch {
    throw new HttpError(400, 'Berkas bukti transfer belum ditemukan di penyimpanan.');
  }
  const size = Number(head.ContentLength || 0);
  if (!Number.isFinite(size) || size <= 0 || size > limit) {
    await client()
      .send(new DeleteObjectCommand({ Bucket: privateBucket, Key: objectKey }))
      .catch(() => {});
    throw new HttpError(
      400,
      `Ukuran berkas bukti transfer tidak valid (maksimal ${Math.round(limit / (1024 * 1024))} MB).`,
    );
  }
  const sample = await client().send(
    new GetObjectCommand({ Bucket: privateBucket, Key: objectKey, Range: 'bytes=0-15' }),
  );
  const bytes = sample.Body ? await sample.Body.transformToByteArray() : new Uint8Array();
  const detectedMime = detectProofMime(bytes);
  const ext = proofExtension(objectKey);
  if (!detectedMime || !PROOF_MIME_EXT[detectedMime].includes(ext)) {
    await client()
      .send(new DeleteObjectCommand({ Bucket: privateBucket, Key: objectKey }))
      .catch(() => {});
    throw new HttpError(
      400,
      'Isi berkas bukti transfer tidak cocok dengan format JPG, PNG, WebP, atau PDF yang diizinkan.',
    );
  }
  return { mimeType: detectedMime, sizeBytes: size };
}

export async function signedProofRead(objectKey: string, ttl = PROOF_SIGNED_TTL) {
  return getSignedUrl(
    client(),
    new GetObjectCommand({
      Bucket: bucket('private'),
      Key: objectKey,
    }),
    { expiresIn: Math.max(60, Math.min(ttl, 300)) },
  );
}
