import { configured } from '@/lib/server/config';
export const metadata = { title: 'Bantuan dan kebijakan' };
export default function Information() {
  return (
    <div className="container">
      <article className="prose">
        <h1>Bantuan dan kebijakan peserta.</h1>
        {!configured() && (
          <div className="notice">
            Versi pratinjau. Identitas pengelola, kontak dukungan, dan ketentuan pembelian final
            akan dilengkapi sebelum kelas berbayar dibuka.
          </div>
        )}
        <h2>Akun dan akses kelas</h2>
        <p>
          KelasWastra menggunakan akun Google untuk masuk. Kelas gratis dapat diikuti langsung
          setelah masuk agar progres belajarmu tersimpan. Untuk kelas berbayar, akses dibuka setelah
          pembayaran terkonfirmasi sesuai metode yang aktif pada halaman pesanan.
        </p>
        <p>
          Masa akses ditampilkan pada halaman kelas sebelum pendaftaran. Durasi kelas berbayar
          dihitung sejak pembayaran terkonfirmasi, sedangkan kelas gratis sejak pendaftaran. Akses
          tanpa batas waktu berlaku selama layanan dan materi tersedia.
        </p>
        <h2>Pembayaran dan bantuan transaksi</h2>
        <p>
          Nominal dan metode pembayaran yang aktif ditampilkan sebelum pesanan dibuat. Jika
          pembayaran sudah dilakukan tetapi akses belum terbuka, periksa status melalui halaman
          pesanan dan simpan nomor pesanan untuk verifikasi oleh pengelola.
        </p>
        <h2>Materi dan sertifikat</h2>
        <p>
          Gunakan materi kelas untuk pembelajaran pribadi. Unduhan tersedia untuk lampiran yang
          disediakan pengajar. Menyelesaikan kelas berarti mencapai 90% cakupan putar setiap video
          dan menandai seluruh bacaan selesai. Sertifikat penyelesaian diterbitkan setelah pengajar
          menyetujui pengajuan; sertifikat ini bukan gelar atau lisensi profesi.
        </p>
        <h2 id="privasi">Privasi peserta</h2>
        <p>
          Data yang digunakan mencakup identitas dasar dari Google, kelas yang diikuti, transaksi,
          progres belajar, dan pengajuan sertifikat. Data tersebut digunakan untuk menyediakan
          pembelajaran dan mengelola hak akses.
        </p>
        <p>
          Pengajar dapat melihat identitas dan progres peserta di kelas yang ditugaskan kepadanya.
          Halaman verifikasi sertifikat menampilkan nama penerima, judul kelas, peninjau, dan
          tanggal penerbitan kepada siapa pun yang memiliki tautannya. Kredensial layanan dan data
          pembayaran rahasia tidak ditampilkan kepada peserta.
        </p>
      </article>
    </div>
  );
}
