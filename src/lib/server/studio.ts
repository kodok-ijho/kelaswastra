import 'server-only';
import { z } from 'zod';
import { db, must } from './supabase';
import { requireAdmin, requireEditor, HttpError } from './auth';
import { rpc } from './http';
import { publicUrl } from './storage';
import type { Actor, Asset } from '../types';
import { modulesFor } from './data';
const uuid = z.string().uuid();
const lesson = z.object({
  title: z.string().trim().min(1).max(180),
  kind: z.enum(['video', 'reading']),
  body: z.string().max(100000).default(''),
  video_asset_id: uuid.nullable().default(null),
  position: z.number().int().min(0).max(500),
  attachments: z.array(uuid).max(15).default([]),
});
const draft = z.object({
  title: z.string().trim().min(3).max(180),
  subtitle: z.string().max(300),
  description: z.string().max(10000),
  category_id: uuid.nullable(),
  level: z.enum(['Pemula', 'Menengah', 'Lanjutan', 'Semua tingkat']),
  outcomes: z.array(z.string().min(1).max(250)).max(20),
  requirements: z.string().max(3000),
  cover_url: z.string().url().or(z.literal('')).nullable(),
  modules: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(180),
        position: z.number().int().min(0).max(100),
        lessons: z.array(lesson).max(100),
      }),
    )
    .max(50),
});
export async function studioCourse(actor: Actor, id: string) {
  await requireEditor(actor, id);
  const course = must(await db().from('courses').select('*').eq('id', id).single());
  const versions = must(
    await db()
      .from('course_versions')
      .select('*')
      .eq('course_id', id)
      .order('created_at', { ascending: false }),
  );
  const version =
    versions.find((v) => v.status === 'draft' || v.status === 'submitted') || versions[0];
  const modules = await modulesFor(version.id);
  const ids = modules.flatMap((m) => m.lessons.map((l) => l.id));
  const contents = ids.length
    ? must(await db().from('lesson_contents').select('*').in('lesson_id', ids))
    : [];
  const attachments = ids.length
    ? must(await db().from('lesson_attachments').select('*').in('lesson_id', ids))
    : [];
  const assets = must(
    await db()
      .from('assets')
      .select('*')
      .eq('course_id', id)
      .eq('status', 'ready')
      .order('created_at', { ascending: false }),
  );
  const assignments = must(
    await db().from('course_instructors').select('user_id').eq('course_id', id),
  );
  return {
    course,
    version,
    assets: assets.map((a) => ({ ...a, url: a.kind === 'cover' ? publicUrl(a.object_key) : null })),
    assignments: assignments.map((a) => a.user_id),
    modules: modules.map((m) => ({
      ...m,
      lessons: m.lessons.map((l) => ({
        ...l,
        ...contents.find((c) => c.lesson_id === l.id),
        attachments: attachments.filter((a) => a.lesson_id === l.id).map((a) => a.asset_id),
      })),
    })),
  };
}
export async function studioAction(actor: Actor, input: unknown) {
  const data = z.object({ action: z.string() }).passthrough().parse(input);
  if (data.action === 'create') {
    requireAdmin(actor);
    const value = z
      .object({
        title: z.string().trim().min(3).max(180),
        slug: z
          .string()
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
          .max(100),
      })
      .parse(data);
    return {
      courseId: await rpc('kw_create_course', {
        p_actor: actor.id,
        p_slug: value.slug,
        p_title: value.title,
      }),
    };
  }
  if (data.action === 'save') {
    const value = z.object({ versionId: uuid, data: draft }).parse(data);
    const version = must(
      await db()
        .from('course_versions')
        .select('course_id,status')
        .eq('id', value.versionId)
        .single(),
    );
    await requireEditor(actor, version.course_id);
    if (value.data.cover_url) {
      const assets: Asset[] = must(
        await db()
          .from('assets')
          .select('*')
          .eq('course_id', version.course_id)
          .eq('kind', 'cover')
          .eq('status', 'ready'),
      );
      if (!assets.some((a) => publicUrl(a.object_key) === value.data.cover_url))
        throw new HttpError(400, 'Gunakan sampul yang diunggah untuk kelas ini.');
    }
    await rpc('kw_save_draft', {
      p_actor: actor.id,
      p_version: value.versionId,
      p_data: value.data,
    });
    return { ok: true };
  }
  if (['submit', 'return', 'publish'].includes(data.action)) {
    const value = z.object({ versionId: uuid, note: z.string().max(3000).default('') }).parse(data);
    const version = must(
      await db().from('course_versions').select('course_id').eq('id', value.versionId).single(),
    );
    await requireEditor(actor, version.course_id);
    if (data.action === 'publish') {
      requireAdmin(actor);
      await rpc('kw_publish', { p_actor: actor.id, p_version: value.versionId });
    } else
      await rpc('kw_version_action', {
        p_actor: actor.id,
        p_version: value.versionId,
        p_action: data.action,
        p_note: value.note,
      });
    return { ok: true };
  }
  if (data.action === 'revision') {
    const value = z.object({ courseId: uuid }).parse(data);
    await requireEditor(actor, value.courseId);
    return {
      versionId: await rpc('kw_clone_revision', { p_actor: actor.id, p_course: value.courseId }),
    };
  }
  if (data.action === 'settings') {
    requireAdmin(actor);
    const value = z
      .object({
        courseId: uuid,
        price: z.number().int().min(0).max(100000000),
        accessDays: z.number().int().min(1).max(3650).nullable(),
        instructors: z.array(uuid).max(20),
        archived: z.boolean(),
        discount: z
          .object({
            type: z.enum(['percent', 'fixed_price']),
            value: z.number().int().min(0).max(100000000),
            periodMode: z.enum(['duration', 'date_range']),
            durationDays: z.number().int().min(1).max(3650).nullable().optional(),
            startDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .nullable()
              .optional(),
            endDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .nullable()
              .optional(),
            resetDuration: z.boolean().optional(),
          })
          .nullable()
          .optional(),
      })
      .parse(data);

    let discountType: 'percent' | 'fixed_price' | null = null;
    let discountValue: number | null = null;
    let discountPeriodMode: 'duration' | 'date_range' | null = null;
    let discountDurationDays: number | null = null;
    let discountStartsAt: string | null = null;
    let discountEndsAt: string | null = null;

    if (value.discount) {
      if (value.price <= 0)
        throw new HttpError(400, 'Diskon hanya berlaku untuk kelas berbayar (harga di atas Rp 0).');
      if (value.discount.type === 'percent') {
        if (value.discount.value < 1 || value.discount.value > 100)
          throw new HttpError(400, 'Persentase diskon harus antara 1% sampai 100%.');
      } else if (value.discount.value < 0 || value.discount.value >= value.price) {
        throw new HttpError(400, 'Harga diskon harus lebih rendah dari harga normal.');
      }

      discountType = value.discount.type;
      discountValue = value.discount.value;
      discountPeriodMode = value.discount.periodMode;

      if (value.discount.periodMode === 'duration') {
        const days = value.discount.durationDays ?? null;
        if (!days || days < 1 || days > 3650)
          throw new HttpError(400, 'Durasi diskon harus antara 1 sampai 3650 hari.');
        discountDurationDays = days;
        const current = must(
          await db()
            .from('courses')
            .select(
              'discount_period_mode,discount_duration_days,discount_starts_at,discount_ends_at',
            )
            .eq('id', value.courseId)
            .single(),
        );
        const keepExisting =
          !value.discount.resetDuration &&
          current.discount_period_mode === 'duration' &&
          current.discount_duration_days === days &&
          current.discount_starts_at &&
          current.discount_ends_at;
        if (keepExisting) {
          discountStartsAt = current.discount_starts_at;
          discountEndsAt = current.discount_ends_at;
        } else {
          const start = Date.now();
          discountStartsAt = new Date(start).toISOString();
          discountEndsAt = new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
        }
      } else {
        const startDate = value.discount.startDate;
        const endDate = value.discount.endDate;
        if (!startDate || !endDate)
          throw new HttpError(400, 'Isi tanggal mulai dan tanggal berakhir diskon.');
        const startMs = Date.parse(`${startDate}T00:00:00+07:00`);
        const endMs = Date.parse(`${endDate}T23:59:59+07:00`);
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs)
          throw new HttpError(
            400,
            'Tanggal berakhir harus sama dengan atau setelah tanggal mulai.',
          );
        discountStartsAt = new Date(startMs).toISOString();
        discountEndsAt = new Date(endMs).toISOString();
      }
    }

    await rpc('kw_course_settings', {
      p_actor: actor.id,
      p_course: value.courseId,
      p_price: value.price,
      p_days: value.accessDays,
      p_instructors: value.instructors,
      p_archived: value.archived,
      p_discount_type: discountType,
      p_discount_value: discountValue,
      p_discount_period_mode: discountPeriodMode,
      p_discount_duration_days: discountDurationDays,
      p_discount_starts_at: discountStartsAt,
      p_discount_ends_at: discountEndsAt,
    });
    return { ok: true };
  }
  if (data.action === 'category') {
    requireAdmin(actor);
    const value = z
      .object({
        id: uuid.optional(),
        name: z.string().trim().min(2).max(80),
        slug: z
          .string()
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
          .max(80),
      })
      .parse(data);
    if (value.id)
      must(
        await db()
          .from('categories')
          .update({ name: value.name, slug: value.slug })
          .eq('id', value.id),
      );
    else must(await db().from('categories').insert({ name: value.name, slug: value.slug }));
    must(
      await db()
        .from('audit_logs')
        .insert({ actor_id: actor.id, action: 'category.saved', entity_id: value.id || null }),
    );
    return { ok: true };
  }
  if (data.action === 'category_delete') {
    requireAdmin(actor);
    const value = z.object({ id: uuid }).parse(data);
    const existing = must(
      await db().from('categories').select('id,name,slug').eq('id', value.id).maybeSingle(),
    );
    if (!existing) throw new HttpError(404, 'Kategori tidak ditemukan.');
    const refs = must(
      await db().from('course_versions').select('id').eq('category_id', value.id).limit(1),
    );
    if (refs.length)
      throw new HttpError(
        409,
        'Kategori masih dipakai oleh kelas atau versi kelas sebelumnya. Pindahkan kategori kelas terlebih dahulu sebelum menghapus.',
      );
    must(await db().from('categories').delete().eq('id', value.id));
    must(
      await db()
        .from('audit_logs')
        .insert({
          actor_id: actor.id,
          action: 'category.deleted',
          entity_id: value.id,
          detail: { name: existing.name, slug: existing.slug },
        }),
    );
    return { ok: true };
  }
  if (data.action === 'instructor') {
    requireAdmin(actor);
    const value = z.object({ userId: uuid, enabled: z.boolean() }).parse(data);
    if (value.enabled)
      must(await db().from('user_roles').upsert({ user_id: value.userId, role: 'instructor' }));
    else {
      const assignments = must(
        await db().from('course_instructors').select('course_id').eq('user_id', value.userId),
      );
      if (assignments.length)
        throw new HttpError(400, 'Lepaskan penugasan kelas sebelum mencabut peran pengajar.');
      must(
        await db().from('user_roles').delete().eq('user_id', value.userId).eq('role', 'instructor'),
      );
    }
    must(
      await db()
        .from('audit_logs')
        .insert({
          actor_id: actor.id,
          action: value.enabled ? 'instructor.granted' : 'instructor.revoked',
          entity_id: value.userId,
        }),
    );
    return { ok: true };
  }
  if (data.action === 'revoke') {
    requireAdmin(actor);
    const value = z
      .object({ enrollmentId: uuid, note: z.string().trim().min(3).max(1000) })
      .parse(data);
    must(
      await db()
        .from('enrollments')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', value.enrollmentId),
    );
    must(
      await db()
        .from('audit_logs')
        .insert({
          actor_id: actor.id,
          action: 'enrollment.revoked',
          entity_id: value.enrollmentId,
          detail: { note: value.note },
        }),
    );
    return { ok: true };
  }
  throw new HttpError(400, 'Tindakan tidak dikenal.');
}
