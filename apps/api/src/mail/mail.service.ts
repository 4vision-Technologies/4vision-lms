import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

export type InviteMailInput = {
  fullName: string;
  email: string;
  accountType: string;
  invitationLink: string;
};

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>("SMTP_HOST");
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(this.config.get("SMTP_PORT") ?? 587),
        secure: false,
        auth: {
          user: this.config.get<string>("SMTP_USER") || undefined,
          pass: this.config.get<string>("SMTP_PASS") || undefined,
        },
      });
    }
  }

  private fromHeader(): { name: string; email: string } {
    return {
      name: this.config.get<string>("MAIL_FROM_NAME") ?? "4VISION TECHNOLOGIES",
      email:
        this.config.get<string>("MAIL_FROM_EMAIL") ??
        "noreply@4visiontechnologies.com",
    };
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** Shared 4VISION TECHNOLOGIES branded layout (inline CSS for Gmail). */
  private brandShell(opts: {
    preheader: string;
    title: string;
    bodyHtml: string;
  }): string {
    const year = new Date().getFullYear();
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${this.escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#EEF2F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${this.escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F7;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0;">
          <tr>
            <td style="background:linear-gradient(135deg,#1E3A8A 0%,#2563EB 100%);padding:28px 28px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="48" valign="middle">
                    <div style="width:44px;height:44px;border-radius:12px;background:#FFFFFF;color:#2563EB;font-weight:800;font-size:16px;line-height:44px;text-align:center;">CT</div>
                  </td>
                  <td valign="middle" style="padding-left:12px;">
                    <div style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:-0.2px;">4VISION TECHNOLOGIES</div>
                    <div style="color:#BFDBFE;font-size:12px;font-weight:500;margin-top:2px;">Learning Management System</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 8px;">
              <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:700;color:#0F172A;">${this.escapeHtml(opts.title)}</h1>
              ${opts.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 28px;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">
                This message was sent by 4VISION TECHNOLOGIES.<br/>
                If you did not expect it, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 28px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#94A3B8;">
                © ${year} 4VISION TECHNOLOGIES · Official LMS notification
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  private subjectFor(accountType: string): string {
    switch (accountType) {
      case "STUDENT":
        return "Welcome to 4VISION TECHNOLOGIES LMS — Your Student Account Is Ready";
      case "INTERN":
        return "Welcome to 4VISION TECHNOLOGIES — Your Internship LMS Account";
      case "STAFF":
        return "Welcome to 4VISION TECHNOLOGIES — Your Staff LMS Account";
      default:
        return "Welcome to 4VISION TECHNOLOGIES LMS — Activate Your Account";
    }
  }

  private bodyFor(input: InviteMailInput): string {
    const typeLabel =
      input.accountType.charAt(0) + input.accountType.slice(1).toLowerCase();
    return [
      `Hello ${input.fullName},`,
      "",
      `Your ${typeLabel} account has been created on 4VISION TECHNOLOGIES LMS.`,
      "",
      `Name: ${input.fullName}`,
      `Email: ${input.email}`,
      `Account Type: ${typeLabel}`,
      "",
      "Set up your password using this secure link:",
      input.invitationLink,
      "",
      "This link expires in 24 hours.",
      "",
      "Best Regards,",
      "4VISION TECHNOLOGIES Team",
    ].join("\n");
  }

  async sendInvitation(input: InviteMailInput): Promise<void> {
    const from = this.fromHeader();
    const subject = this.subjectFor(input.accountType);
    const text = this.bodyFor(input);

    if (!this.transporter) {
      this.log.log(`[dev mail] To: ${input.email}\nSubject: ${subject}\n${text}`);
      return;
    }

    await this.transporter.sendMail({
      from: `"${from.name}" <${from.email}>`,
      to: input.email,
      subject,
      text,
    });
  }

  async sendTemporaryPassword(input: {
    to: string;
    fullName: string;
    temporaryPassword: string;
  }): Promise<void> {
    const from = this.fromHeader();
    const subject = "Your temporary 4VISION TECHNOLOGIES LMS password";
    const text = [
      `Hello ${input.fullName},`,
      "",
      "An administrator generated a temporary password for your LMS account.",
      "",
      `Temporary password: ${input.temporaryPassword}`,
      "",
      "Sign in with this password, then change it from Profile → Change password.",
      "If you did not expect this email, contact your administrator.",
      "",
      "4VISION TECHNOLOGIES",
    ].join("\n");

    const html = this.brandShell({
      preheader: `Temporary LMS password for ${input.fullName}`,
      title: "Temporary password",
      bodyHtml: `
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Hello <strong>${this.escapeHtml(input.fullName)}</strong>,
        </p>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">
          An administrator generated a temporary password for your 4VISION TECHNOLOGIES LMS account.
        </p>
        <div style="margin:0 0 18px;padding:16px 18px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#2563EB;margin-bottom:8px;">Temporary password</div>
          <div style="font-size:22px;font-weight:800;letter-spacing:0.12em;color:#1E3A8A;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">${this.escapeHtml(input.temporaryPassword)}</div>
        </div>
        <p style="margin:0;font-size:14px;line-height:1.55;color:#64748B;">
          Sign in with this password, then update it from <strong>Profile → Change password</strong>.
        </p>
      `,
    });

    if (!this.transporter) {
      this.log.log(`[dev mail] To: ${input.to}\nSubject: ${subject}\n${text}`);
      return;
    }

    await this.transporter.sendMail({
      from: `"${from.name}" <${from.email}>`,
      to: input.to,
      subject,
      text,
      html,
    });
  }

  async sendPasswordReset(input: {
    fullName: string;
    email: string;
    resetCode: string;
    resetLink: string;
    expiresHours?: number;
  }): Promise<void> {
    const from = this.fromHeader();
    const hours = input.expiresHours ?? 2;
    const hoursLabel = `${hours} hour${hours === 1 ? "" : "s"}`;
    const subject = "4VISION TECHNOLOGIES LMS — Password reset code";
    const text = [
      `Hello ${input.fullName},`,
      "",
      "We received a request to reset your 4VISION TECHNOLOGIES LMS password.",
      "",
      `Your reset code: ${input.resetCode}`,
      "",
      "Enter this code in the mobile app (Forgot password) or on the web reset page.",
      `This code expires in ${hoursLabel}.`,
      "",
      "Web reset page:",
      input.resetLink,
      "",
      "If you did not request this, you can ignore this email. Your password will stay the same.",
      "",
      "Best regards,",
      "4VISION TECHNOLOGIES Team",
    ].join("\n");

    const html = this.brandShell({
      preheader: `Your 4VISION TECHNOLOGIES password reset code is ${input.resetCode}`,
      title: "Forgot password?",
      bodyHtml: `
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Hello <strong>${this.escapeHtml(input.fullName)}</strong>,
        </p>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">
          We received a request to reset your <strong>4VISION TECHNOLOGIES LMS</strong> password.
          Use the one-time code below in the mobile app or on the web reset page.
        </p>
        <div style="margin:0 0 10px;padding:20px 18px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:14px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#2563EB;margin-bottom:10px;">One-time reset code</div>
          <div style="font-size:32px;font-weight:800;letter-spacing:0.28em;color:#1E3A8A;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">${this.escapeHtml(input.resetCode)}</div>
        </div>
        <p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:#64748B;text-align:center;">
          Expires in <strong>${this.escapeHtml(hoursLabel)}</strong> · Do not share this code
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">
          <tr>
            <td align="center">
              <a href="${this.escapeHtml(input.resetLink)}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
                Open web reset page
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0;font-size:13px;line-height:1.55;color:#64748B;">
          On mobile: open the LMS app → <strong>Forgot password?</strong> → enter this code → set a new password.
        </p>
      `,
    });

    if (!this.transporter) {
      this.log.log(`[dev mail] To: ${input.email}\nSubject: ${subject}\n${text}`);
      return;
    }

    await this.transporter.sendMail({
      from: `"${from.name}" <${from.email}>`,
      to: input.email,
      subject,
      text,
      html,
    });
  }
}
