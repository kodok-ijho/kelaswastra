import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BookOpen,
  Clock3,
  Check,
  PlayCircle,
  FileText,
  Award,
  Infinity as InfinityIcon,
  CalendarDays,
  Download,
} from 'lucide-react';
import { courseBySlug, modulesFor, enrollmentFor } from '@/lib/server/data';
import { currentActor } from '@/lib/server/auth';
import { dokuConfigured, manualTransferConfig } from '@/lib/server/config';
import { FabricArt } from '@/components/brand';
import { EnrollButton } from '@/components/actions';
import { ScrollToTop } from '@/components/scroll-to-top';
import { Button } from '@/components/ui/button';
import {
  coursePricing,
  dateLabel,
  duration,
  rupiah,
  accessLabel,
  accessActive,
} from '@/lib/domain/rules';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const c = await courseBySlug((await params).slug);
  return { title: c?.version.title || 'Kelas tidak ditemukan' };
}
export default async function CourseDetail({ params }: { params: Promise<{ slug: string }> }) {
  const course = await courseBySlug((await params).slug);
  if (!course) notFound();
  const [modules, actor] = await Promise.all([modulesFor(course.version.id), currentActor()]);
  const enrollment = actor && !course.demo ? await enrollmentFor(actor.id, course.id) : null;
  const pricing = coursePricing(course);
  const paymentMethods = {
    manualTransfer: manualTransferConfig().configured,
    dokuQris: dokuConfigured(),
  };
  return (
    <div className="course-detail-page">
      <ScrollToTop />
      <section className="detail-heading">
        <div className="container">
          <div className="breadcrumb">
            <Link href="/kelas">Semua kelas</Link>
            <span>/</span>
            <span>{course.category?.name}</span>
          </div>
          <div className="detail-grid">
            <div>
              <div className="eyebrow">
                {course.category?.name} <span>·</span> {course.version.level}
              </div>
              <h1>{course.version.title}</h1>
              <p className="detail-subtitle">{course.version.subtitle}</p>
              <div className="detail-meta">
                <span>
                  <BookOpen size={16} aria-hidden="true" />
                  {course.lesson_count} pelajaran
                </span>
                <span>
                  <Clock3 size={16} aria-hidden="true" />
                  {duration(course.duration)}
                </span>
                <span>Bahasa Indonesia</span>
              </div>
              {course.instructors.length > 0 && (
                <p className="muted" style={{ fontSize: 14, marginTop: 20 }}>
                  Bersama {course.instructors.map((i) => i.full_name).join(', ')}
                </p>
              )}
              {course.demo && (
                <div className="notice">
                  Kelas contoh. Harga dan materi belum merupakan penawaran aktif.
                </div>
              )}
            </div>
            <aside className="purchase-card">
              <div className="purchase-cover">
                {course.version.cover_url ? (
                  <Image
                    src={course.version.cover_url}
                    alt="Sampul kelas"
                    fill
                    sizes="(max-width: 600px) 90vw, 35vw"
                    style={{ objectFit: 'cover' }}
                  />
                ) : (
                  <FabricArt
                    kind={course.category?.slug === 'tenun' ? 'indigo' : 'batik'}
                    id="detail-art"
                  />
                )}
              </div>
              <div className="purchase-card-body">
                {pricing.hasActiveDiscount ? (
                  <>
                    <div className="price-discount-stack">
                      <strong className="price-big">
                        {pricing.finalPrice ? rupiah(pricing.finalPrice) : 'Gratis'}
                      </strong>
                      <div className="price-discount-meta">
                        <s className="price-original">{rupiah(pricing.basePrice)}</s>
                        <span className="discount-badge">Hemat {pricing.discountPercent}%</span>
                      </div>
                    </div>
                    <p className="purchase-note">
                      Promo berlaku hingga {dateLabel(pricing.endsAt)}.
                    </p>
                  </>
                ) : (
                  <>
                    <strong className="price-big">
                      {pricing.basePrice ? rupiah(pricing.basePrice) : 'Gratis'}
                    </strong>
                    <p className="purchase-note">
                      {pricing.basePrice ? 'Pembelian satu kali.' : 'Tanpa biaya.'}
                    </p>
                  </>
                )}
                {accessActive(enrollment) ? (
                  <Button asChild className="full-width">
                    <Link href={`/belajar/${course.id}`}>Lanjutkan belajar</Link>
                  </Button>
                ) : course.demo ? (
                  <Button disabled className="full-width">
                    Pendaftaran belum dibuka
                  </Button>
                ) : course.status === 'archived' ? (
                  <div className="notice">Pendaftaran kelas ini sudah ditutup.</div>
                ) : actor ? (
                  <EnrollButton
                    courseId={course.id}
                    price={pricing.finalPrice}
                    methods={paymentMethods}
                  />
                ) : (
                  <Button asChild className="full-width">
                    <Link href={`/masuk?next=${encodeURIComponent(`/kelas/${course.slug}`)}`}>
                      Masuk untuk mengikuti kelas
                    </Link>
                  </Button>
                )}
                <ul className="purchase-benefits">
                  <li>
                    {course.access_days ? (
                      <CalendarDays size={16} aria-hidden="true" />
                    ) : (
                      <InfinityIcon size={16} aria-hidden="true" />
                    )}
                    {accessLabel(course.access_days)}
                  </li>
                  <li>
                    <PlayCircle size={16} aria-hidden="true" />
                    Video dan materi bacaan
                  </li>
                  <li>
                    <Download size={16} aria-hidden="true" />
                    Lampiran sesuai materi kelas
                  </li>
                  <li>
                    <Award size={16} aria-hidden="true" />
                    Sertifikat setelah persetujuan pengajar
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        </div>
      </section>
      <div className="container detail-body">
        <div className="detail-content">
          <section>
            <h2>Tentang kelas ini</h2>
            <p>{course.version.description}</p>
          </section>
          <section>
            <h2>Yang akan kamu pelajari</h2>
            <ul className="outcomes">
              {course.version.outcomes.map((o, i) => (
                <li key={i}>
                  <Check size={17} aria-hidden="true" />
                  {o}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>Materi kelas</h2>
            {modules.map((m, index) => (
              <details className="module" key={m.id} open={index === 0}>
                <summary>
                  {m.title} <span className="muted"> · {m.lessons.length} pelajaran</span>
                </summary>
                <ul>
                  {m.lessons.map((l) => (
                    <li key={l.id}>
                      {l.kind === 'video' ? (
                        <PlayCircle size={16} aria-hidden="true" />
                      ) : (
                        <FileText size={16} aria-hidden="true" />
                      )}{' '}
                      {l.title}
                      <span>{l.kind === 'video' ? duration(l.duration_seconds) : 'Bacaan'}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
          {course.version.requirements && (
            <section>
              <h2>Sebelum memulai</h2>
              <p>{course.version.requirements}</p>
            </section>
          )}
        </div>
        <aside className="side-note">
          <h3>Syarat sertifikat</h3>
          <p>
            Tonton minimal 90% setiap video dan selesaikan semua bacaan, lalu ajukan sertifikat
            untuk ditinjau pengajar.
          </p>
        </aside>
      </div>
    </div>
  );
}
