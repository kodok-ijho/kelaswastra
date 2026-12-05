import Link from 'next/link';
export const metadata = { title: 'Cerita KelasWastra' };
export default function About() {
  return (
    <div className="container">
      <article className="prose">
        <div className="eyebrow">CERITA KELASWASTRA</div>
        <h1>
          Pengetahuan yang hidup
          <br />
          di setiap helai.
        </h1>
        <p>
          Wastra menghubungkan bahan, keterampilan, lingkungan, dan kehidupan manusia. Di balik
          sebuah kain, ada pilihan benang, gerak tangan, percobaan warna, serta pengetahuan yang
          diwariskan dan terus dikembangkan.
        </p>
        <h2>Ruang untuk belajar dan berkarya.</h2>
        <p>
          KelasWastra dibangun untuk mendekatkan pengetahuan itu kepada siapa pun yang ingin
          belajar: dari pemula yang penasaran, perajin yang ingin mengembangkan teknik, pelaku
          usaha, hingga mahasiswa dan profesional tekstil.
        </p>
        <p>
          Kelas disusun dan dikurasi oleh tim internal. Materi video dan bacaan dapat dipelajari
          sesuai ritme masing-masing, dengan progres yang tersimpan serta peninjauan pengajar untuk
          sertifikat penyelesaian.
        </p>
        <h2>Berakar, lalu bertumbuh.</h2>
        <p>
          Kami memberi ruang bagi pengetahuan tentang batik, tenun, pewarnaan alam, teknik tekstil,
          dan pengembangan produk wastra. Tujuannya adalah proses belajar yang menghargai asal
          pengetahuan dan membuka kesempatan untuk berkarya.
        </p>
        <Link href="/kelas" className="button button-primary">
          Temukan kelasmu
        </Link>
      </article>
    </div>
  );
}
