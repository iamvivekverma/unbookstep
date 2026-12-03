import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

export class EmailService {
  private static transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

  private static getTransporter() {
    if (!this.transporter && env.SMTP_HOST && env.SMTP_USER) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
    }
    return this.transporter;
  }

  static async sendMentorApprovalEmail(params: {
    to: string;
    name: string;
    youtubeChannel: string;
  }): Promise<{ ok: boolean; deliveryMethod: "smtp" | "logged" }> {
    const subject = "Welcome to Un BookStep as an Approved Mentor 🎉";
    const signInUrl = `${env.CLIENT_ORIGIN}/auth/sign-in`;
    const safeName = escapeHtml(params.name);
    const safeChannel = escapeHtml(params.youtubeChannel);

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 40px 20px; color: #111827;">
        <h2 style="font-size: 22px; font-weight: 700; margin-bottom: 16px;">Welcome to Un BookStep, ${safeName}!</h2>
        <p style="font-size: 15px; line-height: 1.6; color: #374151;">
          We reviewed your technical background and application, and we are thrilled to approve you as a technical mentor on Un BookStep!
        </p>
        <p style="font-size: 15px; line-height: 1.6; color: #374151;">
          To get started, sign in using this approved email address. Our team will collaborate with you directly to set up and publish your project tracks and syllabuses.
        </p>
        <div style="margin: 28px 0;">
          <a href="${signInUrl}" style="background-color: #2F5BFF; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 9999px; font-weight: 600; font-size: 14px; display: inline-block;">
            Sign In to Un BookStep →
          </a>
        </div>
      </div>
    `;

    const transporter = this.getTransporter();
    if (transporter) {
      try {
        await transporter.sendMail({
          from: env.EMAIL_FROM,
          to: params.to,
          subject,
          html,
        });
        return { ok: true, deliveryMethod: "smtp" };
      } catch (err) {
        logger.error({ err }, "email delivery failed");
        return { ok: false, deliveryMethod: "smtp" };
      }
    }

    if (env.isProduction) {
      throw new Error("SMTP transporter is not configured in production.");
    }
    logger.warn({ kind: "mentor-approval", to: params.to }, "SMTP is not configured; transactional email was logged in development");
    return { ok: true, deliveryMethod: "logged" };
  }

  /** Emails the 6-digit code that proves someone can read this inbox. Used before anything is saved. */
  static async sendOtpEmail(params: { to: string; code: string; purpose: "signup" | "mentor_apply"; name?: string; ttlMinutes: number }): Promise<void> {
    const intro = params.purpose === "signup"
      ? "Use this code to confirm your email and finish creating your Un BookStep account."
      : "Use this code to confirm your email and submit your Un BookStep mentor application.";
    await this.send({
      to: params.to,
      subject: `${params.code} is your Un BookStep verification code`,
      html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
        + `<p>${params.name ? `Hi ${escapeHtml(params.name)},` : "Hi,"}</p><p>${intro}</p>`
        + `<p style="font-size:34px;letter-spacing:8px;font-weight:700;font-family:ui-monospace,Menlo,Consolas,monospace;margin:24px 0">${escapeHtml(params.code)}</p>`
        + `<p>This code works once and expires in ${params.ttlMinutes} minutes. Never share it with anyone.</p>`
        + `<p style="color:#6b7280;font-size:13px">If you did not ask for this, you can ignore this email. Nothing is created until the code is entered.</p></div>`,
      kind: params.purpose === "signup" ? "signup-otp" : "mentor-apply-otp",
      // Development only: with no SMTP configured this is the one place to read the code.
      devLog: { code: params.code },
    });
  }

  /** Sent instead of a code when someone starts sign-up with an address that already has an account. */
  static async sendAccountExistsEmail(params: { to: string; name: string }): Promise<void> {
    const signInUrl = `${env.CLIENT_ORIGIN}/auth/sign-in`;
    const resetUrl = `${env.CLIENT_ORIGIN}/auth/forgot-password`;
    await this.send({
      to: params.to,
      subject: "You already have an Un BookStep account",
      html: `<p>Hi ${escapeHtml(params.name)},</p><p>Someone, hopefully you, tried to create a new Un BookStep account with this email address, but you already have one.</p>`
        + `<p><a href="${escapeHtml(signInUrl)}">Sign in</a> or, if you forgot your password, <a href="${escapeHtml(resetUrl)}">reset it</a>.</p>`
        + `<p>If this was not you, you can ignore this email. Your account has not been changed.</p>`,
      kind: "account-exists",
    });
  }

  static async sendPasswordResetEmail(params: { to: string; name: string; resetUrl: string }): Promise<void> {
    await this.send({
      to: params.to,
      subject: "Reset your Un BookStep password",
      html: `<p>Hi ${escapeHtml(params.name)},</p><p>Use the following link to choose a new password.</p><p><a href="${escapeHtml(params.resetUrl)}">Reset password</a></p><p>This link expires in one hour. If you did not request this, you can ignore this email.</p>`,
      kind: "password-reset",
    });
  }

  private static async send(params: { to: string; subject: string; html: string; kind: string; devLog?: Record<string, unknown> }): Promise<void> {
    const transporter = this.getTransporter();
    if (!transporter) {
      // Development only (production refuses to start without SMTP, see config/env.ts).
      // Print the links so you can finish sign-up and password reset on your own machine.
      const links = [...params.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, "&"));
      logger.warn({ kind: params.kind, to: params.to, links, ...(params.devLog ?? {}) }, "SMTP is not configured; email NOT sent. Use the link or code from this log to continue.");
      return;
    }
    await transporter.sendMail({ from: env.EMAIL_FROM, to: params.to, subject: params.subject, html: params.html });
  }

  static async sendAccountDeletionEmail(params: { to: string; name: string }): Promise<void> {
    try {
      await this.send({
        to: params.to,
        subject: "Your Un BookStep account was deleted",
        html: `<p>Hi ${escapeHtml(params.name)},</p><p>Your Un BookStep account and associated personal data have been deleted.</p><p>Contact our support team at support@unbookstep.space if you did not request this or need help with a backup-retention request.</p>`,
        kind: "account-deletion",
      });
    } catch (error) {
      logger.error({ err: error, kind: "account-deletion" }, "account deletion confirmation email failed");
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
}
