import 'server-only';
import { cache } from 'react';
import { configured } from './config';
import { db, must, sessionClient } from './supabase';
import type { Actor, Role } from '../types';
import { redirect } from 'next/navigation';
export const currentActor = cache(async (): Promise<Actor | null> => {
  if (!configured()) return null;
  const supabase = await sessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.identities?.some((identity) => identity.provider === 'google')) return null;
  const [p, r] = await Promise.all([
    db().from('profiles').select('id,full_name,avatar_url').eq('id', user.id).single(),
    db().from('user_roles').select('role').eq('user_id', user.id),
  ]);
  const profile = must(p);
  return {
    ...profile,
    email: user.email || null,
    roles: must(r).map((x) => x.role as Role),
  };
});
export async function requireActor() {
  const actor = await currentActor();
  if (!actor) throw new HttpError(401, 'Silakan masuk dengan Google terlebih dahulu.');
  return actor;
}
export async function requirePageActor(next = '/dashboard') {
  const actor = await currentActor();
  if (!actor) redirect(`/masuk?next=${encodeURIComponent(next)}`);
  return actor;
}
export function requireAdmin(actor: Actor) {
  if (!actor.roles.includes('admin'))
    throw new HttpError(403, 'Hanya admin yang dapat melakukan tindakan ini.');
}
export async function canEdit(actor: Actor, courseId: string) {
  if (actor.roles.includes('admin')) return true;
  if (!actor.roles.includes('instructor')) return false;
  const { data } = await db()
    .from('course_instructors')
    .select('course_id')
    .eq('course_id', courseId)
    .eq('user_id', actor.id)
    .maybeSingle();
  return !!data;
}
export async function requireEditor(actor: Actor, courseId: string) {
  if (!(await canEdit(actor, courseId)))
    throw new HttpError(403, 'Kelas ini tidak ditugaskan kepada Anda.');
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
