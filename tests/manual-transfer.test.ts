import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import {
  buildManualTransferWhatsAppUrl,
  detectProofMime,
  normalizeWhatsAppPhone,
} from '../src/lib/domain/rules';
import {
  SmtpEmailProvider,
  manualTransferAdminAlertEmail,
  manualTransferApprovedEmail,
  manualTransferRejectedEmail,
  resolveEmailProvider,
  sendEmail,
  type EmailProvider,
} from '../src/lib/email';
import { ResendEmailProvider } from '../src/lib/email/resend';

beforeEach(() => {
  vi.stubEnv('R2_ACCOUNT_ID', 'test-account');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');
  vi.stubEnv('R2_PRIVATE_BUCKET', 'test-private');
  vi.stubEnv('R2_PUBLIC_BUCKET', 'test-public');
  vi.stubEnv('MANUAL_TRANSFER_MAX_PROOF_MB', '5');
});

afterEach(() => vi.unstubAllEnvs());

describe('manual transfer proof validation and private R2 signing', () => {
  it('detects authentic JPEG, PNG, WebP, and PDF magic bytes and rejects spoofed bytes', () => {
    expect(detectProofMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectProofMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    );
    expect(
      detectProofMime(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBe('image/webp');
    expect(detectProofMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]))).toBe(
      'application/pdf',
    );
    expect(detectProofMime(new TextEncoder().encode('<script>alert(1)</script>'))).toBeNull();
  });

  it('validates proof MIME, extension match, and max size before signing private R2 URLs', async () => {
    const { validateProofDeclaration, startManualProofUpload, signedProofRead } =
      await import('../src/lib/server/storage');

    expect(() =>
      validateProofDeclaration({
        filename: 'bukti.svg',
        contentType: 'image/svg+xml',
        size: 1024,
      }),
    ).toThrow();
    expect(() =>
      validateProofDeclaration({
        filename: 'bukti.pdf',
        contentType: 'image/jpeg',
        size: 1024,
      }),
    ).toThrow();
    expect(() =>
      validateProofDeclaration({
        filename: 'bukti.jpg',
        contentType: 'image/jpeg',
        size: 6 * 1024 * 1024,
      }),
    ).toThrow('5 MB');

    const started = await startManualProofUpload({
      userId: '11111111-1111-4111-8111-111111111111',
      orderId: '22222222-2222-4222-8222-222222222222',
      attempt: 1,
      filename: 'struk-bca.jpeg',
      contentType: 'image/jpeg',
      size: 250_000,
    });
    expect(started.objectKey).toMatch(
      /^payment-proofs\/11111111-1111-4111-8111-111111111111\/22222222-2222-4222-8222-222222222222\/1-[0-9a-f-]+\.jpg$/,
    );
    const putUrl = new URL(started.url);
    expect(putUrl.pathname).toBe(`/test-private/${started.objectKey}`);
    expect(putUrl.searchParams.get('X-Amz-Expires')).toBe('300');

    const readUrl = new URL(await signedProofRead(started.objectKey, 9999));
    expect(readUrl.pathname).toBe(`/test-private/${started.objectKey}`);
    expect(readUrl.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(
      new URL(await signedProofRead(started.objectKey, 10)).searchParams.get('X-Amz-Expires'),
    ).toBe('60');
  });
});

describe('email notification layer', () => {
  it('skips safely when RESEND_API_KEY or EMAIL_FROM is missing', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('EMAIL_FROM', '');
    const provider = resolveEmailProvider();
    const message = manualTransferApprovedEmail({
      to: 'peserta@example.test',
      learnerName: 'Siti',
      courseTitle: 'Mengenal Batik',
      referenceCode: 'KW-20261220-ABC123',
      amount: 199000,
      courseUrl: 'https://kelaswastra.vercel.app/belajar/123',
      dashboardUrl: 'https://kelaswastra.vercel.app/dashboard',
      adminNote: 'Mutasi BCA cocok',
    });
    expect(message.text).toContain('KW-20261220-ABC123');
    expect(message.text).toContain('Mutasi BCA cocok');
    expect(message.html).not.toContain('\u2014');

    const res = await sendEmail(message, provider);
    expect(res.status).toBe('skipped');
  });

  it('sends via Resend API and reports failed status without throwing on HTTP/network error', async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 're_123' }),
    }) as unknown as typeof fetch;
    const provider = new ResendEmailProvider(
      're_test_key',
      'KelasWastra <no-reply@test.id>',
      okFetch,
    );
    const msg = manualTransferRejectedEmail({
      to: 'peserta@example.test',
      learnerName: 'Budi',
      courseTitle: 'Dasar Tenun',
      referenceCode: 'KW-20261220-DEF456',
      reason: 'Foto bukti transfer buram dan nominal tidak terbaca.',
      checkoutUrl: 'https://kelaswastra.vercel.app/checkout/ord-1',
      helpUrl: 'https://kelaswastra.vercel.app/informasi',
    });
    expect(msg.text).toContain('Foto bukti transfer buram');
    expect(await provider.send(msg)).toEqual({ status: 'sent', messageId: 're_123' });

    const failFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ message: 'Upstream gateway error' }),
    }) as unknown as typeof fetch;
    const failingProvider = new ResendEmailProvider(
      're_test_key',
      'KelasWastra <no-reply@test.id>',
      failFetch,
    );
    expect(await failingProvider.send(msg)).toEqual({
      status: 'failed',
      error: 'Upstream gateway error',
    });

    const throwingProvider: EmailProvider = {
      send: async () => ({ status: 'failed', error: 'SMTP down' }),
    };
    const result = await sendEmail(msg, throwingProvider);
    expect(result).toEqual({ status: 'failed', error: 'SMTP down' });
  });

  it('builds admin alert email highlighting amount mismatch and direct admin queue link', () => {
    const alert = manualTransferAdminAlertEmail({
      to: 'admin@example.test',
      learnerName: 'Siti',
      learnerEmail: 'siti@example.test',
      courseTitle: 'Perjalanan Fashion Nusantara',
      referenceCode: 'KW-20261220-AA11BB',
      orderAmount: 25000,
      claimedAmount: 20000,
      senderName: 'Siti Aminah',
      senderBank: 'BCA',
      transferDate: '2026-12-20',
      transferNote: 'Transfer dari HP',
      attemptNumber: 1,
      adminQueueUrl: 'https://kelaswastra.vercel.app/admin#transfer-manual',
    });
    expect(alert.subject).toContain('KW-20261220-AA11BB');
    expect(alert.text).toContain('PERHATIAN: BERBEDA DARI TAGIHAN');
    expect(alert.html).toContain('https://kelaswastra.vercel.app/admin#transfer-manual');
    expect(alert.html).not.toContain('\u2014');
  });

  it('normalizes Indonesian phone numbers and builds WhatsApp web/app links', () => {
    expect(normalizeWhatsAppPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsAppPhone('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeWhatsAppPhone('81234567890')).toBe('6281234567890');
    expect(normalizeWhatsAppPhone('123')).toBeNull();
    expect(normalizeWhatsAppPhone('')).toBeNull();

    const verifiedUrl = buildManualTransferWhatsAppUrl({
      phone: '0812-3456-7890',
      status: 'verified',
      learnerName: 'Siti Aminah',
      learnerEmail: 'siti@gmail.com',
      courseTitle: 'Perjalanan Fashion Nusantara',
      referenceCode: 'KW-20261222-ABC123',
      courseUrl: 'https://kelaswastra.vercel.app/belajar/course-1',
      checkoutUrl: 'https://kelaswastra.vercel.app/checkout/order-1',
    });
    expect(verifiedUrl).toMatch(/^https:\/\/wa\.me\/6281234567890\?text=/);
    const decodedVerified = decodeURIComponent(verifiedUrl!.split('?text=')[1]);
    expect(decodedVerified).toContain('Siti Aminah');
    expect(decodedVerified).toContain('KW-20261222-ABC123');
    expect(decodedVerified).toContain('https://kelaswastra.vercel.app/belajar/course-1');

    const rejectedUrl = buildManualTransferWhatsAppUrl({
      phone: '0812-3456-7890',
      status: 'rejected',
      learnerName: 'Siti Aminah',
      courseTitle: 'Perjalanan Fashion Nusantara',
      referenceCode: 'KW-20261222-ABC123',
      courseUrl: 'https://kelaswastra.vercel.app/belajar/course-1',
      checkoutUrl: 'https://kelaswastra.vercel.app/checkout/order-1',
      rejectionReason: 'Foto bukti buram',
    });
    const decodedRejected = decodeURIComponent(rejectedUrl!.split('?text=')[1]);
    expect(decodedRejected).toContain('Foto bukti buram');
    expect(decodedRejected).toContain('https://kelaswastra.vercel.app/checkout/order-1');
  });

  it('resolves Gmail SMTP provider and sends or reports failed without throwing', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'gmail');
    vi.stubEnv('SMTP_USER', 'kelaswastra@gmail.com');
    vi.stubEnv('SMTP_PASS', 'abcd efgh ijkl mnop');
    vi.stubEnv('EMAIL_FROM', '');
    expect(resolveEmailProvider()).toBeInstanceOf(SmtpEmailProvider);

    const okTransport = {
      sendMail: vi.fn().mockResolvedValue({ messageId: '<msg-1@gmail.com>' }),
    };
    const provider = new SmtpEmailProvider(
      {
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: 'kelaswastra@gmail.com',
        pass: 'abcd efgh ijkl mnop',
        from: 'KelasWastra <kelaswastra@gmail.com>',
      },
      okTransport as never,
    );
    const msg = manualTransferApprovedEmail({
      to: 'peserta@example.test',
      learnerName: 'Rina',
      courseTitle: 'Perjalanan Fashion Nusantara',
      referenceCode: 'KW-20261221-SMTP01',
      amount: 25000,
      courseUrl: 'https://kelaswastra.vercel.app/belajar/123',
      dashboardUrl: 'https://kelaswastra.vercel.app/dashboard',
    });
    expect(await provider.send(msg)).toEqual({
      status: 'sent',
      messageId: '<msg-1@gmail.com>',
    });

    const failTransport = {
      sendMail: vi.fn().mockRejectedValue(new Error('535 Invalid credentials')),
    };
    const failing = new SmtpEmailProvider(
      {
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: 'kelaswastra@gmail.com',
        pass: 'wrong',
        from: 'KelasWastra <kelaswastra@gmail.com>',
      },
      failTransport as never,
    );
    expect(await failing.send(msg)).toEqual({
      status: 'failed',
      error: '535 Invalid credentials',
    });
  });
});

describe('verifyManualTransfer & rejectManualTransfer email failure isolation', () => {
  it('commits verified status and enrollment even when email delivery throws or fails', async () => {
    const orderState: Record<string, unknown> = {
      id: '33333333-3333-4333-8333-333333333333',
      user_id: '11111111-1111-4111-8111-111111111111',
      course_id: '44444444-4444-4444-8444-444444444444',
      version_id: '55555555-5555-4555-8555-555555555555',
      amount: 199000,
      course_title: 'Mengenal Batik',
      status: 'verified',
      payment_method: 'manual_transfer',
      transfer_reference_code: 'KW-20261220-TEST01',
      buyer_email: 'peserta@example.test',
      approval_email_status: 'pending',
      approval_email_error: null,
      review_note: 'Mutasi cocok',
    };
    const updateSpy = vi.fn((patch: Record<string, unknown>) => {
      Object.assign(orderState, patch);
      return { eq: async () => ({ data: orderState, error: null }) };
    });

    vi.resetModules();
    vi.doMock('../src/lib/server/http', () => ({
      rpc: vi.fn(async (fn: string) => {
        if (fn === 'verify_manual_transfer_order') {
          return {
            order: { ...orderState },
            enrollment_id: '66666666-6666-4666-8666-666666666666',
            already_verified: false,
          };
        }
        return { ...orderState, status: 'rejected', rejection_reason: 'Nominal kurang' };
      }),
    }));
    vi.doMock('../src/lib/server/supabase', () => ({
      db: () => ({
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { full_name: 'Siti' }, error: null }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({ data: { ...orderState }, error: null }),
              }),
            }),
            update: updateSpy,
          };
        },
      }),
      must: <T>(r: { data: T; error: unknown }) => {
        if (r.error) throw new Error('db error');
        return r.data;
      },
      maybe: <T>(r: { data: T; error: unknown }) => {
        if (r.error) throw new Error('db error');
        return r.data;
      },
    }));

    const { verifyManualTransfer, rejectManualTransfer } =
      await import('../src/lib/server/manual-transfers');
    const adminActor = {
      id: '99999999-9999-4999-8999-999999999999',
      full_name: 'Admin',
      avatar_url: null,
      roles: ['admin' as const],
    };
    const brokenEmail: EmailProvider = {
      send: async () => {
        throw new Error('Resend timeout');
      },
    };

    const verifyRes = await verifyManualTransfer(
      adminActor,
      '33333333-3333-4333-8333-333333333333',
      'Mutasi cocok',
      brokenEmail,
    );
    expect(verifyRes.order.status).toBe('verified');
    expect(verifyRes.enrollmentId).toBe('66666666-6666-4666-8666-666666666666');
    expect(verifyRes.email).toEqual({ status: 'failed', error: 'Resend timeout' });
    expect(orderState.approval_email_status).toBe('failed');
    expect(orderState.approval_email_error).toBe('Resend timeout');

    const sentEmail: EmailProvider = {
      send: vi.fn(async () => ({ status: 'sent' as const, messageId: 're_ok' })),
    };
    orderState.status = 'rejected';
    orderState.rejection_reason = 'Nominal kurang';
    const rejectRes = await rejectManualTransfer(
      adminActor,
      '33333333-3333-4333-8333-333333333333',
      'Nominal kurang',
      '',
      sentEmail,
    );
    expect(rejectRes.email).toEqual({ status: 'sent', messageId: 're_ok' });
    expect(orderState.rejection_email_status).toBe('sent');
    vi.doUnmock('../src/lib/server/http');
    vi.doUnmock('../src/lib/server/supabase');
  });
});
