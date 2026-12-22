import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageActor } from '@/lib/server/auth';
import { categories } from '@/lib/server/data';
import { db, must } from '@/lib/server/supabase';
import { CategoryForm, ReconcilePayments } from '@/components/admin-tools';
import { ManualTransferAdmin } from '@/components/manual-transfer-admin';
import { listManualTransfersForAdmin } from '@/lib/server/manual-transfers';
import { appUrl } from '@/lib/server/config';
import { ActionButton } from '@/components/actions';
import { dateLabel, rupiah, statusLabel } from '@/lib/domain/rules';
import type { Order, Profile } from '@/lib/types';
export const metadata = { title: 'Administrasi', robots: { index: false, follow: false } };
export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requirePageActor('/admin');
  if (!actor.roles.includes('admin')) notFound();
  const page = Math.max(0, Math.min(100000, Math.floor(Number((await searchParams).page)) || 0));
  const [
    cats,
    userResult,
    roleResult,
    orderResult,
    auditResult,
    courseCount,
    userCount,
    orderCount,
    usedCatsResult,
    manualTransfers,
  ] = await Promise.all([
    categories(),
    db()
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .range(page * 30, page * 30 + 29),
    db().from('user_roles').select('*'),
    db().from('orders').select('*').order('created_at', { ascending: false }).limit(50),
    db().from('audit_logs').select('*').order('created_at', { ascending: false }).limit(30),
    db().from('courses').select('id', { count: 'exact', head: true }),
    db().from('profiles').select('id', { count: 'exact', head: true }),
    db().from('orders').select('id', { count: 'exact', head: true }),
    db().from('course_versions').select('category_id').not('category_id', 'is', null),
    listManualTransfersForAdmin(actor),
  ]);
  const pendingManualCount = manualTransfers.filter(
    (item) => item.status === 'pending_verification',
  ).length;
  const users: Profile[] = must(userResult),
    roles = must(roleResult),
    orders: Order[] = must(orderResult),
    audits = must(auditResult),
    usedCategoryIds = new Set(
      must(usedCatsResult)
        .map((row) => row.category_id)
        .filter((id): id is string => Boolean(id)),
    );
  return (
    <div className="container workspace">
      <div className="workspace-top">
        <div>
          <h1>Administrasi KelasWastra.</h1>
          <p>Kelola akun tim, kategori kelas, transaksi, dan jejak pengelolaan.</p>
        </div>
        <Link href="/pengajar" className="button button-primary">
          Kelola kelas & peserta
        </Link>
      </div>
      <nav className="dashboard-nav">
        <a href="#transfer-manual" className="active">
          Transfer manual ({pendingManualCount})
        </a>
        <a href="#akun">Akun</a>
        <a href="#transaksi">Transaksi</a>
        <a href="#kategori">Kategori</a>
        <a href="#audit">Audit</a>
      </nav>
      <div className="metric-grid">
        <div className="metric">
          <span>Kelas</span>
          <strong>{courseCount.count || 0}</strong>
        </div>
        <div className="metric">
          <span>Akun terdaftar</span>
          <strong>{userCount.count || 0}</strong>
        </div>
        <div className="metric">
          <span>Pesanan</span>
          <strong>{orderCount.count || 0}</strong>
        </div>
      </div>
      <section id="transfer-manual" className="panel">
        <h2>Verifikasi transfer bank manual</h2>
        <p>
          Cocokkan bukti transfer dengan mutasi rekening sebelum menyetujui. Persetujuan akan
          mengaktifkan akses kelas secara atomik dan mengirim notifikasi email ke peserta.
        </p>
        <ManualTransferAdmin initialItems={manualTransfers} appBaseUrl={appUrl()} />
      </section>
      <section id="akun" className="panel">
        <h2>Akun dan pengajar</h2>
        <p>
          Anggota tim masuk menggunakan Google terlebih dahulu, kemudian admin dapat memberikan
          peran pengajar.
        </p>
        <div className="table-scroll" style={{ marginTop: 20 }}>
          <table>
            <thead>
              <tr>
                <th>Nama</th>
                <th>ID akun</th>
                <th>Peran</th>
                <th>Akses pengajar</th>
              </tr>
            </thead>
            <tbody>
              {users.map((p) => {
                const assigned = roles.filter((r) => r.user_id === p.id).map((r) => r.role);
                return (
                  <tr key={p.id}>
                    <td>{p.full_name}</td>
                    <td>
                      <small>{p.id}</small>
                    </td>
                    <td>{assigned.length ? assigned.join(', ') : 'peserta'}</td>
                    <td>
                      <ActionButton
                        path="/api/studio/action"
                        data={{
                          action: 'instructor',
                          userId: p.id,
                          enabled: !assigned.includes('instructor'),
                        }}
                        variant="outline"
                      >
                        {assigned.includes('instructor')
                          ? 'Cabut peran pengajar'
                          : 'Jadikan pengajar'}
                      </ActionButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="action-row" style={{ marginTop: 15 }}>
          {page > 0 && (
            <Link href={`/admin?page=${page - 1}#akun`} className="text-button">
              Sebelumnya
            </Link>
          )}
          {(page + 1) * 30 < (userCount.count || 0) && (
            <Link href={`/admin?page=${page + 1}#akun`} className="text-button">
              Berikutnya
            </Link>
          )}
        </div>
      </section>
      <section id="transaksi" className="panel">
        <div className="panel-header">
          <h2>Transaksi terakhir</h2>
          <ReconcilePayments />
        </div>
        <p>
          50 pesanan terbaru. Pemeriksaan memproses hingga 10 pesanan tertunda/kedaluwarsa yang
          memiliki referensi gateway.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Pesanan</th>
                <th>Kelas</th>
                <th>Nominal</th>
                <th>Status</th>
                <th>Tanggal</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <small>{o.id}</small>
                    <small>{o.provider_reference || 'Referensi gateway belum tersedia'}</small>
                  </td>
                  <td>{o.course_title}</td>
                  <td>{rupiah(o.amount)}</td>
                  <td>
                    <span className={`badge ${o.status}`}>{statusLabel(o.status)}</span>
                    {o.provider_reference && (
                      <div style={{ marginTop: 8 }}>
                        <ActionButton path={`/api/orders/${o.id}/sync`} data={{}} variant="ghost">
                          Periksa pesanan
                        </ActionButton>
                      </div>
                    )}
                  </td>
                  <td>{dateLabel(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!orders.length && <p style={{ marginTop: 15 }}>Belum ada transaksi.</p>}
      </section>
      <section id="kategori" className="panel">
        <h2>Kategori pembelajaran</h2>
        {cats.map((c) => (
          <CategoryForm key={c.id} category={c} inUse={usedCategoryIds.has(c.id)} />
        ))}
        <CategoryForm />
      </section>
      <section id="audit" className="panel">
        <h2>Jejak pengelolaan</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Tindakan</th>
                <th>Akun</th>
                <th>Objek</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a.id}>
                  <td>{dateLabel(a.created_at)}</td>
                  <td>{a.action}</td>
                  <td>
                    <small>{a.actor_id}</small>
                  </td>
                  <td>
                    <small>{a.entity_id}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!audits.length && <p>Belum ada tindakan administratif.</p>}
      </section>
    </div>
  );
}
