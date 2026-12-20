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
  return new URL(
    process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  ).origin;
}
export function dokuConfigured() {
  return Boolean(
    process.env.DOKU_CLIENT_ID &&
    process.env.DOKU_CLIENT_SECRET &&
    process.env.DOKU_PRIVATE_KEY &&
    process.env.DOKU_MERCHANT_ID &&
    process.env.DOKU_TERMINAL_ID &&
    process.env.DOKU_POSTAL_CODE,
  );
}
export type ManualTransferConfig = {
  enabled: boolean;
  configured: boolean;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  expiryHours: number;
  maxProofMb: number;
  maxProofBytes: number;
  maxAttempts: number;
};
export function manualTransferConfig(): ManualTransferConfig {
  const bankName = (process.env.MANUAL_TRANSFER_BANK_NAME || '').trim();
  const accountNumber = (process.env.MANUAL_TRANSFER_ACCOUNT_NUMBER || '').trim();
  const accountHolder = (process.env.MANUAL_TRANSFER_ACCOUNT_HOLDER || '').trim();
  const rawEnabled = (process.env.MANUAL_TRANSFER_ENABLED || '').trim().toLowerCase();
  const hasBank = Boolean(bankName && accountNumber && accountHolder);
  const enabled = rawEnabled === 'false' ? false : rawEnabled === 'true' ? true : hasBank;
  const expiryHours = Math.max(
    1,
    Math.min(168, Math.floor(Number(process.env.MANUAL_TRANSFER_EXPIRY_HOURS) || 24)),
  );
  const maxProofMb = Math.max(
    1,
    Math.min(20, Math.floor(Number(process.env.MANUAL_TRANSFER_MAX_PROOF_MB) || 5)),
  );
  const maxAttempts = Math.max(
    1,
    Math.min(10, Math.floor(Number(process.env.MANUAL_TRANSFER_MAX_ATTEMPTS) || 5)),
  );
  return {
    enabled,
    configured: enabled && hasBank,
    bankName,
    accountNumber,
    accountHolder,
    expiryHours,
    maxProofMb,
    maxProofBytes: maxProofMb * 1024 * 1024,
    maxAttempts,
  };
}
