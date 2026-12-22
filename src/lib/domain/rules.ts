import type { Course, Enrollment } from '../types';
export type CoursePricing = {
  basePrice: number;
  finalPrice: number;
  hasActiveDiscount: boolean;
  discountState: 'none' | 'scheduled' | 'active' | 'expired';
  discountPercent: number;
  savedAmount: number;
  startsAt: string | null;
  endsAt: string | null;
};
export function coursePricing(
  course: Pick<
    Course,
    'price' | 'discount_type' | 'discount_value' | 'discount_starts_at' | 'discount_ends_at'
  >,
  now = Date.now(),
): CoursePricing {
  const basePrice = Math.max(0, Math.round(Number(course.price) || 0));
  const type = course.discount_type ?? null;
  const rawValue = course.discount_value ?? null;
  const startsAt = course.discount_starts_at ?? null;
  const endsAt = course.discount_ends_at ?? null;
  const startMs = startsAt ? Date.parse(startsAt) : NaN;
  const endMs = endsAt ? Date.parse(endsAt) : NaN;
  const configured =
    basePrice > 0 &&
    (type === 'percent' || type === 'fixed_price') &&
    rawValue !== null &&
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    endMs > startMs;
  if (!configured) {
    return {
      basePrice,
      finalPrice: basePrice,
      hasActiveDiscount: false,
      discountState: 'none',
      discountPercent: 0,
      savedAmount: 0,
      startsAt: null,
      endsAt: null,
    };
  }
  const discountedPrice =
    type === 'percent'
      ? Math.max(0, Math.min(basePrice, Math.round((basePrice * (100 - rawValue)) / 100)))
      : Math.max(0, Math.min(basePrice, Math.round(rawValue)));
  const saved = Math.max(0, basePrice - discountedPrice);
  const percent =
    type === 'percent'
      ? Math.max(0, Math.min(100, Math.round(rawValue)))
      : basePrice > 0
        ? Math.max(1, Math.min(100, Math.round((saved / basePrice) * 100)))
        : 0;
  if (now < startMs) {
    return {
      basePrice,
      finalPrice: basePrice,
      hasActiveDiscount: false,
      discountState: 'scheduled',
      discountPercent: percent,
      savedAmount: saved,
      startsAt,
      endsAt,
    };
  }
  if (now > endMs) {
    return {
      basePrice,
      finalPrice: basePrice,
      hasActiveDiscount: false,
      discountState: 'expired',
      discountPercent: percent,
      savedAmount: saved,
      startsAt,
      endsAt,
    };
  }
  return {
    basePrice,
    finalPrice: discountedPrice,
    hasActiveDiscount: saved > 0,
    discountState: saved > 0 ? 'active' : 'none',
    discountPercent: saved > 0 ? percent : 0,
    savedAmount: saved,
    startsAt,
    endsAt,
  };
}
export function jakartaDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function accessActive(
  enrollment: Pick<Enrollment, 'expires_at' | 'revoked_at'> | null | undefined,
  now = Date.now(),
) {
  return (
    !!enrollment &&
    !enrollment.revoked_at &&
    (!enrollment.expires_at || Date.parse(enrollment.expires_at) > now)
  );
}
export function rupiah(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
export function duration(seconds: number) {
  const m = Math.ceil(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} jam${m % 60 ? ` ${m % 60} menit` : ''}` : `${m} menit`;
}
export function accessLabel(days: number | null) {
  return days ? `Akses ${days} hari` : 'Akses tanpa batas waktu';
}
export function dateLabel(date: string | null) {
  return date
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(
        new Date(date),
      )
    : 'Tanpa batas waktu';
}
export function safeNext(value: string | null) {
  return value &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.includes('\\') &&
    !/[\r\n]/.test(value)
    ? value
    : '/dashboard';
}
export function mergeSegments(
  segments: [number, number][],
  addition: [number, number],
  duration: number,
) {
  const sorted = [...segments, addition]
    .map(([a, b]) => [Math.max(0, a), Math.min(duration, b)] as [number, number])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const pair of sorted) {
    const last = merged.at(-1);
    if (last && pair[0] <= last[1]) last[1] = Math.max(last[1], pair[1]);
    else merged.push([...pair]);
  }
  return { segments: merged, watched: merged.reduce((n, [a, b]) => n + b - a, 0) };
}
export function parseDokuAmount(value: unknown) {
  const amount =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d{1,9}(?:\.00)?$/.test(value)
        ? Number(value)
        : NaN;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100000000)
    throw new Error('Nominal gateway tidak valid');
  return amount;
}
export function mapDokuStatus(status: unknown) {
  switch (status) {
    case '00':
      return 'paid';
    case '01':
    case '02':
    case '03':
      return 'pending';
    case '04':
      return 'refunded';
    case '05':
      return 'failed';
    case '06':
      return 'failed';
    default:
      throw new Error('Status gateway belum didukung');
  }
}

export function statusLabel(status: string) {
  const labels: Record<string, string> = {
    draft: 'Draf',
    submitted: 'Menunggu tinjauan',
    published: 'Terbit',
    retired: 'Versi sebelumnya',
    archived: 'Diarsipkan',
    pending: 'Menunggu',
    paid: 'Lunas',
    expired: 'Kedaluwarsa',
    failed: 'Gagal',
    refunded: 'Dikembalikan',
    awaiting_transfer: 'Menunggu upload bukti',
    pending_verification: 'Menunggu verifikasi admin',
    verified: 'Terverifikasi',
    approved: 'Disetujui',
    rejected: 'Ditolak',
  };
  return labels[status] || status;
}
export function emailStatusLabel(status: string | null | undefined) {
  const labels: Record<string, string> = {
    pending: 'Email belum dikirim',
    sent: 'Email terkirim',
    failed: 'Email gagal terkirim',
    skipped: 'Email dilewati (belum dikonfigurasi)',
  };
  return status ? labels[status] || status : 'Belum dikirim';
}
export function dateTimeLabel(date: string | null | undefined) {
  return date
    ? new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
      }).format(new Date(date)) + ' WIB'
    : '-';
}
export function detectProofMime(
  bytes: Uint8Array,
): 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'image/png';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return 'image/webp';
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  )
    return 'application/pdf';
  return null;
}
export const PROOF_MIME_EXT: Record<
  'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf',
  string[]
> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
};

export function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  let normalized = digits;
  if (normalized.startsWith('00')) {
    normalized = normalized.slice(2);
  } else if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }
  if (normalized.length < 9 || normalized.length > 15) return null;
  return normalized;
}

export function buildManualTransferWhatsAppUrl(params: {
  phone: string | null | undefined;
  status: string;
  learnerName: string;
  learnerEmail?: string | null;
  courseTitle: string;
  referenceCode: string;
  courseUrl: string;
  checkoutUrl: string;
  rejectionReason?: string | null;
}): string | null {
  const normalized = normalizeWhatsAppPhone(params.phone);
  if (!normalized) return null;
  const name = (params.learnerName || 'Peserta').trim();
  const ref = params.referenceCode;
  const lines: string[] = [];

  if (params.status === 'verified') {
    lines.push(
      `Halo Bapak/Ibu ${name},`,
      '',
      `Pembayaran Anda untuk kelas *${params.courseTitle}* (Kode: ${ref}) sudah kami verifikasi dan kelas sudah *AKTIF*.`,
      '',
      'Silakan langsung mulai belajar di sini:',
      params.courseUrl,
    );
    if (params.learnerEmail) {
      lines.push('', `Pastikan masuk menggunakan akun Google: ${params.learnerEmail}`);
    }
    lines.push('', 'Selamat belajar bersama KelasWastra.');
  } else if (params.status === 'rejected') {
    lines.push(
      `Halo Bapak/Ibu ${name},`,
      '',
      `Mohon maaf, bukti transfer untuk kelas *${params.courseTitle}* (Kode: ${ref}) belum dapat kami setujui.`,
    );
    if (params.rejectionReason) {
      lines.push('', `Alasan: ${params.rejectionReason}`);
    }
    lines.push(
      '',
      'Silakan unggah ulang foto bukti transfer yang jelas melalui tautan berikut:',
      params.checkoutUrl,
    );
  } else {
    lines.push(
      `Halo Bapak/Ibu ${name},`,
      '',
      `Kami dari admin KelasWastra terkait pesanan kelas *${params.courseTitle}* (Kode: ${ref}).`,
    );
  }

  return `https://wa.me/${normalized}?text=${encodeURIComponent(lines.join('\n'))}`;
}
