import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageActor, canEdit } from '@/lib/server/auth';
import { studioCourse } from '@/lib/server/studio';
import { categories, modulesFor } from '@/lib/server/data';
import { instructorProfiles } from '@/lib/server/staff-data';
import { StudioEditor, type StudioData } from '@/components/studio-editor';
export const metadata = { title: 'Editor kelas', robots: { index: false, follow: false } };
export default async function EditCourse({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePageActor(`/pengajar/kelas/${id}`);
  if (!(await canEdit(actor, id))) notFound();
  const [data, cats, instructors] = await Promise.all([
    studioCourse(actor, id),
    categories(),
    actor.roles.includes('admin') ? instructorProfiles() : Promise.resolve([]),
  ]);
  const modules = await modulesFor(data.version.id);
  return (
    <div className="container workspace">
      <div className="breadcrumb">
        <Link href="/pengajar">Studio pengajar</Link>
        <span>/</span>
        <span>Editor kelas</span>
      </div>
      <div className="workspace-top">
        <div>
          <div className="eyebrow">DARI PENGETAHUAN MENJADI PEMBELAJARAN</div>
          <h1>{data.version.title}</h1>
          <p>Draf diperiksa admin sebelum diterbitkan.</p>
        </div>
        {modules[0]?.lessons[0] && (
          <Link
            href={`/belajar/${id}/${modules[0].lessons[0].id}`}
            className="button button-outline"
          >
            Pratinjau pelajaran
          </Link>
        )}
      </div>
      <StudioEditor
        key={`${data.version.id}:${data.version.status}`}
        initial={data as StudioData}
        categories={cats}
        instructors={instructors}
        isAdmin={actor.roles.includes('admin')}
      />
    </div>
  );
}
