'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/utils';
import { Button } from './ui/button';
export function CertificateRequest({
  courseId,
  eligible,
}: {
  courseId: string;
  eligible: boolean;
}) {
  const [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await api('/api/certificates/request', { courseId, note });
          router.refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Pengajuan gagal.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field">
        Catatan untuk pengajar (opsional)
        <textarea
          maxLength={3000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Tulis ringkasan hasil belajarmu atau tanggapi catatan pengajar."
        />
      </label>
      <Button disabled={!eligible} loading={busy} type="submit">
        {busy ? 'Mengajukan…' : 'Ajukan sertifikat'}
      </Button>
      {!eligible && (
        <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
          Selesaikan semua materi dan pastikan akses kelas masih aktif.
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
export function CertificateReview({
  requestId,
  allowApprove = true,
}: {
  requestId: string;
  allowApprove?: boolean;
}) {
  const [note, setNote] = useState(''),
    [busyAction, setBusyAction] = useState<'approve' | 'reject' | null>(null),
    [error, setError] = useState('');
  const busy = busyAction !== null;
  const router = useRouter();
  async function review(approve: boolean) {
    setBusyAction(approve ? 'approve' : 'reject');
    setError('');
    try {
      await api('/api/certificates/review', { requestId, approve, note });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Peninjauan gagal.');
    } finally {
      setBusyAction(null);
    }
  }
  return (
    <div>
      <label className="field">
        Catatan peninjauan
        <textarea
          maxLength={3000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Wajib diisi jika pengajuan ditolak."
        />
      </label>
      <div className="action-row">
        <Button
          disabled={busy || !allowApprove}
          loading={busyAction === 'approve'}
          onClick={() => review(true)}
        >
          {busyAction === 'approve' ? 'Menyetujui…' : 'Setujui sertifikat'}
        </Button>
        <Button
          variant="outline"
          disabled={busy || note.trim().length < 3}
          loading={busyAction === 'reject'}
          onClick={() => review(false)}
        >
          {busyAction === 'reject' ? 'Mengembalikan…' : 'Kembalikan dengan catatan'}
        </Button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
