import type { EmailMessage, EmailProvider, EmailSendResult } from './types';

export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly replyTo?: string,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    try {
      const response = await this.fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          ...(this.replyTo ? { reply_to: this.replyTo } : {}),
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };
      if (!response.ok) {
        return {
          status: 'failed',
          error: payload.message || `Resend HTTP ${response.status}`,
        };
      }
      return { status: 'sent', messageId: payload.id };
    } catch (error) {
      return {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Gagal menghubungi layanan email.',
      };
    }
  }
}

export class NoopEmailProvider implements EmailProvider {
  constructor(private readonly reason: string) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    console.info(
      JSON.stringify({
        event: 'email.skipped',
        reason: this.reason,
        to: message.to,
        subject: message.subject,
      }),
    );
    return { status: 'skipped', reason: this.reason };
  }
}
