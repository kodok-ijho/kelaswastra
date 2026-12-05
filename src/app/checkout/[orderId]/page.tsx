import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { requirePageActor } from '@/lib/server/auth';
import { db, maybe } from '@/lib/server/supabase';
import { CheckoutStatus } from '@/components/checkout';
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
  const qr = order.qr_content
    ? await QRCode.toDataURL(order.qr_content, { width: 340, margin: 2 })
    : null;
  return (
    <div className="container workspace">
      <div className="workspace-top">
        <div>
          <div className="eyebrow">SATU LANGKAH MENUJU KELASMU</div>
          <h1>Selesaikan pembayaran.</h1>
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
              <dd>QRIS · DOKU</dd>
            </div>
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
            Akses kelas diberikan setelah pembayaran terkonfirmasi. Halaman ini akan memeriksa
            status secara berkala.
          </div>
        </div>
        <CheckoutStatus initial={order} qrImage={qr} />
      </div>
    </div>
  );
}
