'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Copy, ExternalLink, FileText, Upload as UploadIcon } from 'lucide-react';
import { api } from '@/lib/utils';
import {
  dateTimeLabel,
  jakartaDateInput,
  normalizeWhatsAppPhone,
  rupiah,
  statusLabel,
} from '@/lib/domain/rules';
import type { Order } from '@/lib/types';
import { Button } from './ui/button';

type BankDetails = {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  maxProofMb: number;
  maxAttempts: number;
};

type ProofPreview = {
  url: string;
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
};

export function ManualTransferCheckout({ initial, bank }: { initial: Order; bank: BankDetails }) {
  const router = useRouter();
  const [order, setOrder] = useState<Order>(initial);
  const [copied, setCopied] = useState(false);
  const [senderName, setSenderName] = useState(initial.sender_name || '');
  const [senderBank, setSenderBank] = useState(initial.sender_bank || '');
  const [senderPhone, setSenderPhone] = useState(initial.sender_phone || '');
  const [claimedAmount, setClaimedAmount] = useState(
    String(initial.transfer_amount_claimed || initial.amount),
  );
  const [transferDate, setTransferDate] = useState(
    () => initial.transfer_date || jakartaDateInput(new Date().toISOString()),
  );
  const [transferNote, setTransferNote] = useState(initial.transfer_note || '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<ProofPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const [isExpiredNow] = useState(() => Date.parse(initial.expires_at) <= Date.now());
  const expired =
    order.status === 'expired' ||
    ((order.status === 'awaiting_transfer' || order.status === 'rejected') && isExpiredNow);
  const attemptsUsed = order.proof_attempt_count ?? 0;
  const remainingAttempts = Math.max(0, bank.maxAttempts - attemptsUsed);
  const canUpload =
    !expired &&
    (order.status === 'awaiting_transfer' || order.status === 'rejected') &&
    remainingAttempts > 0;

  async function copyAccount() {
    try {
      await navigator.clipboard.writeText(bank.accountNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setStatusText('');
    if (!file) {
      setError('Pilih berkas bukti transfer terlebih dahulu (JPG, PNG, WebP, atau PDF).');
      return;
    }
    const maxBytes = bank.maxProofMb * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(`Ukuran berkas terlalu besar. Maksimal ${bank.maxProofMb} MB.`);
      return;
    }
    const parsedAmount = Number(claimedAmount);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setError('Nominal transfer harus berupa angka bulat positif.');
      return;
    }
    if (!normalizeWhatsAppPhone(senderPhone)) {
      setError('Masukkan nomor WhatsApp yang valid (contoh: 081234567890).');
      return;
    }

    setBusy(true);
    try {
      setStatusText('Menyiapkan unggahan aman…');
      const started = await api<{
        objectKey: string;
        url: string;
        contentType: string;
      }>(`/api/orders/${order.id}/proof/start`, {
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
      });

      setStatusText('Mengunggah bukti transfer…');
      const put = await fetch(started.url, {
        method: 'PUT',
        headers: { 'Content-Type': started.contentType },
        body: file,
      });
      if (!put.ok) {
        throw new Error('Gagal mengunggah berkas ke penyimpanan. Silakan coba lagi.');
      }

      setStatusText('Memverifikasi berkas & menyimpan konfirmasi…');
      const submitted = await api<{ order: Order }>(`/api/orders/${order.id}/proof`, {
        objectKey: started.objectKey,
        senderName,
        senderBank,
        senderPhone,
        transferAmountClaimed: parsedAmount,
        transferDate,
        transferNote,
      });
      setOrder(submitted.order);
      setFile(null);
      setPreview(null);
      setStatusText('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unggahan bukti transfer gagal.');
      setStatusText('');
    } finally {
      setBusy(false);
    }
  }

  async function loadProofPreview() {
    setPreviewBusy(true);
    setError('');
    try {
      const data = await api<ProofPreview>(`/api/orders/${order.id}/proof`);
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bukti transfer belum dapat dibuka.');
    } finally {
      setPreviewBusy(false);
    }
  }

  return (
    <div className="manual-checkout-panel">
      <div className="manual-status-row">
        <span className={`badge ${expired ? 'expired' : order.status}`}>
          {expired ? 'Kedaluwarsa' : statusLabel(order.status)}
        </span>
        {order.transfer_reference_code && (
          <span className="manual-ref-code">Kode: {order.transfer_reference_code}</span>
        )}
      </div>

      {order.status === 'verified' ? (
        <div className="manual-result-box">
          <h2>Pembayaran terverifikasi. Kelasmu sudah aktif.</h2>
          <p>
            Admin telah menyetujui transfer Anda. Seluruh materi kelas kini sudah dapat diakses.
          </p>
          {order.review_note && (
            <div className="notice">
              <strong>Catatan admin:</strong> {order.review_note}
            </div>
          )}
          <div style={{ marginTop: 20 }}>
            <Link className="button button-primary" href={`/belajar/${order.course_id}`}>
              Mulai belajar
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="bank-card">
            <h3>Rekening tujuan transfer</h3>
            <dl className="bank-details">
              <div>
                <dt>Bank</dt>
                <dd>{bank.bankName || 'Belum diatur'}</dd>
              </div>
              <div>
                <dt>Nomor rekening</dt>
                <dd className="bank-account-row">
                  <strong>{bank.accountNumber || '-'}</strong>
                  {bank.accountNumber && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={copyAccount}
                      aria-label="Salin nomor rekening"
                    >
                      {copied ? (
                        <>
                          <Check size={14} aria-hidden="true" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy size={14} aria-hidden="true" />
                          Salin
                        </>
                      )}
                    </Button>
                  )}
                </dd>
              </div>
              <div>
                <dt>Atas nama</dt>
                <dd>{bank.accountHolder || '-'}</dd>
              </div>
              <div>
                <dt>Nominal transfer</dt>
                <dd>
                  <strong>{rupiah(order.amount)}</strong>
                </dd>
              </div>
              <div>
                <dt>Batas waktu</dt>
                <dd>{dateTimeLabel(order.expires_at)}</dd>
              </div>
            </dl>
            <p className="bank-note">
              Transfer sesuai nominal di atas, lalu unggah bukti transfer pada formulir di bawah
              agar admin dapat memverifikasi pesanan Anda secara manual.
            </p>
          </div>

          {order.status === 'rejected' && order.rejection_reason && (
            <div className="notice notice-danger" role="alert">
              <strong>Bukti transfer sebelumnya ditolak:</strong>
              <p style={{ marginTop: 6 }}>{order.rejection_reason}</p>
              {!expired && remainingAttempts > 0 && (
                <p style={{ marginTop: 6 }}>
                  Anda dapat mengunggah ulang bukti transfer (sisa {remainingAttempts} kesempatan).
                </p>
              )}
            </div>
          )}

          {order.status === 'pending_verification' && (
            <div className="manual-waiting-box">
              <h3>Bukti transfer sudah diterima</h3>
              <p>
                Pesanan Anda sedang dalam antrean verifikasi admin. Setelah disetujui, akses kelas
                otomatis aktif dan pemberitahuan dikirim ke email Anda.
              </p>
              <dl className="bank-details" style={{ marginTop: 14 }}>
                <div>
                  <dt>Pengirim</dt>
                  <dd>
                    {order.sender_name} ({order.sender_bank})
                  </dd>
                </div>
                {order.sender_phone && (
                  <div>
                    <dt>Nomor WhatsApp</dt>
                    <dd>{order.sender_phone}</dd>
                  </div>
                )}
                <div>
                  <dt>Nominal dilaporkan</dt>
                  <dd>
                    {order.transfer_amount_claimed ? rupiah(order.transfer_amount_claimed) : '-'}
                  </dd>
                </div>
                <div>
                  <dt>Tanggal transfer</dt>
                  <dd>{order.transfer_date || '-'}</dd>
                </div>
                <div>
                  <dt>Diunggah pada</dt>
                  <dd>{dateTimeLabel(order.proof_uploaded_at)}</dd>
                </div>
              </dl>
              <div style={{ marginTop: 16 }}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={previewBusy}
                  onClick={loadProofPreview}
                >
                  {previewBusy ? 'Membuka bukti…' : 'Lihat bukti yang diunggah'}
                </Button>
              </div>
            </div>
          )}

          {expired && (
            <div className="notice" role="status">
              Batas waktu pembayaran sudah berakhir. Silakan buat pesanan baru dari halaman kelas.
              <div style={{ marginTop: 14 }}>
                <Link className="button button-primary" href="/kelas">
                  Buat pesanan baru
                </Link>
              </div>
            </div>
          )}

          {!expired &&
            (order.status === 'awaiting_transfer' || order.status === 'rejected') &&
            remainingAttempts === 0 && (
              <div className="notice notice-danger" role="status">
                Batas percobaan unggah bukti transfer telah tercapai. Hubungi pengelola dengan
                menyertakan kode pesanan <strong>{order.transfer_reference_code}</strong>.
              </div>
            )}

          {canUpload && (
            <form className="manual-proof-form" onSubmit={handleSubmit}>
              <h3>Konfirmasi &amp; unggah bukti transfer</h3>
              <label className="field">
                Nama pengirim (sesuai rekening asal) *
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Contoh: Siti Aminah"
                />
              </label>
              <label className="field">
                Bank / dompet pengirim *
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={senderBank}
                  onChange={(e) => setSenderBank(e.target.value)}
                  placeholder="Contoh: BCA, Mandiri, BRI, BNI"
                />
              </label>
              <label className="field">
                Nomor WhatsApp aktif *
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  minLength={9}
                  maxLength={30}
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  placeholder="Contoh: 081234567890"
                />
                <small className="field-hint">
                  Digunakan admin untuk mengirim konfirmasi aktivasi kelas lewat WhatsApp jika email
                  masuk ke folder Spam.
                </small>
              </label>
              <div className="form-grid">
                <label className="field">
                  Nominal yang ditransfer (Rp) *
                  <input
                    required
                    type="number"
                    min={1}
                    max={100000000}
                    value={claimedAmount}
                    onChange={(e) => setClaimedAmount(e.target.value)}
                  />
                </label>
                <label className="field">
                  Tanggal transfer *
                  <input
                    required
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                Catatan tambahan (opsional)
                <textarea
                  maxLength={500}
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Contoh: Transfer dari rekening suami a.n. Budi"
                  style={{ minHeight: 74 }}
                />
              </label>
              <div className="upload-zone">
                <label className="upload-picker">
                  <span>
                    Bukti transfer (JPG, PNG, WebP, atau PDF · maks. {bank.maxProofMb} MB) *
                  </span>
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={busy}
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                  <span className="button button-outline button-small upload-picker-btn">
                    <UploadIcon size={15} aria-hidden="true" />
                    {file ? 'Ganti berkas bukti' : 'Pilih berkas bukti transfer'}
                  </span>
                </label>
                <span className="upload-file-name">
                  {file
                    ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`
                    : 'Belum ada berkas dipilih.'}
                </span>
              </div>
              <div style={{ marginTop: 18 }}>
                <Button type="submit" className="full-width" loading={busy} disabled={busy}>
                  {busy ? statusText || 'Mengirim bukti…' : 'Kirim bukti transfer untuk verifikasi'}
                </Button>
              </div>
            </form>
          )}

          {preview && (
            <div className="proof-preview-box">
              <div className="proof-preview-head">
                <strong>Pratinjau bukti transfer</strong>
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-button"
                >
                  Buka di tab baru <ExternalLink size={13} aria-hidden="true" />
                </a>
              </div>
              {preview.mimeType === 'application/pdf' ? (
                <div className="proof-pdf-link">
                  <FileText size={20} aria-hidden="true" />
                  <span>Berkas PDF (tautan aman berlaku 3 menit).</span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.url}
                  alt="Bukti transfer yang diunggah"
                  className="proof-preview-img"
                />
              )}
            </div>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
