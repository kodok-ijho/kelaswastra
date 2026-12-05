import 'server-only';
export const configured = () =>
  !!(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Konfigurasi ${name} belum tersedia`);
  return value;
}
export function appUrl() {
  return new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').origin;
}
