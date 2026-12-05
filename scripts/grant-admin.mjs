import { createClient } from '@supabase/supabase-js';
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes('@'))
  throw new Error('Jalankan: npm run admin:grant -- email-google-pengelola');
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error('Lengkapi konfigurasi Supabase di .env.local');
const client = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
let found = null;
for (let page = 1; page <= 10000; page++) {
  const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
  if (error) throw error;
  found = data.users.find((u) => u.email?.toLowerCase() === email);
  if (found || data.users.length < 100) break;
}
if (!found)
  throw new Error('Akun belum ditemukan. Masuk menggunakan Google di aplikasi terlebih dahulu.');
if (!found.identities?.some((i) => i.provider === 'google'))
  throw new Error('Gunakan akun yang terhubung dengan Google.');
const { error } = await client.from('user_roles').upsert({ user_id: found.id, role: 'admin' });
if (error) throw error;
const audit = await client
  .from('audit_logs')
  .insert({ actor_id: found.id, action: 'admin.bootstrapped', entity_id: found.id });
if (audit.error) throw audit.error;
console.log(
  `Peran admin diberikan untuk akun ${found.id}. Keluar lalu masuk kembali untuk membuka dashboard admin.`,
);
