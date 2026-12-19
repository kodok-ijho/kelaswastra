import Image from 'next/image';
import Link from 'next/link';
import Form from 'next/form';
import { Search } from 'lucide-react';
import { catalog, categories } from '@/lib/server/data';
import { Catalog } from '@/components/catalog';
import { SearchSubmit } from '@/components/search-submit';

export default async function Home() {
  const [courses, cats] = await Promise.all([catalog(), categories()]);
  return (
    <>
      <section className="discovery-hero">
        <div className="container discovery-grid">
          <div className="discovery-copy">
            <h1>Pengetahuan Busana, Tekstil, dan Kain Tradisional Nusantara</h1>
            <p>Kelas video berbahasa Indonesia, dari dasar hingga praktik.</p>
            <Form
              action="/kelas"
              className="discovery-search"
              role="search"
              aria-label="Pencarian kelas"
            >
              <Search size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="home-course-search">
                Cari kelas
              </label>
              <input
                id="home-course-search"
                name="q"
                type="search"
                maxLength={120}
                placeholder="Batik, tenun, serat, pewarnaan…"
              />
              <SearchSubmit />
            </Form>
          </div>
          <div className="discovery-photo">
            <Image
              src="/images/loom.jpg"
              alt="Benang dan sekoci pada alat tenun"
              fill
              priority
              fetchPriority="high"
              sizes="(max-width: 600px) 1px, 36vw"
            />
          </div>
        </div>
      </section>
      <section className="container browse-section" aria-labelledby="browse-heading">
        <div className="browse-heading">
          <h2 id="browse-heading">Pilih kelas</h2>
          <Link href="/kelas" className="browse-all">
            Lihat semua kelas
          </Link>
        </div>
        <Catalog courses={courses} categories={cats} compact />
      </section>
    </>
  );
}
