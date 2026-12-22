import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { requirePageActor } from '@/lib/server/auth';
import { manualTransferConfig } from '@/lib/server/config';
import { db, maybe } from '@/lib/server/supabase';
import { CheckoutStatus } from '@/components/checkout';
import { ManualTransferCheckout } from '@/components/manual-transfer-checkout';
import { ScrollToTop } from '@/components/scroll-to-top';
import { accessLabel, rupiah, dateLabel } from '@/lib/domain/rules';
import type { Order } from '@/lib/types';
export const metadata = { title: 'Pembayaran kelas', robots: { index: false, follow: false } };
export default async function Checkout({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const actor = await requirePageActor(`/checkout/${orderId}`);
  const order: Order | null = maybe(
    await db().from('orders').select('*').eq('id', orderId).eq('user_id', actor.id).maybeSingle(),
  );
  if (!order) notFound();
  const isManual = order.payment_method === 'manual_transfer';
  const qr =
    !isManual && order.qr_content
      ? await QRCode.toDataURL(order.qr_content, { width: 340, margin: 2 })
      : null;
  const bankCfg = manualTransferConfig();
  return (
    <div className="container workspace">
      <ScrollToTop />
      <div className="workspace-top">
        <div>
          <h1>{isManual ? 'Pembayaran transfer bank manual.' : 'Selesaikan pembayaran.'}</h1>
        </div>
      </div>
      <div className="checkout-grid">
        <div>
          <h2>{order.course_title}</h2>
          <dl className="order-details">
            <div>
              <dt>Harga kelas</dt>
              <dd>{rupiah(order.amount)}</dd>
            </div>
            <div>
              <dt>Masa akses</dt>
              <dd>{accessLabel(order.access_days)}</dd>
            </div>
            <div>
              <dt>Metode</dt>
              <dd>{isManual ? 'Transfer Bank Manual' : 'QRIS · DOKU'}</dd>
            </div>
            {isManual && order.transfer_reference_code && (
              <div>
                <dt>Kode referensi</dt>
                <dd>
                  <strong>{order.transfer_reference_code}</strong>
                </dd>
              </div>
            )}
            <div>
              <dt>Tanggal pesanan</dt>
              <dd>{dateLabel(order.created_at)}</dd>
            </div>
            <div>
              <dt>Nomor pesanan</dt>
              <dd style={{ maxWidth: '65%', fontSize: 11 }}>{order.id}</dd>
            </div>
          </dl>
          <div className="notice">
            {isManual
              ? 'Akses kelas dibuka setelah admin memverifikasi bukti transfer Anda dan konfirmasi dikirim melalui email.'
              : 'Akses kelas diberikan setelah pembayaran terkonfirmasi. Halaman ini akan memeriksa status secara berkala.'}
          </div>
        </div>
        {isManual ? (
          <ManualTransferCheckout
            initial={order}
            bank={{
              bankName: bankCfg.bankName,
              accountNumber: bankCfg.accountNumber,
              accountHolder: bankCfg.accountHolder,
              maxProofMb: bankCfg.maxProofMb,
              maxAttempts: bankCfg.maxAttempts,
            }}
          />
        ) : (
          <CheckoutStatus initial={order} qrImage={qr} />
        )}
      </div>
    </div>
  );
}
