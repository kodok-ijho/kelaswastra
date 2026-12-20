import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
let pg: PGlite;
const admin = randomUUID(),
  teacher = randomUUID(),
  learner = randomUUID(),
  outsider = randomUUID();
async function sql<T>(text: string, args: unknown[] = []) {
  return (await pg.query<T>(text, args)).rows;
}
async function fixture() {
  const cid = (
    await sql<{ id: string }>("select kw_create_course($1,$2,'Kelas uji wastra') id", [
      admin,
      `uji-${randomUUID()}`,
    ])
  )[0].id;
  const vid = (
    await sql<{ id: string }>('select id from course_versions where course_id=$1', [cid])
  )[0].id;
  const aid = randomUUID();
  await sql(
    "insert into assets(id,course_id,owner_id,object_key,bucket_kind,kind,filename,content_type,size_bytes,duration_seconds,status) values($1,$2,$3,$4,'private','video','uji.mp4','video/mp4',100,100,'ready')",
    [aid, cid, admin, aid],
  );
  const category = (await sql<{ id: string }>('select id from categories limit 1'))[0].id;
  await sql('select kw_save_draft($1,$2,$3)', [
    admin,
    vid,
    JSON.stringify({
      title: 'Kelas uji wastra',
      subtitle: 'Uji pembelajaran',
      description: 'Deskripsi materi wastra untuk pengujian integrasi.',
      category_id: category,
      level: 'Pemula',
      outcomes: ['Mengenali bahan'],
      requirements: '',
      cover_url: 'https://assets.test/cover.jpg',
      modules: [
        {
          title: 'Dasar',
          position: 0,
          lessons: [
            {
              title: 'Video',
              kind: 'video',
              body: 'Catatan',
              video_asset_id: aid,
              position: 0,
              attachments: [],
            },
            {
              title: 'Bacaan',
              kind: 'reading',
              body: 'Materi bacaan pembelajaran.',
              video_asset_id: null,
              position: 1,
              attachments: [],
            },
          ],
        },
      ],
    }),
  ]);
  await sql('select kw_course_settings($1,$2,200000,30,$3,false)', [admin, cid, [teacher]]);
  await sql("select kw_version_action($1,$2,'submit','')", [teacher, vid]);
  await sql('select kw_publish($1,$2)', [admin, vid]);
  const lessons = await sql<{ id: string; kind: string }>(
    'select l.id,l.kind from lessons l join modules m on m.id=l.module_id where m.version_id=$1 order by l.position',
    [vid],
  );
  return { cid, vid, video: lessons[0].id, reading: lessons[1].id };
}
async function enroll(f: Awaited<ReturnType<typeof fixture>>, who = learner) {
  return (
    await sql<{ id: string }>('select kw_grant_enrollment($1,$2,$3,30,null,now()) id', [
      who,
      f.cid,
      f.vid,
    ])
  )[0].id;
}
async function completeVideo(lesson: string, who = learner) {
  const sid = (
    await sql<{ id: string }>(
      'insert into playback_sessions(user_id,lesson_id) values($1,$2) returning id',
      [who, lesson],
    )
  )[0].id;
  for (let i = 0; i < 5; i++) {
    await sql("update playback_sessions set last_seen=now()-interval '15 seconds' where id=$1", [
      sid,
    ]);
    await sql('select kw_record_progress($1,$2,$3,$4,$5,$5,false)', [
      who,
      sid,
      i + 1,
      i * 20,
      Math.min((i + 1) * 20, 90),
    ]);
  }
  return sid;
}
async function asUser(who: string, role = 'authenticated') {
  await pg.exec(`set role ${role}`);
  await sql("select set_config('request.jwt.claim.sub',$1,false)", [who]);
}
async function reset() {
  await pg.exec('reset role');
  await sql("select set_config('request.jwt.claim.sub','',false)");
}
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb not null default '{}');create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema public,auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`,
  );
  for (const file of (await readdir('supabase/migrations'))
    .filter((x) => x.endsWith('.sql'))
    .sort())
    await pg.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
  for (const [id, name] of [
    [admin, 'Admin'],
    [teacher, 'Pengajar'],
    [learner, 'Peserta'],
    [outsider, 'Orang lain'],
  ])
    await sql('insert into auth.users(id,raw_user_meta_data) values($1,$2)', [
      id,
      JSON.stringify({ full_name: name }),
    ]);
  await sql(
    "insert into user_roles(user_id,role) values($1,'admin'),($2,'instructor'),($3,'instructor')",
    [admin, teacher, outsider],
  );
});
afterAll(async () => {
  await pg?.close();
});
describe('database authorization and atomic workflows', () => {
  it('keeps RLS helpers outside public RPC while anonymous catalog access still works', async () => {
    const f = await fixture();
    const functions = await sql<{ name: string }>(
      "select p.proname as name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('kw_has_role','kw_can_edit','kw_has_access','kw_is_enrolled')",
    );
    expect(functions).toHaveLength(0);
    await asUser('', 'anon');
    try {
      expect(await sql('select id from courses where id=$1', [f.cid])).toHaveLength(1);
      expect(await sql('select id from categories')).toHaveLength(6);
      await expect(sql('select * from user_roles')).rejects.toThrow('permission denied');
    } finally {
      await reset();
    }
  });
  it('publishes only reviewed, complete courses; teachers cannot self-publish or edit live content', async () => {
    const f = await fixture();
    await expect(sql('select kw_publish($1,$2)', [teacher, f.vid])).rejects.toThrow('Hanya admin');
    await expect(sql('select kw_save_draft($1,$2,$3)', [teacher, f.vid, '{}'])).rejects.toThrow(
      'Hanya draf',
    );
    const draft = (
      await sql<{ id: string }>('select kw_clone_revision($1,$2) id', [teacher, f.cid])
    )[0].id;
    expect(draft).not.toBe(f.vid);
    await expect(sql('select kw_clone_revision($1,$2)', [outsider, f.cid])).rejects.toThrow(
      'Tidak berwenang',
    );
  });
  it('rejects incomplete course publication even when the actor is admin', async () => {
    const cid = (
      await sql<{ id: string }>("select kw_create_course($1,$2,'Kelas belum lengkap') id", [
        admin,
        `incomplete-${randomUUID()}`,
      ])
    )[0].id;
    const vid = (
      await sql<{ id: string }>('select id from course_versions where course_id=$1', [cid])
    )[0].id;
    await expect(sql('select kw_publish($1,$2)', [admin, vid])).rejects.toThrow('diajukan');
    await sql("select kw_version_action($1,$2,'submit','')", [admin, vid]);
    await expect(sql('select kw_publish($1,$2)', [admin, vid])).rejects.toThrow('Lengkapi');
    expect(
      (await sql<{ status: string }>('select status from courses where id=$1', [cid]))[0].status,
    ).toBe('draft');
  });
  it("learners cannot read another learner's order or enrollment", async () => {
    const f = await fixture();
    const eid = await enroll(f);
    const oid = randomUUID();
    await sql(
      "insert into orders(id,user_id,course_id,version_id,amount,course_title,partner_reference,expires_at) values($1,$2,$3,$4,200000,'Privat',$5,now()+interval '30 minutes')",
      [oid, learner, f.cid, f.vid, oid],
    );
    await asUser(outsider);
    try {
      expect(await sql('select * from orders where id=$1', [oid])).toHaveLength(0);
      expect(await sql('select * from enrollments where id=$1', [eid])).toHaveLength(0);
    } finally {
      await reset();
    }
  });
  it('anonymous catalog works but private lessons are protected; browser roles cannot grant access or roles', async () => {
    const f = await fixture();
    await asUser('', 'anon');
    try {
      expect((await sql('select * from courses')).length).toBeGreaterThan(0);
      expect((await sql('select * from lessons')).length).toBeGreaterThan(0);
      await expect(sql('select * from lesson_contents')).rejects.toThrow('permission denied');
    } finally {
      await reset();
    }
    await asUser(learner);
    try {
      expect(await sql('select * from lesson_contents where lesson_id=$1', [f.video])).toHaveLength(
        0,
      );
      await expect(
        sql("insert into user_roles(user_id,role) values($1,'admin')", [learner]),
      ).rejects.toThrow('permission denied');
      await expect(
        sql('select kw_grant_enrollment($1,$2,$3,null,null,now())', [learner, f.cid, f.vid]),
      ).rejects.toThrow('permission denied');
    } finally {
      await reset();
    }
    await enroll(f);
    await asUser(learner);
    try {
      expect(await sql('select * from lesson_contents where lesson_id=$1', [f.video])).toHaveLength(
        1,
      );
    } finally {
      await reset();
    }
  });
  it('expired and revoked enrollment cannot read private content or post progress', async () => {
    const f = await fixture();
    const eid = await enroll(f);
    await sql("update enrollments set expires_at=now()-interval '1 second' where id=$1", [eid]);
    await asUser(learner);
    try {
      expect(await sql('select * from lesson_contents where lesson_id=$1', [f.video])).toHaveLength(
        0,
      );
    } finally {
      await reset();
    }
    await expect(sql('select kw_complete_reading($1,$2)', [learner, f.reading])).rejects.toThrow(
      'tidak dapat diakses',
    );
    await sql('update enrollments set expires_at=null,revoked_at=now() where id=$1', [eid]);
    await expect(sql("select kw_request_certificate($1,$2,'')", [learner, f.cid])).rejects.toThrow(
      'tidak aktif',
    );
  });
  it('requires actual elapsed playback, deduplicates ranges and sequence replays', async () => {
    const f = await fixture();
    await enroll(f);
    const sid = (
      await sql<{ id: string }>(
        'insert into playback_sessions(user_id,lesson_id) values($1,$2) returning id',
        [learner, f.video],
      )
    )[0].id;
    await expect(
      sql('select kw_record_progress($1,$2,1,0,90,90,false)', [learner, sid]),
    ).rejects.toThrow('Rentang');
    await sql("update playback_sessions set last_seen=now()-interval '15 seconds' where id=$1", [
      sid,
    ]);
    await sql('select kw_record_progress($1,$2,1,0,20,20,false)', [learner, sid]);
    await sql('select kw_record_progress($1,$2,1,0,20,20,false)', [learner, sid]);
    await sql('select kw_record_progress($1,$2,2,0,0,0,true)', [learner, sid]);
    await sql("update playback_sessions set last_seen=now()-interval '15 seconds' where id=$1", [
      sid,
    ]);
    await sql('select kw_record_progress($1,$2,3,0,20,20,false)', [learner, sid]);
    const p = (
      await sql<{ watched_seconds: string; completed_at: string | null }>(
        'select watched_seconds,completed_at from lesson_progress where user_id=$1 and lesson_id=$2',
        [learner, f.video],
      )
    )[0];
    expect(Number(p.watched_seconds)).toBe(20);
    expect(p.completed_at).toBeNull();
    await expect(
      sql('select kw_record_progress($1,$2,4,20,25,25,false)', [outsider, sid]),
    ).rejects.toThrow('Sesi');
  });
  it('requires all lessons, routes review to assigned teachers, and keeps issued certificate after expiration', async () => {
    const f = await fixture();
    const eid = await enroll(f);
    await expect(sql("select kw_request_certificate($1,$2,'')", [learner, f.cid])).rejects.toThrow(
      'seluruh materi',
    );
    await completeVideo(f.video);
    await sql('select kw_complete_reading($1,$2)', [learner, f.reading]);
    const rid = (
      await sql<{ id: string }>("select kw_request_certificate($1,$2,'Catatan') id", [
        learner,
        f.cid,
      ])
    )[0].id;
    await expect(
      sql("select kw_review_certificate($1,$2,true,'')", [outsider, rid]),
    ).rejects.toThrow('Tidak berwenang');
    await expect(
      sql("select kw_review_certificate($1,$2,false,'')", [teacher, rid]),
    ).rejects.toThrow('Alasan');
    await sql("update enrollments set expires_at=now()-interval '1 day' where id=$1", [eid]);
    const code = (
      await sql<{ code: string }>("select kw_review_certificate($1,$2,true,'Selesai') code", [
        teacher,
        rid,
      ])
    )[0].code;
    expect(code).toBeTruthy();
    expect(await sql('select * from certificates where code=$1', [code])).toHaveLength(1);
  });
  it('duplicate and reordered payment notifications grant once, mismatch cannot grant, refund revokes access', async () => {
    const f = await fixture(),
      oid = randomUUID(),
      ref = `DOKU-${oid}`;
    await sql(
      "insert into orders(id,user_id,course_id,version_id,amount,access_days,course_title,partner_reference,provider_reference,expires_at) values($1,$2,$3,$4,200000,30,'Kelas uji',$5,$6,now()+interval '30 minutes')",
      [oid, outsider, f.cid, f.vid, oid, ref],
    );
    await expect(sql("select kw_apply_payment($1,$2,1,'paid',now())", [oid, ref])).rejects.toThrow(
      'nominal',
    );
    expect(await sql('select * from enrollments where course_id=$1', [f.cid])).toHaveLength(0);
    await sql("select kw_apply_payment($1,$2,200000,'paid',now())", [oid, ref]);
    await sql("select kw_apply_payment($1,$2,200000,'paid',now())", [oid, ref]);
    await sql("select kw_apply_payment($1,$2,200000,'expired',null)", [oid, ref]);
    expect(await sql('select * from enrollments where course_id=$1', [f.cid])).toHaveLength(1);
    expect(
      (await sql<{ status: string }>('select status from orders where id=$1', [oid]))[0].status,
    ).toBe('paid');
    expect(
      await sql("select * from payment_events where order_id=$1 and status='paid'", [oid]),
    ).toHaveLength(1);
    await sql("select kw_apply_payment($1,$2,200000,'refunded',null)", [oid, ref]);
    expect(
      (
        await sql<{ revoked_at: unknown }>(
          'select revoked_at from enrollments where course_id=$1',
          [f.cid],
        )
      )[0].revoked_at,
    ).toBeTruthy();
  });
  it('cannot approve a certificate after access has been revoked, even if all lessons were completed', async () => {
    const f = await fixture();
    const eid = await enroll(f);
    await completeVideo(f.video);
    await sql('select kw_complete_reading($1,$2)', [learner, f.reading]);
    const rid = (
      await sql<{ id: string }>("select kw_request_certificate($1,$2,'') id", [learner, f.cid])
    )[0].id;
    await sql('update enrollments set revoked_at=now() where id=$1', [eid]);
    await expect(
      sql("select kw_review_certificate($1,$2,true,'')", [teacher, rid]),
    ).rejects.toThrow('dicabut');
  });
  it('renewal preserves the original version and progress and late payments never shorten access', async () => {
    const f = await fixture();
    const eid = await enroll(f);
    await sql('select kw_complete_reading($1,$2)', [learner, f.reading]);
    const newVid = (
      await sql<{ id: string }>('select kw_clone_revision($1,$2) id', [teacher, f.cid])
    )[0].id;
    await sql("update enrollments set expires_at=now()-interval '1 second' where id=$1", [eid]);
    await sql('select kw_grant_enrollment($1,$2,$3,365,null,now())', [learner, f.cid, newVid]);
    await sql("select kw_grant_enrollment($1,$2,$3,1,null,now()-interval '1 day')", [
      learner,
      f.cid,
      newVid,
    ]);
    const e = (
      await sql<{ version_id: string; days: string }>(
        'select version_id,extract(epoch from expires_at-now())/86400 days from enrollments where id=$1',
        [eid],
      )
    )[0];
    expect(e.version_id).toBe(f.vid);
    expect(Number(e.days)).toBeGreaterThan(364);
    expect(
      await sql(
        'select * from lesson_progress where user_id=$1 and lesson_id=$2 and completed_at is not null',
        [learner, f.reading],
      ),
    ).toHaveLength(1);
  });
  it('paginates the complete certificate queue and restricts it to assigned reviewers', async () => {
    const f = await fixture();
    for (let i = 0; i < 27; i++) {
      const uid = randomUUID();
      await sql('insert into auth.users(id,raw_user_meta_data) values($1,$2)', [
        uid,
        JSON.stringify({ full_name: `Peserta antrean ${i}` }),
      ]);
      const eid = await enroll(f, uid);
      await sql(
        "insert into certificate_requests(enrollment_id,note,created_at) values($1,$2,'2000-01-01'::timestamptz + make_interval(secs => $3))",
        [eid, `antrean-${i}`, i],
      );
    }
    type Queue = {
      count: number;
      items: { id: string; note: string; total: number; completed: number }[];
    };
    const first = (await sql<{ q: Queue }>('select kw_certificate_queue($1,0) q', [teacher]))[0].q;
    const next = (await sql<{ q: Queue }>('select kw_certificate_queue($1,25) q', [teacher]))[0].q;
    expect(first.count).toBeGreaterThanOrEqual(27);
    expect(first.items).toHaveLength(25);
    expect(first.items[0].note).toBe('antrean-0');
    expect(first.items[0].total).toBe(2);
    expect(first.items[0].completed).toBe(0);
    expect(next.items.length).toBeGreaterThanOrEqual(2);
    expect(
      (await sql<{ q: Queue }>('select kw_certificate_queue($1,0) q', [outsider]))[0].q.count,
    ).toBe(0);
    await asUser(learner);
    try {
      await expect(sql('select kw_certificate_queue($1,0)', [admin])).rejects.toThrow(
        'permission denied',
      );
    } finally {
      await reset();
    }
  });
  it('publishing a revision upgrades active learners without certificates and preserves matching progress', async () => {
    const f = await fixture();
    await enroll(f, learner);
    await enroll(f, outsider);

    // Learner watches video + reading, stays active without certificate
    await completeVideo(f.video, learner);
    await sql('select kw_complete_reading($1,$2)', [learner, f.reading]);

    // Outsider completes course and submits pending certificate request (must stay pinned)
    await completeVideo(f.video, outsider);
    await sql('select kw_complete_reading($1,$2)', [outsider, f.reading]);
    await sql("select kw_request_certificate($1,$2,'Selesai')", [outsider, f.cid]);

    const newVid = (
      await sql<{ id: string }>('select kw_clone_revision($1,$2) id', [teacher, f.cid])
    )[0].id;
    await sql("select kw_version_action($1,$2,'submit','')", [teacher, newVid]);
    await sql('select kw_publish($1,$2)', [admin, newVid]);

    const upgraded = (
      await sql<{ version_id: string }>(
        'select version_id from enrollments where user_id=$1 and course_id=$2',
        [learner, f.cid],
      )
    )[0].version_id;
    const pinned = (
      await sql<{ version_id: string }>(
        'select version_id from enrollments where user_id=$1 and course_id=$2',
        [outsider, f.cid],
      )
    )[0].version_id;
    expect(upgraded).toBe(newVid);
    expect(pinned).toBe(f.vid);

    const newLessons = await sql<{ id: string; kind: string }>(
      'select l.id,l.kind from lessons l join modules m on m.id=l.module_id where m.version_id=$1 order by l.position',
      [newVid],
    );
    const copiedProgress = await sql<{ lesson_id: string; completed_at: string | null }>(
      'select lesson_id,completed_at from lesson_progress where user_id=$1 and lesson_id = any($2::uuid[])',
      [learner, newLessons.map((l) => l.id)],
    );
    expect(copiedProgress).toHaveLength(2);
    expect(copiedProgress.every((p) => p.completed_at !== null)).toBe(true);

    await asUser(learner);
    try {
      expect(
        await sql('select * from lesson_contents where lesson_id=$1', [newLessons[0].id]),
      ).toHaveLength(1);
    } finally {
      await reset();
    }
  });
  it('validates course discounts, computes effective price, and allows free enrollment during 100% promo only', async () => {
    const f = await fixture();
    const start = new Date(Date.now() - 60_000).toISOString();
    const end = new Date(Date.now() + 7 * 86_400_000).toISOString();

    await expect(
      sql('select kw_course_settings($1,$2,200000,30,$3,false,$4,$5,$6,$7,$8,$9)', [
        admin,
        f.cid,
        [teacher],
        'fixed_price',
        250000,
        'duration',
        7,
        start,
        end,
      ]),
    ).rejects.toThrow('lebih rendah');

    await sql('select kw_course_settings($1,$2,200000,30,$3,false,$4,$5,$6,$7,$8,$9)', [
      admin,
      f.cid,
      [teacher],
      'percent',
      25,
      'duration',
      7,
      start,
      end,
    ]);
    expect(
      (
        await sql<{ eff: number }>(
          'select kw_effective_price(c, now()) eff from courses c where id=$1',
          [f.cid],
        )
      )[0].eff,
    ).toBe(150000);
    await expect(sql('select kw_enroll_free($1,$2)', [learner, f.cid])).rejects.toThrow('gratis');

    await sql('select kw_course_settings($1,$2,200000,30,$3,false,$4,$5,$6,$7,$8,$9)', [
      admin,
      f.cid,
      [teacher],
      'fixed_price',
      0,
      'date_range',
      null,
      start,
      end,
    ]);
    expect(
      (
        await sql<{ eff: number }>(
          'select kw_effective_price(c, now()) eff from courses c where id=$1',
          [f.cid],
        )
      )[0].eff,
    ).toBe(0);
    const eid = (await sql<{ id: string }>('select kw_enroll_free($1,$2) id', [learner, f.cid]))[0]
      .id;
    expect(eid).toBeTruthy();

    const expiredStart = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const expiredEnd = new Date(Date.now() - 86_400_000).toISOString();
    await sql('select kw_course_settings($1,$2,200000,30,$3,false,$4,$5,$6,$7,$8,$9)', [
      admin,
      f.cid,
      [teacher],
      'percent',
      100,
      'date_range',
      null,
      expiredStart,
      expiredEnd,
    ]);
    expect(
      (
        await sql<{ eff: number }>(
          'select kw_effective_price(c, now()) eff from courses c where id=$1',
          [f.cid],
        )
      )[0].eff,
    ).toBe(200000);
  });
  it('enforces manual transfer proof lifecycle, duplicate-order guard, atomic verify/reject, idempotency, and RLS', async () => {
    const f = await fixture();
    const oid = randomUUID();
    const ref = `KW-20261220-${oid.slice(0, 6).toUpperCase()}`;
    await sql(
      "insert into orders(id,user_id,course_id,version_id,amount,access_days,course_title,payment_method,status,transfer_reference_code,buyer_email,partner_reference,expires_at) values($1,$2,$3,$4,200000,30,'Kelas uji wastra','manual_transfer','awaiting_transfer',$5,'peserta@example.test',$6,now()+interval '24 hours')",
      [oid, learner, f.cid, f.vid, ref, `MT-${oid}`],
    );

    await expect(
      sql(
        "insert into orders(id,user_id,course_id,version_id,amount,access_days,course_title,payment_method,status,transfer_reference_code,partner_reference,expires_at) values($1,$2,$3,$4,200000,30,'Kelas uji wastra','manual_transfer','awaiting_transfer',$5,$6,now()+interval '24 hours')",
        [randomUUID(), learner, f.cid, f.vid, `${ref}-DUP`, `MT-DUP-${oid}`],
      ),
    ).rejects.toThrow();

    await expect(
      sql(
        "select submit_manual_transfer_proof($1,$2,$3,'image/jpeg',12345,'Budi','BCA',200000,'2026-12-20','',5)",
        [outsider, oid, `payment-proofs/${outsider}/${oid}/1-a.jpg`],
      ),
    ).rejects.toThrow('tidak ditemukan');
    await expect(
      sql(
        "select submit_manual_transfer_proof($1,$2,$3,'image/jpeg',12345,'Budi','BCA',200000,'2026-12-20','',5)",
        [learner, oid, `payment-proofs/${outsider}/${oid}/1-spoof.jpg`],
      ),
    ).rejects.toThrow('tidak valid');

    const key1 = `payment-proofs/${learner}/${oid}/1-proof.jpg`;
    await sql(
      "select submit_manual_transfer_proof($1,$2,$3,'image/jpeg',204800,'Siti','BCA',200000,'2026-12-20','Transfer pagi',5)",
      [learner, oid, key1],
    );

    await expect(
      sql("select verify_manual_transfer_order($1,$2,'')", [teacher, oid]),
    ).rejects.toThrow('Hanya admin');
    await expect(
      sql("select reject_manual_transfer_order($1,$2,'Bukti buram','')", [learner, oid]),
    ).rejects.toThrow('Hanya admin');
    await expect(
      sql("select reject_manual_transfer_order($1,$2,'no','')", [admin, oid]),
    ).rejects.toThrow('minimal 5 karakter');

    await sql(
      "select reject_manual_transfer_order($1,$2,'Foto bukti transfer buram, nominal tidak terbaca','Cek ulang')",
      [admin, oid],
    );
    expect(
      await sql('select * from enrollments where user_id=$1 and course_id=$2', [learner, f.cid]),
    ).toHaveLength(0);

    const key2 = `payment-proofs/${learner}/${oid}/2-proof.pdf`;
    await sql(
      "select submit_manual_transfer_proof($1,$2,$3,'application/pdf',312000,'Siti','BCA',200000,'2026-12-20','Struk jelas',5)",
      [learner, oid, key2],
    );
    expect(
      await sql('select * from manual_transfer_proof_attempts where order_id=$1', [oid]),
    ).toHaveLength(2);

    await asUser(outsider);
    try {
      expect(
        await sql('select * from manual_transfer_proof_attempts where order_id=$1', [oid]),
      ).toHaveLength(0);
      await expect(
        sql("select verify_manual_transfer_order($1,$2,'')", [admin, oid]),
      ).rejects.toThrow('permission denied');
    } finally {
      await reset();
    }
    await asUser(learner);
    try {
      expect(
        await sql('select * from manual_transfer_proof_attempts where order_id=$1', [oid]),
      ).toHaveLength(2);
    } finally {
      await reset();
    }

    const firstVerify = (
      await sql<{ res: { already_verified: boolean; enrollment_id: string } }>(
        "select verify_manual_transfer_order($1,$2,'Mutasi BCA cocok') res",
        [admin, oid],
      )
    )[0].res;
    expect(firstVerify.already_verified).toBe(false);
    expect(firstVerify.enrollment_id).toBeTruthy();

    const secondVerify = (
      await sql<{ res: { already_verified: boolean; enrollment_id: string } }>(
        "select verify_manual_transfer_order($1,$2,'Klik ganda') res",
        [admin, oid],
      )
    )[0].res;
    expect(secondVerify.already_verified).toBe(true);
    expect(secondVerify.enrollment_id).toBe(firstVerify.enrollment_id);

    await asUser(learner);
    try {
      expect(await sql('select * from lesson_contents where lesson_id=$1', [f.video])).toHaveLength(
        1,
      );
    } finally {
      await reset();
    }

    const expiredOid = randomUUID();
    await sql(
      "insert into orders(id,user_id,course_id,version_id,amount,access_days,course_title,payment_method,status,transfer_reference_code,partner_reference,expires_at) values($1,$2,$3,$4,200000,30,'Kelas uji wastra','manual_transfer','awaiting_transfer',$5,$6,now()-interval '1 minute')",
      [
        expiredOid,
        outsider,
        f.cid,
        f.vid,
        `KW-EXP-${expiredOid.slice(0, 6)}`,
        `MT-EXP-${expiredOid}`,
      ],
    );
    await expect(
      sql(
        "select submit_manual_transfer_proof($1,$2,$3,'image/png',50000,'Adi','BRI',200000,'2026-12-20','',5)",
        [outsider, expiredOid, `payment-proofs/${outsider}/${expiredOid}/1-exp.png`],
      ),
    ).rejects.toThrow('Batas waktu');
  });
  it('auto-activates pre-approved email course grants on first login and immediately for existing users', async () => {
    const f = await fixture();
    const queued = (
      await sql<{ res: { status: string } }>(
        "select kw_grant_course_by_email($1,'CalonPembeli@Example.Test',$2,'Pembeli awal') res",
        [admin, f.cid],
      )
    )[0].res;
    expect(queued.status).toBe('queued_for_first_login');

    const newUid = randomUUID();
    await sql('insert into auth.users(id,raw_user_meta_data) values($1,$2)', [
      newUid,
      JSON.stringify({ full_name: 'Calon Pembeli', email: 'calonpembeli@example.test' }),
    ]);

    const enrolled = await sql<{ version_id: string; revoked_at: unknown }>(
      'select version_id,revoked_at from enrollments where user_id=$1 and course_id=$2',
      [newUid, f.cid],
    );
    expect(enrolled).toHaveLength(1);
    expect(enrolled[0].version_id).toBe(f.vid);
    expect(enrolled[0].revoked_at).toBeNull();

    const grant = (
      await sql<{ claimed_user_id: string | null; claimed_at: unknown }>(
        "select claimed_user_id,claimed_at from pending_course_grants where email='calonpembeli@example.test' and course_id=$1",
        [f.cid],
      )
    )[0];
    expect(grant.claimed_user_id).toBe(newUid);
    expect(grant.claimed_at).toBeTruthy();
  });
});
