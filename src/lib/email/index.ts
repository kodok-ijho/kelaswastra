import { NoopEmailProvider, ResendEmailProvider } from './resend';
import type { EmailMessage, EmailProvider, EmailSendResult } from './types';

export type { EmailMessage, EmailProvider, EmailSendResult } from './types';
export {
  manualTransferAdminAlertEmail,
  manualTransferApprovedEmail,
  manualTransferRejectedEmail,
} from './templates';

export function resolveEmailProvider(): EmailProvider {
  const provider = (process.env.EMAIL_PROVIDER || 'resend').trim().toLowerCase();
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || '').trim();

  if (provider === 'resend' && apiKey && from) {
    return new ResendEmailProvider(apiKey, from);
  }
  return new NoopEmailProvider('Konfigurasi RESEND_API_KEY atau EMAIL_FROM belum diisi.');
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
