import type { Enrollment } from '../types';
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
