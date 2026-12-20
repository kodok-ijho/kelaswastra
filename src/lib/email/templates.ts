import { rupiah } from '@/lib/domain/rules';
import type { EmailMessage } from './types';

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function manualTransferApprovedEmail(params: {
  to: string;
  learnerName: string;
  courseTitle: string;
  referenceCode: string;
  amount: number;
  courseUrl: string;
  dashboardUrl: string;
  adminNote?: string | null;
}): EmailMessage {
  const safeName = escapeHtml(params.learnerName || 'Peserta');
  const safeCourse = escapeHtml(params.courseTitle);
  const safeRef = escapeHtml(params.referenceCode);
  const formattedAmount = rupiah(params.amount);
  const safeNote = params.adminNote ? escapeHtml(params.adminNote) : '';

  const textLines = [
    `Halo ${params.learnerName || 'Peserta'},`,
    '',
    `Pembayaran transfer bank manual Anda untuk kelas "${params.courseTitle}" telah diverifikasi oleh admin KelasWastra.`,
    '',
    `Kode pesanan: ${params.referenceCode}`,
    `Nominal: ${formattedAmount}`,
    ...(params.adminNote ? [`Catatan admin: ${params.adminNote}`] : []),
    '',
    `Mulai belajar sekarang: ${params.courseUrl}`,
    `Lihat daftar kelas Anda: ${params.dashboardUrl}`,
    '',
    'Terima kasih telah belajar bersama KelasWastra.',
  ];

  const html = `
<div style="font-family: Arial, Helvetica, sans-serif; color: #253c32; background: #fcfbf7; padding: 24px; line-height: 1.6;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #dedfd5; border-radius: 6px; padding: 28px;">
    <p style="margin: 0 0 12px; font-size: 13px; color: #a04e32; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;">KelasWastra</p>
    <h1 style="margin: 0 0 16px; font-family: Georgia, serif; font-size: 24px; font-weight: 400; color: #253c32;">Pembayaran terverifikasi. Kelas sudah aktif.</h1>
    <p style="margin: 0 0 14px; color: #535c53;">Halo ${safeName}, pembayaran transfer bank manual Anda untuk kelas <strong style="color: #253c32;">${safeCourse}</strong> telah disetujui admin.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px;">
      <tr><td style="padding: 8px 0; border-bottom: 1px solid #dedfd5; color: #535c53;">Kode pesanan</td><td style="padding: 8px 0; border-bottom: 1px solid #dedfd5; text-align: right; font-weight: 600;">${safeRef}</td></tr>
      <tr><td style="padding: 8px 0; border-bottom: 1px solid #dedfd5; color: #535c53;">Nominal</td><td style="padding: 8px 0; border-bottom: 1px solid #dedfd5; text-align: right; font-weight: 600;">${escapeHtml(formattedAmount)}</td></tr>
    </table>
    ${safeNote ? `<p style="margin: 0 0 16px; padding: 12px; background: #f2eee5; border-radius: 4px; font-size: 13px; color: #253c32;"><strong>Catatan admin:</strong> ${safeNote}</p>` : ''}
    <p style="margin: 22px 0 14px;">
      <a href="${escapeHtml(params.courseUrl)}" style="display: inline-block; background: #253c32; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 5px; font-size: 14px; font-weight: 600;">Mulai belajar sekarang</a>
    </p>
    <p style="margin: 0; font-size: 13px; color: #535c53;">Atau buka <a href="${escapeHtml(params.dashboardUrl)}" style="color: #253c32;">Kelas saya</a> di KelasWastra.</p>
  </div>
</div>`.trim();

  return {
    to: params.to,
    subject: `Akses kelas aktif: ${params.courseTitle} (${params.referenceCode})`,
    html,
    text: textLines.join('\n'),
  };
}

export function manualTransferRejectedEmail(params: {
  to: string;
  learnerName: string;
  courseTitle: string;
  referenceCode: string;
  reason: string;
  checkoutUrl: string;
  helpUrl: string;
}): EmailMessage {
  const safeName = escapeHtml(params.learnerName || 'Peserta');
  const safeCourse = escapeHtml(params.courseTitle);
  const safeRef = escapeHtml(params.referenceCode);
  const safeReason = escapeHtml(params.reason);

  const textLines = [
    `Halo ${params.learnerName || 'Peserta'},`,
    '',
    `Bukti transfer untuk kelas "${params.courseTitle}" (${params.referenceCode}) belum dapat diverifikasi oleh admin.`,
    '',
    `Alasan penolakan: ${params.reason}`,
    '',
    `Unggah ulang bukti transfer (selama pesanan belum kedaluwarsa): ${params.checkoutUrl}`,
    `Bantuan & kebijakan: ${params.helpUrl}`,
  ];

  const html = `
<div style="font-family: Arial, Helvetica, sans-serif; color: #253c32; background: #fcfbf7; padding: 24px; line-height: 1.6;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #dedfd5; border-radius: 6px; padding: 28px;">
    <p style="margin: 0 0 12px; font-size: 13px; color: #a04e32; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;">KelasWastra</p>
    <h1 style="margin: 0 0 16px; font-family: Georgia, serif; font-size: 24px; font-weight: 400; color: #253c32;">Bukti transfer perlu diperbaiki.</h1>
    <p style="margin: 0 0 14px; color: #535c53;">Halo ${safeName}, bukti transfer untuk kelas <strong style="color: #253c32;">${safeCourse}</strong> (kode <strong style="color: #253c32;">${safeRef}</strong>) belum dapat disetujui.</p>
    <div style="margin: 16px 0; padding: 14px; background: #f7e8e0; border-radius: 4px; color: #8a3c22; font-size: 14px;">
      <strong>Alasan penolakan:</strong><br />${safeReason}
    </div>
    <p style="margin: 22px 0 14px;">
      <a href="${escapeHtml(params.checkoutUrl)}" style="display: inline-block; background: #253c32; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 5px; font-size: 14px; font-weight: 600;">Unggah ulang bukti transfer</a>
    </p>
    <p style="margin: 0; font-size: 13px; color: #535c53;">Jika butuh bantuan, lihat <a href="${escapeHtml(params.helpUrl)}" style="color: #253c32;">Bantuan &amp; kebijakan</a>.</p>
  </div>
</div>`.trim();

  return {
    to: params.to,
    subject: `Bukti transfer ditolak: ${params.courseTitle} (${params.referenceCode})`,
    html,
    text: textLines.join('\n'),
  };
}
