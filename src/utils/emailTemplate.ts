import type {
  AdminPrivateConfig,
  ExhibitionSettings,
  FeedbackCategory,
} from '../types/feedback';
import { formatSubmissionDate } from './analytics';

export const DEFAULT_NOTIFICATION_EMAILS = [
  'akshatsrivastava472@gmail.com',
  'rasmitac4@gmail.com',
] as const;

export interface EmailJsResolvedConfig {
  serviceId: string;
  templateId: string;
  publicKey: string;
  teacherEmail: string;
  isConfigured: boolean;
}

export interface EmailJsTemplateParams {
  [key: string]: string;
  to_email: string;
  visitor_name: string;
  project_name: string;
  school_name: string;
  star_rating: string;
  rating_stars_visual: string;
  behaviour_rating: string;
  behaviour_stars_visual: string;
  project_rating: string;
  project_stars_visual: string;
  feedback_category: string;
  comments: string;
  review_summary: string;
  submitted_at: string;
  feedback_id: string;
}

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^(YOUR_|MY_|REPLACE_|PLACEHOLDER)/i.test(trimmed);
}

export function formatStarsVisual(rating: number): string {
  const clamped = Math.min(5, Math.max(1, Math.round(rating)));
  return `${'★'.repeat(clamped)}${'☆'.repeat(5 - clamped)}`;
}

export function buildNotificationRecipientList(teacherEmail?: string): string[] {
  const seen = new Set<string>();
  const recipients: string[] = [];

  for (const email of DEFAULT_NOTIFICATION_EMAILS) {
    const clean = email.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      recipients.push(email.trim());
    }
  }

  if (teacherEmail) {
    for (const part of teacherEmail.split(',')) {
      const trimmed = part.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !isPlaceholder(trimmed) && !seen.has(lower)) {
        seen.add(lower);
        recipients.push(trimmed);
      }
    }
  }

  return recipients;
}

/**
 * Resolves EmailJS configuration from Admin Firestore settings with fallback to
 * Vite environment variables, ignoring unconfigured placeholder values.
 */
export function resolveEmailJsConfig(
  publicSettings?: Partial<ExhibitionSettings>,
  privateConfig?: Partial<AdminPrivateConfig>,
  env: Record<string, string | undefined> = {},
): EmailJsResolvedConfig {
  const rawServiceId = !isPlaceholder(publicSettings?.emailjsServiceId)
    ? publicSettings!.emailjsServiceId!.trim()
    : !isPlaceholder(env.VITE_EMAILJS_SERVICE_ID)
      ? env.VITE_EMAILJS_SERVICE_ID!.trim()
      : '';

  const rawTemplateId = !isPlaceholder(publicSettings?.emailjsTemplateId)
    ? publicSettings!.emailjsTemplateId!.trim()
    : !isPlaceholder(env.VITE_EMAILJS_TEMPLATE_ID)
      ? env.VITE_EMAILJS_TEMPLATE_ID!.trim()
      : '';

  const rawPublicKey = !isPlaceholder(publicSettings?.emailjsPublicKey)
    ? publicSettings!.emailjsPublicKey!.trim()
    : !isPlaceholder(env.VITE_EMAILJS_PUBLIC_KEY)
      ? env.VITE_EMAILJS_PUBLIC_KEY!.trim()
      : '';

  const rawTeacherEmail = !isPlaceholder(privateConfig?.teacherEmail)
    ? privateConfig!.teacherEmail!.trim()
    : !isPlaceholder(env.VITE_TEACHER_EMAIL)
      ? env.VITE_TEACHER_EMAIL!.trim()
      : DEFAULT_NOTIFICATION_EMAILS[0];

  const isConfigured = Boolean(rawServiceId && rawTemplateId && rawPublicKey);

  return {
    serviceId: rawServiceId,
    templateId: rawTemplateId,
    publicKey: rawPublicKey,
    teacherEmail: rawTeacherEmail,
    isConfigured,
  };
}

/**
 * Builds the exact EmailJS template parameter object for teacher notifications.
 */
export function buildEmailJsParams(payload: {
  feedbackId: string;
  schoolName: string;
  projectName: string;
  visitorName: string;
  rating: number;
  behaviourRating?: number;
  projectRating?: number;
  category: FeedbackCategory;
  comment: string;
  submittedAt: Date;
  teacherEmail?: string;
}): EmailJsTemplateParams {
  const clampedOverall = Math.min(5, Math.max(1, Math.round(payload.rating)));
  const clampedBehaviour = Math.min(5, Math.max(1, Math.round(payload.behaviourRating ?? payload.rating)));
  const clampedProject = Math.min(5, Math.max(1, Math.round(payload.projectRating ?? payload.rating)));

  const visitor = payload.visitorName.trim() || 'Anonymous Visitor';
  const submittedAt = formatSubmissionDate(payload.submittedAt);
  const recipients = buildNotificationRecipientList(payload.teacherEmail);

  const reviewSummary = [
    `${payload.schoolName.trim()} — ${payload.projectName.trim()}`,
    `Students Behaviour: ${clampedBehaviour}/5 (${formatStarsVisual(clampedBehaviour)})`,
    `Project Review: ${clampedProject}/5 (${formatStarsVisual(clampedProject)})`,
    `Impression: ${payload.category}`,
    `Visitor: ${visitor}`,
    `Written Review: "${payload.comment.trim()}"`,
    `Reference ID: ${payload.feedbackId} · ${submittedAt}`,
  ].join('\n');

  return {
    to_email: recipients.join(', '),
    visitor_name: visitor,
    project_name: payload.projectName.trim(),
    school_name: payload.schoolName.trim(),
    star_rating: `${clampedOverall} / 5`,
    rating_stars_visual: formatStarsVisual(clampedOverall),
    behaviour_rating: `${clampedBehaviour} / 5`,
    behaviour_stars_visual: formatStarsVisual(clampedBehaviour),
    project_rating: `${clampedProject} / 5`,
    project_stars_visual: formatStarsVisual(clampedProject),
    feedback_category: payload.category,
    comments: payload.comment.trim(),
    review_summary: reviewSummary,
    submitted_at: submittedAt,
    feedback_id: payload.feedbackId,
  };
}

/**
 * Ready-to-paste professional HTML email template for EmailJS Dashboard.
 */
export const EMAILJS_HTML_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Science Exhibition Visitor Feedback</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0B1528;padding:28px 32px;color:#FFFFFF;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38BDF8;font-weight:600;margin-bottom:6px;">
                {{school_name}}
              </div>
              <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:#FFFFFF;">
                New Science Exhibition Review Summary
              </h1>
              <p style="margin:8px 0 0 0;font-size:14px;color:#CBD5E1;">
                Project: <strong style="color:#FFFFFF;">{{project_name}}</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:24px;">
                <tr>
                  <td style="padding:16px 20px;border-bottom:1px solid #E2E8F0;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:4px;">Students Behaviour</span>
                    <span style="font-size:18px;color:#0891B2;letter-spacing:2px;font-weight:700;">{{behaviour_stars_visual}}</span>
                    <span style="font-size:14px;color:#0F172A;font-weight:600;margin-left:8px;">({{behaviour_rating}})</span>
                  </td>
                  <td style="padding:16px 20px;border-bottom:1px solid #E2E8F0;text-align:right;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:4px;">Project Review</span>
                    <span style="font-size:18px;color:#2563EB;letter-spacing:2px;font-weight:700;">{{project_stars_visual}}</span>
                    <span style="font-size:14px;color:#0F172A;font-weight:600;margin-left:8px;">({{project_rating}})</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 20px;border-bottom:1px solid #E2E8F0;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:2px;">Overall Impression</span>
                    <span style="font-size:14px;color:#0F172A;font-weight:700;">{{feedback_category}}</span>
                  </td>
                  <td style="padding:14px 20px;border-bottom:1px solid #E2E8F0;text-align:right;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:2px;">Overall Rating</span>
                    <span style="font-size:14px;color:#0F172A;font-weight:600;">{{rating_stars_visual}} ({{star_rating}})</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 20px;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:2px;">Visitor Name</span>
                    <span style="font-size:14px;color:#0F172A;font-weight:600;">{{visitor_name}}</span>
                  </td>
                  <td style="padding:14px 20px;text-align:right;">
                    <span style="font-size:12px;color:#64748B;display:block;margin-bottom:2px;">Submitted On</span>
                    <span style="font-size:13px;color:#334155;">{{submitted_at}}</span>
                  </td>
                </tr>
              </table>

              <div style="margin-bottom:24px;">
                <div style="font-size:12px;font-weight:600;color:#64748B;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">
                  Custom Written Review
                </div>
                <div style="background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:16px 18px;font-size:15px;line-height:1.6;color:#1E293B;white-space:pre-wrap;">{{comments}}</div>
              </div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #E2E8F0;padding-top:16px;">
                <tr>
                  <td style="font-size:12px;color:#64748B;">
                    Reference ID: <span style="font-family:monospace;color:#0F172A;font-weight:600;">{{feedback_id}}</span>
                  </td>
                  <td align="right" style="font-size:12px;color:#64748B;">
                    Created by Havish Trivedi
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
