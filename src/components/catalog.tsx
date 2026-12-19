'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { CatalogCourse, Category } from '@/lib/types';
import { coursePricing } from '@/lib/domain/rules';
import { CourseCard } from './course-card';

export function Catalog({
  courses,
  categories,
  initialCategory = '',
  initialQuery = '',
  compact = false,
}: {
  courses: CatalogCourse[];
  categories: Category[];
  initialCategory?: string;
  initialQuery?: string;
  compact?: boolean;
}) {
  const queryId = useId();
  const [query, setQuery] = useState(initialQuery),
    [category, setCategory] = useState(initialCategory),
    [level, setLevel] = useState(''),
    [price, setPrice] = useState('');
  const filtered = courses.filter(
    (c) =>
      (!category || c.category?.slug === category) &&
      (!level || c.version.level === level) &&
      (!price ||
        (price === 'gratis'
          ? coursePricing(c).finalPrice === 0
          : coursePricing(c).finalPrice > 0)) &&
      `${c.version.title} ${c.version.subtitle} ${c.category?.name} ${c.instructors.map((i) => i.full_name).join(' ')}`
        .toLocaleLowerCase('id')
        .includes(query.trim().toLocaleLowerCase('id')),
  );
  const visible = compact ? filtered.slice(0, 6) : filtered;
  const reset = () => {
    setQuery('');
    setCategory('');
    setLevel('');
    setPrice('');
  };
  return (
    <div className={`catalog${compact ? ' catalog-compact' : ''}`}>
      <div className="category-tabs" role="group" aria-label="Kategori kelas">
        <button
          type="button"
          onClick={() => setCategory('')}
          className={!category ? 'active' : ''}
          aria-pressed={!category}
        >
          Semua kelas
        </button>
        {categories.map((c) => (
          <button
            type="button"
            key={c.id}
            onClick={() => setCategory(c.slug)}
            className={category === c.slug ? 'active' : ''}
            aria-pressed={category === c.slug}
          >
            {c.name}
          </button>
        ))}
      </div>
      {!compact && (
        <div className="catalog-toolbar">
          <div className="search-box">
            <Search size={19} aria-hidden="true" />
            <label className="sr-only" htmlFor={queryId}>
              Cari kelas
            </label>
            <input
              id={queryId}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kelas atau topik"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Hapus pencarian">
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="catalog-filters">
            <SlidersHorizontal size={18} aria-hidden="true" />
            <label>
              <span className="sr-only">Tingkat kesulitan</span>
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">Semua tingkat</option>
                {['Pemula', 'Menengah', 'Lanjutan'].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Harga kelas</span>
              <select value={price} onChange={(e) => setPrice(e.target.value)}>
                <option value="">Semua harga</option>
                <option value="gratis">Gratis</option>
                <option value="berbayar">Berbayar</option>
              </select>
            </label>
          </div>
        </div>
      )}
      <div className="results-label" role="status">
        {compact && filtered.length > visible.length
          ? `${visible.length} dari ${filtered.length}`
          : filtered.length}{' '}
        kelas
      </div>
      {visible.length ? (
        <div className="course-grid">
          {visible.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Search size={28} aria-hidden="true" />
          <h2>Belum menemukan kelas?</h2>
          <p>Coba kata kunci atau kategori lain.</p>
          <button type="button" className="button button-outline" onClick={reset}>
            Hapus filter
          </button>
        </div>
      )}
      {compact && filtered.length > visible.length && (
        <div className="more-courses">
          <Link
            className="button button-outline"
            href={category ? `/kelas?kategori=${encodeURIComponent(category)}` : '/kelas'}
          >
            Lihat semua kelas
          </Link>
        </div>
      )}
    </div>
  );
}
