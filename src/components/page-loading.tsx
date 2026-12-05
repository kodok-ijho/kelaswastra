export default function Loading() {
  return (
    <div className="container workspace" aria-busy="true" aria-label="Memuat halaman">
      <div className="skeleton" style={{ height: 300 }} />
      <p style={{ marginTop: 18 }}>Sedang merangkai halaman…</p>
    </div>
  );
}
