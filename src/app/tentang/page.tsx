import Link from 'next/link';
export const metadata = { title: 'Tentang KelasWastra' };
export default function About() {
  return (
    <div className="container">
      <article className="prose">
        <h1>Belajar tekstil, serat, dan kain tradisional Nusantara.</h1>
        <p>
          Setiap kain dibangun dari pilihan bahan dan teknik. Mulai dari asal serat, cara pemintalan
          benang, proses pewarnaan, hingga ragam tenun dan batik yang berkembang di berbagai daerah
          di Indonesia.
        </p>
        <h2>Materi terstruktur untuk berbagai latar belakang.</h2>
        <p>
          KelasWastra menyusun pembelajaran video dan bacaan berbahasa Indonesia bagi pemula,
          mahasiswa mode dan tekstil, perajin, pelaku usaha busana, hingga pengamat kain yang ingin
          memahami dasar teknis maupun konteks budayanya.
        </p>
        <p>
          Setiap kelas dikurasi bersama pengajar. Kamu dapat menyimak pelajaran sesuai ritme sendiri
          dengan progres yang tersimpan, serta mengajukan sertifikat penyelesaian yang ditinjau
          langsung oleh pengajar.
        </p>
        <h2>Cakupan topik.</h2>
        <p>
          Topik yang dibahas meliputi pengenalan dan penggolongan serat, pengetahuan tekstil dan
          busana, teknik batik, tenun, pewarnaan alam, hingga pengembangan produk wastra.
        </p>
        <Link href="/kelas" className="button button-primary">
          Lihat daftar kelas
        </Link>
      </article>
    </div>
  );
}
