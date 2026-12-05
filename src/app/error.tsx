'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container workspace">
      <div className="empty-state">
        <h1 style={{ fontSize: 36 }}>Halaman belum dapat dimuat.</h1>
        <p>Periksa koneksimu atau coba kembali sebentar lagi.</p>
        <button className="button button-primary" onClick={reset}>
          Coba kembali
        </button>
      </div>
    </div>
  );
}
