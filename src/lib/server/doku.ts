import 'server-only';
import { createSign, createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { env } from './config';
import { HttpError } from './auth';
import { mapDokuStatus, parseDokuAmount } from '../domain/rules';
import type { Order } from '../types';
const origin = () =>
  process.env.DOKU_ENV === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';
function timestamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}
export function symmetricSignature(
  method: string,
  path: string,
  token: string,
  payload: unknown,
  time: string,
) {
  const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return createHmac('sha512', env('DOKU_CLIENT_SECRET'))
    .update(`${method}:${path}:${token}:${digest}:${time}`)
    .digest('base64');
}
export function secureEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
let cachedToken: { token: string; until: number } | null = null;
let pendingToken: Promise<string> | null = null;
async function token() {
  if (cachedToken && cachedToken.until > Date.now() + 60000) return cachedToken.token;
  if (pendingToken) return pendingToken;
  pendingToken = issueToken();
  try {
    return await pendingToken;
  } finally {
    pendingToken = null;
  }
}
async function issueToken() {
  const time = timestamp();
  const signer = createSign('RSA-SHA256');
  signer.update(`${env('DOKU_CLIENT_ID')}|${time}`);
  const signature = signer.sign(env('DOKU_PRIVATE_KEY').replace(/\\n/g, '\n'), 'base64');
  const res = await fetch(`${origin()}/authorization/v1/access-token/b2b`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CLIENT-KEY': env('DOKU_CLIENT_ID'),
      'X-TIMESTAMP': time,
      'X-SIGNATURE': signature,
    },
    body: JSON.stringify({ grantType: 'client_credentials' }),
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data.accessToken)
    throw new HttpError(502, 'DOKU belum dapat dihubungi. Coba kembali sebentar lagi.');
  cachedToken = {
    token: data.accessToken,
    until: Date.now() + Number(data.expiresIn || 900) * 1000,
  };
  return cachedToken.token;
}
async function request(path: string, payload: unknown) {
  const access = await token(),
    time = timestamp();
  const response = await fetch(`${origin()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${access}`,
      'X-PARTNER-ID': env('DOKU_CLIENT_ID'),
      'X-EXTERNAL-ID': `${Date.now()}${Math.floor(Math.random() * 1e8)
        .toString()
        .padStart(8, '0')}`,
      'X-TIMESTAMP': time,
      'X-SIGNATURE': symmetricSignature('POST', path, access, payload, time),
      'CHANNEL-ID': process.env.DOKU_CHANNEL_ID || 'H2H',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok || !String(data.responseCode || '').startsWith('200'))
    throw new HttpError(502, 'Pembayaran belum dapat diproses oleh DOKU. Silakan periksa lagi.');
  return data;
}
export async function generateQris(order: Order) {
  const data = await request('/snap-adapter/b2b/v1.0/qr/qr-mpm-generate', {
    partnerReferenceNo: order.partner_reference,
    amount: { value: `${order.amount}.00`, currency: 'IDR' },
    merchantId: env('DOKU_MERCHANT_ID'),
    terminalId: env('DOKU_TERMINAL_ID'),
    validityPeriod: order.expires_at,
    additionalInfo: { postalCode: env('DOKU_POSTAL_CODE'), feeType: '1' },
  });
  if (!data.referenceNo || !data.qrContent || data.partnerReferenceNo !== order.partner_reference)
    throw new HttpError(502, 'Respons QRIS belum lengkap. Periksa status pesanan.');
  return { provider_reference: String(data.referenceNo), qr_content: String(data.qrContent) };
}
export async function queryQris(order: Order) {
  const data = await request('/snap-adapter/b2b/v1.0/qr/qr-mpm-query', {
    originalReferenceNo: order.provider_reference,
    originalPartnerReferenceNo: order.partner_reference,
    merchantId: env('DOKU_MERCHANT_ID'),
    serviceCode: '47',
  });
  if (
    data.originalReferenceNo !== order.provider_reference ||
    data.originalPartnerReferenceNo !== order.partner_reference ||
    data.amount?.currency !== 'IDR'
  )
    throw new HttpError(502, 'Referensi pembayaran belum sesuai.');
  try {
    return {
      status: mapDokuStatus(data.latestTransactionStatus),
      amount: parseDokuAmount(data.amount?.value),
      paidAt: data.paidTime || null,
    };
  } catch {
    throw new HttpError(502, 'Status atau nominal pembayaran memerlukan pemeriksaan ulang.');
  }
}

export function verifyNotification(
  headers: Headers,
  payload: unknown,
  path: string,
  now = Date.now(),
) {
  const stamp = headers.get('x-timestamp') || '',
    signature = headers.get('x-signature') || '';
  const bearer = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const expected = symmetricSignature('POST', path, bearer, payload, stamp);
  if (
    !Number.isFinite(Date.parse(stamp)) ||
    Math.abs(now - Date.parse(stamp)) > 300000 ||
    !secureEqual(signature, expected) ||
    !secureEqual(headers.get('x-partner-id') || '', env('DOKU_CLIENT_ID'))
  )
    throw new HttpError(401, 'Notifikasi tidak valid.');
}
