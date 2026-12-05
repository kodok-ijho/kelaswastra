import 'server-only';
import { db, must, maybe } from './supabase';
import { canEdit, HttpError } from './auth';
import { accessActive } from '../domain/rules';
import type { Actor, Asset, Enrollment, Lesson } from '../types';
import { signedRead } from './storage';
export async function lessonAccess(actor: Actor, id: string) {
  const lesson: Lesson | null = maybe(
    await db().from('lessons').select('*').eq('id', id).maybeSingle(),
  );
  if (!lesson) throw new HttpError(404, 'Pelajaran tidak ditemukan.');
  const lessonModule = must(
    await db().from('modules').select('version_id').eq('id', lesson.module_id).single(),
  );
  const version = must(
    await db()
      .from('course_versions')
      .select('course_id')
      .eq('id', lessonModule.version_id)
      .single(),
  );
  const enrollment: Enrollment | null = maybe(
    await db()
      .from('enrollments')
      .select('*')
      .eq('user_id', actor.id)
      .eq('course_id', version.course_id)
      .maybeSingle(),
  );
  const active = accessActive(enrollment) && enrollment?.version_id === lessonModule.version_id;
  const editor = await canEdit(actor, version.course_id);
  if (!active && !editor)
    throw new HttpError(403, 'Anda belum memiliki akses aktif ke pelajaran ini.');
  return { lesson, enrollment: active ? enrollment : null, editor, courseId: version.course_id };
}
export async function lessonPayload(actor: Actor, id: string) {
  const access = await lessonAccess(actor, id);
  const content = must(await db().from('lesson_contents').select('*').eq('lesson_id', id).single());
  const attachments = must(
    await db().from('lesson_attachments').select('asset_id').eq('lesson_id', id),
  );
  const ids = attachments.map((a) => a.asset_id);
  const assets: Asset[] = ids.length
    ? must(await db().from('assets').select('*').in('id', ids).eq('status', 'ready'))
    : [];
  const expiry = access.enrollment?.expires_at;
  const ttl = expiry ? Math.min(900, Math.ceil((Date.parse(expiry) - Date.now()) / 1000)) : 900;
  let url: string | null = null;
  if (content.video_asset_id) {
    const asset: Asset = must(
      await db()
        .from('assets')
        .select('*')
        .eq('id', content.video_asset_id)
        .eq('status', 'ready')
        .single(),
    );
    url = await signedRead(asset, ttl);
  }
  const progress = maybe(
    await db()
      .from('lesson_progress')
      .select('*')
      .eq('user_id', actor.id)
      .eq('lesson_id', id)
      .maybeSingle(),
  );
  let sessionId: string | null = null;
  if (access.enrollment && access.lesson.kind === 'video') {
    const session = must(
      await db()
        .from('playback_sessions')
        .insert({ user_id: actor.id, lesson_id: id, last_position: progress?.last_position || 0 })
        .select('id')
        .single(),
    );
    sessionId = session.id;
  }
  return {
    lesson: access.lesson,
    body: content.body,
    attachments: assets.map((a) => ({ id: a.id, filename: a.filename, size_bytes: a.size_bytes })),
    url,
    urlExpiresAt: Date.now() + ttl * 1000,
    sessionId,
    position: Number(progress?.last_position || 0),
    completed: !!progress?.completed_at,
    watchedSeconds: Number(progress?.watched_seconds || 0),
    preview: !access.enrollment,
  };
}
