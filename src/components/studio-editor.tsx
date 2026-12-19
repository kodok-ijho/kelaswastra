'use client';
import Image from 'next/image';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { api } from '@/lib/utils';
import {
  coursePricing,
  dateLabel,
  jakartaDateInput,
  rupiah,
  statusLabel,
} from '@/lib/domain/rules';
import { Upload, type UploadedAsset } from './upload';
import type {
  Course,
  Version,
  Category,
  Profile,
  DiscountType,
  DiscountPeriodMode,
} from '@/lib/types';
type DraftLesson = {
  title: string;
  kind: 'video' | 'reading';
  body: string;
  video_asset_id: string | null;
  position: number;
  attachments: string[];
};
type DraftModule = { title: string; position: number; lessons: DraftLesson[] };
export type StudioData = {
  course: Course;
  version: Version;
  assets: UploadedAsset[];
  assignments: string[];
  modules: DraftModule[];
};
export function StudioEditor({
  initial,
  categories,
  instructors,
  isAdmin,
}: {
  initial: StudioData;
  categories: Category[];
  instructors: Profile[];
  isAdmin: boolean;
}) {
  const router = useRouter(),
    [version, setVersion] = useState(initial.version),
    [modules, setModules] = useState(initial.modules),
    [assets, setAssets] = useState(initial.assets),
    [busyAction, setBusyAction] = useState<string | null>(null),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [review, setReview] = useState('');
  const busy = busyAction !== null;
  const [price, setPrice] = useState(initial.course.price),
    [days, setDays] = useState(initial.course.access_days?.toString() || ''),
    [assigned, setAssigned] = useState(initial.assignments),
    [archived, setArchived] = useState(initial.course.status === 'archived'),
    [discountEnabled, setDiscountEnabled] = useState(Boolean(initial.course.discount_type)),
    [discountType, setDiscountType] = useState<DiscountType>(
      initial.course.discount_type ?? 'percent',
    ),
    [discountValue, setDiscountValue] = useState(initial.course.discount_value?.toString() ?? ''),
    [discountPeriodMode, setDiscountPeriodMode] = useState<DiscountPeriodMode>(
      initial.course.discount_period_mode ?? 'duration',
    ),
    [discountDurationDays, setDiscountDurationDays] = useState(
      initial.course.discount_duration_days?.toString() ?? '7',
    ),
    [discountStartDate, setDiscountStartDate] = useState(
      () =>
        jakartaDateInput(initial.course.discount_starts_at) ||
        jakartaDateInput(new Date().toISOString()),
    ),
    [discountEndDate, setDiscountEndDate] = useState(
      () =>
        jakartaDateInput(initial.course.discount_ends_at) ||
        jakartaDateInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()),
    ),
    [resetDuration, setResetDuration] = useState(false);

  const numericDiscountValue = discountValue === '' ? NaN : Number(discountValue);
  const numericDurationDays = discountDurationDays === '' ? NaN : Number(discountDurationDays);
  const hasSavedDuration =
    initial.course.discount_period_mode === 'duration' &&
    Boolean(initial.course.discount_starts_at && initial.course.discount_ends_at);
  const discountValidationError = (() => {
    if (!discountEnabled) return '';
    if (price <= 0) return 'Diskon hanya berlaku untuk kelas berbayar (harga di atas Rp 0).';
    if (!Number.isInteger(numericDiscountValue))
      return discountType === 'percent'
        ? 'Isi persentase diskon berupa angka bulat (1–100%).'
        : 'Isi harga diskon berupa angka bulat.';
    if (discountType === 'percent' && (numericDiscountValue < 1 || numericDiscountValue > 100))
      return 'Persentase diskon harus antara 1% sampai 100%.';
    if (
      discountType === 'fixed_price' &&
      (numericDiscountValue < 0 || numericDiscountValue >= price)
    )
      return 'Harga diskon harus lebih rendah dari harga normal.';
    if (discountPeriodMode === 'duration') {
      if (
        !Number.isInteger(numericDurationDays) ||
        numericDurationDays < 1 ||
        numericDurationDays > 3650
      )
        return 'Durasi diskon harus antara 1 sampai 3650 hari.';
    } else {
      if (!discountStartDate || !discountEndDate)
        return 'Pilih tanggal mulai dan tanggal berakhir diskon.';
      if (discountEndDate < discountStartDate)
        return 'Tanggal berakhir harus sama dengan atau setelah tanggal mulai.';
    }
    return '';
  })();
  const discountPreviewPrice =
    discountEnabled && !discountValidationError
      ? discountType === 'percent'
        ? Math.max(0, Math.min(price, Math.round((price * (100 - numericDiscountValue)) / 100)))
        : Math.max(0, Math.min(price, numericDiscountValue))
      : null;
  const discountPreviewPercent =
    discountPreviewPrice !== null && price > 0
      ? discountType === 'percent'
        ? numericDiscountValue
        : Math.max(1, Math.min(100, Math.round(((price - discountPreviewPrice) / price) * 100)))
      : 0;
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null),
    [assetName, setAssetName] = useState(''),
    [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null),
    [assetBusyId, setAssetBusyId] = useState<string | null>(null),
    [assetError, setAssetError] = useState(''),
    [assetMessage, setAssetMessage] = useState('');
  async function submitRenameAsset(id: string) {
    setAssetBusyId(id);
    setAssetError('');
    setAssetMessage('');
    try {
      const updated = await api<{ id: string; filename: string }>('/api/uploads/rename', {
        id,
        filename: assetName,
      });
      setAssets((current) =>
        current.map((item) => (item.id === id ? { ...item, filename: updated.filename } : item)),
      );
      setEditingAssetId(null);
      setAssetMessage('Nama berkas diperbarui.');
    } catch (e) {
      setAssetError(e instanceof Error ? e.message : 'Nama berkas gagal diperbarui.');
    } finally {
      setAssetBusyId(null);
    }
  }
  async function submitDeleteAsset(asset: UploadedAsset) {
    setAssetBusyId(asset.id);
    setAssetError('');
    setAssetMessage('');
    try {
      await api('/api/uploads/delete', { id: asset.id });
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      if (asset.kind === 'cover' && asset.url && version.cover_url === asset.url)
        setVersion((current) => ({ ...current, cover_url: null }));
      setModules((current) =>
        current.map((m) => ({
          ...m,
          lessons: m.lessons.map((l) => ({
            ...l,
            video_asset_id: l.video_asset_id === asset.id ? null : l.video_asset_id,
            attachments: l.attachments.filter((aid) => aid !== asset.id),
          })),
        })),
      );
      setConfirmDeleteId(null);
      setAssetMessage('Berkas dihapus dari kelas dan Cloudflare R2.');
    } catch (e) {
      setAssetError(e instanceof Error ? e.message : 'Berkas gagal dihapus.');
    } finally {
      setAssetBusyId(null);
    }
  }
  const editable = version.status === 'draft';
  const descLen = version.description.trim().length;
  const outcomeCount = version.outcomes.map((x) => x.trim()).filter(Boolean).length;
  const missingForPublish = [
    descLen < 20 && 'Tentang kelas (min. 20 karakter)',
    !version.category_id && 'Kategori',
    !version.cover_url && 'Sampul kelas',
    outcomeCount === 0 && 'Tujuan belajar (min. 1 baris)',
    !assigned.length && 'Pengajar yang ditugaskan (simpan pengaturan)',
    (!modules.length || modules.some((m) => !m.lessons.length)) &&
      'Setiap modul memiliki minimal 1 pelajaran',
    modules.some((m) =>
      m.lessons.some(
        (l) =>
          (l.kind === 'video' && !l.video_asset_id) ||
          (l.kind === 'reading' && (l.body || '').trim().length < 10),
      ),
    ) && 'Semua pelajaran terisi video/bacaan (min. 10 karakter)',
  ].filter(Boolean) as string[];
  function changeModule(i: number, update: Partial<DraftModule>) {
    setModules((current) => current.map((m, j) => (j === i ? { ...m, ...update } : m)));
  }
  function changeLesson(mi: number, li: number, update: Partial<DraftLesson>) {
    setModules((current) =>
      current.map((m, i) =>
        i === mi
          ? { ...m, lessons: m.lessons.map((l, j) => (j === li ? { ...l, ...update } : l)) }
          : m,
      ),
    );
  }
  async function perform(action: string, extra: Record<string, unknown> = {}, saveFirst = false) {
    setBusyAction(action);
    setError('');
    setMessage('');
    try {
      if (saveFirst || action === 'save')
        await api('/api/studio/action', {
          action: 'save',
          versionId: version.id,
          data: {
            ...version,
            outcomes: version.outcomes.map((x) => x.trim()).filter(Boolean),
            modules: modules.map((m, i) => ({
              ...m,
              position: i,
              lessons: m.lessons.map((l, j) => ({
                ...l,
                body: l.body || '',
                video_asset_id: l.video_asset_id || null,
                position: j,
              })),
            })),
          },
        });
      if (action !== 'save')
        await api('/api/studio/action', {
          action,
          versionId: version.id,
          courseId: initial.course.id,
          ...extra,
        });
      setMessage('Perubahan tersimpan.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Perubahan belum tersimpan.');
    } finally {
      setBusyAction(null);
    }
  }
  return (
    <>
      <div className="studio-grid">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void perform('save');
          }}
        >
          <div className="panel">
            <div className="panel-header">
              <h2>Identitas kelas</h2>
              <span className={`badge ${version.status}`}>{statusLabel(version.status)}</span>
            </div>
            {version.review_note && (
              <div className="notice">Catatan admin: {version.review_note}</div>
            )}
            <fieldset disabled={!editable || busy} style={{ border: 0, padding: 0, margin: 0 }}>
              <label className="field">
                Judul kelas *
                <input
                  required
                  minLength={3}
                  maxLength={180}
                  placeholder="Contoh: Pengenalan Serat dan Kain Nusantara"
                  value={version.title}
                  onChange={(e) => setVersion({ ...version, title: e.target.value })}
                />
                <small>Wajib diisi (3–180 karakter).</small>
              </label>
              <label className="field">
                Pengantar singkat (opsional)
                <input
                  maxLength={300}
                  placeholder="Ringkasan 1 kalimat untuk kartu katalog kelas"
                  value={version.subtitle}
                  onChange={(e) => setVersion({ ...version, subtitle: e.target.value })}
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  Kategori *
                  <select
                    value={version.category_id || ''}
                    onChange={(e) =>
                      setVersion({ ...version, category_id: e.target.value || null })
                    }
                  >
                    <option value="">Pilih kategori</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <small>Wajib dipilih sebelum kelas diterbitkan.</small>
                </label>
                <label className="field">
                  Tingkat
                  <select
                    value={version.level}
                    onChange={(e) => setVersion({ ...version, level: e.target.value })}
                  >
                    {['Pemula', 'Menengah', 'Lanjutan', 'Semua tingkat'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                Tentang kelas *
                <textarea
                  placeholder="Jelaskan gambaran materi, topik yang dibahas, dan manfaat mengikuti kelas ini (minimal 20 karakter)..."
                  value={version.description}
                  maxLength={10000}
                  onChange={(e) => setVersion({ ...version, description: e.target.value })}
                />
                <small>Wajib untuk terbit · minimal 20 karakter ({descLen}/20).</small>
              </label>
              <label className="field">
                Tujuan belajar (satu per baris) *
                <textarea
                  placeholder={
                    'Contoh:\nMengenali sejarah busana dan wastra Nusantara\nMemahami jenis kain dan teknik pembuatannya'
                  }
                  value={version.outcomes.join('\n')}
                  onChange={(e) => setVersion({ ...version, outcomes: e.target.value.split('\n') })}
                />
                <small>
                  Wajib untuk terbit · isi minimal 1 baris ({outcomeCount} baris terisi).
                </small>
              </label>
              <label className="field">
                Persiapan dan prasyarat (opsional)
                <textarea
                  placeholder="Contoh: Tidak butuh pengalaman sebelumnya. Cukup siapkan catatan belajar."
                  maxLength={3000}
                  value={version.requirements}
                  onChange={(e) => setVersion({ ...version, requirements: e.target.value })}
                />
              </label>
              <label className="field">
                Sampul kelas *
                <select
                  value={version.cover_url || ''}
                  onChange={(e) => setVersion({ ...version, cover_url: e.target.value || null })}
                >
                  <option value="">Pilih sampul yang telah diunggah</option>
                  {assets
                    .filter((a) => a.kind === 'cover')
                    .map((a) => (
                      <option key={a.id} value={a.url || ''}>
                        {a.filename}
                      </option>
                    ))}
                </select>
                <small>
                  Wajib untuk terbit · unggah gambar (JPG/PNG/WebP) di kotak Berkas kelas sebelah
                  kanan lalu pilih di sini.
                </small>
              </label>
              {version.cover_url && (
                <Image
                  src={version.cover_url}
                  alt="Pratinjau sampul"
                  width={600}
                  height={340}
                  style={{
                    aspectRatio: '16 / 9',
                    height: 'auto',
                    width: '100%',
                    objectFit: 'cover',
                    borderRadius: 4,
                  }}
                />
              )}
            </fieldset>
          </div>
          <div className="panel">
            <h2>Kurikulum</h2>
            <p>
              Urutkan modul dan pelajaran dengan tombol naik/turun. Saat versi baru diterbitkan,
              peserta aktif yang belum mengajukan atau menerima sertifikat otomatis melihat materi
              terbaru dan progres video yang sama tetap tersimpan.
            </p>
            {modules.map((m, mi) => (
              <section className="module-editor" key={mi}>
                <div
                  className="action-row"
                  style={{ justifyContent: 'space-between', marginBottom: 12 }}
                >
                  <strong style={{ fontSize: 13 }}>Modul {mi + 1}</strong>
                  {editable && (
                    <div className="action-row">
                      <button
                        type="button"
                        className="text-button"
                        disabled={mi === 0 || busy}
                        onClick={() =>
                          setModules((current) => {
                            const next = [...current];
                            [next[mi - 1], next[mi]] = [next[mi], next[mi - 1]];
                            return next;
                          })
                        }
                      >
                        Naik
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={mi === modules.length - 1 || busy}
                        onClick={() =>
                          setModules((current) => {
                            const next = [...current];
                            [next[mi + 1], next[mi]] = [next[mi], next[mi + 1]];
                            return next;
                          })
                        }
                      >
                        Turun
                      </button>
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={busy}
                        onClick={() => setModules((current) => current.filter((_, i) => i !== mi))}
                      >
                        Hapus modul
                      </button>
                    </div>
                  )}
                </div>
                <label className="field">
                  Nama modul *
                  <input
                    required
                    disabled={!editable || busy}
                    placeholder="Contoh: Pengenalan Bahan & Sejarah"
                    value={m.title}
                    maxLength={180}
                    onChange={(e) => changeModule(mi, { title: e.target.value })}
                  />
                  <small>Setiap modul wajib memiliki minimal 1 pelajaran.</small>
                </label>
                {m.lessons.map((l, li) => (
                  <div className="lesson-editor" key={li}>
                    <div
                      className="action-row"
                      style={{ justifyContent: 'space-between', marginBottom: 15 }}
                    >
                      <span style={{ fontSize: 12 }}>Pelajaran {li + 1}</span>
                      {editable && (
                        <div className="action-row">
                          <button
                            type="button"
                            className="text-button"
                            disabled={li === 0 || busy}
                            onClick={() => {
                              const list = [...m.lessons];
                              [list[li - 1], list[li]] = [list[li], list[li - 1]];
                              changeModule(mi, { lessons: list });
                            }}
                          >
                            Naik
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            disabled={li === m.lessons.length - 1 || busy}
                            onClick={() => {
                              const list = [...m.lessons];
                              [list[li + 1], list[li]] = [list[li], list[li + 1]];
                              changeModule(mi, { lessons: list });
                            }}
                          >
                            Turun
                          </button>
                          <button
                            type="button"
                            className="text-button danger"
                            aria-label={`Hapus pelajaran ${li + 1} modul ${mi + 1}`}
                            disabled={busy}
                            onClick={() =>
                              changeModule(mi, { lessons: m.lessons.filter((_, i) => i !== li) })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                    <fieldset
                      disabled={!editable || busy}
                      style={{ border: 0, padding: 0, margin: 0 }}
                    >
                      <label className="field">
                        Judul pelajaran *
                        <input
                          required
                          placeholder="Contoh: Pengantar Wastra Nusantara"
                          maxLength={180}
                          value={l.title}
                          onChange={(e) => changeLesson(mi, li, { title: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        Jenis materi
                        <select
                          value={l.kind}
                          onChange={(e) =>
                            changeLesson(mi, li, {
                              kind: e.target.value as 'video' | 'reading',
                              video_asset_id: null,
                            })
                          }
                        >
                          <option value="video">Video</option>
                          <option value="reading">Bacaan</option>
                        </select>
                      </label>
                      {l.kind === 'video' && (
                        <label className="field">
                          Berkas video *
                          <select
                            value={l.video_asset_id || ''}
                            onChange={(e) =>
                              changeLesson(mi, li, { video_asset_id: e.target.value || null })
                            }
                          >
                            <option value="">Pilih video yang telah diunggah</option>
                            {assets
                              .filter((a) => a.kind === 'video')
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.filename}
                                </option>
                              ))}
                          </select>
                          <small>
                            Wajib untuk terbit · unggah video MP4 di kotak Berkas kelas sebelah
                            kanan lalu pilih di sini.
                          </small>
                        </label>
                      )}
                      <label className="field">
                        {l.kind === 'reading' ? 'Isi bacaan *' : 'Catatan pelajaran (opsional)'}
                        <textarea
                          placeholder={
                            l.kind === 'reading'
                              ? 'Tulis isi materi bacaan (minimal 10 karakter)...'
                              : 'Tambahkan ringkasan atau catatan pendukung untuk peserta (opsional)'
                          }
                          maxLength={100000}
                          value={l.body || ''}
                          onChange={(e) => changeLesson(mi, li, { body: e.target.value })}
                        />
                        <small>
                          {l.kind === 'reading'
                            ? 'Wajib minimal 10 karakter. Teks biasa; baris baru dipertahankan.'
                            : 'Teks biasa. Baris baru dipertahankan.'}
                        </small>
                      </label>
                      {assets.some((a) => a.kind === 'attachment') && (
                        <div style={{ marginBottom: 15 }}>
                          <span style={{ fontSize: 12 }}>Lampiran PDF</span>
                          {assets
                            .filter((a) => a.kind === 'attachment')
                            .map((a) => (
                              <label className="checkbox-field" key={a.id}>
                                <input
                                  type="checkbox"
                                  checked={l.attachments.includes(a.id)}
                                  onChange={(e) =>
                                    changeLesson(mi, li, {
                                      attachments: e.target.checked
                                        ? [...l.attachments, a.id]
                                        : l.attachments.filter((id) => id !== a.id),
                                    })
                                  }
                                />
                                {a.filename}
                              </label>
                            ))}
                        </div>
                      )}
                    </fieldset>
                  </div>
                ))}
                {editable && (
                  <Button
                    variant="outline"
                    type="button"
                    size="sm"
                    disabled={busy}
                    style={{ marginTop: 14 }}
                    onClick={() =>
                      changeModule(mi, {
                        lessons: [
                          ...m.lessons,
                          {
                            title: '',
                            kind: 'video',
                            body: '',
                            video_asset_id: null,
                            position: m.lessons.length,
                            attachments: [],
                          },
                        ],
                      })
                    }
                  >
                    <Plus size={14} />
                    Tambah pelajaran
                  </Button>
                )}
              </section>
            ))}
            {editable && (
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                style={{ marginTop: 25 }}
                onClick={() =>
                  setModules([...modules, { title: '', position: modules.length, lessons: [] }])
                }
              >
                <Plus size={15} />
                Tambah modul
              </Button>
            )}
          </div>
          {editable && (
            <div className="sticky-actions">
              <Button type="submit" disabled={busy} loading={busyAction === 'save'}>
                {busyAction === 'save' ? 'Menyimpan…' : 'Simpan draf'}
              </Button>
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                loading={busyAction === 'submit'}
                onClick={() => perform('submit', {}, true)}
              >
                {busyAction === 'submit' ? 'Mengajukan…' : 'Simpan & ajukan'}
              </Button>
              <span style={{ fontSize: 12, alignSelf: 'center' }} role="status">
                {busy ? 'Sedang memproses…' : message}
              </span>
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </form>
        <aside>
          <div className="panel">
            <h3>Berkas kelas</h3>
            <Upload
              courseId={initial.course.id}
              onComplete={(asset) => {
                setAssets((current) => [asset, ...current]);
                if (asset.kind === 'cover' && editable)
                  setVersion((current) => ({ ...current, cover_url: asset.url }));
              }}
            />
            {assetError && (
              <p className="form-error" role="alert" style={{ marginTop: 10 }}>
                {assetError}
              </p>
            )}
            {assetMessage && (
              <p className="form-success" role="status" style={{ marginTop: 10 }}>
                {assetMessage}
              </p>
            )}
            <ul className="asset-list">
              {assets.map((a) => (
                <li key={a.id}>
                  {editingAssetId === a.id ? (
                    <div className="asset-rename">
                      <input
                        type="text"
                        aria-label="Nama berkas baru"
                        maxLength={200}
                        disabled={assetBusyId === a.id}
                        value={assetName}
                        onChange={(e) => setAssetName(e.target.value)}
                      />
                      <div className="asset-actions">
                        <button
                          type="button"
                          className="text-button"
                          disabled={assetBusyId === a.id || !assetName.trim()}
                          onClick={() => void submitRenameAsset(a.id)}
                        >
                          {assetBusyId === a.id && (
                            <Loader2 size={12} className="spin" aria-hidden="true" />
                          )}
                          {assetBusyId === a.id ? 'Menyimpan…' : 'Simpan'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={assetBusyId === a.id}
                          onClick={() => setEditingAssetId(null)}
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span>{a.filename}</span>
                      <small>
                        {a.kind} · {(a.size_bytes / 1024 ** 2).toFixed(1)} MB
                      </small>
                      <div className="asset-actions">
                        {confirmDeleteId === a.id ? (
                          <>
                            <span style={{ color: '#a03929' }}>Hapus dari R2?</span>
                            <button
                              type="button"
                              className="text-button danger"
                              disabled={assetBusyId === a.id}
                              onClick={() => void submitDeleteAsset(a)}
                            >
                              {assetBusyId === a.id && (
                                <Loader2 size={12} className="spin" aria-hidden="true" />
                              )}
                              {assetBusyId === a.id ? 'Menghapus…' : 'Ya, hapus'}
                            </button>
                            <button
                              type="button"
                              className="text-button"
                              disabled={assetBusyId === a.id}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="text-button"
                              disabled={assetBusyId !== null}
                              onClick={() => {
                                setEditingAssetId(a.id);
                                setAssetName(a.filename);
                                setConfirmDeleteId(null);
                                setAssetError('');
                                setAssetMessage('');
                              }}
                            >
                              Ubah nama
                            </button>
                            <button
                              type="button"
                              className="text-button danger"
                              disabled={assetBusyId !== null}
                              onClick={() => {
                                setConfirmDeleteId(a.id);
                                setEditingAssetId(null);
                                setAssetError('');
                                setAssetMessage('');
                              }}
                            >
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {version.status === 'submitted' && isAdmin && (
            <div className="panel">
              <h3>Peninjauan admin</h3>
              {missingForPublish.length > 0 && (
                <div className="notice" style={{ marginBottom: 15 }}>
                  <strong>Belum siap diterbitkan:</strong>
                  <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                    {missingForPublish.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              <Button
                disabled={busy}
                loading={busyAction === 'publish'}
                className="full-width"
                onClick={() => perform('publish')}
              >
                {busyAction === 'publish' ? 'Menerbitkan…' : 'Terbitkan kelas'}
              </Button>
              <label className="field" style={{ marginTop: 20 }}>
                Catatan perbaikan
                <textarea
                  maxLength={3000}
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                />
              </label>
              <Button
                variant="outline"
                disabled={busy || review.trim().length < 3}
                loading={busyAction === 'return'}
                onClick={() => perform('return', { note: review })}
              >
                {busyAction === 'return' ? 'Mengembalikan…' : 'Kembalikan draf'}
              </Button>
            </div>
          )}
          {['published', 'retired'].includes(version.status) && (
            <div className="panel">
              <h3>Revisi berikutnya</h3>
              <p>Siapkan versi baru tanpa mengubah materi peserta yang sudah terdaftar.</p>
              <Button
                style={{ marginTop: 15 }}
                disabled={busy}
                loading={busyAction === 'revision'}
                onClick={() => perform('revision')}
              >
                {busyAction === 'revision' ? 'Membuat revisi…' : 'Buat revisi'}
              </Button>
            </div>
          )}
          {isAdmin && (
            <form
              className="panel"
              onSubmit={(e) => {
                e.preventDefault();
                if (discountValidationError) {
                  setError(discountValidationError);
                  return;
                }
                void perform('settings', {
                  price,
                  accessDays: days ? Number(days) : null,
                  instructors: assigned,
                  archived,
                  discount:
                    discountEnabled && price > 0
                      ? {
                          type: discountType,
                          value: numericDiscountValue,
                          periodMode: discountPeriodMode,
                          durationDays:
                            discountPeriodMode === 'duration' ? numericDurationDays : null,
                          startDate: discountPeriodMode === 'date_range' ? discountStartDate : null,
                          endDate: discountPeriodMode === 'date_range' ? discountEndDate : null,
                          resetDuration:
                            discountPeriodMode === 'duration' ? resetDuration : undefined,
                        }
                      : null,
                }).then(() => setResetDuration(false));
              }}
            >
              <h3>Penjualan & pengajar</h3>
              <label className="field">
                Harga normal (Rp)
                <input
                  required
                  type="number"
                  min={0}
                  max={100000000}
                  value={price}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setPrice(next);
                    if (next <= 0) setDiscountEnabled(false);
                  }}
                />
                <small>Isi 0 untuk kelas gratis.</small>
              </label>
              <div className="discount-settings">
                <label className="checkbox-field" style={{ marginBlock: 0 }}>
                  <input
                    type="checkbox"
                    checked={discountEnabled && price > 0}
                    disabled={price <= 0}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDiscountEnabled(next);
                      if (next && !discountValue) {
                        setDiscountValue(
                          discountType === 'percent'
                            ? '20'
                            : String(Math.max(0, Math.floor(price * 0.8))),
                        );
                      }
                    }}
                  />
                  Aktifkan diskon
                </label>
                {price <= 0 && (
                  <small className="discount-hint">
                    Isi harga di atas Rp 0 untuk mengaktifkan diskon.
                  </small>
                )}
                {discountEnabled && price > 0 && (
                  <div className="discount-fields">
                    <fieldset className="discount-choice">
                      <legend>Jenis diskon</legend>
                      <div className="choice-row">
                        <label className="choice-pill">
                          <input
                            type="radio"
                            name="discountType"
                            value="percent"
                            checked={discountType === 'percent'}
                            onChange={() => {
                              setDiscountType('percent');
                              setDiscountValue('20');
                            }}
                          />
                          <span>Persentase (%)</span>
                        </label>
                        <label className="choice-pill">
                          <input
                            type="radio"
                            name="discountType"
                            value="fixed_price"
                            checked={discountType === 'fixed_price'}
                            onChange={() => {
                              setDiscountType('fixed_price');
                              setDiscountValue(String(Math.max(0, Math.floor(price * 0.8))));
                            }}
                          />
                          <span>Harga diskon (Rp)</span>
                        </label>
                      </div>
                    </fieldset>
                    {discountType === 'percent' ? (
                      <label className="field">
                        Persentase diskon (%)
                        <input
                          required
                          type="number"
                          min={1}
                          max={100}
                          value={discountValue}
                          onChange={(e) => setDiscountValue(e.target.value)}
                          placeholder="Contoh: 25"
                        />
                        <small>Isi 1–100 (isi 100 untuk gratis selama promo).</small>
                      </label>
                    ) : (
                      <label className="field">
                        Harga setelah diskon (Rp)
                        <input
                          required
                          type="number"
                          min={0}
                          max={Math.max(0, price - 1)}
                          value={discountValue}
                          onChange={(e) => setDiscountValue(e.target.value)}
                          placeholder={`Di bawah ${rupiah(price)}`}
                        />
                        <small>Harga jual selama promo (harus di bawah harga normal).</small>
                      </label>
                    )}
                    <fieldset className="discount-choice">
                      <legend>Periode diskon</legend>
                      <div className="choice-row">
                        <label className="choice-pill">
                          <input
                            type="radio"
                            name="discountPeriodMode"
                            value="duration"
                            checked={discountPeriodMode === 'duration'}
                            onChange={() => setDiscountPeriodMode('duration')}
                          />
                          <span>Durasi (hari)</span>
                        </label>
                        <label className="choice-pill">
                          <input
                            type="radio"
                            name="discountPeriodMode"
                            value="date_range"
                            checked={discountPeriodMode === 'date_range'}
                            onChange={() => setDiscountPeriodMode('date_range')}
                          />
                          <span>Tanggal mulai &amp; berakhir</span>
                        </label>
                      </div>
                    </fieldset>
                    {discountPeriodMode === 'duration' ? (
                      <>
                        <label className="field">
                          Durasi diskon (hari)
                          <input
                            required
                            type="number"
                            min={1}
                            max={3650}
                            value={discountDurationDays}
                            onChange={(e) => setDiscountDurationDays(e.target.value)}
                            placeholder="Contoh: 7"
                          />
                          <small>
                            {hasSavedDuration &&
                            !resetDuration &&
                            String(initial.course.discount_duration_days) === discountDurationDays
                              ? `Periode tersimpan: ${dateLabel(initial.course.discount_starts_at ?? null)} s.d. ${dateLabel(initial.course.discount_ends_at ?? null)}.`
                              : 'Dihitung mulai saat pengaturan disimpan.'}
                          </small>
                        </label>
                        {hasSavedDuration &&
                          String(initial.course.discount_duration_days) ===
                            discountDurationDays && (
                            <label className="checkbox-field" style={{ marginTop: -8 }}>
                              <input
                                type="checkbox"
                                checked={resetDuration}
                                onChange={(e) => setResetDuration(e.target.checked)}
                              />
                              Mulai hitung ulang durasi dari sekarang
                            </label>
                          )}
                      </>
                    ) : (
                      <div className="discount-date-grid">
                        <label className="field">
                          Tanggal mulai
                          <input
                            required
                            type="date"
                            value={discountStartDate}
                            onChange={(e) => setDiscountStartDate(e.target.value)}
                          />
                        </label>
                        <label className="field">
                          Tanggal berakhir
                          <input
                            required
                            type="date"
                            min={discountStartDate || undefined}
                            value={discountEndDate}
                            onChange={(e) => setDiscountEndDate(e.target.value)}
                          />
                        </label>
                      </div>
                    )}
                    {discountValidationError ? (
                      <p className="form-error" style={{ marginTop: 0 }}>
                        {discountValidationError}
                      </p>
                    ) : (
                      discountPreviewPrice !== null && (
                        <div className="discount-preview">
                          <strong>
                            Harga tayang:{' '}
                            {discountPreviewPrice === 0 ? 'Gratis' : rupiah(discountPreviewPrice)}
                          </strong>
                          <small>
                            Hemat {rupiah(price - discountPreviewPrice)} ({discountPreviewPercent}%)
                            dari {rupiah(price)}.
                          </small>
                          {initial.course.discount_type &&
                            (() => {
                              const savedPricing = coursePricing(initial.course);
                              if (savedPricing.discountState === 'active')
                                return (
                                  <small>
                                    Status tersimpan: Aktif s.d. {dateLabel(savedPricing.endsAt)}.
                                  </small>
                                );
                              if (savedPricing.discountState === 'scheduled')
                                return (
                                  <small>
                                    Status tersimpan: Terjadwal mulai{' '}
                                    {dateLabel(savedPricing.startsAt)}.
                                  </small>
                                );
                              if (savedPricing.discountState === 'expired')
                                return (
                                  <small>
                                    Status tersimpan: Berakhir pada {dateLabel(savedPricing.endsAt)}
                                    .
                                  </small>
                                );
                              return null;
                            })()}
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
              <label className="field">
                Masa akses (hari)
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
                <small>Kosongkan untuk tanpa batas waktu.</small>
              </label>
              <p style={{ fontSize: 12, marginBottom: 4 }}>Pengajar yang ditugaskan *</p>
              <p style={{ fontSize: 11, marginBottom: 8 }}>
                Wajib pilih minimal 1 pengajar, lalu klik Simpan pengaturan.
              </p>
              {instructors.map((p) => (
                <label className="checkbox-field" key={p.id}>
                  <input
                    type="checkbox"
                    checked={assigned.includes(p.id)}
                    onChange={(e) =>
                      setAssigned(
                        e.target.checked
                          ? [...assigned, p.id]
                          : assigned.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {p.full_name}
                </label>
              ))}
              {!instructors.length && (
                <p style={{ fontSize: 12 }}>Tambahkan pengajar melalui dashboard admin.</p>
              )}
              <label className="checkbox-field" style={{ marginBlock: 20 }}>
                <input
                  type="checkbox"
                  checked={archived}
                  onChange={(e) => setArchived(e.target.checked)}
                />
                Arsipkan kelas
              </label>
              <Button
                variant="outline"
                type="submit"
                disabled={busy}
                loading={busyAction === 'settings'}
              >
                {busyAction === 'settings' ? 'Menyimpan…' : 'Simpan pengaturan'}
              </Button>
            </form>
          )}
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
        </aside>
      </div>
    </>
  );
}
