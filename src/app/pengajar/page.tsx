import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageActor } from '@/lib/server/auth';
import { editableCourses } from '@/lib/server/data';
import { staffParticipants, certificateQueue } from '@/lib/server/staff-data';
import { accessActive, dateLabel, statusLabel } from '@/lib/domain/rules';
import { CertificateReview } from '@/components/certificate-request';
import { NewCourse, RevokeAccess } from '@/components/admin-tools';
export const metadata = { title: 'Studio pengajar', robots: { index: false, follow: false } };
export default async function Instructor({
  searchParams,
}: {
  searchParams: Promise<{ reviewPage?: string }>;
}) {
  const actor = await requirePageActor('/pengajar');
  if (!actor.roles.some((r) => r === 'admin' || r === 'instructor')) notFound();
  const courses = await editableCourses(actor);
  const page = Math.max(
    0,
    Math.min(100000, Math.floor(Number((await searchParams).reviewPage)) || 0),
  );
  const [people, queue] = await Promise.all([
    staffParticipants(
      actor,
      courses.map((c) => c.id),
    ),
    certificateQueue(actor, page),
  ]);
  const pending = queue.items;
  const isAdmin = actor.roles.includes('admin');
  return (
    <div className="container workspace">
      <div className="workspace-top">
        <div>
          <div className="eyebrow">STUDIO KELASWASTRA</div>
          <h1>Ruang untuk berbagi pengetahuan.</h1>
          <p>Kelola materi, ikuti perjalanan peserta, dan tinjau pengajuan sertifikat.</p>
        </div>
        {isAdmin && (
          <Link href="/admin" className="button button-outline">
            Dashboard admin
          </Link>
        )}
      </div>
      <nav className="dashboard-nav">
        <a href="#kelas" className="active">
          Kelas yang dikelola
        </a>
        <a href="#pengajuan">Pengajuan sertifikat ({queue.count})</a>
        <a href="#peserta">Peserta</a>
      </nav>
      {isAdmin && <NewCourse />}
      <section id="kelas" className="panel">
        <h2>Kelas yang dikelola</h2>
        {courses.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Kelas</th>
                  <th>Status kelas</th>
                  <th>Versi terbaru</th>
                  <th>Kelola</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.versions[0]?.title}
                      <small>/kelas/{c.slug}</small>
                    </td>
                    <td>
                      <span className={`badge ${c.status}`}>{statusLabel(c.status)}</span>
                    </td>
                    <td>
                      <span className={`badge ${statusLabel(c.versions[0]?.status || 'draft')}`}>
                        {statusLabel(c.versions[0]?.status || 'draft')}
                      </span>
                    </td>
                    <td>
                      <Link href={`/pengajar/kelas/${c.id}`} className="text-button">
                        Buka editor
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            Belum ada kelas yang ditugaskan. Admin dapat menambahkan penugasan melalui pengaturan
            kelas.
          </p>
        )}
      </section>
      <section id="pengajuan">
        <div className="panel-header">
          <h2 style={{ fontSize: 30 }}>Pengajuan sertifikat</h2>
        </div>
        {pending.length ? (
          pending.map((r) => (
            <article className="panel" key={r.id}>
              <h3>{r.learner_name}</h3>
              <p>
                {r.course_title} · {r.completed}/{r.total} pelajaran selesai
              </p>
              <p style={{ marginTop: 8 }}>Diajukan {dateLabel(r.created_at)}</p>
              {r.note && <div className="notice">Catatan peserta: {r.note}</div>}
              <div style={{ marginTop: 20 }}>
                {r.revoked_at && (
                  <div className="notice">
                    Akses peserta telah dicabut. Pengajuan dapat dikembalikan dengan catatan.
                  </div>
                )}
                <CertificateReview requestId={r.id} allowApprove={!r.revoked_at} />
              </div>
            </article>
          ))
        ) : (
          <div className="panel">
            <p>Tidak ada pengajuan yang menunggu peninjauan.</p>
          </div>
        )}
        <div className="action-row" style={{ marginBlock: 20 }}>
          {page > 0 && (
            <Link className="text-button" href={`/pengajar?reviewPage=${page - 1}#pengajuan`}>
              Pengajuan sebelumnya
            </Link>
          )}
          {(page + 1) * 25 < queue.count && (
            <Link className="text-button" href={`/pengajar?reviewPage=${page + 1}#pengajuan`}>
              Pengajuan berikutnya
            </Link>
          )}
        </div>
      </section>
      <section id="peserta" className="panel">
        <h2>Perjalanan peserta</h2>
        <p>Menampilkan hingga 100 pendaftaran terbaru pada kelas yang kamu kelola.</p>
        {people.length ? (
          <div className="table-scroll" style={{ marginTop: 15 }}>
            <table>
              <thead>
                <tr>
                  <th>Peserta</th>
                  <th>Kelas</th>
                  <th>Progres</th>
                  <th>Akses</th>
                  {isAdmin && <th>Pengelolaan</th>}
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.enrollment.id}>
                    <td>{p.profile.full_name}</td>
                    <td>{p.version.title}</td>
                    <td>
                      {p.completed}/{p.total} pelajaran
                    </td>
                    <td>
                      <span
                        className={`badge ${accessActive(p.enrollment) ? 'approved' : 'expired'}`}
                      >
                        {accessActive(p.enrollment) ? 'Aktif' : 'Tidak aktif'}
                      </span>
                      <small>{dateLabel(p.enrollment.expires_at)}</small>
                    </td>
                    {isAdmin && (
                      <td>
                        {!p.enrollment.revoked_at && (
                          <RevokeAccess enrollmentId={p.enrollment.id} />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ marginTop: 15 }}>Belum ada peserta terdaftar.</p>
        )}
      </section>
    </div>
  );
}
