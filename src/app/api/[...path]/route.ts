import { z } from 'zod';
import { route, body, checkOrigin, json, rateLimit, rpc } from '@/lib/server/http';
import { requireActor, requireAdmin, HttpError, canEdit } from '@/lib/server/auth';
import { db, must, maybe } from '@/lib/server/supabase';
import { configured } from '@/lib/server/config';
import { createOrder, syncOrder } from '@/lib/server/payments';
import {
  commitManualTransferProof,
  getOrderProofAccess,
  listManualTransfersForAdmin,
  rejectManualTransfer,
  resendManualTransferEmail,
  startOrderProofUpload,
  verifyManualTransfer,
} from '@/lib/server/manual-transfers';
import { verifyNotification } from '@/lib/server/doku';
import { lessonAccess, lessonPayload } from '@/lib/server/lesson';
import {
  signedRead,
  uploadStart,
  uploadPart,
  uploadComplete,
  uploadAbort,
  renameAsset,
  deleteAsset,
} from '@/lib/server/storage';
import { studioAction, studioCourse } from '@/lib/server/studio';
import { certificateByCode } from '@/lib/server/data';
import { certificatePdf } from '@/lib/server/pdf';
import type { Asset, Order } from '@/lib/types';
import { accessActive } from '@/lib/domain/rules';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const uuid = z.string().uuid();
export const GET = route(async (request) => {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).slice(1);
  if (parts[0] === 'certificates' && parts[2] === 'pdf') {
    const certificate = await certificateByCode(parts[1]);
    if (!certificate) throw new HttpError(404, 'Sertifikat tidak ditemukan.');
    return new Response(Buffer.from(await certificatePdf(certificate)), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="sertifikat-${certificate.code}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  }
  if (!configured()) throw new HttpError(503, 'Layanan belum dikonfigurasi.');
  const actor = await requireActor();
  if (parts[0] === 'lessons' && parts.length === 2) {
    await rateLimit(`lesson:${actor.id}`, 60);
    return json(await lessonPayload(actor, uuid.parse(parts[1])));
  }
  if (parts[0] === 'assets' && parts.length === 2) {
    const asset: Asset | null = maybe(
      await db()
        .from('assets')
        .select('*')
        .eq('id', uuid.parse(parts[1]))
        .eq('status', 'ready')
        .maybeSingle(),
    );
    if (!asset) throw new HttpError(404, 'Berkas tidak tersedia.');
    const editor = await canEdit(actor, asset.course_id);
    let ttl = 900;
    if (!editor) {
      const enrollment = maybe(
        await db()
          .from('enrollments')
          .select('*')
          .eq('user_id', actor.id)
          .eq('course_id', asset.course_id)
          .maybeSingle(),
      );
      if (!accessActive(enrollment)) throw new HttpError(403, 'Akses berkas tidak aktif.');
      const links = must(
        await db().from('lesson_attachments').select('lesson_id').eq('asset_id', asset.id),
      );
      let linked = false;
      for (const link of links) {
        const a = await lessonAccess(actor, link.lesson_id).catch(() => null);
        if (a?.enrollment?.version_id === enrollment.version_id) {
          linked = true;
          break;
        }
      }
      if (!linked) throw new HttpError(403, 'Berkas tidak tersedia di versi kelas Anda.');
      ttl = enrollment.expires_at
        ? Math.min(900, Math.ceil((Date.parse(enrollment.expires_at) - Date.now()) / 1000))
        : 900;
    }
    return json({ url: await signedRead(asset, ttl, true) });
  }
  if (parts[0] === 'orders' && parts.length === 2) {
    const order = maybe(
      await db()
        .from('orders')
        .select('*')
        .eq('id', uuid.parse(parts[1]))
        .eq('user_id', actor.id)
        .maybeSingle(),
    );
    if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    return json(order);
  }
  if (parts[0] === 'orders' && parts[2] === 'proof' && parts.length === 3) {
    const attemptId = new URL(request.url).searchParams.get('attemptId');
    return json(await getOrderProofAccess(actor, uuid.parse(parts[1]), attemptId));
  }
  if (parts[0] === 'admin' && parts[1] === 'manual-transfers' && parts.length === 2) {
    const params = new URL(request.url).searchParams;
    return json({
      items: await listManualTransfersForAdmin(actor, {
        status: params.get('status') || undefined,
        q: params.get('q') || undefined,
      }),
    });
  }
  if (parts[0] === 'studio' && parts[1] === 'course' && parts.length === 3)
    return json(await studioCourse(actor, uuid.parse(parts[2])));
  throw new HttpError(404, 'Endpoint tidak ditemukan.');
});
export const POST = route(async (request) => {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).slice(1);
  if (!configured()) throw new HttpError(503, 'Layanan belum dikonfigurasi.');
  if (parts[0] === 'payments' && parts[1] === 'doku' && parts[2] === 'webhook') {
    const payload = await body(request);
    verifyNotification(request.headers, payload, new URL(request.url).pathname);
    const data = z
      .object({
        originalPartnerReferenceNo: z.string().min(1).max(64),
        originalReferenceNo: z.string().min(1).max(64),
      })
      .parse(payload);
    const order: Order | null = maybe(
      await db()
        .from('orders')
        .select('*')
        .eq('partner_reference', data.originalPartnerReferenceNo)
        .maybeSingle(),
    );
    if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    // A signed callback can repair a generate-response timeout, but never grants access without an independent gateway query.
    if (!order.provider_reference) {
      must(
        await db()
          .from('orders')
          .update({ provider_reference: data.originalReferenceNo })
          .eq('id', order.id)
          .is('provider_reference', null),
      );
      order.provider_reference = data.originalReferenceNo;
    }
    if (order.provider_reference !== data.originalReferenceNo)
      throw new HttpError(400, 'Referensi tidak cocok.');
    await syncOrder(order);
    return json({ responseCode: '2005200', responseMessage: 'Successful' });
  }
  checkOrigin(request);
  const actor = await requireActor();
  await rateLimit(`mutation:${actor.id}`, 100);
  const input = await body(request);
  if (parts[0] === 'orders' && parts.length === 1) {
    const p = z
      .object({
        courseId: uuid,
        paymentMethod: z.enum(['doku_qris', 'manual_transfer']).optional(),
      })
      .parse(input);
    await rateLimit(`checkout:${actor.id}`, 8);
    return json(await createOrder(actor, p.courseId, p.paymentMethod));
  }
  if (parts[0] === 'orders' && parts[2] === 'proof' && parts[3] === 'start' && parts.length === 4) {
    await rateLimit(`proof-upload:${actor.id}`, 15);
    const p = z
      .object({
        filename: z.string().trim().min(1).max(200),
        contentType: z.string().trim().min(1).max(100),
        size: z.number().int().positive(),
      })
      .parse(input);
    return json(await startOrderProofUpload(actor, uuid.parse(parts[1]), p));
  }
  if (parts[0] === 'orders' && parts[2] === 'proof' && parts.length === 3) {
    await rateLimit(`proof-submit:${actor.id}`, 15);
    const p = z
      .object({
        objectKey: z.string().trim().min(10).max(500),
        senderName: z.string().trim().min(2).max(120),
        senderBank: z.string().trim().min(2).max(80),
        senderPhone: z.string().trim().max(30).default(''),
        transferAmountClaimed: z.number().int().positive().max(100000000),
        transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        transferNote: z.string().trim().max(500).default(''),
      })
      .parse(input);
    return json({ order: await commitManualTransferProof(actor, uuid.parse(parts[1]), p) });
  }
  if (
    parts[0] === 'admin' &&
    parts[1] === 'manual-transfers' &&
    parts[3] === 'verify' &&
    parts.length === 4
  ) {
    const p = z.object({ note: z.string().trim().max(1000).default('') }).parse(input);
    return json(await verifyManualTransfer(actor, uuid.parse(parts[2]), p.note));
  }
  if (
    parts[0] === 'admin' &&
    parts[1] === 'manual-transfers' &&
    parts[3] === 'reject' &&
    parts.length === 4
  ) {
    const p = z
      .object({
        reason: z.string().trim().min(5).max(1000),
        note: z.string().trim().max(1000).default(''),
      })
      .parse(input);
    return json(await rejectManualTransfer(actor, uuid.parse(parts[2]), p.reason, p.note));
  }
  if (
    parts[0] === 'admin' &&
    parts[1] === 'manual-transfers' &&
    parts[3] === 'resend-email' &&
    parts.length === 4
  ) {
    return json(await resendManualTransferEmail(actor, uuid.parse(parts[2])));
  }
  if (parts[0] === 'orders' && parts[2] === 'sync') {
    await rateLimit(`sync:${actor.id}:${parts[1]}`, 1, 8);
    const order: Order | null = maybe(
      await db().from('orders').select('*').eq('id', uuid.parse(parts[1])).maybeSingle(),
    );
    if (!order || (order.user_id !== actor.id && !actor.roles.includes('admin')))
      throw new HttpError(404, 'Pesanan tidak ditemukan.');
    await syncOrder(order);
    return json(must(await db().from('orders').select('*').eq('id', order.id).single()));
  }
  if (parts[0] === 'progress') {
    const p = z
      .object({
        sessionId: uuid,
        seq: z.number().int().positive(),
        from: z.number().finite().min(0),
        to: z.number().finite().min(0),
        position: z.number().finite().min(0),
        seek: z.boolean().default(false),
      })
      .parse(input);
    return json(
      await rpc('kw_record_progress', {
        p_user: actor.id,
        p_session: p.sessionId,
        p_seq: p.seq,
        p_from: p.from,
        p_to: p.to,
        p_position: p.position,
        p_seek: p.seek,
      }),
    );
  }
  if (parts[0] === 'reading') {
    const { lessonId } = z.object({ lessonId: uuid }).parse(input);
    await rpc('kw_complete_reading', { p_user: actor.id, p_lesson: lessonId });
    return json({ ok: true });
  }
  if (parts[0] === 'certificates' && parts[1] === 'request') {
    const p = z.object({ courseId: uuid, note: z.string().max(3000).default('') }).parse(input);
    await rateLimit(`certificate:${actor.id}`, 5, 3600);
    return json({
      id: await rpc('kw_request_certificate', {
        p_user: actor.id,
        p_course: p.courseId,
        p_note: p.note,
      }),
    });
  }
  if (parts[0] === 'certificates' && parts[1] === 'review') {
    const p = z
      .object({ requestId: uuid, approve: z.boolean(), note: z.string().max(3000).default('') })
      .parse(input);
    return json({
      code: await rpc('kw_review_certificate', {
        p_actor: actor.id,
        p_request: p.requestId,
        p_approve: p.approve,
        p_note: p.note,
      }),
    });
  }
  if (parts[0] === 'studio' && parts[1] === 'action') return json(await studioAction(actor, input));
  if (parts[0] === 'uploads' && parts[1] === 'start') {
    const p = z
      .object({
        courseId: uuid,
        kind: z.enum(['video', 'attachment', 'cover']),
        filename: z.string().min(1).max(200),
        contentType: z.string().max(100),
        size: z.number().int().positive(),
      })
      .parse(input);
    await rateLimit(`uploads:${actor.id}`, 15);
    return json(await uploadStart(actor, p));
  }
  if (parts[0] === 'uploads' && parts[1] === 'part') {
    const p = z.object({ id: uuid, part: z.number().int().min(1).max(205) }).parse(input);
    return json(await uploadPart(actor, p.id, p.part));
  }
  if (parts[0] === 'uploads' && parts[1] === 'complete') {
    const p = z
      .object({
        id: uuid,
        parts: z
          .array(
            z.object({ PartNumber: z.number().int().positive(), ETag: z.string().min(1).max(200) }),
          )
          .max(205)
          .default([]),
        duration: z.number().finite().positive().optional(),
      })
      .parse(input);
    return json(await uploadComplete(actor, p.id, p.parts, p.duration));
  }
  if (parts[0] === 'uploads' && parts[1] === 'abort') {
    const { id } = z.object({ id: uuid }).parse(input);
    await uploadAbort(actor, id);
    return json({ ok: true });
  }
  if (parts[0] === 'uploads' && parts[1] === 'rename') {
    const p = z.object({ id: uuid, filename: z.string().trim().min(1).max(200) }).parse(input);
    return json(await renameAsset(actor, p.id, p.filename));
  }
  if (parts[0] === 'uploads' && parts[1] === 'delete') {
    const { id } = z.object({ id: uuid }).parse(input);
    return json(await deleteAsset(actor, id));
  }
  if (parts[0] === 'admin' && parts[1] === 'reconcile') {
    requireAdmin(actor);
    await rateLimit('admin:reconcile', 1, 60);
    const orders: Order[] = must(
      await db()
        .from('orders')
        .select('*')
        .in('status', ['pending', 'expired'])
        .not('provider_reference', 'is', null)
        .order('last_checked_at', { ascending: true, nullsFirst: true })
        .order('created_at', { ascending: true })
        .limit(10),
    );
    const results = await Promise.all(
      orders.map(async (order) => {
        try {
          await syncOrder(order);
          return { id: order.id, ok: true };
        } catch {
          return { id: order.id, ok: false };
        }
      }),
    );
    return json({ results });
  }
  throw new HttpError(404, 'Endpoint tidak ditemukan.');
});
