import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { preconnect } from 'react-dom';
import { CheckCircle2, PlayCircle, FileText } from 'lucide-react';
import { requirePageActor } from '@/lib/server/auth';
import { lessonAccess, lessonPayload, upgradedLessonId } from '@/lib/server/lesson';
import { modulesFor, progressFor } from '@/lib/server/data';
import { db, must } from '@/lib/server/supabase';
import { LessonPlayer } from '@/components/lesson-player';
export const metadata = { title: 'Ruang belajar', robots: { index: false, follow: false } };
export default async function Learn({
  params,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
}) {
  const { courseId, lessonId } = await params;
  const actor = await requirePageActor(`/belajar/${courseId}/${lessonId}`);
  const access = await lessonAccess(actor, lessonId).catch(() => null);
  if (!access || access.courseId !== courseId) {
    const replacement = await upgradedLessonId(actor, courseId, lessonId).catch(() => null);
    if (replacement && replacement !== lessonId) redirect(`/belajar/${courseId}/${replacement}`);
    notFound();
  }
  const [payload, versionRes, modules] = await Promise.all([
    lessonPayload(actor, lessonId, access),
    db().from('course_versions').select('title').eq('id', access.versionId).single(),
    modulesFor(access.versionId),
  ]);
  const version = must(versionRes);
  if (payload.url) {
    preconnect(new URL(payload.url).origin);
  }
  const all = modules.flatMap((m) => m.lessons);
  const progress = await progressFor(
    actor.id,
    all.map((l) => l.id),
  );
  const done = progress.filter((p) => p.completed_at).length;
  const next = all[all.findIndex((l) => l.id === lessonId) + 1];
  return (
    <div className="learning-layout">
      <aside className="learning-sidebar">
        <Link href="/dashboard" className="text-button">
          Kembali ke kelas saya
        </Link>
        <h2>{version.title}</h2>
        <p style={{ fontSize: 11 }}>
          {done} dari {all.length} pelajaran selesai
        </p>
        <div className="progress-track">
          <span style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
        </div>
        {modules.map((m) => (
          <div key={m.id}>
            <h3>{m.title}</h3>
            <nav className="lesson-nav" aria-label={m.title}>
              {m.lessons.map((l) => (
                <Link
                  key={l.id}
                  href={`/belajar/${courseId}/${l.id}`}
                  prefetch={false}
                  className={l.id === lessonId ? 'active' : ''}
                  aria-current={l.id === lessonId ? 'page' : undefined}
                >
                  {progress.find((p) => p.lesson_id === l.id)?.completed_at ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : l.kind === 'video' ? (
                    <PlayCircle size={16} aria-hidden="true" />
                  ) : (
                    <FileText size={16} aria-hidden="true" />
                  )}
                  <span>{l.title}</span>
                </Link>
              ))}
            </nav>
          </div>
        ))}
      </aside>
      <section className="learning-main">
        <div className="eyebrow" style={{ marginBottom: 10 }}>
          {access.enrollment ? 'RUANG BELAJAR' : 'PRATINJAU PENGAJAR'}
        </div>
        <h1>{access.lesson.title}</h1>
        <LessonPlayer key={lessonId} lessonId={lessonId} initialData={payload} />
        <div className="next-lesson">
          {next ? (
            <Link className="button button-outline" href={`/belajar/${courseId}/${next.id}`}>
              Pelajaran berikutnya
            </Link>
          ) : (
            <Link className="button button-outline" href="/dashboard#sertifikat">
              Lihat progres & sertifikat
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
