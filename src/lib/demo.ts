import type { CatalogCourse, Category, Module } from './types';
export const demoCategories: Category[] = [
  'Batik',
  'Tenun',
  'Pewarnaan Alam',
  'Teknik Tekstil',
  'Pengetahuan Wastra',
  'Usaha dan Produk Wastra',
].map((name, i) => ({
  id: `demo-cat-${i}`,
  name,
  slug: [
    'batik',
    'tenun',
    'pewarnaan-alam',
    'teknik-tekstil',
    'pengetahuan-wastra',
    'usaha-produk',
  ][i],
}));
const examples = [
  [
    'mengenal-batik',
    'Mengenal batik',
    'Kenali teknik, alat, dan bahan untuk mulai membatik.',
    0,
    0,
    'Pemula',
  ],
  [
    'dasar-tenun',
    'Dasar-dasar tenun',
    'Pelajari benang, alat tenun, dan teknik persilangan dasar.',
    1,
    249000,
    'Pemula',
  ],
  [
    'warna-dari-alam',
    'Pewarnaan alami',
    'Kenali bahan pewarna alami dan langkah pencelupan kain.',
    2,
    199000,
    'Menengah',
  ],
] as const;
export const demoCourses: CatalogCourse[] = examples.map(
  ([slug, title, subtitle, cat, price, level], i) => ({
    id: `demo-course-${i}`,
    slug,
    status: 'published',
    price,
    access_days: i === 0 ? null : 365,
    published_version_id: `demo-version-${i}`,
    demo: true,
    version: {
      id: `demo-version-${i}`,
      course_id: `demo-course-${i}`,
      title,
      subtitle,
      description:
        'Kelas demonstrasi untuk melihat alur belajar. Materi, durasi, dan harga belum merupakan penawaran aktif.',
      category_id: demoCategories[cat].id,
      level,
      outcomes: [
        'Mengenali istilah dan konsep dasar',
        'Memahami alat, bahan, dan proses kerja',
        'Menentukan langkah belajar berikutnya',
      ],
      requirements: 'Materi asli akan diisi oleh tim sebelum kelas diterbitkan.',
      cover_url: null,
      status: 'published',
      review_note: null,
    },
    category: demoCategories[cat],
    instructors: [],
    lesson_count: 3,
    duration: 1800,
  }),
);
export function demoModules(versionId: string): Module[] {
  return [
    {
      id: 'demo-module',
      version_id: versionId,
      title: 'Mengenal bahan dan proses',
      position: 0,
      lessons: [
        {
          id: 'demo-lesson-1',
          module_id: 'demo-module',
          title: 'Pengantar dan arah pembelajaran',
          kind: 'video',
          position: 0,
          duration_seconds: 600,
        },
        {
          id: 'demo-lesson-2',
          module_id: 'demo-module',
          title: 'Mengenal alat dan bahan',
          kind: 'video',
          position: 1,
          duration_seconds: 1200,
        },
        {
          id: 'demo-lesson-3',
          module_id: 'demo-module',
          title: 'Catatan dan referensi belajar',
          kind: 'reading',
          position: 2,
          duration_seconds: 0,
        },
      ],
    },
  ];
}
