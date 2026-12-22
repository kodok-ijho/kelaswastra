import nodemailer, { type Transporter } from 'nodemailer';
import type { EmailMessage, EmailProvider, EmailSendResult } from './types';

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo?: string;
};

export function createSmtpTransporter(config: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass.replace(/\s+/g, ''),
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export class SmtpEmailProvider implements EmailProvider {
  private readonly transporter: Transporter;

  constructor(
    private readonly config: SmtpConfig,
    transporter?: Transporter,
  ) {
    this.transporter = transporter ?? createSmtpTransporter(config);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    try {
      const info = await this.transporter.sendMail({
        from: this.config.from,
        to: message.to,
        ...(this.config.replyTo ? { replyTo: this.config.replyTo } : {}),
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      return { status: 'sent', messageId: info?.messageId };
    } catch (error) {
      return {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Gagal mengirim email lewat SMTP.',
      };
    }
  }
}
