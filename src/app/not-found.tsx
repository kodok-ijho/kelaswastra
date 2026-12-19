import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="container workspace">
      <div className="empty-state">
        <h1 style={{ fontSize: 40 }}>Halaman tidak ditemukan.</h1>
        <p>Halaman ini tidak tersedia atau tautannya sudah berubah.</p>
        <Link className="button button-primary" href="/kelas">
          Kembali ke katalog kelas
        </Link>
      </div>
    </div>
  );
}
