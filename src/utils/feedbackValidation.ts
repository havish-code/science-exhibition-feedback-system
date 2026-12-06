import {
  FEEDBACK_CATEGORIES,
  type FeedbackCategory,
  type FeedbackFormInput,
} from '../types/feedback';

export const VALIDATION_LIMITS = {
  COMMENT_MIN: 3,
  COMMENT_MAX: 1500,
  VISITOR_NAME_MAX: 80,
  PROJECT_NAME_MAX: 140,
  SCHOOL_NAME_MAX: 140,
  WELCOME_MESSAGE_MAX: 500,
  COOLDOWN_MS: 30_000, // 30-second rate-limit between submissions from the same browser
  DUPLICATE_WINDOW_MS: 300_000, // 5-minute duplicate comment guard
} as const;

export interface ValidationErrors {
  behaviourRating?: string;
  projectRating?: string;
  rating?: string;
  category?: string;
  comment?: string;
  visitorName?: string;
  form?: string;
}

export interface SanitizedFeedbackInput {
  behaviourRating: number;
  projectRating: number;
  rating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
}

/**
 * Strips invisible control characters and collapses excessive whitespace
 * while preserving readable line breaks in visitor comments.
 */
export function sanitizeText(raw: string, maxLength: number, allowNewlines = false): string {
  const withoutControls = raw
    // Remove ASCII control characters except optional newline/tab
    .replace(allowNewlines ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ')
    // Strip HTML angle brackets to eliminate script/tag injection attempts
    .replace(/[<>]/g, '');

  const normalized = allowNewlines
    ? withoutControls
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : withoutControls.replace(/\s+/g, ' ').trim();

  return normalized.slice(0, maxLength);
}

export function isValidCategory(value: string): value is FeedbackCategory {
  return (FEEDBACK_CATEGORIES as readonly string[]).includes(value);
}

export function isValidStarValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

/**
 * Validates and sanitizes visitor feedback form inputs before hitting Firestore.
 * Matches all volumetric constraints declared in firebase-blueprint.json verbatim.
 */
export function validateFeedbackInput(input: FeedbackFormInput): {
  valid: boolean;
  errors: ValidationErrors;
  sanitized?: SanitizedFeedbackInput;
  isSpam?: boolean;
} {
  // Honeypot check: bots fill hidden fields; silently flag as spam
  if (input.honeypot && input.honeypot.trim().length > 0) {
    return {
      valid: false,
      isSpam: true,
      errors: { form: 'Submission could not be verified. Please try again.' },
    };
  }

  const errors: ValidationErrors = {};

  if (!isValidStarValue(input.behaviourRating)) {
    errors.behaviourRating = 'Please rate Students Behaviour from 1 to 5 stars.';
  }

  if (!isValidStarValue(input.projectRating)) {
    errors.projectRating = 'Please rate Project Review from 1 to 5 stars.';
  }

  if (!input.category || !isValidCategory(input.category)) {
    errors.category = 'Please choose an overall impression category.';
  }

  const sanitizedComment = sanitizeText(input.comment || '', VALIDATION_LIMITS.COMMENT_MAX, true);
  // Comment is optional — no minimum length required
  if (sanitizedComment.length > VALIDATION_LIMITS.COMMENT_MAX) {
    errors.comment = `Comments cannot exceed ${VALIDATION_LIMITS.COMMENT_MAX} characters.`;
  }

  const sanitizedName = sanitizeText(input.visitorName || '', VALIDATION_LIMITS.VISITOR_NAME_MAX, false);
  if (sanitizedName.length > VALIDATION_LIMITS.VISITOR_NAME_MAX) {
    errors.visitorName = `Name cannot exceed ${VALIDATION_LIMITS.VISITOR_NAME_MAX} characters.`;
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const overallRating = Math.round((input.behaviourRating + input.projectRating) / 2);

  return {
    valid: true,
    errors: {},
    sanitized: {
      behaviourRating: input.behaviourRating,
      projectRating: input.projectRating,
      rating: overallRating,
      category: input.category as FeedbackCategory,
      comment: sanitizedComment,
      visitorName: sanitizedName,
    },
  };
}

/**
 * Generates a unique, human-readable, URL-safe Feedback ID matching `^[a-zA-Z0-9_-]+$`
 * (6..64 characters). Example: EXH-2026-8K4M9Q2P
 */
export function generateFeedbackId(now = new Date()): string {
  const year = now.getFullYear();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      randomPart += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      randomPart += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }

  return `EXH-${year}-${randomPart}`;
}

/**
 * Deterministic lightweight fingerprint for detecting accidental duplicate submissions.
 */
export function computeSubmissionSignature(input: SanitizedFeedbackInput): string {
  const normalized = `${input.behaviourRating}|${input.projectRating}|${input.category}|${input.visitorName.toLowerCase()}|${input.comment.toLowerCase().replace(/\s+/g, ' ')}`;
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash) ^ normalized.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

export interface SubmissionHistoryEntry {
  timestamp: number;
  signature: string;
}

/**
 * Evaluates client-side cooldown and duplicate submission protection.
 */
export function evaluateSubmissionGuard(
  history: SubmissionHistoryEntry[],
  signature: string,
  nowMs = Date.now(),
): { allowed: boolean; waitSeconds: number; reason?: string } {
  const recent = history.filter((item) => nowMs - item.timestamp < VALIDATION_LIMITS.DUPLICATE_WINDOW_MS);

  const duplicate = recent.find((item) => item.signature === signature);
  if (duplicate) {
    return {
      allowed: false,
      waitSeconds: Math.ceil((VALIDATION_LIMITS.DUPLICATE_WINDOW_MS - (nowMs - duplicate.timestamp)) / 1000),
      reason: 'This exact feedback was already submitted moments ago. Thank you!',
    };
  }

  const latest = recent.reduce<SubmissionHistoryEntry | null>(
    (acc, item) => (!acc || item.timestamp > acc.timestamp ? item : acc),
    null,
  );

  if (latest && nowMs - latest.timestamp < VALIDATION_LIMITS.COOLDOWN_MS) {
    const waitSeconds = Math.ceil((VALIDATION_LIMITS.COOLDOWN_MS - (nowMs - latest.timestamp)) / 1000);
    return {
      allowed: false,
      waitSeconds,
      reason: `Please wait ${waitSeconds}s before submitting another response.`,
    };
  }

  return { allowed: true, waitSeconds: 0 };
}

export function isValidEmailAddress(email: string): boolean {
  if (!email.trim()) return true; // empty allowed when managed inside EmailJS template
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidHttpUrl(url: string): boolean {
  if (!url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
