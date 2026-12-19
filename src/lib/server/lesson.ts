import 'server-only';
import { db, must, maybe } from './supabase';
import { canEdit, HttpError } from './auth';
import { accessActive } from '../domain/rules';
import type { Actor, Asset, Enrollment, Lesson } from '../types';
import { signedRead, VIDEO_SIGNED_TTL, PRIVATE_SIGNED_TTL } from './storage';
import { modulesFor } from './data';
export type LessonAccess = {
  lesson: Lesson;
  enrollment: Enrollment | null;
  editor: boolean;
  courseId: string;
  versionId: string;
};
export async function lessonAccess(actor: Actor, id: string): Promise<LessonAccess> {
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
  return {
    lesson,
    enrollment: active ? enrollment : null,
    editor,
    courseId: version.course_id,
    versionId: lessonModule.version_id,
  };
}
export async function upgradedLessonId(
  actor: Actor,
  courseId: string,
  oldLessonId: string,
): Promise<string | null> {
  const enrollment: Enrollment | null = maybe(
    await db()
      .from('enrollments')
      .select('*')
      .eq('user_id', actor.id)
      .eq('course_id', courseId)
      .maybeSingle(),
  );
  if (!enrollment || !accessActive(enrollment)) return null;
  const oldLesson = maybe(
    await db().from('lessons').select('id, module_id').eq('id', oldLessonId).maybeSingle(),
  );
  if (!oldLesson) return null;
  const oldModule = maybe(
    await db().from('modules').select('version_id').eq('id', oldLesson.module_id).maybeSingle(),
  );
  if (!oldModule) return null;
  const oldVersion = maybe(
    await db()
      .from('course_versions')
      .select('course_id')
      .eq('id', oldModule.version_id)
      .maybeSingle(),
  );
  if (!oldVersion || oldVersion.course_id !== courseId) return null;
  const modules = await modulesFor(enrollment.version_id);
  const lessons = modules.flatMap((m) => m.lessons);
  if (!lessons.length) return null;
  const oldContent = maybe(
    await db()
      .from('lesson_contents')
      .select('video_asset_id')
      .eq('lesson_id', oldLessonId)
      .maybeSingle(),
  );
  if (oldContent?.video_asset_id) {
    const match = maybe(
      await db()
        .from('lesson_contents')
        .select('lesson_id')
        .in(
          'lesson_id',
          lessons.map((l) => l.id),
        )
        .eq('video_asset_id', oldContent.video_asset_id)
        .limit(1)
        .maybeSingle(),
    );
    if (match?.lesson_id) return match.lesson_id;
  }
  return lessons[0].id;
}
export async function lessonPayload(actor: Actor, id: string, existingAccess?: LessonAccess) {
  const access = existingAccess ?? (await lessonAccess(actor, id));
  const [contentRes, attachmentsRes, progressRes] = await Promise.all([
    db().from('lesson_contents').select('*').eq('lesson_id', id).single(),
    db().from('lesson_attachments').select('asset_id').eq('lesson_id', id),
    db()
      .from('lesson_progress')
      .select('*')
      .eq('user_id', actor.id)
      .eq('lesson_id', id)
      .maybeSingle(),
  ]);
  const content = must(contentRes);
  const attachments = must(attachmentsRes);
  const progress = maybe(progressRes);
  const ids = attachments.map((a) => a.asset_id);
  const maxTtl = content.video_asset_id ? VIDEO_SIGNED_TTL : PRIVATE_SIGNED_TTL;
  const expiry = access.enrollment?.expires_at;
  const ttl = expiry
    ? Math.max(1, Math.min(maxTtl, Math.ceil((Date.parse(expiry) - Date.now()) / 1000)))
    : maxTtl;
  const [assets, videoAsset, session] = await Promise.all([
    ids.length
      ? db()
          .from('assets')
          .select('*')
          .in('id', ids)
          .eq('status', 'ready')
          .then((res) => must(res) as Asset[])
      : Promise.resolve([] as Asset[]),
    content.video_asset_id
      ? db()
          .from('assets')
          .select('*')
          .eq('id', content.video_asset_id)
          .eq('status', 'ready')
          .single()
          .then((res) => must(res) as Asset)
      : Promise.resolve(null),
    access.enrollment && access.lesson.kind === 'video'
      ? db()
          .from('playback_sessions')
          .insert({ user_id: actor.id, lesson_id: id, last_position: progress?.last_position || 0 })
          .select('id')
          .single()
          .then((res) => must(res) as { id: string })
      : Promise.resolve(null),
  ]);
  const url = videoAsset ? await signedRead(videoAsset, ttl) : null;
  const sessionId = session?.id ?? null;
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
