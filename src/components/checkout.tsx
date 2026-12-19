'use client';
import Image from 'next/image';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { api } from '@/lib/utils';
import type { Order } from '@/lib/types';
import { Button } from './ui/button';
export function CheckoutStatus({ initial, qrImage }: { initial: Order; qrImage: string | null }) {
  const [order, setOrder] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [now, setNow] = useState<number | null>(null);
  const sync = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setOrder(await api<Order>(`/api/orders/${initial.id}/sync`, {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Status belum dapat diperiksa.');
    } finally {
      setBusy(false);
    }
  }, [initial.id]);
  useEffect(() => {
    if (order.status !== 'pending') return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    const polling = setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, 15000);
    return () => {
      clearInterval(timer);
      clearInterval(polling);
    };
  }, [order.status, sync]);
  const remaining =
    now === null ? null : Math.max(0, Math.floor((Date.parse(order.expires_at) - now) / 1000));
  return (
    <div className="qr-panel">
      <span className={`badge ${order.status}`}>
        {order.status === 'paid'
          ? 'Pembayaran berhasil'
          : order.status === 'pending'
            ? 'Menunggu pembayaran'
            : order.status === 'expired'
              ? 'Pembayaran kedaluwarsa'
              : order.status}
      </span>
      {order.status === 'paid' ? (
        <>
          <h2 style={{ marginTop: 25 }}>Kelasmu sudah terbuka.</h2>
          <p style={{ fontSize: 13, marginBlock: 20 }}>
            Terima kasih. Seluruh materi kelas kini sudah dapat diakses.
          </p>
          <Link className="button button-primary" href={`/belajar/${order.course_id}`}>
            Mulai belajar
          </Link>
        </>
      ) : (
        <>
          {qrImage && order.status === 'pending' && remaining !== null && remaining > 0 ? (
            <>
              <Image
                src={qrImage}
                alt="QRIS pembayaran kelas"
                width={260}
                height={260}
                unoptimized
              />
              <p style={{ fontSize: 13 }}>Pindai dengan aplikasi pembayaranmu.</p>
              <p style={{ fontSize: 12, marginBlock: 12 }}>
                Berlaku {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} lagi
              </p>
              <a href={qrImage} download={`qris-${order.id}.png`} className="text-button">
                Simpan QRIS untuk dibuka di aplikasi pembayaran
              </a>
            </>
          ) : (
            <div className="notice">
              {remaining === null
                ? 'Memeriksa masa berlaku QRIS…'
                : remaining === 0
                  ? 'Masa berlaku QRIS sudah habis. Periksa status jika kamu sudah membayar.'
                  : 'QRIS belum tersedia untuk pesanan ini.'}
            </div>
          )}
          <div style={{ marginTop: 20 }}>
            <Button onClick={sync} loading={busy} variant="outline">
              {busy ? 'Memeriksa…' : 'Periksa status pembayaran'}
            </Button>
          </div>
          {order.status !== 'pending' || remaining === 0 ? (
            <Link className="underlined-link" href="/dashboard">
              Kembali ke dashboard
            </Link>
          ) : null}
        </>
      )}
      {error && (
        <p className="form-error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
