import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

const LMS_NAME = "4VISION TECHNOLOGIES LMS";
const COMPANY_NAME = "4VISION TECHNOLOGIES";
const MAIL_LOGO_CID = "lms-brand-logo";

export type InviteMailInput = {
  fullName: string;
  email: string;
  accountType: string;
  invitationLink: string;
};

export type LoginCredentialsMailInput = {
  fullName: string;
  email: string;
  password: string;
  accountType: string;
  loginUrl: string;
};

type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  private readonly transporter: Transporter | null = null;
  private readonly resendApiKey: string | null = null;
  private readonly logoBuffer: Buffer | null = null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>("SMTP_HOST")?.trim();
    const port = Number(this.config.get("SMTP_PORT") ?? 587);
    const secureSetting = this.config
      .get<string>("SMTP_SECURE")
      ?.trim()
      .toLowerCase();
    const smtpUser = this.config.get<string>("SMTP_USER")?.trim();
    const smtpPass = this.config.get<string>("SMTP_PASS");

    if (host) {
      const secure =
        secureSetting !== undefined && secureSetting !== ""
          ? secureSetting === "true" || secureSetting === "1"
          : port === 465;
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        // Port 587 uses STARTTLS (required by Gmail / Workspace / Hostinger).
        requireTLS: !secure && port === 587 ? true : undefined,
        auth: smtpUser || smtpPass ? { user: smtpUser, pass: smtpPass } : undefined,
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      });
    }

    const resendKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    this.resendApiKey = resendKey ? resendKey : null;

    // Official 4VISION company mark for the email header (inline CID attachment).
    const logoPath = [
      join(__dirname, "..", "..", "assets", "mail-logo.png"),
      join(process.cwd(), "assets", "mail-logo.png"),
    ].find((p) => existsSync(p));
    if (logoPath) {
      try {
        this.logoBuffer = readFileSync(logoPath);
      } catch (e) {
        this.log.warn(
          `Could not read email logo asset: ${e instanceof Error ? e.message : e}`
        );
      }
    }
  }

  /** Inline logo for SMTP (CID); hosted logo fallback for Resend / other providers. */
  private logoSrc(): string {
    if (this.transporter && this.logoBuffer) {
      return `cid:${MAIL_LOGO_CID}`;
    }
    const base = (
      this.config.get<string>("LMS_PUBLIC_URL") ??
      "https://admin.4visiontechnologies.com"
    ).replace(/\/$/, "");
    return `${base}/brand/mail-logo.png`;
  }

  private logoAttachment() {
    if (!this.transporter || !this.logoBuffer) return undefined;
    return [
      {
        filename: "4vision-logo.png",
        content: this.logoBuffer,
        cid: MAIL_LOGO_CID,
        contentDisposition: "inline" as const,
      },
    ];
  }

  /** Which delivery provider is currently configured. */
  provider(): "smtp" | "resend" | "none" {
    if (this.transporter) return "smtp";
    if (this.resendApiKey) return "resend";
    return "none";
  }

  isConfigured(): boolean {
    return this.provider() !== "none";
  }

  private fromHeader(): { name: string; email: string } {
    return {
      name: this.config.get<string>("MAIL_FROM_NAME")?.trim() || COMPANY_NAME,
      email:
        this.config.get<string>("MAIL_FROM_EMAIL")?.trim() ||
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

  private roleLabel(accountType: string): string {
    switch ((accountType || "").toUpperCase()) {
      case "STUDENT":
        return "Student";
      case "STAFF":
        return "Teacher";
      case "INTERN":
        return "Intern";
      case "SUPER_ADMIN":
        return "Super Admin";
      default:
        return accountType || "User";
    }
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
                    <div style="width:44px;height:44px;border-radius:12px;background:#FFFFFF;padding:5px;box-sizing:border-box;text-align:center;">
                      <img src="${this.logoSrc()}" width="34" height="34" alt="4VISION logo" style="display:block;width:34px;height:34px;border:0;outline:none;text-decoration:none;" />
                    </div>
                  </td>
                  <td valign="middle" style="padding-left:12px;">
                    <div style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:-0.2px;">${COMPANY_NAME}</div>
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
                This message was sent by ${COMPANY_NAME}.<br/>
                If you did not expect it, please contact your administrator.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 28px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#94A3B8;">
                © ${year} ${COMPANY_NAME} · Official LMS notification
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

  /** Single delivery path: SMTP first, then Resend API. Throws on failure. */
  private async deliver(message: MailMessage): Promise<void> {
    const from = this.fromHeader();

    if (this.transporter) {
      const info = await this.transporter.sendMail({
        from: `"${from.name}" <${from.email}>`,
        replyTo: `"${from.name}" <${from.email}>`,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: this.logoAttachment(),
        headers: {
          "X-Auto-Response-Suppress": "OOF, AutoReply",
        },
      });
      const rejected = (info.rejected ?? []).map(String);
      const accepted = (info.accepted ?? []).map(String);
      if (rejected.length > 0 || accepted.length === 0) {
        throw new Error(
          `SMTP rejected recipient ${message.to}${rejected.length ? `: ${rejected.join(", ")}` : ""}`
        );
      }
      this.log.log(
        `Email sent via SMTP to ${message.to} (messageId=${info.messageId ?? "n/a"}, accepted=${accepted.length})`
      );
      return;
    }

    if (this.resendApiKey) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${from.name} <${from.email}>`,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const data = (await res.json()) as {
            message?: string;
            error?: string;
          };
          detail = data.message || data.error || detail;
        } catch {
          /* keep HTTP status */
        }
        throw new Error(`Resend email delivery failed: ${detail}`);
      }
      this.log.log(`Email sent via Resend to ${message.to}`);
      return;
    }

    throw new Error(
      "Email service is not configured on the server. Set SMTP_HOST/SMTP_USER/SMTP_PASS (or RESEND_API_KEY) and restart the API."
    );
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
    const typeLabel = this.roleLabel(input.accountType);
    return [
      `Hello ${input.fullName},`,
      "",
      `Your ${typeLabel} account has been created on ${LMS_NAME}.`,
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
      `${COMPANY_NAME} Team`,
    ].join("\n");
  }

  async sendInvitation(input: InviteMailInput): Promise<void> {
    const subject = this.subjectFor(input.accountType);
    const text = this.bodyFor(input);
    const html = this.brandShell({
      preheader: `Your ${LMS_NAME} account is ready`,
      title: "Welcome to 4VISION TECHNOLOGIES LMS",
      bodyHtml: `
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Hello <strong>${this.escapeHtml(input.fullName)}</strong>,
        </p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#334155;">
          Your ${this.escapeHtml(this.roleLabel(input.accountType))} account has been created on <strong>${LMS_NAME}</strong>.
          Set up your password using the secure link below.
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
          <tr>
            <td align="center">
              <a href="${this.escapeHtml(input.invitationLink)}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
                Set up password
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;word-break:break-all;">
          Or open: ${this.escapeHtml(input.invitationLink)}
        </p>
      `,
    });
    await this.deliver({ to: input.email, subject, text, html });
  }

  async sendTemporaryPassword(input: {
    to: string;
    fullName: string;
    temporaryPassword: string;
  }): Promise<void> {
    const subject = "Your temporary 4VISION TECHNOLOGIES LMS password";
    const text = [
      `Hello ${input.fullName},`,
      "",
      "An administrator generated a temporary password for your LMS account.",
      "",
      `Temporary password: ${input.temporaryPassword}`,
      "",
      "Sign in with this password. If you need a new password, please contact your administrator.",
      "If you did not expect this email, contact your administrator.",
      "",
      COMPANY_NAME,
    ].join("\n");

    const html = this.brandShell({
      preheader: `Temporary LMS password for ${input.fullName}`,
      title: "Temporary password",
      bodyHtml: `
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Hello <strong>${this.escapeHtml(input.fullName)}</strong>,
        </p>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">
          An administrator generated a temporary password for your ${LMS_NAME} account.
        </p>
        <div style="margin:0 0 18px;padding:16px 18px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;text-align:center;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#2563EB;margin-bottom:8px;">Temporary password</div>
          <div style="font-size:22px;font-weight:800;letter-spacing:0.12em;color:#1E3A8A;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">${this.escapeHtml(input.temporaryPassword)}</div>
        </div>
        <p style="margin:0;font-size:14px;line-height:1.55;color:#64748B;">
          Sign in with this password. If you need a new password, please contact your administrator.
        </p>
      `,
    });
    await this.deliver({ to: input.to, subject, text, html });
  }

  /**
   * Official admin-issued login credentials email (responsive HTML + plain text).
   */
  async sendLoginCredentials(input: LoginCredentialsMailInput): Promise<void> {
    const fullName = input.fullName.trim();
    const email = input.email.trim();
    const typeLabel = this.roleLabel(input.accountType);
    const loginUrl = input.loginUrl.trim();
    const subject = `Your Official LMS Login Credentials – Welcome to ${LMS_NAME}`;

    const text = [
      `Hello ${fullName},`,
      "",
      `Welcome to ${LMS_NAME}!`,
      "",
      "Your account has been successfully created by our administration team.",
      "",
      "Here are your official login credentials:",
      "",
      "Account Details",
      `- Name: ${fullName}`,
      `- Email / Username: ${email}`,
      `- Password: ${input.password}`,
      `- Account Type: ${typeLabel}`,
      "",
      "Login to Your LMS",
      loginUrl,
      "",
      "Please keep your login credentials secure and do not share your password with anyone.",
      "",
      "Best Regards,",
      "LMS Administration Team",
      COMPANY_NAME,
    ].join("\n");

    const row = (
      label: string,
      valueHtml: string,
      opts?: { highlight?: boolean }
    ) => `
      <tr>
        <td style="padding:10px 14px;border-top:1px solid #E2E8F0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748B;width:38%;vertical-align:top;">
          ${this.escapeHtml(label)}
        </td>
        <td style="padding:10px 14px;border-top:1px solid #E2E8F0;font-size:15px;color:#0F172A;vertical-align:top;${opts?.highlight ? "background:#EFF6FF;" : ""}">
          ${valueHtml}
        </td>
      </tr>`;

    const html = this.brandShell({
      preheader: "Your official LMS login credentials are inside — keep them secure",
      title: "Your Official LMS Login Credentials",
      bodyHtml: `
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Hello <strong>${this.escapeHtml(fullName)}</strong>,
        </p>
        <p style="margin:0 0 10px;font-size:16px;line-height:1.5;font-weight:700;color:#1E3A8A;">
          Welcome to ${LMS_NAME}!
        </p>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#334155;">
          Your account has been successfully created by our administration team.
        </p>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#334155;">
          Here are your official login credentials:
        </p>

        <div style="margin:0 0 22px;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;">
          <div style="padding:12px 14px;background:#F8FAFC;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#334155;">
            Account Details
          </div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
            ${row("Name", `<strong>${this.escapeHtml(fullName)}</strong>`)}
            ${row("Email / Username", `<span style="word-break:break-all;">${this.escapeHtml(email)}</span>`)}
            ${row(
              "Password",
              `<span style="display:inline-block;padding:4px 10px;border-radius:8px;background:#DBEAFE;color:#1E3A8A;font-size:17px;font-weight:800;letter-spacing:0.06em;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">${this.escapeHtml(input.password)}</span>`,
              { highlight: true }
            )}
            ${row("Account Type", `<strong>${this.escapeHtml(typeLabel)}</strong>`)}
          </table>
        </div>

        <p style="margin:0 0 10px;font-size:15px;line-height:1.55;font-weight:700;color:#0F172A;">
          Login to Your LMS
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;">
          <tr>
            <td align="center">
              <a href="${this.escapeHtml(loginUrl)}" target="_blank" rel="noopener" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:800;font-size:15px;padding:14px 34px;border-radius:10px;">
                Login Now
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 20px;font-size:13px;line-height:1.55;color:#475569;word-break:break-all;">
          Login URL: <a href="${this.escapeHtml(loginUrl)}" target="_blank" rel="noopener" style="color:#2563EB;text-decoration:underline;">${this.escapeHtml(loginUrl)}</a>
        </p>

        <p style="margin:0 0 20px;padding:12px 14px;background:#FEF3C7;border:1px solid #FDE68A;border-radius:10px;font-size:13px;line-height:1.55;color:#92400E;">
          Please keep your login credentials secure and do not share your password with anyone.
        </p>

        <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
          Best Regards,<br/>
          <strong>LMS Administration Team</strong><br/>
          ${COMPANY_NAME}
        </p>
      `,
    });

    await this.deliver({ to: email, subject, text, html });
  }

  async sendPasswordReset(input: {
    fullName: string;
    email: string;
    resetCode: string;
    resetLink: string;
    expiresHours?: number;
  }): Promise<void> {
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

    await this.deliver({ to: input.email, subject, text, html });
  }
}
