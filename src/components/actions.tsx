'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/utils';
import { Button } from './ui/button';
export function ActionButton({
  path,
  data,
  children,
  variant = 'default',
  success = 'Perubahan tersimpan.',
  refresh = true,
}: {
  path: string;
  data: unknown;
  children: React.ReactNode;
  variant?: 'default' | 'outline' | 'danger' | 'ghost';
  success?: string;
  refresh?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(false);
  const router = useRouter();
  return (
    <div className="action-control">
      <Button
        variant={variant}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMessage('');
          try {
            await api(path, data);
            setError(false);
            setMessage(success);
            if (refresh) router.refresh();
          } catch (e) {
            setError(true);
            setMessage(e instanceof Error ? e.message : 'Tindakan gagal.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy && <Loader2 size={16} className="spin" />}
        {children}
      </Button>
      {message && (
        <p className={error ? 'form-error' : 'form-success'} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
export function EnrollButton({
  courseId,
  price,
  disabled = false,
}: {
  courseId: string;
  price: number;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <div>
      <Button
        className="full-width"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const r = await api<{ free?: boolean; orderId?: string }>('/api/orders', { courseId });
            router.push(r.free ? `/belajar/${courseId}` : `/checkout/${r.orderId}`);
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Pendaftaran gagal.');
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 size={18} className="spin" /> : null}
        {price ? 'Beli kelas ini' : 'Ikuti kelas gratis'}
      </Button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
