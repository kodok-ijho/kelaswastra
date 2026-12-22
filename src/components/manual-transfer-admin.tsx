'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Eye, FileText, Mail, MessageCircle, Search, X } from 'lucide-react';
import { api } from '@/lib/utils';
import {
  buildManualTransferWhatsAppUrl,
  dateTimeLabel,
  emailStatusLabel,
  rupiah,
  statusLabel,
} from '@/lib/domain/rules';
import type { AdminManualTransferRow } from '@/lib/server/manual-transfers';
import { Button } from './ui/button';

type ProofData = {
  url: string;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
  attempts: {
    id: string;
    attempt_number: number;
    mime_type: string;
    size_bytes: number;
    sender_name: string;
    sender_bank: string;
    transfer_amount_claimed: number;
    transfer_date: string;
    uploaded_at: string;
  }[];
};

const STATUS_OPTIONS = [
  { value: 'pending_verification', label: 'Menunggu verifikasi' },
  { value: '', label: 'Semua status' },
  { value: 'awaiting_transfer', label: 'Menunggu upload bukti' },
  { value: 'verified', label: 'Terverifikasi' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'expired', label: 'Kedaluwarsa' },
];

export function ManualTransferAdmin({
  initialItems,
  appBaseUrl,
}: {
  initialItems: AdminManualTransferRow[];
  appBaseUrl: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<AdminManualTransferRow[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState('pending_verification');
  const [query, setQuery] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastActionWa, setLastActionWa] = useState<{ label: string; url: string } | null>(null);

  const [previewOrder, setPreviewOrder] = useState<AdminManualTransferRow | null>(null);
  const [previewData, setPreviewData] = useState<ProofData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [approveOrderId, setApproveOrderId] = useState<string | null>(null);
  const [approveNote, setApproveNote] = useState('');
  const [rejectOrder, setRejectOrder] = useState<AdminManualTransferRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectNote, setRejectNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchList = useCallback(async (nextStatus: string, nextQuery: string) => {
    setLoadingList(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (nextStatus) qs.set('status', nextStatus);
      if (nextQuery.trim()) qs.set('q', nextQuery.trim());
      const res = await api<{ items: AdminManualTransferRow[] }>(
        `/api/admin/manual-transfers${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean transfer manual.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!previewOrder && !rejectOrder) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewOrder(null);
        setPreviewData(null);
        setRejectOrder(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [previewOrder, rejectOrder]);

  async function openProof(order: AdminManualTransferRow, attemptId?: string) {
    setPreviewOrder(order);
    setPreviewLoading(true);
    setError('');
    try {
      const url = attemptId
        ? `/api/orders/${order.id}/proof?attemptId=${encodeURIComponent(attemptId)}`
        : `/api/orders/${order.id}/proof`;
      const data = await api<ProofData>(url);
      setPreviewData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bukti transfer gagal dibuka.');
      setPreviewOrder(null);
    } finally {
      setPreviewLoading(false);
    }
  }

  function makeWhatsAppUrl(item: AdminManualTransferRow) {
    const base = appBaseUrl.replace(/\/$/, '');
    return buildManualTransferWhatsAppUrl({
      phone: item.sender_phone,
      status: item.status,
      learnerName: item.learner_name || item.sender_name || 'Peserta',
      learnerEmail: item.learner_email || item.buyer_email || null,
      courseTitle: item.course_title,
      referenceCode: item.transfer_reference_code || item.id,
      courseUrl: `${base}/belajar/${item.course_id}`,
      checkoutUrl: `${base}/checkout/${item.id}`,
      rejectionReason: item.rejection_reason,
    });
  }

  async function handleVerify(orderId: string) {
    const targetItem = items.find((item) => item.id === orderId) || null;
    setBusyId(orderId);
    setError('');
    setNotice('');
    setLastActionWa(null);
    try {
      const res = await api<{
        order: AdminManualTransferRow;
        email: { status: string; error?: string; reason?: string } | null;
      }>(`/api/admin/manual-transfers/${orderId}/verify`, { note: approveNote });
      setApproveOrderId(null);
      setApproveNote('');
      const emailSummary =
        res.email?.status === 'sent'
          ? 'Email konfirmasi terkirim ke peserta.'
          : res.email?.status === 'failed'
            ? `Akses aktif, tetapi email gagal terkirim (${res.email.error || 'cek log'}). Gunakan tombol kirim ulang.`
            : 'Akses kelas aktif (pengiriman email dilewati karena konfigurasi email belum diisi).';
      setNotice(`Pesanan disetujui. ${emailSummary}`);
      const merged: AdminManualTransferRow = {
        ...res.order,
        learner_name: targetItem?.learner_name || res.order.sender_name || 'Peserta',
        learner_email: targetItem?.learner_email || res.order.buyer_email || null,
      };
      const waUrl = makeWhatsAppUrl(merged);
      if (waUrl) {
        setLastActionWa({
          label: `Kirim WA konfirmasi ke ${merged.learner_name}`,
          url: waUrl,
        });
      }
      await fetchList(statusFilter, query);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verifikasi pesanan gagal.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(event: React.FormEvent) {
    event.preventDefault();
    if (!rejectOrder) return;
    const targetItem = rejectOrder;
    setBusyId(rejectOrder.id);
    setError('');
    setNotice('');
    setLastActionWa(null);
    try {
      const res = await api<{
        order: AdminManualTransferRow;
        email: { status: string; error?: string } | null;
      }>(`/api/admin/manual-transfers/${rejectOrder.id}/reject`, {
        reason: rejectReason,
        note: rejectNote,
      });
      setRejectOrder(null);
      setRejectReason('');
      setRejectNote('');
      const emailSummary =
        res.email?.status === 'sent'
          ? 'Email pemberitahuan penolakan terkirim.'
          : res.email?.status === 'failed'
            ? `Status ditolak tersimpan, tetapi email gagal (${res.email.error || 'cek log'}).`
            : 'Status ditolak tersimpan.';
      setNotice(`Pesanan ditolak. ${emailSummary}`);
      const merged: AdminManualTransferRow = {
        ...res.order,
        learner_name: targetItem.learner_name || res.order.sender_name || 'Peserta',
        learner_email: targetItem.learner_email || res.order.buyer_email || null,
      };
      const waUrl = makeWhatsAppUrl(merged);
      if (waUrl) {
        setLastActionWa({
          label: `Kirim WA info penolakan ke ${merged.learner_name}`,
          url: waUrl,
        });
      }
      await fetchList(statusFilter, query);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Penolakan pesanan gagal.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleResendEmail(orderId: string) {
    setBusyId(orderId);
    setError('');
    setNotice('');
    try {
      const res = await api<{ email: { status: string; error?: string; reason?: string } }>(
        `/api/admin/manual-transfers/${orderId}/resend-email`,
        {},
      );
      if (res.email.status === 'sent') {
        setNotice('Email notifikasi berhasil dikirim ulang.');
      } else {
        setError(
          `Pengiriman ulang belum berhasil (${res.email.error || res.email.reason || res.email.status}).`,
        );
      }
      await fetchList(statusFilter, query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim ulang email.');
    } finally {
      setBusyId(null);
    }
  }

  const visibleItems =
    statusFilter === 'pending_verification' && !query && items === initialItems
      ? initialItems.filter((item) => item.status === 'pending_verification')
      : items;

  return (
    <div className="manual-admin-wrap">
      <form
        className="manual-admin-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          void fetchList(statusFilter, query);
        }}
      >
        <div className="search-box" style={{ flex: 1, width: 'auto' }}>
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="manual-transfer-search">
            Cari transfer manual
          </label>
          <input
            id="manual-transfer-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kode KW-, email, nama peserta, atau kelas"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => {
                setQuery('');
                void fetchList(statusFilter, '');
              }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <label>
          <span className="sr-only">Filter status transfer manual</span>
          <select
            value={statusFilter}
            onChange={(e) => {
              const next = e.target.value;
              setStatusFilter(next);
              void fetchList(next, query);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline" size="sm" loading={loadingList}>
          {loadingList ? 'Memuat…' : 'Terapkan'}
        </Button>
      </form>

      {notice && (
        <div className="notice" role="status" style={{ marginBottom: 14 }}>
          <p className="form-success" style={{ margin: 0 }}>
            {notice}
          </p>
          {lastActionWa && (
            <div style={{ marginTop: 10 }}>
              <a
                href={lastActionWa.url}
                target="_blank"
                rel="noopener noreferrer"
                className="button button-primary button-small"
              >
                <MessageCircle size={15} aria-hidden="true" />
                {lastActionWa.label}
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </p>
      )}

      {visibleItems.length === 0 ? (
        <p style={{ marginTop: 14 }}>Tidak ada pesanan transfer manual pada filter status ini.</p>
      ) : (
        <div className="manual-admin-list">
          {visibleItems.map((item) => {
            const amountMismatch =
              item.transfer_amount_claimed != null && item.transfer_amount_claimed !== item.amount;
            const emailStatus =
              item.status === 'verified'
                ? item.approval_email_status
                : item.status === 'rejected'
                  ? item.rejection_email_status
                  : null;
            const emailError =
              item.status === 'verified'
                ? item.approval_email_error
                : item.status === 'rejected'
                  ? item.rejection_email_error
                  : null;
            const canResend =
              (item.status === 'verified' || item.status === 'rejected') && emailStatus !== 'sent';
            const waUrl = makeWhatsAppUrl(item);
            const waLabel =
              item.status === 'verified'
                ? 'Kirim WA konfirmasi'
                : item.status === 'rejected'
                  ? 'Kirim WA penolakan'
                  : 'Hubungi via WA';

            return (
              <article key={item.id} className="manual-admin-card">
                <div className="manual-admin-card-head">
                  <div>
                    <div className="manual-admin-badges">
                      <span className={`badge ${item.status}`}>{statusLabel(item.status)}</span>
                      {item.transfer_reference_code && (
                        <strong className="manual-ref-code">{item.transfer_reference_code}</strong>
                      )}
                      {emailStatus && (
                        <span className={`badge email-${emailStatus}`}>
                          {emailStatusLabel(emailStatus)}
                        </span>
                      )}
                    </div>
                    <h3>{item.course_title}</h3>
                    <p>
                      {item.learner_name}
                      {item.learner_email ? ` · ${item.learner_email}` : ''}
                    </p>
                  </div>
                  <div className="manual-admin-amount">
                    <strong>{rupiah(item.amount)}</strong>
                    <small>Dibuat {dateTimeLabel(item.created_at)}</small>
                  </div>
                </div>

                {item.proof_object_key && (
                  <div className="manual-admin-meta">
                    <span>
                      <strong>Pengirim:</strong> {item.sender_name || '-'} (
                      {item.sender_bank || '-'})
                    </span>
                    {item.sender_phone && (
                      <span>
                        <strong>WhatsApp:</strong> {item.sender_phone}
                      </span>
                    )}
                    <span>
                      <strong>Nominal klaim:</strong>{' '}
                      {item.transfer_amount_claimed ? rupiah(item.transfer_amount_claimed) : '-'}
                      {amountMismatch && (
                        <strong className="manual-mismatch-flag"> (Berbeda dari tagihan)</strong>
                      )}
                    </span>
                    <span>
                      <strong>Tgl transfer:</strong> {item.transfer_date || '-'}
                    </span>
                    <span>
                      <strong>Unggahan:</strong> Percobaan ke-{item.proof_attempt_count ?? 1}
                    </span>
                    {item.transfer_note && (
                      <span>
                        <strong>Catatan peserta:</strong> {item.transfer_note}
                      </span>
                    )}
                  </div>
                )}

                {item.rejection_reason && (
                  <p className="form-error" style={{ marginTop: 8 }}>
                    Alasan penolakan: {item.rejection_reason}
                  </p>
                )}
                {emailError && emailStatus !== 'sent' && (
                  <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    Info email: {emailError}
                  </p>
                )}

                <div className="action-row" style={{ marginTop: 14 }}>
                  {item.proof_object_key && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openProof(item)}
                    >
                      <Eye size={15} aria-hidden="true" />
                      Lihat bukti
                    </Button>
                  )}
                  {item.status === 'pending_verification' && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setApproveOrderId(approveOrderId === item.id ? null : item.id);
                          setApproveNote('');
                        }}
                      >
                        Setujui
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setRejectOrder(item);
                          setRejectReason('');
                          setRejectNote('');
                        }}
                      >
                        Tolak
                      </Button>
                    </>
                  )}
                  {canResend && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={busyId === item.id}
                      onClick={() => handleResendEmail(item.id)}
                    >
                      <Mail size={14} aria-hidden="true" />
                      Kirim ulang email
                    </Button>
                  )}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="button button-outline button-small"
                    >
                      <MessageCircle size={14} aria-hidden="true" />
                      {waLabel}
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                </div>

                {approveOrderId === item.id && (
                  <div className="manual-inline-approve">
                    <label className="field" style={{ marginBottom: 10 }}>
                      Catatan admin untuk peserta (opsional)
                      <input
                        maxLength={500}
                        value={approveNote}
                        onChange={(e) => setApproveNote(e.target.value)}
                        placeholder="Contoh: Mutasi BCA sudah cocok"
                      />
                    </label>
                    <div className="action-row">
                      <Button
                        type="button"
                        size="sm"
                        loading={busyId === item.id}
                        onClick={() => handleVerify(item.id)}
                      >
                        {busyId === item.id
                          ? 'Memverifikasi…'
                          : 'Konfirmasi setujui & aktifkan akses'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setApproveOrderId(null)}
                      >
                        Batal
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {previewOrder && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau bukti transfer"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewOrder(null);
              setPreviewData(null);
            }
          }}
        >
          <div className="modal-card">
            <div className="modal-head">
              <div>
                <h3>Bukti transfer · {previewOrder.transfer_reference_code}</h3>
                <p>
                  {previewOrder.learner_name} · {rupiah(previewOrder.amount)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Tutup pratinjau"
                onClick={() => {
                  setPreviewOrder(null);
                  setPreviewData(null);
                }}
              >
                <X size={18} aria-hidden="true" />
              </Button>
            </div>
            {previewLoading || !previewData ? (
              <p>Memuat tautan bukti aman…</p>
            ) : (
              <>
                {previewData.attempts.length > 1 && (
                  <div className="action-row" style={{ marginBottom: 12 }}>
                    {previewData.attempts.map((att) => (
                      <Button
                        key={att.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openProof(previewOrder, att.id)}
                      >
                        Percobaan #{att.attempt_number}
                      </Button>
                    ))}
                  </div>
                )}
                <div style={{ marginBottom: 12 }}>
                  <a
                    href={previewData.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-button"
                  >
                    Buka berkas di tab baru <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
                {previewData.mimeType === 'application/pdf' ? (
                  <div className="proof-pdf-link">
                    <FileText size={20} aria-hidden="true" />
                    <span>Bukti berformat PDF. Klik tautan di atas untuk membuka.</span>
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewData.url}
                    alt={`Bukti transfer ${previewOrder.transfer_reference_code || ''}`}
                    className="proof-preview-img"
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {rejectOrder && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tolak bukti transfer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRejectOrder(null);
          }}
        >
          <form className="modal-card" onSubmit={handleReject}>
            <div className="modal-head">
              <div>
                <h3>Tolak pesanan · {rejectOrder.transfer_reference_code}</h3>
                <p>
                  {rejectOrder.learner_name} · {rejectOrder.course_title}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Tutup modal tolak"
                onClick={() => setRejectOrder(null)}
              >
                <X size={18} aria-hidden="true" />
              </Button>
            </div>
            <label className="field">
              Alasan penolakan (wajib, dikirim ke peserta) *
              <textarea
                required
                minLength={5}
                maxLength={1000}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Nominal transfer tidak sesuai tagihan atau foto bukti transfer buram."
              />
            </label>
            <label className="field">
              Catatan internal admin (opsional)
              <input
                maxLength={500}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
              />
            </label>
            <div className="action-row">
              <Button type="submit" variant="danger" loading={busyId === rejectOrder.id}>
                {busyId === rejectOrder.id ? 'Menolak…' : 'Konfirmasi tolak pesanan'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setRejectOrder(null)}>
                Batal
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
