import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import type { Order } from '../src/lib/types';
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  publicKeyEncoding: { format: 'pem', type: 'spki' },
});
const order: Order = {
  id: 'order',
  user_id: 'user',
  course_id: 'course',
  version_id: 'version',
  amount: 200000,
  course_title: 'Kelas wastra',
  status: 'pending',
  partner_reference: '1234567890123456789012',
  provider_reference: 'DOKU-REF',
  qr_content: null,
  expires_at: '2026-12-04T01:00:00Z',
  paid_at: null,
  created_at: '2026-12-04T00:30:00Z',
  access_days: 30,
};
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('DOKU_ENV', 'sandbox');
  vi.stubEnv('DOKU_CLIENT_ID', 'test-client');
  vi.stubEnv('DOKU_CLIENT_SECRET', 'test-secret');
  vi.stubEnv('DOKU_PRIVATE_KEY', privateKey);
  vi.stubEnv('DOKU_MERCHANT_ID', 'merchant');
  vi.stubEnv('DOKU_TERMINAL_ID', 'terminal');
  vi.stubEnv('DOKU_POSTAL_CODE', '12345');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('signs token and QRIS requests server-side, with exact IDR amount and reference', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ accessToken: 'test-token', expiresIn: 900 }))
    .mockResolvedValueOnce(
      Response.json({
        responseCode: '2004700',
        referenceNo: 'DOKU-REF',
        partnerReferenceNo: order.partner_reference,
        qrContent: 'QR-CONTENT',
      }),
    );
  vi.stubGlobal('fetch', fetchMock);
  const { generateQris, symmetricSignature } = await import('../src/lib/server/doku');
  expect(await generateQris(order)).toEqual({
    provider_reference: 'DOKU-REF',
    qr_content: 'QR-CONTENT',
  });
  const [tokenUrl, tokenOptions] = fetchMock.mock.calls[0];
  expect(tokenUrl).toBe('https://api-sandbox.doku.com/authorization/v1/access-token/b2b');
  const verifier = createVerify('RSA-SHA256');
  verifier.update(`test-client|${tokenOptions.headers['X-TIMESTAMP']}`);
  expect(verifier.verify(publicKey, tokenOptions.headers['X-SIGNATURE'], 'base64')).toBe(true);
  const [url, options] = fetchMock.mock.calls[1];
  const payload = JSON.parse(options.body);
  expect(url).toMatch(/\/qr\/qr-mpm-generate$/);
  expect(payload.amount).toEqual({ value: '200000.00', currency: 'IDR' });
  expect(payload.partnerReferenceNo).toBe(order.partner_reference);
  expect(options.headers['X-SIGNATURE']).toBe(
    symmetricSignature(
      'POST',
      new URL(url).pathname,
      'test-token',
      payload,
      options.headers['X-TIMESTAMP'],
    ),
  );
});
it('rejects mismatched query references and unknown states rather than granting access', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ accessToken: 'test-token', expiresIn: 900 }))
      .mockResolvedValueOnce(
        Response.json({
          responseCode: '2005100',
          originalReferenceNo: 'OTHER',
          originalPartnerReferenceNo: order.partner_reference,
          amount: { value: '200000.00', currency: 'IDR' },
          latestTransactionStatus: '00',
        }),
      ),
  );
  const { queryQris } = await import('../src/lib/server/doku');
  await expect(queryQris(order)).rejects.toThrow('Referensi');
});
it('accepts a signed fresh notification and rejects altered payload, path, identity and old timestamps', async () => {
  const { verifyNotification, symmetricSignature } = await import('../src/lib/server/doku');
  const payload = {
      originalReferenceNo: 'DOKU-REF',
      amount: { value: '200000.00', currency: 'IDR' },
    },
    stamp = '2026-12-03T12:00:00Z',
    path = '/api/payments/doku/webhook',
    now = Date.parse(stamp);
  const headers = new Headers({
    'x-timestamp': stamp,
    'x-partner-id': 'test-client',
    authorization: 'Bearer signed-token',
    'x-signature': symmetricSignature('POST', path, 'signed-token', payload, stamp),
  });
  expect(() => verifyNotification(headers, payload, path, now)).not.toThrow();
  expect(() =>
    verifyNotification(headers, { ...payload, originalReferenceNo: 'fake' }, path, now),
  ).toThrow('Notifikasi');
  expect(() => verifyNotification(headers, payload, '/other', now)).toThrow('Notifikasi');
  expect(() => verifyNotification(headers, payload, path, now + 301000)).toThrow('Notifikasi');
  headers.set('x-partner-id', 'other');
  expect(() => verifyNotification(headers, payload, path, now)).toThrow('Notifikasi');
});
