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
  methods = { manualTransfer: false, dokuQris: true },
}: {
  courseId: string;
  price: number;
  disabled?: boolean;
  methods?: { manualTransfer: boolean; dokuQris: boolean };
}) {
  const defaultMethod: 'manual_transfer' | 'doku_qris' = methods.manualTransfer
    ? 'manual_transfer'
    : 'doku_qris';
  const [method, setMethod] = useState<'manual_transfer' | 'doku_qris'>(defaultMethod),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  const bothMethods = price > 0 && methods.manualTransfer && methods.dokuQris;
  const noPaidMethod = price > 0 && !methods.manualTransfer && !methods.dokuQris;
  return (
    <div>
      {bothMethods && (
        <fieldset className="discount-choice" style={{ marginBottom: 14 }}>
          <legend>Metode pembayaran</legend>
          <div className="choice-row">
            <label className="choice-pill">
              <input
                type="radio"
                name={`paymentMethod-${courseId}`}
                value="manual_transfer"
                checked={method === 'manual_transfer'}
                onChange={() => setMethod('manual_transfer')}
              />
              <span>Transfer Bank Manual (verifikasi admin)</span>
            </label>
            <label className="choice-pill">
              <input
                type="radio"
                name={`paymentMethod-${courseId}`}
                value="doku_qris"
                checked={method === 'doku_qris'}
                onChange={() => setMethod('doku_qris')}
              />
              <span>QRIS (DOKU)</span>
            </label>
          </div>
        </fieldset>
      )}
      {noPaidMethod ? (
        <div className="notice" style={{ marginBottom: 0 }}>
          Pembayaran kelas berbayar belum diaktifkan oleh pengelola.
        </div>
      ) : (
        <Button
          className="full-width"
          disabled={busy || disabled}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const r = await api<{ free?: boolean; orderId?: string }>('/api/orders', {
                courseId,
                ...(price > 0 ? { paymentMethod: method } : {}),
              });
              router.push(r.free ? `/belajar/${courseId}` : `/checkout/${r.orderId}`);
              router.refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Pendaftaran gagal.');
              setBusy(false);
            }
          }}
        >
          {price
            ? method === 'manual_transfer' && !bothMethods
              ? 'Beli kelas via Transfer Bank'
              : 'Lanjutkan pembayaran'
            : 'Ikuti kelas gratis'}
        </Button>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
