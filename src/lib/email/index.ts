import { NoopEmailProvider, ResendEmailProvider } from './resend';
import { SmtpEmailProvider, type SmtpConfig } from './smtp';
import type { EmailMessage, EmailProvider, EmailSendResult } from './types';

export type { EmailMessage, EmailProvider, EmailSendResult } from './types';
export type { SmtpConfig } from './smtp';
export { SmtpEmailProvider } from './smtp';
export {
  manualTransferAdminAlertEmail,
  manualTransferApprovedEmail,
  manualTransferRejectedEmail,
} from './templates';

function readSmtpConfig(): SmtpConfig | null {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!user || !pass) return null;

  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const parsedPort = Number(process.env.SMTP_PORT || '465');
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const rawSecure = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure =
    rawSecure === 'true' ? true : rawSecure === 'false' ? false : port === 465;
  const from = (process.env.EMAIL_FROM || '').trim() || `KelasWastra <${user}>`;
  const replyTo = (process.env.EMAIL_REPLY_TO || '').trim() || undefined;

  return { host, port, secure, user, pass, from, replyTo };
}

export function resolveEmailProvider(): EmailProvider {
  const explicitProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();
  const replyTo = (process.env.EMAIL_REPLY_TO || '').trim() || undefined;
  const smtp = readSmtpConfig();

  if (explicitProvider === 'gmail' || explicitProvider === 'smtp') {
    if (smtp) return new SmtpEmailProvider(smtp);
    return new NoopEmailProvider('Konfigurasi SMTP_USER atau SMTP_PASS belum diisi.');
  }

  if (explicitProvider === 'resend') {
    if (resendKey && from) return new ResendEmailProvider(resendKey, from, fetch, replyTo);
    return new NoopEmailProvider('Konfigurasi RESEND_API_KEY atau EMAIL_FROM belum diisi.');
  }

  if (smtp) return new SmtpEmailProvider(smtp);
  if (resendKey && from) return new ResendEmailProvider(resendKey, from, fetch, replyTo);

  return new NoopEmailProvider('Konfigurasi layanan email (SMTP atau Resend) belum diisi.');
}

export async function sendEmail(
  message: EmailMessage,
  provider?: EmailProvider,
): Promise<EmailSendResult> {
  const active = provider ?? resolveEmailProvider();
  const result = await active.send(message);
  if (result.status === 'failed') {
    console.error(
      JSON.stringify({
        event: 'email.failed',
        to: message.to,
        subject: message.subject,
        error: result.error,
      }),
    );
  }
  return result;
}
