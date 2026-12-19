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
    approved: 'Disetujui',
    rejected: 'Perlu perbaikan',
  };
  return labels[status] || status;
}
