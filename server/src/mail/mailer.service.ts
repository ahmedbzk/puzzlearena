import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

type Purpose = 'verify' | 'reset';

const TEXT: Record<'tr' | 'en', Record<Purpose, { subject: string; line: string }>> = {
  tr: {
    verify: { subject: 'PuzzleArena e-posta onay kodun', line: 'E-posta adresini onaylamak için bu kodu oyuna yaz:' },
    reset: { subject: 'PuzzleArena şifre sıfırlama kodun', line: 'Yeni şifre belirlemek için bu kodu oyuna yaz:' },
  },
  en: {
    verify: { subject: 'Your PuzzleArena e-mail code', line: 'Type this code in the game to confirm your e-mail address:' },
    reset: { subject: 'Your PuzzleArena password reset code', line: 'Type this code in the game to set a new password:' },
  },
};

/**
 * Sends the one-time codes. SMTP comes from the server's .env (SMTP_HOST, SMTP_PORT, SMTP_USER,
 * SMTP_PASS, MAIL_FROM), never from the repository. Without it the code is only written to the
 * server log, so everything can be tried before a mail provider is chosen.
 */
@Injectable()
export class MailerService {
  private log = new Logger('Mail');
  private transport: nodemailer.Transporter | null = null;

  constructor() {
    const host = process.env.SMTP_HOST;
    if (host && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT ?? 587);
      this.transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
    }
  }

  get enabled(): boolean {
    return !!this.transport;
  }

  async sendCode(to: string, code: string, purpose: Purpose, lang: string): Promise<void> {
    const t = TEXT[lang === 'tr' ? 'tr' : 'en'][purpose];
    if (!this.transport) {
      // No provider yet: the code goes to the log only (never to the client).
      this.log.warn(`[SMTP yok] ${purpose} kodu ${maskEmail(to)} için: ${code}`);
      return;
    }
    const text = `${t.line}\n\n${code}\n\n${lang === 'tr' ? 'Kod 15 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say.' : 'The code is valid for 15 minutes. If you did not ask for it, ignore this e-mail.'}`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2937"><p>${t.line}</p><p style="font-size:30px;font-weight:bold;letter-spacing:6px">${code}</p><p style="color:#6b7280;font-size:13px">${lang === 'tr' ? 'Kod 15 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say.' : 'The code is valid for 15 minutes. If you did not ask for it, ignore this e-mail.'}</p></div>`;
    try {
      await this.transport.sendMail({ from: process.env.MAIL_FROM ?? process.env.SMTP_USER, to, subject: t.subject, text, html });
    } catch (e) {
      this.log.error(`E-posta gönderilemedi (${maskEmail(to)}): ${(e as Error).message}`);
      throw e;
    }
  }
}

/** a***@gmail.com: enough to find the line in the log, not the whole address. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}***@${domain ?? ''}`;
}
