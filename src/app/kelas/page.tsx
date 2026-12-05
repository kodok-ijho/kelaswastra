import type { Metadata } from 'next';
import { catalog, categories } from '@/lib/server/data';
import { Catalog } from '@/components/catalog';
export const metadata: Metadata = { title: 'Jelajahi kelas' };
export default async function Classes({
  searchParams,
}: {
  searchParams: Promise<{ kategori?: string; q?: string }>;
}) {
  const [courses, cats, params] = await Promise.all([catalog(), categories(), searchParams]);
  const query = typeof params.q === 'string' ? params.q.trim() : '';
  const category = typeof params.kategori === 'string' ? params.kategori : '';
  return (
    <>
      <section className="page-heading catalog-page-heading">
        <div className="container">
          <h1>{query ? 'Hasil pencarian' : 'Jelajahi kelas'}</h1>
        </div>
      </section>
      <div className="container catalog-content">
        <Catalog
          key={`${category}:${query}`}
          courses={courses}
          categories={cats}
          initialCategory={category}
          initialQuery={query}
        />
      </div>
    </>
  );
}
