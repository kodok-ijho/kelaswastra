import 'server-only';
import { db, must } from './supabase';
import { modulesFor, progressFor } from './data';
import type { Enrollment, Actor, Profile, Version } from '../types';
export async function staffParticipants(actor: Actor, courseIds: string[]) {
  if (!courseIds.length) return [];
  const enrollments: Enrollment[] = must(
    await db()
      .from('enrollments')
      .select('*')
      .in('course_id', courseIds)
      .order('started_at', { ascending: false })
      .limit(100),
  );
  return Promise.all(
    enrollments.map(async (e) => {
      const profile: Profile = must(
        await db().from('profiles').select('id,full_name,avatar_url').eq('id', e.user_id).single(),
      );
      const version: Version = must(
        await db().from('course_versions').select('*').eq('id', e.version_id).single(),
      );
      const modules = await modulesFor(e.version_id);
      const lessons = modules.flatMap((m) => m.lessons);
      const progress = await progressFor(
        e.user_id,
        lessons.map((l) => l.id),
      );
      return {
        enrollment: e,
        profile,
        version,
        total: lessons.length,
        completed: progress.filter((p) => p.completed_at).length,
      };
    }),
  );
}
export async function instructorProfiles(): Promise<Profile[]> {
  const roles = must(await db().from('user_roles').select('user_id'));
  const ids = [...new Set(roles.map((r) => r.user_id))];
  return ids.length
    ? must(
        await db()
          .from('profiles')
          .select('id,full_name,avatar_url')
          .in('id', ids)
          .order('full_name'),
      )
    : [];
}

export type ReviewQueue = {
  count: number;
  items: {
    id: string;
    note: string;
    created_at: string;
    learner_name: string;
    course_title: string;
    revoked_at: string | null;
    total: number;
    completed: number;
  }[];
};
export async function certificateQueue(actor: Actor, page: number): Promise<ReviewQueue> {
  return must(
    await db().rpc('kw_certificate_queue', { p_actor: actor.id, p_offset: page * 25 }),
  ) as ReviewQueue;
}
