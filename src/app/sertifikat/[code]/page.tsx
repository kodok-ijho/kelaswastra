import { notFound } from 'next/navigation';
import { certificateByCode } from '@/lib/server/data';
import { Brand } from '@/components/brand';
import { dateLabel } from '@/lib/domain/rules';
export const metadata = { title: 'Verifikasi sertifikat', robots: { index: false, follow: false } };
export default async function CertificatePage({ params }: { params: Promise<{ code: string }> }) {
  const certificate = await certificateByCode((await params).code);
  if (!certificate) notFound();
  return (
    <div className="container workspace">
      <div className="eyebrow" style={{ justifyContent: 'center' }}>
        SERTIFIKAT TERVERIFIKASI
      </div>
      <article className="certificate-sheet">
        <Brand />
        <h1>Sertifikat Penyelesaian</h1>
        <p style={{ marginTop: 25 }}>Diberikan kepada</p>
        <div className="learner-name">{certificate.learner_name}</div>
        <p>telah menyelesaikan kelas</p>
        <div className="course-name">{certificate.course_title}</div>
        <p>Disetujui oleh {certificate.reviewer_name}</p>
        <p>{dateLabel(certificate.issued_at)}</p>
        <div className="certificate-code">{certificate.code}</div>
      </article>
      <div style={{ textAlign: 'center' }}>
        <a href={`/api/certificates/${certificate.code}/pdf`} className="button button-primary">
          Unduh sertifikat PDF
        </a>
      </div>
    </div>
  );
}
