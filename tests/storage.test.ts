import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import type { Actor, Asset } from '../src/lib/types';
vi.mock('../src/lib/server/supabase', () => ({
  db: () => ({ from: () => ({ insert: async () => ({ data: null, error: null }) }) }),
  must: <T>(result: { data: T; error: unknown }) => {
    if (result.error) throw new Error('database error');
    return result.data;
  },
}));
beforeEach(() => {
  vi.stubEnv('R2_ACCOUNT_ID', 'test-account');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');
  vi.stubEnv('R2_PRIVATE_BUCKET', 'test-private');
  vi.stubEnv('R2_PUBLIC_BUCKET', 'test-public');
});
afterEach(() => vi.unstubAllEnvs());
it('signs direct PUT uploads without an empty-body checksum that would reject real file bytes', async () => {
  const { uploadStart } = await import('../src/lib/server/storage');
  const actor: Actor = { id: 'admin', full_name: 'Uji', avatar_url: null, roles: ['admin'] };
  const result = await uploadStart(actor, {
    courseId: 'test-course',
    kind: 'cover',
    filename: 'sampul.jpg',
    contentType: 'image/jpeg',
    size: 1000,
  });
  expect(result.multipart).toBe(false);
  const url = new URL(result.url!);
  expect(url.hostname).toBe('test-account.r2.cloudflarestorage.com');
  expect(url.pathname).toMatch(/^\/test-public\/courses\/test-course\/.+\.jpeg$/);
  expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
  expect(url.searchParams.has('x-amz-checksum-crc32')).toBe(false);
  expect(url.searchParams.has('X-Amz-Signature')).toBe(true);
});
it('caps private asset access URLs (45m for video streaming, 15m for downloads) and uses the private bucket', async () => {
  const { signedRead } = await import('../src/lib/server/storage');
  const videoAsset: Asset = {
    id: 'asset',
    course_id: 'course',
    owner_id: 'owner',
    object_key: 'courses/course/movie.mp4',
    bucket_kind: 'private',
    kind: 'video',
    filename: 'movie.mp4',
    content_type: 'video/mp4',
    size_bytes: 100,
    duration_seconds: 10,
    status: 'ready',
    upload_id: null,
  };
  const attachmentAsset: Asset = {
    ...videoAsset,
    id: 'pdf-asset',
    object_key: 'courses/course/handout.pdf',
    kind: 'attachment',
    filename: 'handout.pdf',
    content_type: 'application/pdf',
    duration_seconds: null,
  };
  const videoUrl = new URL(await signedRead(videoAsset, 5000));
  expect(videoUrl.pathname).toBe('/test-private/courses/course/movie.mp4');
  expect(videoUrl.searchParams.get('X-Amz-Expires')).toBe('2700');
  expect(new URL(await signedRead(videoAsset, 3)).searchParams.get('X-Amz-Expires')).toBe('3');
  const downloadUrl = new URL(await signedRead(attachmentAsset, 5000, true));
  expect(downloadUrl.pathname).toBe('/test-private/courses/course/handout.pdf');
  expect(downloadUrl.searchParams.get('X-Amz-Expires')).toBe('900');
});
it('normalizes display filenames without duplicating jpeg/jpg extensions', async () => {
  const { normalizeAssetFilename } = await import('../src/lib/server/storage');
  expect(normalizeAssetFilename('Episode 1 / Pengantar', 'mp4')).toBe('Episode 1 - Pengantar.mp4');
  expect(normalizeAssetFilename('Sampul Utama.jpg', 'jpeg')).toBe('Sampul Utama.jpg');
  expect(normalizeAssetFilename('Sampul Baru', 'jpeg')).toBe('Sampul Baru.jpg');
  expect(() => normalizeAssetFilename('   ', 'mp4')).toThrow();
});
