import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export async function api<T = Record<string, unknown>>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    cache: 'no-store',
    keepalive: path === '/api/progress',
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Tindakan belum berhasil.');
  return result as T;
}
