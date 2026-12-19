'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/utils';
import { Button } from './ui/button';
import type { Category } from '@/lib/types';
const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export function NewCourse() {
  const [title, setTitle] = useState(''),
    [slug, setSlug] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const r = await api<{ courseId: string }>('/api/studio/action', {
            action: 'create',
            title,
            slug,
          });
          router.push(`/pengajar/kelas/${r.courseId}`);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Kelas belum dibuat.');
          setBusy(false);
        }
      }}
    >
      <h2>Mulai kelas baru</h2>
      <div className="form-grid">
        <label className="field">
          Judul kelas
          <input
            required
            minLength={3}
            maxLength={180}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSlug(slugify(e.target.value));
            }}
          />
        </label>
        <label className="field">
          Alamat kelas
          <input
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={100}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <small>/kelas/{slug || 'nama-kelas'}</small>
        </label>
      </div>
      <Button type="submit" loading={busy}>
        {busy ? 'Membuat…' : 'Buat draf kelas'}
      </Button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
export function CategoryForm({
  category,
  inUse = false,
}: {
  category?: Category;
  inUse?: boolean;
}) {
  const [name, setName] = useState(category?.name || ''),
    [slug, setSlug] = useState(category?.slug || ''),
    [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const router = useRouter();
  async function handleDelete() {
    if (!category) return;
    setDeleting(true);
    setMessage('');
    setError('');
    try {
      await api('/api/studio/action', { action: 'category_delete', id: category.id });
      setConfirmDelete(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kategori gagal dihapus.');
    } finally {
      setDeleting(false);
    }
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage('');
        setError('');
        try {
          await api('/api/studio/action', { action: 'category', id: category?.id, name, slug });
          setMessage('Kategori tersimpan.');
          if (!category) {
            setName('');
            setSlug('');
          }
          router.refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Kategori gagal disimpan.');
        } finally {
          setBusy(false);
        }
      }}
      style={{ marginTop: 20, paddingTop: 15, borderTop: '1px solid var(--line)' }}
    >
      <div className="form-grid">
        <label className="field">
          {category ? 'Nama kategori' : 'Kategori baru'}
          <input
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!category) setSlug(slugify(e.target.value));
            }}
          />
        </label>
        <label className="field">
          Slug
          <input
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={80}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
        </label>
      </div>
      <div className="action-row">
        <Button type="submit" variant="outline" size="sm" disabled={deleting} loading={busy}>
          {busy ? 'Menyimpan…' : 'Simpan kategori'}
        </Button>
        {category && !inUse && !confirmDelete && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || deleting}
            onClick={() => {
              setConfirmDelete(true);
              setError('');
              setMessage('');
            }}
          >
            Hapus kategori
          </Button>
        )}
        {category && !inUse && confirmDelete && (
          <>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busy}
              loading={deleting}
              onClick={handleDelete}
            >
              {deleting ? 'Menghapus…' : 'Ya, hapus'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
            >
              Batal
            </Button>
          </>
        )}
        {category && inUse && (
          <span className="muted" style={{ fontSize: 12 }}>
            Sedang dipakai kelas (tidak dapat dihapus)
          </span>
        )}
      </div>
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
export function RevokeAccess({ enrollmentId }: { enrollmentId: string }) {
  const [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <details>
      <summary style={{ cursor: 'pointer', fontSize: 11 }}>Cabut akses</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('/api/studio/action', { action: 'revoke', enrollmentId, note });
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Pencabutan gagal.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field" style={{ marginTop: 10 }}>
          Alasan
          <textarea
            required
            minLength={3}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ minHeight: 65 }}
          />
        </label>
        <Button type="submit" size="sm" variant="danger" loading={busy}>
          {busy ? 'Mencabut…' : 'Cabut akses peserta'}
        </Button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}

export function ReconcilePayments() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  return (
    <div className="action-control">
      <Button
        variant="outline"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setMessage('');
          try {
            const result = await api<{ results: { id: string; ok: boolean }[] }>(
              '/api/admin/reconcile',
              {},
            );
            const success = result.results.filter((r) => r.ok).length;
            setMessage(
              `${success} pesanan diperiksa; ${result.results.length - success} belum dapat diperiksa.`,
            );
            router.refresh();
          } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Pemeriksaan belum berhasil.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Memeriksa…' : 'Periksa status DOKU'}
      </Button>
      {message && (
        <p className="muted" style={{ fontSize: 12, marginTop: 10 }} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
