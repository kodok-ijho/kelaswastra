import { redirect, notFound } from 'next/navigation';
import { requirePageActor } from '@/lib/server/auth';
import { enrollmentFor, modulesFor } from '@/lib/server/data';
import { accessActive } from '@/lib/domain/rules';
export default async function LearnIndex({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const actor = await requirePageActor(`/belajar/${courseId}`);
  const e = await enrollmentFor(actor.id, courseId);
  if (!accessActive(e) || !e) redirect('/dashboard');
  const modules = await modulesFor(e.version_id);
  const first = modules.flatMap((m) => m.lessons)[0];
  if (!first) notFound();
  redirect(`/belajar/${courseId}/${first.id}`);
}
