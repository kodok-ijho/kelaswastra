import Image from 'next/image';
import Link from 'next/link';
import type { CatalogCourse } from '@/lib/types';
import { coursePricing, rupiah, duration } from '@/lib/domain/rules';
import { FabricArt } from './brand';

export function CourseCard({ course }: { course: CatalogCourse }) {
  const pricing = coursePricing(course);
  return (
    <article className="course-card">
      <Link
        href={`/kelas/${course.slug}`}
        className="course-cover"
        aria-label={`Lihat kelas ${course.version.title}`}
      >
        {course.version.cover_url ? (
          <Image src={course.version.cover_url} alt="" fill sizes="(max-width: 600px) 90vw, 33vw" />
        ) : course.category?.slug === 'tenun' ? (
          <Image
            src="/images/loom.jpg"
            alt="Alat tenun tradisional"
            fill
            sizes="(max-width: 600px) 90vw, 33vw"
          />
        ) : (
          <FabricArt
            kind={course.category?.slug === 'batik' ? 'batik' : 'indigo'}
            id={`card-${course.id}`}
          />
        )}
        {course.demo && <span className="cover-label">Contoh kelas</span>}
      </Link>
      <div className="course-card-body">
        <p className="course-topic">{course.category?.name || 'Wastra'}</p>
        <h3>
          <Link href={`/kelas/${course.slug}`}>{course.version.title}</Link>
        </h3>
        {course.instructors.length > 0 && (
          <p className="course-teacher">{course.instructors.map((i) => i.full_name).join(', ')}</p>
        )}
        <div className="course-meta">
          <span>{course.version.level}</span>
          <span>{duration(course.duration)}</span>
          <span>{course.lesson_count} pelajaran</span>
        </div>
        <div className="course-price">
          {pricing.hasActiveDiscount ? (
            <div className="price-discount-row">
              <strong>{pricing.finalPrice ? rupiah(pricing.finalPrice) : 'Gratis'}</strong>
              <s className="price-original">{rupiah(pricing.basePrice)}</s>
              <span className="discount-badge">-{pricing.discountPercent}%</span>
            </div>
          ) : (
            <strong>{pricing.basePrice ? rupiah(pricing.basePrice) : 'Gratis'}</strong>
          )}
        </div>
      </div>
    </article>
  );
}
