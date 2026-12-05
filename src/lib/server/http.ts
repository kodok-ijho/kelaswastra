import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './auth';
import { db, must } from './supabase';
import { appUrl } from './config';
export function route(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      return await handler(request);
    } catch (error) {
      const status =
        error instanceof HttpError ? error.status : error instanceof ZodError ? 400 : 500;
      const message =
        error instanceof HttpError
          ? error.message
          : error instanceof ZodError
            ? error.issues[0]?.message
            : 'Tindakan belum berhasil. Silakan coba kembali.';
      if (status === 500)
        console.error(
          JSON.stringify({
            event: 'request.failed',
            path: new URL(request.url).pathname,
            error: error instanceof Error ? error.message : 'unknown',
          }),
        );
      return NextResponse.json(
        { error: message },
        { status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  };
}
export function checkOrigin(request: Request) {
  if (request.headers.get('origin') !== appUrl())
    throw new HttpError(403, 'Asal permintaan tidak diizinkan.');
}
export async function body(request: Request) {
  const raw = await request.text();
  if (raw.length > 500000) throw new HttpError(413, 'Data terlalu besar.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Data permintaan tidak valid.');
  }
}
export async function rateLimit(key: string, max = 30, seconds = 60) {
  if (!must(await db().rpc('kw_rate_limit', { p_key: key, p_max: max, p_seconds: seconds })))
    throw new HttpError(429, 'Terlalu banyak permintaan. Coba kembali sebentar lagi.');
}
export async function rpc(name: string, args: Record<string, unknown>) {
  const result = await db().rpc(name, args);
  if (result.error) {
    if (result.error.code === '23505')
      throw new HttpError(
        409,
        'Permintaan yang sama sudah tercatat. Muat ulang halaman untuk melihat status terbaru.',
      );
    if (result.error.code === 'P0001') throw new HttpError(400, result.error.message);
    console.error(
      JSON.stringify({
        event: 'database.operation.failed',
        operation: name,
        code: result.error.code,
      }),
    );
    throw new HttpError(500, 'Perubahan belum dapat disimpan. Silakan coba kembali.');
  }
  return result.data;
}
export function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}
