import Image from 'next/image';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { requirePageActor } from '@/lib/server/auth';
import { db, must } from '@/lib/server/supabase';
import { hydrate, modulesFor, progressFor } from '@/lib/server/data';
import { accessActive, dateLabel, rupiah, statusLabel } from '@/lib/domain/rules';
import { FabricArt } from '@/components/brand';
import { CertificateRequest } from '@/components/certificate-request';
import type { Enrollment, Order, Version, Certificate } from '@/lib/types';
export const metadata = { title: 'Kelas saya', robots: { index: false, follow: false } };
export default async function Dashboard() {
  const actor = await requirePageActor();
  const enrollments: Enrollment[] = must(
    await db()
      .from('enrollments')
      .select('*')
      .eq('user_id', actor.id)
      .order('started_at', { ascending: false }),
  );
  const items = await Promise.all(
    enrollments.map(async (e) => {
      const course = must(await db().from('courses').select('*').eq('id', e.course_id).single());
      const version: Version = must(
        await db().from('course_versions').select('*').eq('id', e.version_id).single(),
      );
      const [c, modules, requests, certificate] = await Promise.all([
        hydrate(course, version),
        modulesFor(e.version_id),
        db()
          .from('certificate_requests')
          .select('*')
          .eq('enrollment_id', e.id)
          .order('created_at', { ascending: false }),
        db().from('certificates').select('*').eq('enrollment_id', e.id).maybeSingle(),
      ]);
      const lessons = modules.flatMap((m) => m.lessons);
      const progress = await progressFor(
        actor.id,
        lessons.map((l) => l.id),
      );
      const completed = progress.filter((p) => p.completed_at).length;
      return {
        enrollment: e,
        course: c,
        total: lessons.length,
        completed,
        requests: must(requests),
        certificate: must(certificate) as Certificate | null,
      };
    }),
  );
  const orders: Order[] = must(
    await db()
      .from('orders')
      .select('*')
      .eq('user_id', actor.id)
      .order('created_at', { ascending: false })
      .limit(50),
  );
  return (
    <div className="container workspace">
      <div className="workspace-top">
        <div>
          <h1>Selamat belajar, {actor.full_name.split(' ')[0]}.</h1>
          <p>Pantau progres video, bacaan, dan pengajuan sertifikat kelasmu.</p>
        </div>
        <Link href="/kelas" className="button button-outline">
          Lihat katalog kelas
        </Link>
      </div>
      <nav className="dashboard-nav">
        <a href="#kelas-saya" className="active">
          Kelas saya
        </a>
        <a href="#sertifikat">Sertifikat</a>
        <a href="#pembelian">Pembelian</a>
      </nav>
      <div className="metric-grid">
        <div className="metric">
          <span>Kelas diikuti</span>
          <strong>{items.length}</strong>
        </div>
        <div className="metric">
          <span>Pelajaran selesai</span>
          <strong>{items.reduce((n, i) => n + i.completed, 0)}</strong>
        </div>
        <div className="metric">
          <span>Sertifikat terbit</span>
          <strong>{items.filter((i) => i.certificate).length}</strong>
        </div>
      </div>
      <section id="kelas-saya">
        <div className="enrollment-list">
          {items.map((i) => (
            <article className="enrollment-card" key={i.enrollment.id}>
              <div className="enrollment-thumb">
                {i.course.version.cover_url ? (
                  <Image src={i.course.version.cover_url} alt="" fill sizes="180px" />
                ) : (
                  <FabricArt id={`enrollment-${i.enrollment.id}`} />
                )}
              </div>
              <div>
                <span className={`badge ${accessActive(i.enrollment) ? 'approved' : 'expired'}`}>
                  {accessActive(i.enrollment)
                    ? 'Akses aktif'
                    : i.enrollment.revoked_at
                      ? 'Akses dicabut'
                      : 'Akses berakhir'}
                </span>
                <h2>{i.course.version.title}</h2>
                <p>
                  {i.completed} dari {i.total} pelajaran selesai
                </p>
                <div className="progress-track">
                  <span style={{ width: `${i.total ? (i.completed / i.total) * 100 : 0}%` }} />
                </div>
                <p>Akses: {dateLabel(i.enrollment.expires_at)}</p>
              </div>
              <Link
                className="button button-primary"
                href={
                  accessActive(i.enrollment) ? `/belajar/${i.course.id}` : `/kelas/${i.course.slug}`
                }
              >
                {accessActive(i.enrollment) ? 'Lanjutkan belajar' : 'Lihat kelas'}
              </Link>
            </article>
          ))}
        </div>
        {!items.length && (
          <div className="empty-state">
            <BookOpen size={28} aria-hidden="true" />
            <h2>Belum ada kelas yang diikuti.</h2>
            <p>Pilih kelas dari katalog untuk mulai menyimak materi video dan bacaan.</p>
            <Link href="/kelas" className="button button-primary">
              Lihat daftar kelas
            </Link>
          </div>
        )}
      </section>
      <section id="sertifikat" style={{ marginTop: 40 }}>
        <div className="panel-header">
          <h2 style={{ fontSize: 30 }}>Sertifikat penyelesaian</h2>
        </div>
        {items.length ? (
          items.map((i) => (
            <div className="panel" key={i.enrollment.id}>
              <h3>{i.course.version.title}</h3>
              {i.certificate ? (
                <>
                  <p>Sertifikat diterbitkan pada {dateLabel(i.certificate.issued_at)}.</p>
                  <Link href={`/sertifikat/${i.certificate.code}`} className="underlined-link">
                    Lihat dan unduh sertifikat
                  </Link>
                </>
              ) : (
                <>
                  {i.requests[0] && (
                    <div className="notice">
                      <span className={`badge ${i.requests[0].status}`}>
                        {i.requests[0].status === 'pending'
                          ? 'Menunggu pengajar'
                          : i.requests[0].status === 'rejected'
                            ? 'Perlu ditinjau kembali'
                            : 'Disetujui'}
                      </span>
                      <p style={{ marginTop: 10 }}>
                        {i.requests[0].review_note ||
                          'Pengajar akan meninjau progres dan pengajuanmu.'}
                      </p>
                    </div>
                  )}
                  {i.requests[0]?.status !== 'pending' && (
                    <CertificateRequest
                      courseId={i.course.id}
                      eligible={
                        accessActive(i.enrollment) && i.total > 0 && i.completed === i.total
                      }
                    />
                  )}
                </>
              )}
            </div>
          ))
        ) : (
          <p className="muted" style={{ fontSize: 14 }}>
            Sertifikat tersedia setelah kamu mengikuti dan menyelesaikan kelas.
          </p>
        )}
      </section>
      <section id="pembelian" className="panel" style={{ marginTop: 35 }}>
        <h2>Riwayat pembelian</h2>
        {orders.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Kelas</th>
                  <th>Tanggal</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Pesanan</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      {o.course_title}
                      {o.transfer_reference_code && (
                        <small>Kode: {o.transfer_reference_code}</small>
                      )}
                    </td>
                    <td>{dateLabel(o.created_at)}</td>
                    <td>{rupiah(o.amount)}</td>
                    <td>
                      <span className={`badge ${o.status}`}>{statusLabel(o.status)}</span>
                      {o.status === 'rejected' && o.rejection_reason && (
                        <small style={{ color: '#8a3c22', marginTop: 4 }}>
                          Alasan: {o.rejection_reason}
                        </small>
                      )}
                    </td>
                    <td>
                      <Link className="text-button" href={`/checkout/${o.id}`}>
                        {o.status === 'awaiting_transfer'
                          ? 'Unggah bukti'
                          : o.status === 'rejected'
                            ? 'Unggah ulang bukti'
                            : 'Lihat detail'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Belum ada pembelian kelas berbayar.</p>
        )}
      </section>
    </div>
  );
}
