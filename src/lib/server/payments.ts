import 'server-only';
import { randomInt } from 'node:crypto';
import { db, must, maybe } from './supabase';
import { HttpError } from './auth';
import { accessActive, coursePricing } from '../domain/rules';
import { dokuConfigured, manualTransferConfig } from './config';
import { generateQris, queryQris } from './doku';
import { createManualTransferOrder } from './manual-transfers';
import type { Actor, Order, PaymentMethod } from '../types';
import { rpc } from './http';
export async function createOrder(actor: Actor, courseId: string, paymentMethod?: PaymentMethod) {
  const chosenMethod: PaymentMethod =
    paymentMethod ||
    (!dokuConfigured() && manualTransferConfig().configured ? 'manual_transfer' : 'doku_qris');
  if (chosenMethod === 'manual_transfer') {
    return createManualTransferOrder(actor, courseId);
  }
  const course = maybe(
    await db()
      .from('courses')
      .select('*')
      .eq('id', courseId)
      .eq('status', 'published')
      .maybeSingle(),
  );
  if (!course) throw new HttpError(404, 'Kelas tidak tersedia untuk pendaftaran.');
  const enrollment = maybe(
    await db()
      .from('enrollments')
      .select('*')
      .eq('user_id', actor.id)
      .eq('course_id', courseId)
      .maybeSingle(),
  );
  if (accessActive(enrollment))
    throw new HttpError(409, 'Anda sudah memiliki akses aktif ke kelas ini.');
  const pricing = coursePricing(course);
  if (pricing.finalPrice === 0) {
    await rpc('kw_enroll_free', { p_user: actor.id, p_course: courseId });
    return { free: true, courseId };
  }
  const activeManual = maybe(
    await db()
      .from('orders')
      .select('id,status,expires_at')
      .eq('user_id', actor.id)
      .eq('course_id', courseId)
      .in('status', ['awaiting_transfer', 'pending_verification'])
      .limit(1)
      .maybeSingle(),
  );
  if (activeManual) {
    if (
      activeManual.status === 'awaiting_transfer' &&
      Date.parse(activeManual.expires_at) <= Date.now()
    ) {
      must(
        await db()
          .from('orders')
          .update({ status: 'expired' })
          .eq('id', activeManual.id)
          .eq('status', 'awaiting_transfer'),
      );
    } else {
      throw new HttpError(
        409,
        'Masih ada pesanan transfer manual yang aktif untuk kelas ini. Selesaikan di halaman pesanan Anda.',
      );
    }
  }
  let order: Order | null = maybe(
    await db()
      .from('orders')
      .select('*')
      .eq('user_id', actor.id)
      .eq('course_id', courseId)
      .eq('status', 'pending')
      .maybeSingle(),
  );
  if (
    order &&
    (Date.parse(order.expires_at) <= Date.now() || order.amount !== pricing.finalPrice)
  ) {
    // Query the gateway before expiring an order; a payment may have arrived late.
    if (order.provider_reference) {
      await syncOrder(order);
      const latest: Order = must(await db().from('orders').select('*').eq('id', order.id).single());
      if (latest.status === 'paid') return { orderId: latest.id };
    }
    must(
      await db()
        .from('orders')
        .update({ status: 'expired' })
        .eq('id', order.id)
        .eq('status', 'pending'),
    );
    order = null;
  }
  if (!order) {
    const version = must(
      await db()
        .from('course_versions')
        .select('title')
        .eq('id', enrollment?.version_id || course.published_version_id)
        .single(),
    );
    const insert = await db()
      .from('orders')
      .insert({
        user_id: actor.id,
        course_id: courseId,
        version_id: enrollment?.version_id || course.published_version_id,
        amount: pricing.finalPrice,
        payment_method: 'doku_qris',
        buyer_email: actor.email || null,
        course_title: version.title,
        access_days: course.access_days,
        partner_reference: `${Date.now()}${randomInt(100000000, 999999999)}`,
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      })
      .select('*')
      .single();
    if (insert.error?.code === '23505')
      order = must(
        await db()
          .from('orders')
          .select('*')
          .eq('user_id', actor.id)
          .eq('course_id', courseId)
          .eq('status', 'pending')
          .single(),
      );
    else order = must(insert);
  }
  if (!order) throw new HttpError(500, 'Pesanan belum tersedia.');
  if (!order.qr_content) {
    const qr = await generateQris(order);
    must(await db().from('orders').update(qr).eq('id', order.id));
  }
  return { orderId: order.id };
}
export async function syncOrder(order: Order) {
  if (!order.provider_reference) return;
  const state = await queryQris(order).finally(async () => {
    must(
      await db()
        .from('orders')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('id', order.id),
    );
  });
  let paidAt: string | null = null;
  if (state.status === 'paid') {
    const parsed = Date.parse(state.paidAt || '');
    if (
      !Number.isFinite(parsed) ||
      parsed > Date.now() + 60000 ||
      parsed < Date.parse(order.created_at) - 300000
    )
      throw new HttpError(502, 'Waktu pembayaran dari gateway belum valid.');
    paidAt = new Date(parsed).toISOString();
  }
  await rpc('kw_apply_payment', {
    p_order: order.id,
    p_reference: order.provider_reference,
    p_amount: state.amount,
    p_status:
      state.status === 'pending' && Date.parse(order.expires_at) <= Date.now()
        ? 'expired'
        : state.status,
    p_paid_at: paidAt,
  });
}
