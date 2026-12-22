import 'server-only';
import { randomBytes, randomInt } from 'node:crypto';
import { db, must, maybe } from './supabase';
import { HttpError, requireAdmin } from './auth';
import { appUrl, manualTransferConfig } from './config';
import { accessActive, coursePricing } from '../domain/rules';
import { rpc } from './http';
import { signedProofRead, startManualProofUpload, verifyStoredProof } from './storage';
import {
  manualTransferAdminAlertEmail,
  manualTransferApprovedEmail,
  manualTransferRejectedEmail,
  sendEmail,
  type EmailProvider,
  type EmailSendResult,
} from '../email';
import type { Actor, EmailDeliveryStatus, ManualTransferProofAttempt, Order } from '../types';

export type AdminManualTransferRow = Order & {
  learner_name: string;
  learner_email: string | null;
};

function generateTransferReferenceCode() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `KW-${y}${m}${d}-${suffix}`;
}

async function resolveBuyerContact(order: Order): Promise<{ name: string; email: string | null }> {
  const profile = maybe(
    await db().from('profiles').select('full_name').eq('id', order.user_id).maybeSingle(),
  );
  let email = order.buyer_email || null;
  if (!email) {
    try {
      const userRes = await db().auth.admin.getUserById(order.user_id);
      email = userRes.data?.user?.email || null;
    } catch {
      email = null;
    }
  }
  return { name: profile?.full_name || 'Peserta', email };
}

function mapEmailResultToStatus(result: EmailSendResult): {
  status: EmailDeliveryStatus;
  sentAt: string | null;
  error: string | null;
} {
  if (result.status === 'sent') {
    return { status: 'sent', sentAt: new Date().toISOString(), error: null };
  }
  if (result.status === 'skipped') {
    return { status: 'skipped', sentAt: null, error: result.reason };
  }
  return { status: 'failed', sentAt: null, error: result.error.slice(0, 500) };
}

export async function createManualTransferOrder(actor: Actor, courseId: string) {
  const cfg = manualTransferConfig();
  if (!cfg.configured) {
    throw new HttpError(503, 'Metode transfer bank manual belum dikonfigurasi oleh pengelola.');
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
  if (accessActive(enrollment)) {
    throw new HttpError(409, 'Anda sudah memiliki akses aktif ke kelas ini.');
  }
  const pricing = coursePricing(course);
  if (pricing.finalPrice === 0) {
    await rpc('kw_enroll_free', { p_user: actor.id, p_course: courseId });
    return { free: true, courseId };
  }

  let existing: Order | null = maybe(
    await db()
      .from('orders')
      .select('*')
      .eq('user_id', actor.id)
      .eq('course_id', courseId)
      .in('status', ['pending', 'awaiting_transfer', 'pending_verification'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  );

  if (
    existing &&
    existing.status !== 'pending_verification' &&
    Date.parse(existing.expires_at) <= Date.now()
  ) {
    must(
      await db()
        .from('orders')
        .update({ status: 'expired' })
        .eq('id', existing.id)
        .in('status', ['pending', 'awaiting_transfer']),
    );
    existing = null;
  }

  if (existing) {
    if (existing.status === 'pending_verification') {
      return { orderId: existing.id };
    }
    if (existing.payment_method === 'manual_transfer' && existing.amount === pricing.finalPrice) {
      return { orderId: existing.id };
    }
    if (existing.payment_method === 'manual_transfer' && existing.status === 'awaiting_transfer') {
      must(
        await db()
          .from('orders')
          .update({ status: 'expired' })
          .eq('id', existing.id)
          .eq('status', 'awaiting_transfer'),
      );
      existing = null;
    } else {
      throw new HttpError(
        409,
        'Masih ada pesanan aktif untuk kelas ini. Selesaikan atau tunggu batas waktunya berakhir.',
      );
    }
  }

  const version = must(
    await db()
      .from('course_versions')
      .select('title')
      .eq('id', enrollment?.version_id || course.published_version_id)
      .single(),
  );
  const referenceCode = generateTransferReferenceCode();
  const expiresAt = new Date(Date.now() + cfg.expiryHours * 60 * 60 * 1000).toISOString();

  const insert = await db()
    .from('orders')
    .insert({
      user_id: actor.id,
      course_id: courseId,
      version_id: enrollment?.version_id || course.published_version_id,
      amount: pricing.finalPrice,
      course_title: version.title,
      access_days: course.access_days,
      payment_method: 'manual_transfer',
      status: 'awaiting_transfer',
      transfer_reference_code: referenceCode,
      buyer_email: actor.email || null,
      partner_reference: `MT-${Date.now()}-${randomInt(100000, 999999)}`,
      expires_at: expiresAt,
    })
    .select('*')
    .single();

  let order: Order;
  if (insert.error?.code === '23505') {
    order = must(
      await db()
        .from('orders')
        .select('*')
        .eq('user_id', actor.id)
        .eq('course_id', courseId)
        .in('status', ['pending', 'awaiting_transfer', 'pending_verification'])
        .single(),
    );
  } else {
    order = must(insert);
  }

  must(
    await db()
      .from('audit_logs')
      .insert({
        actor_id: actor.id,
        action: 'manual_transfer.order_created',
        entity_id: order.id,
        detail: {
          course_id: courseId,
          amount: order.amount,
          reference_code: order.transfer_reference_code,
        },
      }),
  );

  return { orderId: order.id };
}

export async function startOrderProofUpload(
  actor: Actor,
  orderId: string,
  input: { filename: string; contentType: string; size: number },
) {
  const cfg = manualTransferConfig();
  const order: Order | null = maybe(
    await db().from('orders').select('*').eq('id', orderId).eq('user_id', actor.id).maybeSingle(),
  );
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (order.payment_method !== 'manual_transfer')
    throw new HttpError(400, 'Pesanan ini tidak menggunakan transfer bank manual.');
  if (order.status !== 'awaiting_transfer' && order.status !== 'rejected')
    throw new HttpError(409, 'Bukti transfer tidak dapat diunggah pada status pesanan saat ini.');
  if (Date.parse(order.expires_at) <= Date.now()) {
    must(
      await db()
        .from('orders')
        .update({ status: 'expired' })
        .eq('id', order.id)
        .in('status', ['awaiting_transfer', 'rejected']),
    );
    throw new HttpError(410, 'Batas waktu pembayaran sudah berakhir. Silakan buat pesanan baru.');
  }
  const nextAttempt = (order.proof_attempt_count ?? 0) + 1;
  if (nextAttempt > cfg.maxAttempts) {
    throw new HttpError(
      400,
      `Batas percobaan unggah bukti transfer (${cfg.maxAttempts} kali) telah tercapai.`,
    );
  }
  return startManualProofUpload({
    userId: actor.id,
    orderId: order.id,
    attempt: nextAttempt,
    filename: input.filename,
    contentType: input.contentType,
    size: input.size,
  });
}

async function resolveAdminNotificationEmails(): Promise<string[]> {
  const configuredList = (process.env.ADMIN_NOTIFICATION_EMAIL || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes('@'));
  if (configuredList.length) return Array.from(new Set(configuredList));

  try {
    const adminRoles = must(
      await db().from('user_roles').select('user_id').eq('role', 'admin').limit(20),
    );
    const emails = await Promise.all(
      adminRoles.map(async (row) => {
        try {
          const res = await db().auth.admin.getUserById(row.user_id);
          return res.data?.user?.email?.trim().toLowerCase() || null;
        } catch {
          return null;
        }
      }),
    );
    return Array.from(new Set(emails.filter((email): email is string => Boolean(email))));
  } catch {
    return [];
  }
}

async function notifyAdminsProofSubmitted(
  actor: Actor,
  order: Order,
  emailProvider?: EmailProvider,
) {
  const recipients = await resolveAdminNotificationEmails();
  if (!recipients.length) return;
  const adminQueueUrl = `${appUrl()}/admin#transfer-manual`;
  await Promise.allSettled(
    recipients.map(async (to) => {
      const message = manualTransferAdminAlertEmail({
        to,
        learnerName: actor.full_name || 'Peserta',
        learnerEmail: order.buyer_email || actor.email || null,
        courseTitle: order.course_title,
        referenceCode: order.transfer_reference_code || order.id,
        orderAmount: order.amount,
        claimedAmount: order.transfer_amount_claimed ?? order.amount,
        senderName: order.sender_name || '-',
        senderBank: order.sender_bank || '-',
        senderPhone: order.sender_phone || null,
        transferDate: order.transfer_date || '-',
        transferNote: order.transfer_note || null,
        attemptNumber: order.proof_attempt_count ?? 1,
        adminQueueUrl,
      });
      await sendEmail(message, emailProvider);
    }),
  );
}

export async function commitManualTransferProof(
  actor: Actor,
  orderId: string,
  input: {
    objectKey: string;
    senderName: string;
    senderBank: string;
    senderPhone?: string;
    transferAmountClaimed: number;
    transferDate: string;
    transferNote: string;
  },
  emailProvider?: EmailProvider,
) {
  const cfg = manualTransferConfig();
  const expectedPrefix = `payment-proofs/${actor.id}/${orderId}/`;
  if (!input.objectKey.startsWith(expectedPrefix) || input.objectKey.includes('..')) {
    throw new HttpError(400, 'Lokasi berkas bukti transfer tidak valid.');
  }
  const order: Order | null = maybe(
    await db().from('orders').select('*').eq('id', orderId).eq('user_id', actor.id).maybeSingle(),
  );
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (order.payment_method !== 'manual_transfer')
    throw new HttpError(400, 'Pesanan ini tidak menggunakan transfer bank manual.');
  if (order.status !== 'awaiting_transfer' && order.status !== 'rejected')
    throw new HttpError(409, 'Bukti transfer tidak dapat dikirim pada status pesanan saat ini.');
  if (Date.parse(order.expires_at) <= Date.now()) {
    must(
      await db()
        .from('orders')
        .update({ status: 'expired' })
        .eq('id', order.id)
        .in('status', ['awaiting_transfer', 'rejected']),
    );
    throw new HttpError(410, 'Batas waktu pembayaran sudah berakhir. Silakan buat pesanan baru.');
  }

  const rawPhone = (input.senderPhone || '').trim();
  if (rawPhone) {
    const { normalizeWhatsAppPhone } = await import('@/lib/domain/rules');
    if (!normalizeWhatsAppPhone(rawPhone)) {
      throw new HttpError(400, 'Nomor WhatsApp tidak valid. Contoh: 081234567890.');
    }
  }
  const verified = await verifyStoredProof(input.objectKey, cfg.maxProofBytes);
  const updated = (await rpc('submit_manual_transfer_proof', {
    p_user: actor.id,
    p_order: order.id,
    p_object_key: input.objectKey,
    p_mime_type: verified.mimeType,
    p_size_bytes: verified.sizeBytes,
    p_sender_name: input.senderName,
    p_sender_bank: input.senderBank,
    p_transfer_amount_claimed: input.transferAmountClaimed,
    p_transfer_date: input.transferDate,
    p_transfer_note: input.transferNote,
    p_max_attempts: cfg.maxAttempts,
    p_sender_phone: rawPhone,
  })) as Order;
  try {
    await notifyAdminsProofSubmitted(actor, updated, emailProvider);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'email.admin_alert_failed',
        orderId: updated.id,
        error: error instanceof Error ? error.message : 'unknown',
      }),
    );
  }
  return updated;
}

export async function getOrderProofAccess(
  actor: Actor,
  orderId: string,
  attemptId?: string | null,
) {
  const order: Order | null = maybe(
    await db().from('orders').select('*').eq('id', orderId).maybeSingle(),
  );
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const isAdmin = actor.roles.includes('admin');
  if (order.user_id !== actor.id && !isAdmin) {
    throw new HttpError(403, 'Anda tidak memiliki izin melihat bukti transfer ini.');
  }
  const attempts: ManualTransferProofAttempt[] = must(
    await db()
      .from('manual_transfer_proof_attempts')
      .select('*')
      .eq('order_id', order.id)
      .order('attempt_number', { ascending: false }),
  );
  const chosenAttempt = attemptId ? attempts.find((a) => a.id === attemptId) : null;
  const objectKey = chosenAttempt?.object_key ?? order.proof_object_key ?? null;
  const mimeType = chosenAttempt?.mime_type ?? order.proof_mime_type ?? null;
  const sizeBytes = chosenAttempt?.size_bytes ?? order.proof_size_bytes ?? null;
  const uploadedAt = chosenAttempt?.uploaded_at ?? order.proof_uploaded_at ?? null;
  if (!objectKey) throw new HttpError(404, 'Bukti transfer belum diunggah.');

  const url = await signedProofRead(objectKey, 180);
  return {
    url,
    expiresInSeconds: 180,
    mimeType,
    sizeBytes,
    uploadedAt,
    attempts: attempts.map((a) => ({
      id: a.id,
      attempt_number: a.attempt_number,
      mime_type: a.mime_type,
      size_bytes: a.size_bytes,
      sender_name: a.sender_name,
      sender_bank: a.sender_bank,
      transfer_amount_claimed: a.transfer_amount_claimed,
      transfer_date: a.transfer_date,
      uploaded_at: a.uploaded_at,
    })),
  };
}

export async function listManualTransfersForAdmin(
  actor: Actor,
  filters: { status?: string; q?: string } = {},
): Promise<AdminManualTransferRow[]> {
  requireAdmin(actor);
  let query = db()
    .from('orders')
    .select('*')
    .eq('payment_method', 'manual_transfer')
    .order('created_at', { ascending: false })
    .limit(100);
  if (
    filters.status &&
    ['awaiting_transfer', 'pending_verification', 'verified', 'rejected', 'expired'].includes(
      filters.status,
    )
  ) {
    query = query.eq('status', filters.status);
  }
  const orders: Order[] = must(await query);
  const userIds = Array.from(new Set(orders.map((o) => o.user_id)));
  const profiles = userIds.length
    ? must(await db().from('profiles').select('id,full_name').in('id', userIds))
    : [];
  const nameMap = new Map(profiles.map((p) => [p.id, p.full_name]));

  const rows: AdminManualTransferRow[] = orders.map((order) => ({
    ...order,
    learner_name: nameMap.get(order.user_id) || 'Peserta',
    learner_email: order.buyer_email || null,
  }));

  const search = (filters.q || '').trim().toLocaleLowerCase('id');
  if (!search) return rows;
  return rows.filter((row) =>
    [
      row.transfer_reference_code,
      row.id,
      row.learner_name,
      row.learner_email,
      row.course_title,
      row.sender_name,
      row.sender_bank,
      row.sender_phone,
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('id')
      .includes(search),
  );
}

async function deliverApprovalEmail(order: Order, emailProvider?: EmailProvider) {
  const buyer = await resolveBuyerContact(order);
  if (!buyer.email) {
    const updated = {
      approval_email_status: 'skipped' as EmailDeliveryStatus,
      approval_email_sent_at: null,
      approval_email_error: 'Alamat email peserta tidak tersedia.',
    };
    must(await db().from('orders').update(updated).eq('id', order.id));
    return { status: 'skipped' as const, reason: updated.approval_email_error };
  }
  const base = appUrl();
  const message = manualTransferApprovedEmail({
    to: buyer.email,
    learnerName: buyer.name,
    courseTitle: order.course_title,
    referenceCode: order.transfer_reference_code || order.id,
    amount: order.amount,
    courseUrl: `${base}/belajar/${order.course_id}`,
    dashboardUrl: `${base}/dashboard`,
    adminNote: order.review_note,
  });
  const result = await sendEmail(message, emailProvider);
  const mapped = mapEmailResultToStatus(result);
  must(
    await db()
      .from('orders')
      .update({
        approval_email_status: mapped.status,
        approval_email_sent_at: mapped.sentAt,
        approval_email_error: mapped.error,
      })
      .eq('id', order.id),
  );
  return result;
}

async function deliverRejectionEmail(order: Order, emailProvider?: EmailProvider) {
  const buyer = await resolveBuyerContact(order);
  if (!buyer.email) {
    const updated = {
      rejection_email_status: 'skipped' as EmailDeliveryStatus,
      rejection_email_sent_at: null,
      rejection_email_error: 'Alamat email peserta tidak tersedia.',
    };
    must(await db().from('orders').update(updated).eq('id', order.id));
    return { status: 'skipped' as const, reason: updated.rejection_email_error };
  }
  const base = appUrl();
  const message = manualTransferRejectedEmail({
    to: buyer.email,
    learnerName: buyer.name,
    courseTitle: order.course_title,
    referenceCode: order.transfer_reference_code || order.id,
    reason: order.rejection_reason || 'Bukti transfer belum dapat diverifikasi.',
    checkoutUrl: `${base}/checkout/${order.id}`,
    helpUrl: `${base}/informasi`,
  });
  const result = await sendEmail(message, emailProvider);
  const mapped = mapEmailResultToStatus(result);
  must(
    await db()
      .from('orders')
      .update({
        rejection_email_status: mapped.status,
        rejection_email_sent_at: mapped.sentAt,
        rejection_email_error: mapped.error,
      })
      .eq('id', order.id),
  );
  return result;
}

export async function verifyManualTransfer(
  actor: Actor,
  orderId: string,
  note = '',
  emailProvider?: EmailProvider,
) {
  requireAdmin(actor);
  const rpcResult = (await rpc('verify_manual_transfer_order', {
    p_actor: actor.id,
    p_order: orderId,
    p_note: note,
  })) as { order: Order; enrollment_id: string | null; already_verified: boolean };

  let emailResult: EmailSendResult | null = null;
  if (!rpcResult.already_verified || rpcResult.order.approval_email_status !== 'sent') {
    try {
      emailResult = await deliverApprovalEmail(rpcResult.order, emailProvider);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Pengiriman email gagal.';
      await db()
        .from('orders')
        .update({
          approval_email_status: 'failed',
          approval_email_error: message.slice(0, 500),
        })
        .eq('id', orderId);
      emailResult = { status: 'failed', error: message };
    }
  }
  const latest: Order = must(await db().from('orders').select('*').eq('id', orderId).single());
  return {
    order: latest,
    enrollmentId: rpcResult.enrollment_id,
    alreadyVerified: rpcResult.already_verified,
    email: emailResult,
  };
}

export async function rejectManualTransfer(
  actor: Actor,
  orderId: string,
  reason: string,
  note = '',
  emailProvider?: EmailProvider,
) {
  requireAdmin(actor);
  const updated = (await rpc('reject_manual_transfer_order', {
    p_actor: actor.id,
    p_order: orderId,
    p_reason: reason,
    p_note: note,
  })) as Order;

  let emailResult: EmailSendResult | null = null;
  try {
    emailResult = await deliverRejectionEmail(updated, emailProvider);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Pengiriman email gagal.';
    await db()
      .from('orders')
      .update({
        rejection_email_status: 'failed',
        rejection_email_error: message.slice(0, 500),
      })
      .eq('id', orderId);
    emailResult = { status: 'failed', error: message };
  }
  const latest: Order = must(await db().from('orders').select('*').eq('id', orderId).single());
  return { order: latest, email: emailResult };
}

export async function resendManualTransferEmail(
  actor: Actor,
  orderId: string,
  emailProvider?: EmailProvider,
) {
  requireAdmin(actor);
  const order: Order | null = maybe(
    await db().from('orders').select('*').eq('id', orderId).maybeSingle(),
  );
  if (!order || order.payment_method !== 'manual_transfer') {
    throw new HttpError(404, 'Pesanan transfer manual tidak ditemukan.');
  }
  let emailResult: EmailSendResult;
  if (order.status === 'verified') {
    emailResult = await deliverApprovalEmail(order, emailProvider);
  } else if (order.status === 'rejected') {
    emailResult = await deliverRejectionEmail(order, emailProvider);
  } else {
    throw new HttpError(
      400,
      'Email notifikasi hanya dapat dikirim ulang untuk pesanan terverifikasi atau ditolak.',
    );
  }
  must(
    await db()
      .from('audit_logs')
      .insert({
        actor_id: actor.id,
        action: 'manual_transfer.email_resent',
        entity_id: order.id,
        detail: { status: order.status, result: emailResult.status },
      }),
  );
  const latest: Order = must(await db().from('orders').select('*').eq('id', orderId).single());
  return { order: latest, email: emailResult };
}
