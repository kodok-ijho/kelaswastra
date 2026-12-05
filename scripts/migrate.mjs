import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di .env.local');
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('select pg_advisory_lock(872136441)');
  await client.query(
    'create table if not exists public.kw_schema_migrations(name text primary key,checksum text not null,applied_at timestamptz not null default now())',
  );
  await client.query(
    'alter table public.kw_schema_migrations enable row level security;revoke all on public.kw_schema_migrations from public,anon,authenticated',
  );
  for (const name of (await readdir(new URL('../supabase/migrations/', import.meta.url)))
    .filter((x) => x.endsWith('.sql'))
    .sort()) {
    const source = await readFile(
      new URL(`../supabase/migrations/${name}`, import.meta.url),
      'utf8',
    );
    const checksum = createHash('sha256').update(source).digest('hex');
    const applied = await client.query(
      'select checksum from public.kw_schema_migrations where name=$1',
      [name],
    );
    if (applied.rows.length) {
      if (applied.rows[0].checksum !== checksum)
        throw new Error(`Checksum migrasi berubah: ${name}`);
      console.log(`Lewati ${name} (sudah diterapkan)`);
      continue;
    }
    await client.query('begin');
    try {
      await client.query(source.replace(/^\s*begin;/i, '').replace(/commit;\s*$/i, ''));
      await client.query('insert into public.kw_schema_migrations(name,checksum) values($1,$2)', [
        name,
        checksum,
      ]);
      await client.query('commit');
      console.log(`Diterapkan ${name}`);
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  }
} finally {
  await client.query('select pg_advisory_unlock(872136441)');
  await client.end();
}
