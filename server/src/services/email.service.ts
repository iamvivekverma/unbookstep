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
    const signInUrl = `${env.CLIENT_ORIGIN}/auth/sign-in?next=${encodeURIComponent("/mentor/studio")}`;
    const safeName = escapeHtml(params.name);

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 40px 20px; color: #111827;">
        <h2 style="font-size: 22px; font-weight: 700; margin-bottom: 16px;">Welcome to Un BookStep, ${safeName}!</h2>
        <p style="font-size: 15px; line-height: 1.6; color: #374151;">
          We reviewed your technical background and application, and we are thrilled to approve you as a technical mentor on Un BookStep!
        </p>
        <p style="font-size: 15px; line-height: 1.6; color: #374151;">
          Sign in with your approved email address to open <strong>Mentor Studio</strong>, where you can create draft courses, author lessons, upload diagrams, and publish when your lessons are ready.
        </p>
        <div style="margin: 28px 0;">
          <a href="${escapeHtml(signInUrl)}" style="background-color: #2F5BFF; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 9999px; font-weight: 600; font-size: 14px; display: inline-block;">
            Open Mentor Studio →
          </a>
        </div>
      </div>
    `;

    try {
      const deliveryMethod = await this.send({
        to: params.to,
        subject: "Welcome to Un BookStep as an Approved Mentor 🎉",
        html,
        kind: "mentor-approval",
      });
      return { ok: true, deliveryMethod };
    } catch (err) {
      logger.error({ err }, "email delivery failed");
      return { ok: false, deliveryMethod: "smtp" };
    }
  }

  /** Emails the 6-digit code that proves someone can read this inbox. Used before anything is saved. */
  static async sendOtpEmail(params: { to: string; code: string; purpose: "signup" | "mentor_apply"; name?: string; ttlMinutes: number }): Promise<void> {
    const intro = params.purpose === "signup"
      ? "Use this code to confirm your email and finish creating your Un BookStep account."
      : "Use this code to confirm your email and submit your Un BookStep mentor application.";
    const greeting = params.name ? `Hi ${params.name},` : "Hi,";
    await this.send({
      to: params.to,
      subject: `${params.code} is your Un BookStep verification code`,
      text: `${greeting}\n\n${intro}\n\nVerification code: ${params.code}\n\nThis code works once and expires in ${params.ttlMinutes} minutes. Never share it with anyone.\nIf you did not ask for this, you can ignore this email.`,
      html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
        + `<p>${escapeHtml(greeting)}</p><p>${intro}</p>`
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

  private static async send(params: { to: string | string[]; subject: string; html: string; text?: string; kind: string; devLog?: Record<string, unknown> }): Promise<"smtp" | "logged"> {
    const transporter = this.getTransporter();
    const to = Array.isArray(params.to) ? params.to.filter(Boolean) : params.to;
    if (Array.isArray(to) && to.length === 0) return "logged";
    if (!transporter) {
      // Development only (production refuses to start without SMTP, see config/env.ts).
      // Print the links so you can finish sign-up and password reset on your own machine.
      const links = [...params.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, "&"));
      logger.warn({ kind: params.kind, to, links, ...(params.devLog ?? {}) }, "SMTP is not configured; email NOT sent. Use the link or code from this log to continue.");
      return "logged";
    }
    const text = params.text ?? htmlToPlainText(params.html);
    await transporter.sendMail({ from: env.EMAIL_FROM, replyTo: env.EMAIL_FROM, to, subject: params.subject, text, html: params.html });
    return "smtp";
  }

  static async sendNewMentorApplicationEmail(params: { to: string[]; applicantName: string; applicantEmail: string; topics: string }): Promise<boolean> {
    if (!params.to.length) return false;
    const queueUrl = `${env.CLIENT_ORIGIN}/admin`;
    try {
      await this.send({
        to: params.to,
        subject: `New mentor application: ${params.applicantName}`,
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
          + `<p>A new technical mentor application is waiting for review:</p>`
          + `<ul><li><strong>Name:</strong> ${escapeHtml(params.applicantName)}</li><li><strong>Email:</strong> ${escapeHtml(params.applicantEmail)}</li><li><strong>Topics:</strong> ${escapeHtml(params.topics)}</li></ul>`
          + `<p><a href="${escapeHtml(queueUrl)}">Open Admin Studio &rarr; Applications</a></p></div>`,
        kind: "mentor-application-admin-alert",
      });
      return true;
    } catch (error) {
      logger.error({ err: error, kind: "mentor-application-admin-alert" }, "failed to alert admins of new mentor application");
      return false;
    }
  }

  static async sendMentorRejectionEmail(params: { to: string; name: string; reason: string }): Promise<boolean> {
    const applyUrl = `${env.CLIENT_ORIGIN}/mentor/apply`;
    try {
      await this.send({
        to: params.to,
        subject: "Update on your Un BookStep mentor application",
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
          + `<p>Hi ${escapeHtml(params.name)},</p>`
          + `<p>Thank you for applying to teach on Un BookStep. After reviewing your application, we are not approving it right now:</p>`
          + `<blockquote style="border-left:3px solid #d1d5db;margin:16px 0;padding:8px 14px;color:#374151">${escapeHtml(params.reason)}</blockquote>`
          + `<p>You are welcome to address this feedback and <a href="${escapeHtml(applyUrl)}">submit an updated application</a> anytime.</p></div>`,
        kind: "mentor-rejection",
      });
      return true;
    } catch (error) {
      logger.error({ err: error, kind: "mentor-rejection" }, "mentor rejection email failed");
      return false;
    }
  }

  static async sendCourseSubmittedEmail(params: { to: string[]; courseTitle: string; courseSlug: string; mentorName: string }): Promise<boolean> {
    if (!params.to.length) return false;
    const adminUrl = `${env.CLIENT_ORIGIN}/admin`;
    try {
      await this.send({
        to: params.to,
        subject: `Course submitted for review: ${params.courseTitle}`,
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
          + `<p><strong>${escapeHtml(params.mentorName)}</strong> submitted <strong>${escapeHtml(params.courseTitle)}</strong> (<code>${escapeHtml(params.courseSlug)}</code>) for publishing review.</p>`
          + `<p><a href="${escapeHtml(adminUrl)}">Review in Admin Studio</a></p></div>`,
        kind: "course-submitted-review",
      });
      return true;
    } catch (error) {
      logger.error({ err: error, kind: "course-submitted-review" }, "course review submission alert failed");
      return false;
    }
  }

  static async sendCourseReviewedEmail(params: { to: string; mentorName: string; courseTitle: string; action: "approve" | "request_changes" | "lock" | "unlock"; note?: string | null }): Promise<boolean> {
    const studioUrl = `${env.CLIENT_ORIGIN}/mentor/studio`;
    const headlines: Record<typeof params.action, string> = {
      approve: `Approved: "${params.courseTitle}" is cleared to publish`,
      request_changes: `Changes requested on "${params.courseTitle}"`,
      lock: `Course unpublished by moderator: "${params.courseTitle}"`,
      unlock: `Course unlocked for publishing: "${params.courseTitle}"`,
    };
    const bodyText: Record<typeof params.action, string> = {
      approve: "Your course passed review and can now be published in Mentor Studio.",
      request_changes: "An administrator reviewed your course and requested updates before it can go live.",
      lock: "An administrator unpublished and locked this course from the live catalog. Update the course per the note below and resubmit for review.",
      unlock: "The moderator lock has been lifted from your course.",
    };
    try {
      await this.send({
        to: params.to,
        subject: headlines[params.action],
        html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px 16px;color:#111827">`
          + `<p>Hi ${escapeHtml(params.mentorName)},</p>`
          + `<p>${bodyText[params.action]}</p>`
          + (params.note ? `<blockquote style="border-left:3px solid #d1d5db;margin:16px 0;padding:8px 14px;color:#374151">${escapeHtml(params.note)}</blockquote>` : "")
          + `<p><a href="${escapeHtml(studioUrl)}">Open Mentor Studio</a></p></div>`,
        kind: "course-reviewed",
      });
      return true;
    } catch (error) {
      logger.error({ err: error, kind: "course-reviewed" }, "course review outcome email failed");
      return false;
    }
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

function htmlToPlainText(html: string): string {
  return html
    .replace(/<a\s+[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
