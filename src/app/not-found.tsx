import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="container workspace">
      <div className="empty-state">
        <div className="eyebrow" style={{ justifyContent: 'center' }}>
          HALAMAN TIDAK DITEMUKAN
        </div>
        <h1 style={{ fontSize: 40, marginTop: 15 }}>Benangnya belum tersambung.</h1>
        <p>Halaman ini tidak tersedia atau tautannya sudah berubah.</p>
        <Link className="button button-primary" href="/kelas">
          Kembali ke katalog
        </Link>
      </div>
    </div>
  );
}
