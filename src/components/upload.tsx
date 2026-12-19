'use client';
import { useId, useRef, useState } from 'react';
import { Upload as UploadIcon } from 'lucide-react';
import { api } from '@/lib/utils';
import { Button } from './ui/button';
import { CoverCropper, DEFAULT_COVER_CROP, cropCoverToFile, type CoverCrop } from './cover-cropper';
import type { Asset } from '@/lib/types';
export type UploadedAsset = Asset & { url: string | null };
function videoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('video'),
      url = URL.createObjectURL(file);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (Number.isFinite(el.duration) && el.duration > 0) resolve(el.duration);
      else reject(new Error('Durasi video tidak dapat dibaca.'));
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Video tidak dapat dibaca browser. Gunakan MP4 H.264/AAC.'));
    };
    el.src = url;
  });
}
export function Upload({
  courseId,
  onComplete,
}: {
  courseId: string;
  onComplete: (asset: UploadedAsset) => void;
}) {
  const [kind, setKind] = useState<'video' | 'attachment' | 'cover'>('video'),
    [file, setFile] = useState<File | null>(null),
    [displayName, setDisplayName] = useState(''),
    [crop, setCrop] = useState<CoverCrop>(DEFAULT_COVER_CROP),
    [busy, setBusy] = useState(false),
    [percent, setPercent] = useState(0),
    [error, setError] = useState('');
  const inputId = useId(),
    cancelled = useRef(false),
    xhr = useRef<XMLHttpRequest | null>(null),
    fileInput = useRef<HTMLInputElement | null>(null);
  function put(url: string, blob: Blob, type: string, base: number, total: number) {
    return new Promise<string>((resolve, reject) => {
      const req = new XMLHttpRequest();
      xhr.current = req;
      req.open('PUT', url);
      req.setRequestHeader('Content-Type', type);
      req.upload.onprogress = (e) => {
        if (e.lengthComputable)
          setPercent(Math.min(99, Math.round(((base + e.loaded) / total) * 100)));
      };
      req.onload = () =>
        req.status >= 200 && req.status < 300
          ? resolve(req.getResponseHeader('ETag') || '')
          : reject(new Error('Unggahan belum berhasil. Periksa koneksi dan pengaturan CORS R2.'));
      req.onerror = () => reject(new Error('Koneksi unggahan terputus.'));
      req.onabort = () => reject(new Error('Unggahan dibatalkan.'));
      req.send(blob);
    });
  }
  async function start() {
    if (!file) return;
    setBusy(true);
    setError('');
    setPercent(0);
    cancelled.current = false;
    let id: string | null = null;
    try {
      const uploadFile = kind === 'cover' ? await cropCoverToFile(file, crop) : file;
      const ext =
        kind === 'video'
          ? 'mp4'
          : kind === 'attachment'
            ? 'pdf'
            : uploadFile.type.split('/')[1] === 'jpeg'
              ? 'jpg'
              : uploadFile.type.split('/')[1];
      const rawName = displayName.trim().replace(/[\\/]+/g, '-') || uploadFile.name;
      const finalName = rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`;
      const duration = kind === 'video' ? await videoDuration(uploadFile) : undefined;
      const created = await api<{
        id: string;
        multipart: boolean;
        url: string | null;
        partSize: number;
      }>('/api/uploads/start', {
        courseId,
        kind,
        filename: finalName,
        contentType: uploadFile.type,
        size: uploadFile.size,
      });
      id = created.id;
      const parts: { PartNumber: number; ETag: string }[] = [];
      if (created.multipart) {
        const count = Math.ceil(uploadFile.size / created.partSize);
        for (let part = 1; part <= count; part++) {
          if (cancelled.current) throw new Error('Unggahan dibatalkan.');
          let tag = '';
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const signed = await api<{ url: string }>('/api/uploads/part', { id, part });
              tag = await put(
                signed.url,
                uploadFile.slice((part - 1) * created.partSize, part * created.partSize),
                uploadFile.type,
                (part - 1) * created.partSize,
                uploadFile.size,
              );
              if (!tag)
                throw new Error('ETag tidak terbaca. Tambahkan ETag pada ExposeHeaders CORS R2.');
              break;
            } catch (e) {
              if (cancelled.current || attempt === 2) throw e;
            }
          }
          parts.push({ PartNumber: part, ETag: tag });
        }
      } else {
        if (cancelled.current) throw new Error('Unggahan dibatalkan.');
        await put(created.url!, uploadFile, uploadFile.type, 0, uploadFile.size);
      }
      if (cancelled.current) throw new Error('Unggahan dibatalkan.');
      const result = await api<{ id: string; url: string | null; filename: string }>(
        '/api/uploads/complete',
        { id, parts, duration },
      );
      setPercent(100);
      onComplete({
        id: result.id,
        course_id: courseId,
        owner_id: '',
        object_key: '',
        bucket_kind: kind === 'cover' ? 'public' : 'private',
        kind,
        filename: result.filename,
        content_type: uploadFile.type,
        size_bytes: uploadFile.size,
        duration_seconds: duration || null,
        status: 'ready',
        upload_id: null,
        url: result.url,
      });
      setFile(null);
      setDisplayName('');
      setCrop(DEFAULT_COVER_CROP);
      if (fileInput.current) fileInput.current.value = '';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unggahan gagal.');
      if (id) await api('/api/uploads/abort', { id }).catch(() => {});
    } finally {
      setBusy(false);
      xhr.current = null;
    }
  }
  return (
    <div className="upload-zone">
      <label className="field" style={{ marginBottom: 0 }}>
        Jenis berkas
        <select
          value={kind}
          disabled={busy}
          onChange={(e) => {
            setKind(e.target.value as typeof kind);
            setFile(null);
            setDisplayName('');
            setCrop(DEFAULT_COVER_CROP);
            if (fileInput.current) fileInput.current.value = '';
          }}
        >
          <option value="video">Video MP4 · maks. 2 GB</option>
          <option value="attachment">Lampiran PDF · maks. 20 MB</option>
          <option value="cover">Sampul · maks. 10 MB</option>
        </select>
      </label>
      <input
        id={inputId}
        ref={fileInput}
        className="sr-only"
        aria-label="Pilih berkas untuk diunggah"
        type="file"
        disabled={busy}
        accept={
          kind === 'video'
            ? 'video/mp4'
            : kind === 'attachment'
              ? 'application/pdf'
              : 'image/jpeg,image/png,image/webp'
        }
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          setFile(picked);
          setDisplayName(
            picked
              ? kind === 'cover'
                ? `${picked.name.replace(/\.[^.]+$/, '') || 'sampul'}.jpg`
                : picked.name
              : '',
          );
          setCrop(DEFAULT_COVER_CROP);
        }}
      />
      <label htmlFor={inputId} className="upload-picker">
        <span className="button button-outline button-small upload-picker-btn">
          <UploadIcon size={14} aria-hidden="true" />
          {file ? 'Ganti berkas' : 'Pilih berkas'}
        </span>
        <span className="upload-file-name">
          {file
            ? `${file.name} (${(file.size / 1024 ** 2).toFixed(1)} MB)`
            : 'Belum ada berkas dipilih'}
        </span>
      </label>
      {file && (
        <label className="field" style={{ marginBottom: 0 }}>
          Nama berkas
          <input
            type="text"
            maxLength={200}
            disabled={busy}
            value={displayName}
            placeholder="Contoh: Episode 1 - Pengantar"
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <small>Nama tampilan di daftar berkas dan editor kelas.</small>
        </label>
      )}
      {kind === 'cover' && file && (
        <CoverCropper file={file} crop={crop} disabled={busy} onChange={setCrop} />
      )}
      <div className="action-row">
        <Button size="sm" onClick={start} disabled={!file} loading={busy} type="button">
          {busy ? `Mengunggah ${percent}%` : 'Unggah berkas'}
        </Button>
        {busy && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              cancelled.current = true;
              xhr.current?.abort();
            }}
          >
            Batalkan
          </button>
        )}
      </div>
      {busy && (
        <progress
          value={percent}
          max={100}
          aria-label="Progres unggahan"
          style={{ width: '100%' }}
        />
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {percent === 100 && !error && (
        <p className="form-success" role="status">
          Berkas siap digunakan.
        </p>
      )}
    </div>
  );
}
