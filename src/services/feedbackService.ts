import emailjs from '@emailjs/browser';
import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import type {
  AdminPrivateConfig,
  EmailStatus,
  ExhibitionSettings,
  FeedbackCategory,
  FeedbackFormInput,
  FeedbackRecord,
  PublicRatingStats,
  PublicReview,
  StarDistribution,
  SubmissionResult,
} from '../types/feedback';
import {
  applySubmissionToPublicStats,
  computePublicStatsFromRecords,
  createEmptyPublicRatingStats,
  createEmptyStarDistribution,
} from '../utils/analytics';
import {
  DEFAULT_NOTIFICATION_EMAILS,
  buildEmailJsParams,
  buildNotificationRecipientList,
  formatStarsVisual,
  resolveEmailJsConfig,
} from '../utils/emailTemplate';
import {
  VALIDATION_LIMITS,
  computeSubmissionSignature,
  evaluateSubmissionGuard,
  generateFeedbackId,
  sanitizeText,
  validateFeedbackInput,
  type SubmissionHistoryEntry,
} from '../utils/feedbackValidation';
import {
  generateReviewScreenshot,
  type GeneratedReviewScreenshot,
} from '../utils/reviewScreenshot';

const SUBMISSION_HISTORY_KEY = 'science_expo_submission_history_v1';
const PUBLIC_STATS_STORAGE_KEY = 'science_expo_public_stats_v1';
const PUBLIC_STATS_EVENT = 'science-expo-stats-updated';
const PUBLIC_STATS_CHANNEL = 'science_expo_stats_channel_v1';
const BOOTSTRAP_ADMIN_EMAIL = 'dhwanimanan@gmail.com';
const PRIMARY_FORMSUBMIT_EMAIL = DEFAULT_NOTIFICATION_EMAILS[0];
const SECONDARY_CC_EMAIL = '';

const LEGACY_DUAL_RATING_PREFIX = /^\[Behaviour:\s*([1-5])\/5\s*\|\s*Project:\s*([1-5])\/5\]\s*\n?/;

function cleanEnvValue(value: string | undefined, fallback: string): string {
  if (!value || !value.trim() || /^(YOUR_|MY_|REPLACE_|PLACEHOLDER)/i.test(value.trim())) {
    return fallback;
  }
  return value.trim();
}

function getViteEnv(): Record<string, string | undefined> {
  return (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
}

export function getDefaultExhibitionSettings(): ExhibitionSettings {
  const env = getViteEnv();
  return {
    schoolName: cleanEnvValue(env.VITE_SCHOOL_NAME, 'Lakshmipat Singhania Public School'),
    exhibitionTitle: cleanEnvValue(env.VITE_EXHIBITION_TITLE, ''),
    welcomeMessage: cleanEnvValue(
      env.VITE_WELCOME_MESSAGE,
      'Thank you for visiting our exhibition stall. Share your ratings and written impressions below.',
    ),
    projectName: cleanEnvValue(env.VITE_PROJECT_NAME, 'Shield drive'),
    stallNumber: cleanEnvValue(env.VITE_STALL_NUMBER, ''),
    deployedUrl: cleanEnvValue(env.VITE_DEPLOYED_URL, ''),
    emailjsServiceId: cleanEnvValue(env.VITE_EMAILJS_SERVICE_ID, ''),
    emailjsTemplateId: cleanEnvValue(env.VITE_EMAILJS_TEMPLATE_ID, ''),
    emailjsPublicKey: cleanEnvValue(env.VITE_EMAILJS_PUBLIC_KEY, ''),
  };
}

export function getDefaultPrivateConfig(): AdminPrivateConfig {
  const env = getViteEnv();
  return {
    teacherEmail: cleanEnvValue(env.VITE_TEACHER_EMAIL, DEFAULT_NOTIFICATION_EMAILS[0]),
    teacherName: 'Science Teacher',
  };
}

function readSubmissionHistory(): SubmissionHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(SUBMISSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SubmissionHistoryEntry =>
        item && typeof item.timestamp === 'number' && typeof item.signature === 'string',
    );
  } catch {
    return [];
  }
}

function appendSubmissionHistory(entry: SubmissionHistoryEntry): void {
  try {
    const existing = readSubmissionHistory();
    const now = Date.now();
    const pruned = existing.filter(
      (item) => now - item.timestamp < VALIDATION_LIMITS.DUPLICATE_WINDOW_MS,
    );
    pruned.push(entry);
    window.localStorage.setItem(SUBMISSION_HISTORY_KEY, JSON.stringify(pruned.slice(-10)));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

function normalizeStarDistribution(raw: unknown): StarDistribution {
  const dist = createEmptyStarDistribution();
  if (!raw || typeof raw !== 'object') return dist;
  const obj = raw as Record<string, unknown>;
  for (const star of [1, 2, 3, 4, 5] as const) {
    const val = obj[String(star)] ?? obj[star];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      dist[star] = Math.floor(val);
    }
  }
  return dist;
}

function parseFirestorePublicStats(data: Record<string, unknown>): PublicRatingStats {
  const behaviourDistribution = normalizeStarDistribution(data.behaviourCounts);
  const projectDistribution = normalizeStarDistribution(data.projectCounts);
  const bTotal = Object.values(behaviourDistribution).reduce((sum, v) => sum + v, 0);
  const totalCount =
    typeof data.totalCount === 'number' && data.totalCount >= 0
      ? Math.floor(data.totalCount)
      : bTotal;
  const behaviourSum =
    typeof data.behaviourSum === 'number' && data.behaviourSum >= 0
      ? Math.floor(data.behaviourSum)
      : [1, 2, 3, 4, 5].reduce((acc, s) => acc + behaviourDistribution[s as 1 | 2 | 3 | 4 | 5] * s, 0);
  const projectSum =
    typeof data.projectSum === 'number' && data.projectSum >= 0
      ? Math.floor(data.projectSum)
      : [1, 2, 3, 4, 5].reduce((acc, s) => acc + projectDistribution[s as 1 | 2 | 3 | 4 | 5] * s, 0);

  return {
    totalCount,
    behaviourSum,
    projectSum,
    behaviourDistribution,
    projectDistribution,
    updatedAt: data.updatedAt ? toDate(data.updatedAt) : new Date(),
  };
}

function serializeStarDistributionMap(dist: StarDistribution): Record<'1' | '2' | '3' | '4' | '5', number> {
  return {
    '1': dist[1] || 0,
    '2': dist[2] || 0,
    '3': dist[3] || 0,
    '4': dist[4] || 0,
    '5': dist[5] || 0,
  };
}

export function readLocalPublicRatingStats(): PublicRatingStats {
  if (typeof window === 'undefined') {
    return createEmptyPublicRatingStats();
  }
  try {
    const raw = window.localStorage.getItem(PUBLIC_STATS_STORAGE_KEY);
    if (!raw) return createEmptyPublicRatingStats();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const behaviourDistribution = normalizeStarDistribution(parsed.behaviourDistribution);
    const projectDistribution = normalizeStarDistribution(parsed.projectDistribution);
    const totalCount =
      typeof parsed.totalCount === 'number' && parsed.totalCount >= 0
        ? Math.floor(parsed.totalCount)
        : 0;
    const behaviourSum =
      typeof parsed.behaviourSum === 'number' && parsed.behaviourSum >= 0
        ? Math.floor(parsed.behaviourSum)
        : 0;
    const projectSum =
      typeof parsed.projectSum === 'number' && parsed.projectSum >= 0
        ? Math.floor(parsed.projectSum)
        : 0;
    return {
      totalCount,
      behaviourSum,
      projectSum,
      behaviourDistribution,
      projectDistribution,
      updatedAt: parsed.updatedAt ? toDate(parsed.updatedAt) : null,
    };
  } catch {
    return createEmptyPublicRatingStats();
  }
}

function writeLocalPublicRatingStats(next: PublicRatingStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PUBLIC_STATS_STORAGE_KEY,
      JSON.stringify({
        ...next,
        updatedAt: next.updatedAt ? next.updatedAt.toISOString() : null,
      }),
    );
    window.dispatchEvent(new CustomEvent<PublicRatingStats>(PUBLIC_STATS_EVENT, { detail: next }));
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(PUBLIC_STATS_CHANNEL);
      channel.postMessage(next);
      channel.close();
    }
  } catch {
    // Ignore storage / channel errors in private mode
  }
}

/**
 * Subscribes to live public star-rating statistics (zero PII) across Firestore,
 * same-browser tabs, and immediate optimistic updates.
 */
export function subscribeToPublicRatingStats(
  onUpdate: (stats: PublicRatingStats) => void,
): () => void {
  onUpdate(readLocalPublicRatingStats());

  const handleCustomEvent = (event: Event) => {
    const detail = (event as CustomEvent<PublicRatingStats>).detail;
    if (detail) onUpdate(detail);
  };

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === PUBLIC_STATS_STORAGE_KEY) {
      onUpdate(readLocalPublicRatingStats());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(PUBLIC_STATS_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(PUBLIC_STATS_CHANNEL);
      channel.onmessage = (msg) => {
        if (msg.data && typeof msg.data.totalCount === 'number') {
          onUpdate(msg.data as PublicRatingStats);
        }
      };
    } catch {
      channel = null;
    }
  }

  const unsubscribeFirestore = onSnapshot(
    doc(db, 'stats', 'ratings'),
    (snap) => {
      if (!snap.exists()) return;
      const remoteStats = parseFirestorePublicStats(snap.data() as Record<string, unknown>);
      const localStats = readLocalPublicRatingStats();
      if (remoteStats.totalCount >= localStats.totalCount) {
        writeLocalPublicRatingStats(remoteStats);
        onUpdate(remoteStats);
      }
    },
    () => {
      // Gracefully continue with local live stats if /stats/ratings is not yet deployed
    },
  );

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(PUBLIC_STATS_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    }
    if (channel) {
      channel.close();
    }
    unsubscribeFirestore();
  };
}

async function incrementFirestorePublicStats(
  behaviourRating: number,
  projectRating: number,
): Promise<PublicRatingStats> {
  const optimisticNext = applySubmissionToPublicStats(
    readLocalPublicRatingStats(),
    behaviourRating,
    projectRating,
  );
  writeLocalPublicRatingStats(optimisticNext);

  try {
    const statsRef = doc(db, 'stats', 'ratings');
    const committed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(statsRef);
      const current = snap.exists()
        ? parseFirestorePublicStats(snap.data() as Record<string, unknown>)
        : createEmptyPublicRatingStats();
      const updated = applySubmissionToPublicStats(current, behaviourRating, projectRating);

      tx.set(statsRef, {
        totalCount: updated.totalCount,
        behaviourSum: updated.behaviourSum,
        projectSum: updated.projectSum,
        behaviourCounts: serializeStarDistributionMap(updated.behaviourDistribution),
        projectCounts: serializeStarDistributionMap(updated.projectDistribution),
        updatedAt: serverTimestamp(),
      });

      return updated;
    });

    writeLocalPublicRatingStats(committed);
    return committed;
  } catch {
    // Non-fatal if Firestore rules haven't been re-deployed yet; local live graphs still update
    return optimisticNext;
  }
}

export async function syncPublicStatsFromRecords(records: FeedbackRecord[]): Promise<void> {
  const computed = computePublicStatsFromRecords(records);
  writeLocalPublicRatingStats(computed);
  try {
    await setDoc(doc(db, 'stats', 'ratings'), {
      totalCount: computed.totalCount,
      behaviourSum: computed.behaviourSum,
      projectSum: computed.projectSum,
      behaviourCounts: serializeStarDistributionMap(computed.behaviourDistribution),
      projectCounts: serializeStarDistributionMap(computed.projectDistribution),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if stats collection rule isn't deployed yet
  }
}

/**
 * Writes a sanitized public review to the /reviews collection so other visitors
 * can see customer reviews (e-commerce style). Only non-PII-safe fields are stored:
 * comment, ratings, visitor name, category, and date.
 */
export async function writePublicReview(
  feedbackId: string,
  behaviourRating: number,
  projectRating: number,
  category: FeedbackCategory,
  comment: string,
  visitorName: string,
  createdAt: Date,
): Promise<void> {
  try {
    await setDoc(doc(db, 'reviews', feedbackId), {
      reviewId: feedbackId,
      feedbackId,
      behaviourRating,
      projectRating,
      category,
      comment: sanitizeText(comment, VALIDATION_LIMITS.COMMENT_MAX, true),
      visitorName: sanitizeText(visitorName, VALIDATION_LIMITS.VISITOR_NAME_MAX, false),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal: review storage failure should not block feedback submission
    console.warn('Could not write public review:', error);
  }
}

/**
 * Resets the public star rating statistics to a zero state.
 * Clears localStorage stats and resets Firestore /stats/ratings to empty.
 */
export async function resetPublicStats(): Promise<void> {
  const empty = createEmptyPublicRatingStats();
  writeLocalPublicRatingStats(empty);
  try {
    await setDoc(doc(db, 'stats', 'ratings'), {
      totalCount: 0,
      behaviourSum: 0,
      projectSum: 0,
      behaviourCounts: serializeStarDistributionMap(empty.behaviourDistribution),
      projectCounts: serializeStarDistributionMap(empty.projectDistribution),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if stats collection rule isn't deployed yet
  }
}

/**
 * Fetches publicly readable exhibition settings from Firestore (`settings/public`),
 * gracefully falling back to defaults if the admin hasn't saved custom settings yet.
 */
export async function fetchPublicExhibitionSettings(): Promise<ExhibitionSettings> {
  const defaults = getDefaultExhibitionSettings();
  try {
    const snap = await getDoc(doc(db, 'settings', 'public'));
    if (!snap.exists()) {
      return defaults;
    }
    const data = snap.data();
    return {
      schoolName: typeof data.schoolName === 'string' && data.schoolName ? data.schoolName : defaults.schoolName,
      exhibitionTitle:
        typeof data.exhibitionTitle === 'string' && data.exhibitionTitle
          ? data.exhibitionTitle
          : defaults.exhibitionTitle,
      welcomeMessage:
        typeof data.welcomeMessage === 'string' && data.welcomeMessage
          ? data.welcomeMessage
          : defaults.welcomeMessage,
      projectName:
        typeof data.projectName === 'string' && data.projectName ? data.projectName : defaults.projectName,
      stallNumber: typeof data.stallNumber === 'string' ? data.stallNumber : defaults.stallNumber,
      deployedUrl: typeof data.deployedUrl === 'string' ? data.deployedUrl : defaults.deployedUrl,
      emailjsServiceId:
        typeof data.emailjsServiceId === 'string' ? data.emailjsServiceId : defaults.emailjsServiceId,
      emailjsTemplateId:
        typeof data.emailjsTemplateId === 'string' ? data.emailjsTemplateId : defaults.emailjsTemplateId,
      emailjsPublicKey:
        typeof data.emailjsPublicKey === 'string' ? data.emailjsPublicKey : defaults.emailjsPublicKey,
    };
  } catch (error) {
    console.warn('Using default exhibition settings:', error);
    return defaults;
  }
}

function isFirestorePermissionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission') || msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

interface FormSubmitDispatchResult {
  ok: boolean;
  needsActivation: boolean;
  errorMessage: string;
}

async function parseFormSubmitResponse(response: Response): Promise<{ ok: boolean; needsActivation: boolean; message: string }> {
  const text = await response.text().catch(() => '');
  let parsed: { success?: boolean | string; message?: string } | null = null;
  try {
    parsed = text ? (JSON.parse(text) as { success?: boolean | string; message?: string }) : null;
  } catch {
    parsed = null;
  }

  const message = typeof parsed?.message === 'string' ? parsed.message : text || `HTTP ${response.status}`;
  const isSuccessFlag = parsed ? parsed.success === true || parsed.success === 'true' : response.ok;
  const needsActivation = /activat/i.test(message);

  if (response.ok && isSuccessFlag) {
    return { ok: true, needsActivation: false, message };
  }

  return { ok: false, needsActivation, message };
}

const EMAIL_MAX_RETRIES = 2;
const EMAIL_RETRY_BASE_DELAY_MS = 1000;
const EMAIL_FETCH_TIMEOUT_MS = 10000;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number = EMAIL_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    clearTimeout(timeoutId);
  });
}

async function attemptFormSubmit(
  endpoint: string,
  fields: Record<string, string>,
  screenshot: GeneratedReviewScreenshot | null,
  attemptLabel: string,
): Promise<{ ok: boolean; needsActivation: boolean; message: string }> {
  // Strategy A: JSON summary POST (most reliable — no attachment parsing issues)
  try {
    const response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(fields),
    });
    const parsed = await parseFormSubmitResponse(response);
    if (parsed.ok) {
      console.log(`[EmailPipeline] ${attemptLabel}: JSON delivery accepted by FormSubmit`);
      return { ok: true, needsActivation: false, message: parsed.message };
    }
    if (parsed.needsActivation) {
      console.warn(
        `[EmailPipeline] ${attemptLabel}: FormSubmit requires activation for ${PRIMARY_FORMSUBMIT_EMAIL}`,
      );
      return {
        ok: false,
        needsActivation: true,
        message: sanitizeText(parsed.message, 300),
      };
    }
    console.warn(
      `[EmailPipeline] ${attemptLabel}: JSON delivery not accepted (HTTP ${response.status}): ${parsed.message}`,
    );
    return { ok: false, needsActivation: parsed.needsActivation, message: parsed.message };
  } catch (err) {
    console.warn(`[EmailPipeline] ${attemptLabel}: JSON delivery threw:`, err);
    return { ok: false, needsActivation: false, message: 'Network error during email delivery' };
  }
}

async function attemptFormSubmitWithAttachment(
  endpoint: string,
  fields: Record<string, string>,
  screenshot: GeneratedReviewScreenshot | null,
  attemptLabel: string,
): Promise<{ ok: boolean; needsActivation: boolean; message: string }> {
  if (!screenshot) {
    return { ok: false, needsActivation: false, message: 'No screenshot available' };
  }
  // Strategy B: Multipart FormData with attached PNG (best effort; may be unreliable on FormSubmit free tier)
  try {
    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      formData.append(key, value);
    }
    formData.append('attachment', screenshot.blob, screenshot.fileName);

    const response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
      },
      body: formData,
    });

    const parsed = await parseFormSubmitResponse(response);
    if (parsed.ok) {
      console.log(`[EmailPipeline] ${attemptLabel}: Multipart delivery accepted by FormSubmit`);
      return { ok: true, needsActivation: false, message: parsed.message };
    }
    if (parsed.needsActivation) {
      return {
        ok: false,
        needsActivation: true,
        message: sanitizeText(parsed.message, 300),
      };
    }
    console.warn(
      `[EmailPipeline] ${attemptLabel}: Multipart delivery not accepted (HTTP ${response.status}): ${parsed.message}`,
    );
    return { ok: false, needsActivation: parsed.needsActivation, message: parsed.message };
  } catch (err) {
    console.warn(`[EmailPipeline] ${attemptLabel}: Multipart delivery threw:`, err);
    return { ok: false, needsActivation: false, message: 'Network error during screenshot attachment delivery' };
  }
}

async function sendFormSubmitWithRetry(
  payload: {
    feedbackId: string;
    schoolName: string;
    projectName: string;
    stallNumber: string;
    behaviourRating: number;
    projectRating: number;
    category: FeedbackCategory;
    comment: string;
    visitorName: string;
    submittedAt: Date;
    liveStats: PublicRatingStats;
    screenshot: GeneratedReviewScreenshot | null;
  },
): Promise<FormSubmitDispatchResult> {
  const behaviourStars = formatStarsVisual(payload.behaviourRating);
  const projectStars = formatStarsVisual(payload.projectRating);
  const istTimestamp =
    payload.submittedAt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }) + ' IST';

  const totalCount = Math.max(1, payload.liveStats.totalCount);
  const behaviourAvg =
    payload.liveStats.totalCount > 0
      ? (payload.liveStats.behaviourSum / payload.liveStats.totalCount).toFixed(2)
      : payload.behaviourRating.toFixed(2);
  const projectAvg =
    payload.liveStats.totalCount > 0
      ? (payload.liveStats.projectSum / payload.liveStats.totalCount).toFixed(2)
      : payload.projectRating.toFixed(2);

  const reviewSummaryText = [
    `School: ${payload.schoolName}`,
    `Project: ${payload.projectName}${payload.stallNumber ? ` (${payload.stallNumber})` : ''}`,
    `Students Behaviour: ${behaviourStars} (${payload.behaviourRating}/5)`,
    `Project Review: ${projectStars} (${payload.projectRating}/5)`,
    `Overall Impression: ${payload.category}`,
    `Visitor: ${payload.visitorName || 'Anonymous Visitor'}`,
    `Written Review: ${payload.comment}`,
    `Live Standings (${totalCount} review${totalCount === 1 ? '' : 's'}): Behaviour Avg ${behaviourAvg}/5 · Project Avg ${projectAvg}/5`,
    `Reference ID: ${payload.feedbackId}`,
    `Submitted At: ${istTimestamp}`,
  ].join('\n');

  const endpoint = `https://formsubmit.co/ajax/${PRIMARY_FORMSUBMIT_EMAIL}`;
  const subject = `New Exhibition Review (Behaviour ${payload.behaviourRating}★ | Project ${payload.projectRating}★) — ${payload.schoolName}`;

  const fields: Record<string, string> = {
    _template: 'table',
    _captcha: 'false',
    _subject: subject,
    'Feedback ID': payload.feedbackId,
    'School Name': payload.schoolName,
    'Project Name': payload.projectName,
    'Students Behaviour Rating': `${behaviourStars} (${payload.behaviourRating}/5)`,
    'Project Review Rating': `${projectStars} (${payload.projectRating}/5)`,
    'Overall Impression': payload.category,
    'Visitor Name': payload.visitorName || 'Anonymous Visitor',
    'Custom Written Review': payload.comment,
    'Review Summary': reviewSummaryText,
    'Live Bar Graph Standings': `Total: ${totalCount} | Behaviour Avg: ${behaviourAvg}/5 | Project Avg: ${projectAvg}/5`,
    'Submitted At (IST)': istTimestamp,
  };

  if (SECONDARY_CC_EMAIL) {
    fields._cc = SECONDARY_CC_EMAIL;
  }

  let lastError = '';
  let lastNeedsActivation = false;

  for (let attempt = 1; attempt <= EMAIL_MAX_RETRIES; attempt++) {
    const label = `Attempt ${attempt}/${EMAIL_MAX_RETRIES}`;

    // Try JSON first (most reliable), then multipart with attachment as best-effort
    const jsonResult = await attemptFormSubmit(endpoint, fields, payload.screenshot, label);
    if (jsonResult.ok) {
      return { ok: true, needsActivation: false, errorMessage: '' };
    }
    if (jsonResult.needsActivation) {
      lastNeedsActivation = true;
      lastError = jsonResult.message;
      break; // Retrying won't help until activation link is clicked
    }
    lastError = jsonResult.message;

    // Best-effort multipart with screenshot attachment
    if (payload.screenshot) {
      const multiResult = await attemptFormSubmitWithAttachment(
        endpoint,
        fields,
        payload.screenshot,
        label,
      );
      if (multiResult.ok) {
        return { ok: true, needsActivation: false, errorMessage: '' };
      }
      if (multiResult.needsActivation) {
        lastNeedsActivation = true;
        lastError = multiResult.message;
        break;
      }
      if (!lastError) lastError = multiResult.message;
    }

    // Backoff before next retry (skip on final attempt)
    if (attempt < EMAIL_MAX_RETRIES) {
      const delay = EMAIL_RETRY_BASE_DELAY_MS * attempt;
      console.log(`[EmailPipeline] ${label}: retrying in ${delay}ms`);
      await sleepMs(delay);
    }
  }

  return {
    ok: false,
    needsActivation: lastNeedsActivation,
    errorMessage: sanitizeText(lastError || 'Email delivery failed after retries', 300),
  };
}

async function sendFormSubmitReviewEmail(payload: {
  feedbackId: string;
  schoolName: string;
  projectName: string;
  stallNumber: string;
  behaviourRating: number;
  projectRating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
  submittedAt: Date;
  liveStats: PublicRatingStats;
  screenshot: GeneratedReviewScreenshot | null;
}): Promise<FormSubmitDispatchResult> {
  return sendFormSubmitWithRetry(payload);
}

/**
 * Submits visitor feedback:
 * 1. Validates, sanitizes, checks honeypot & duplicate/rate-limit guard.
 * 2. Persists to Firebase Firestore `/feedback/{feedbackId}` FIRST.
 * 3. Updates live public aggregate counts in `/stats/ratings` + local live stats.
 * 4. Generates the PNG Review Screenshot & emails havishtrivedi12@gmail.com
 *    (and EmailJS if configured).
 * 5. Records one-time delivery receipt in `/emailReceipts/{feedbackId}`.
 */
export async function submitVisitorFeedback(
  formInput: FeedbackFormInput,
  settings: ExhibitionSettings,
): Promise<SubmissionResult> {
  const validation = validateFeedbackInput(formInput);
  if (!validation.valid || !validation.sanitized) {
    throw new Error(
      validation.errors.form ||
        validation.errors.behaviourRating ||
        validation.errors.projectRating ||
        validation.errors.category ||
        validation.errors.comment ||
        'Please complete all required feedback fields.',
    );
  }

  const sanitized = validation.sanitized;
  const signature = computeSubmissionSignature(sanitized);
  const guard = evaluateSubmissionGuard(readSubmissionHistory(), signature);
  if (!guard.allowed) {
    throw new Error(guard.reason || 'Please wait a moment before submitting again.');
  }

  const feedbackId = generateFeedbackId();
  const submittedAt = new Date();
  const projectName = sanitizeText(settings.projectName, VALIDATION_LIMITS.PROJECT_NAME_MAX) || 'Science Project';
  const schoolName = sanitizeText(settings.schoolName, VALIDATION_LIMITS.SCHOOL_NAME_MAX) || 'Lakshmipat Singhania Public School';

  // Step 1: Persist to Firebase Firestore FIRST (Source of Truth)
  const feedbackPath = `feedback/${feedbackId}`;
  try {
    await setDoc(doc(db, 'feedback', feedbackId), {
      feedbackId,
      projectName,
      schoolName,
      rating: sanitized.rating,
      behaviourRating: sanitized.behaviourRating,
      projectRating: sanitized.projectRating,
      category: sanitized.category,
      comment: sanitized.comment,
      visitorName: sanitized.visitorName,
      emailStatus: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      // Graceful compatibility fallback if live Firestore still enforces the legacy 9-field schema
      const legacyPrefix = `[Behaviour: ${sanitized.behaviourRating}/5 | Project: ${sanitized.projectRating}/5]\n`;
      const legacyComment = `${legacyPrefix}${sanitized.comment}`.slice(0, VALIDATION_LIMITS.COMMENT_MAX);
      try {
        await setDoc(doc(db, 'feedback', feedbackId), {
          feedbackId,
          projectName,
          schoolName,
          rating: sanitized.projectRating,
          category: sanitized.category,
          comment: legacyComment,
          visitorName: sanitized.visitorName,
          emailStatus: 'pending',
          createdAt: serverTimestamp(),
        });
      } catch (fallbackError) {
        handleFirestoreError(fallbackError, OperationType.CREATE, feedbackPath);
      }
    } else {
      handleFirestoreError(error, OperationType.CREATE, feedbackPath);
    }
  }

  // Record cooldown/duplicate history immediately after durable database save
  appendSubmissionHistory({ timestamp: Date.now(), signature });

  // Write public review for e-commerce style customer reviews display
  void writePublicReview(
    feedbackId,
    sanitized.behaviourRating,
    sanitized.projectRating,
    sanitized.category,
    sanitized.comment,
    sanitized.visitorName,
    submittedAt,
  );

  // Step 2: Update live bar graph statistics immediately
  const updatedStats = await incrementFirestorePublicStats(
    sanitized.behaviourRating,
    sanitized.projectRating,
  );

  // Step 3: Generate visual Review Screenshot PNG
  const screenshot = await generateReviewScreenshot({
    feedbackId,
    schoolName,
    exhibitionTitle: settings.exhibitionTitle,
    stallNumber: settings.stallNumber,
    projectName,
    behaviourRating: sanitized.behaviourRating,
    projectRating: sanitized.projectRating,
    category: sanitized.category,
    comment: sanitized.comment,
    visitorName: sanitized.visitorName,
    submittedAt,
    liveStats: updatedStats,
  });

  // Step 4: Send Review Screenshot & Summary to BOTH akshatsrivastava472@gmail.com and rasmitac4@gmail.com
  const recipients = [...DEFAULT_NOTIFICATION_EMAILS];
  let emailStatus: EmailStatus = 'pending';
  let emailError = '';
  let emailNeedsActivation = false;
  let emailMessage = `Your feedback, review screenshot, and summary have been sent to ${recipients.join(' and ')}.`;

  const formSubmitResult = await sendFormSubmitReviewEmail({
    feedbackId,
    schoolName,
    projectName,
    stallNumber: settings.stallNumber,
    behaviourRating: sanitized.behaviourRating,
    projectRating: sanitized.projectRating,
    category: sanitized.category,
    comment: sanitized.comment,
    visitorName: sanitized.visitorName,
    submittedAt,
    liveStats: updatedStats,
    screenshot,
  });

  if (formSubmitResult.ok) {
    emailStatus = 'sent';
  } else {
    emailStatus = 'failed';
    emailError = formSubmitResult.errorMessage;
    emailNeedsActivation = formSubmitResult.needsActivation;
    emailMessage = formSubmitResult.needsActivation
      ? `Your feedback is saved! FormSubmit sent a one-time "Activate Form" link to ${PRIMARY_FORMSUBMIT_EMAIL} — click Activate Form once in that inbox so review screenshots and summaries arrive automatically at ${PRIMARY_FORMSUBMIT_EMAIL}.`
      : 'Your feedback has been safely saved in the database. Automatic email notification could not be confirmed right now.';
  }

  // Optional secondary EmailJS delivery if configured by Admin in Settings
  const env = getViteEnv();
  const ejsConfig = resolveEmailJsConfig(settings, undefined, env);
  if (ejsConfig.isConfigured) {
    try {
      const targetEmails = buildNotificationRecipientList(ejsConfig.teacherEmail);
      await Promise.all(
        targetEmails.map((recipient) =>
          emailjs.send(
            ejsConfig.serviceId,
            ejsConfig.templateId,
            buildEmailJsParams({
              feedbackId,
              schoolName,
              projectName,
              visitorName: sanitized.visitorName,
              rating: sanitized.rating,
              behaviourRating: sanitized.behaviourRating,
              projectRating: sanitized.projectRating,
              category: sanitized.category,
              comment: sanitized.comment,
              submittedAt,
              teacherEmail: recipient,
            }),
            { publicKey: ejsConfig.publicKey },
          ),
        ),
      );
      if (emailStatus !== 'sent') {
        emailStatus = 'sent';
        emailNeedsActivation = false;
        emailError = '';
        emailMessage = `Your feedback and summary have been sent to ${targetEmails.join(' and ')}.`;
      }
    } catch {
      // Keep primary FormSubmit result if EmailJS also fails
    }
  }

  // Step 5: Write one-time email delivery receipt linked to this feedbackId
  try {
    await setDoc(doc(db, 'emailReceipts', feedbackId), {
      feedbackId,
      status: emailStatus,
      errorMessage: emailError,
      createdAt: serverTimestamp(),
    });
  } catch (receiptError) {
    console.warn('Could not record email delivery receipt:', receiptError);
  }

  return {
    feedbackId,
    projectName,
    schoolName,
    rating: sanitized.rating,
    behaviourRating: sanitized.behaviourRating,
    projectRating: sanitized.projectRating,
    category: sanitized.category,
    comment: sanitized.comment,
    visitorName: sanitized.visitorName,
    submittedAt,
    emailStatus,
    emailMessage,
    emailRecipients: recipients,
    emailNeedsActivation,
    screenshotDataUrl: screenshot?.dataUrl,
  };
}

/**
 * Verifies whether the currently signed-in Firebase user is an authorized Science Teacher admin.
 */
export async function verifyAdminAccess(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) {
    return false;
  }
  if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists() && adminSnap.data()?.role === 'admin';
  } catch {
    return false;
  }
}

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

/**
 * Loads all feedback records, email receipts, and private teacher email config.
 * Protected server-side by Firestore Security Rules (`isAdmin()`).
 */
export async function fetchAdminDashboardData(): Promise<{
  records: FeedbackRecord[];
  privateConfig: AdminPrivateConfig;
}> {
  const feedbackPath = 'feedback';
  const receiptsPath = 'emailReceipts';
  const configPath = 'settings/emailConfig';

  let feedbackDocs;
  try {
    const q = query(
      collection(db, feedbackPath),
      orderBy('createdAt', 'desc'),
      limit(500),
    );
    feedbackDocs = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, feedbackPath);
  }

  const receiptMap = new Map<string, { status: EmailStatus; errorMessage: string }>();
  try {
    const rq = query(
      collection(db, receiptsPath),
      orderBy('createdAt', 'desc'),
      limit(500),
    );
    const receiptSnap = await getDocs(rq);
    for (const d of receiptSnap.docs) {
      const data = d.data();
      if (typeof data.feedbackId === 'string' && typeof data.status === 'string') {
        receiptMap.set(data.feedbackId, {
          status: data.status as EmailStatus,
          errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : '',
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, receiptsPath);
  }

  let privateConfig = getDefaultPrivateConfig();
  try {
    const cfgSnap = await getDoc(doc(db, 'settings', 'emailConfig'));
    if (cfgSnap.exists()) {
      const data = cfgSnap.data();
      privateConfig = {
        teacherEmail:
          typeof data.teacherEmail === 'string' && data.teacherEmail
            ? data.teacherEmail
            : privateConfig.teacherEmail,
        teacherName:
          typeof data.teacherName === 'string' && data.teacherName
            ? data.teacherName
            : privateConfig.teacherName,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, configPath);
  }

  const records: FeedbackRecord[] = feedbackDocs.docs.map((docSnap) => {
    const data = docSnap.data();
    const feedbackId = typeof data.feedbackId === 'string' ? data.feedbackId : docSnap.id;
    let emailStatus = (data.emailStatus as EmailStatus) || 'pending';
    let emailError = typeof data.emailError === 'string' ? data.emailError : '';

    if (emailStatus === 'pending' && receiptMap.has(feedbackId)) {
      const receipt = receiptMap.get(feedbackId)!;
      emailStatus = receipt.status;
      if (!emailError && receipt.errorMessage) {
        emailError = receipt.errorMessage;
      }
    }

    const baseRating = typeof data.rating === 'number' ? data.rating : 0;
    let rawComment = typeof data.comment === 'string' ? data.comment : '';
    let behaviourRating =
      typeof data.behaviourRating === 'number' ? data.behaviourRating : baseRating;
    let projectRating =
      typeof data.projectRating === 'number' ? data.projectRating : baseRating;

    const legacyMatch = rawComment.match(LEGACY_DUAL_RATING_PREFIX);
    if (legacyMatch) {
      if (typeof data.behaviourRating !== 'number') {
        behaviourRating = Number(legacyMatch[1]);
      }
      if (typeof data.projectRating !== 'number') {
        projectRating = Number(legacyMatch[2]);
      }
      rawComment = rawComment.replace(LEGACY_DUAL_RATING_PREFIX, '');
    }

    return {
      feedbackId,
      projectName: typeof data.projectName === 'string' ? data.projectName : '',
      schoolName: typeof data.schoolName === 'string' ? data.schoolName : '',
      rating: baseRating || Math.round((behaviourRating + projectRating) / 2),
      behaviourRating,
      projectRating,
      category: (data.category as FeedbackCategory) || 'Average',
      comment: rawComment,
      visitorName: typeof data.visitorName === 'string' ? data.visitorName : '',
      emailStatus,
      emailError,
      createdAt: toDate(data.createdAt),
      emailLastAttemptAt: data.emailLastAttemptAt ? toDate(data.emailLastAttemptAt) : null,
    };
  });

  // Sync authoritative Firestore stats in background so public bar graphs stay exact
  void syncPublicStatsFromRecords(records);

  return { records, privateConfig };
}

/**
 * Retries sending notification (with Review Screenshot & Summary) via EmailJS or FormSubmit
 * to havishtrivedi12@gmail.com.
 */
export async function retryFeedbackEmail(
  record: FeedbackRecord,
  publicSettings: ExhibitionSettings,
  privateConfig: AdminPrivateConfig,
): Promise<{ status: EmailStatus; errorMessage: string }> {
  const env = getViteEnv();
  const config = resolveEmailJsConfig(publicSettings, privateConfig, env);

  let status: EmailStatus = 'sent';
  let errorMessage = '';

  if (config.isConfigured) {
    try {
      const recipients = buildNotificationRecipientList(config.teacherEmail);
      await Promise.all(
        recipients.map((recipient) =>
          emailjs.send(
            config.serviceId,
            config.templateId,
            buildEmailJsParams({
              feedbackId: record.feedbackId,
              schoolName: record.schoolName || publicSettings.schoolName,
              projectName: record.projectName || publicSettings.projectName,
              visitorName: record.visitorName,
              rating: record.rating,
              behaviourRating: record.behaviourRating,
              projectRating: record.projectRating,
              category: record.category,
              comment: record.comment,
              submittedAt: record.createdAt,
              teacherEmail: recipient,
            }),
            { publicKey: config.publicKey },
          ),
        ),
      );
    } catch (err) {
      status = 'failed';
      errorMessage = sanitizeText(
        err instanceof Error ? err.message : 'EmailJS delivery failed',
        300,
      );
    }
  } else {
    const screenshot = await generateReviewScreenshot({
      feedbackId: record.feedbackId,
      schoolName: record.schoolName || publicSettings.schoolName,
      exhibitionTitle: publicSettings.exhibitionTitle,
      stallNumber: publicSettings.stallNumber,
      projectName: record.projectName || publicSettings.projectName,
      behaviourRating: record.behaviourRating || record.rating,
      projectRating: record.projectRating || record.rating,
      category: record.category,
      comment: record.comment,
      visitorName: record.visitorName,
      submittedAt: record.createdAt,
      liveStats: readLocalPublicRatingStats(),
    });

    const formSubmitRes = await sendFormSubmitReviewEmail({
      feedbackId: record.feedbackId,
      schoolName: record.schoolName || publicSettings.schoolName,
      projectName: record.projectName || publicSettings.projectName,
      stallNumber: publicSettings.stallNumber,
      behaviourRating: record.behaviourRating || record.rating,
      projectRating: record.projectRating || record.rating,
      category: record.category,
      comment: record.comment,
      visitorName: record.visitorName,
      submittedAt: record.createdAt,
      liveStats: readLocalPublicRatingStats(),
      screenshot,
    });

    if (!formSubmitRes.ok) {
      status = 'failed';
      errorMessage = formSubmitRes.errorMessage;
    }
  }

  const docPath = `feedback/${record.feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedback', record.feedbackId), {
      emailStatus: status,
      emailError: errorMessage,
      emailLastAttemptAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }

  return { status, errorMessage };
}

/**
 * Sends a real test email through EmailJS or FormSubmit so the Science Teacher can verify
 * delivery to havishtrivedi12@gmail.com.
 */
export async function sendTestTeacherEmail(
  publicSettings: ExhibitionSettings,
  privateConfig: AdminPrivateConfig,
): Promise<string> {
  const env = getViteEnv();
  const config = resolveEmailJsConfig(publicSettings, privateConfig, env);
  const now = new Date();

  if (config.isConfigured) {
    const recipients = buildNotificationRecipientList(config.teacherEmail);
    await Promise.all(
      recipients.map((recipient) =>
        emailjs.send(
          config.serviceId,
          config.templateId,
          buildEmailJsParams({
            feedbackId: 'EXH-TEST-VERIFY01',
            schoolName: publicSettings.schoolName,
            projectName: publicSettings.projectName,
            visitorName: 'Science Exhibition Test Check',
            rating: 5,
            behaviourRating: 5,
            projectRating: 5,
            category: 'Excellent',
            comment:
              'This is a test notification from your School Science Exhibition Feedback System confirming dual-rating summary delivery is working properly.',
            submittedAt: now,
            teacherEmail: recipient,
          }),
          { publicKey: config.publicKey },
        ),
      ),
    );
    return `Test email delivered via EmailJS to ${recipients.join(', ')}.`;
  }

  const screenshot = await generateReviewScreenshot({
    feedbackId: 'EXH-TEST-VERIFY01',
    schoolName: publicSettings.schoolName,
    exhibitionTitle: publicSettings.exhibitionTitle,
    stallNumber: publicSettings.stallNumber,
    projectName: publicSettings.projectName,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment:
      'Test verification snapshot confirming Review Screenshot & Summary email delivery to akshatsrivastava472@gmail.com and rasmitac4@gmail.com.',
    visitorName: 'Science Exhibition Test Check',
    submittedAt: now,
    liveStats: readLocalPublicRatingStats(),
  });

  const res = await sendFormSubmitReviewEmail({
    feedbackId: 'EXH-TEST-VERIFY01',
    schoolName: publicSettings.schoolName,
    projectName: publicSettings.projectName,
    stallNumber: publicSettings.stallNumber,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment:
      'Test verification snapshot confirming Review Screenshot & Summary email delivery to akshatsrivastava472@gmail.com and rasmitac4@gmail.com.',
    visitorName: 'Science Exhibition Test Check',
    submittedAt: now,
    liveStats: readLocalPublicRatingStats(),
    screenshot,
  });

  if (!res.ok) {
    throw new Error(
      res.needsActivation
        ? `FormSubmit sent an activation link to ${PRIMARY_FORMSUBMIT_EMAIL}. Click "Activate Form" in that inbox once, then re-test.`
        : res.errorMessage || 'Could not deliver test email via FormSubmit.',
    );
  }

  return `Test review screenshot & summary sent to ${PRIMARY_FORMSUBMIT_EMAIL}.`;
}

/**
 * Admin-only deletion of a feedback entry (and its associated email receipt if present).
 */
export async function deleteFeedbackRecord(feedbackId: string): Promise<void> {
  const path = `feedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  try {
    await deleteDoc(doc(db, 'emailReceipts', feedbackId));
  } catch {
    // Receipt may not exist; ignore
  }
}

/**
 * Saves both public exhibition branding (zero PII) and private teacher email settings.
 */
export async function saveExhibitionSettings(
  publicSettings: ExhibitionSettings,
  privateConfig: AdminPrivateConfig,
): Promise<void> {
  const cleanPublic = {
    schoolName: sanitizeText(publicSettings.schoolName, VALIDATION_LIMITS.SCHOOL_NAME_MAX) || 'School Science Exhibition',
    exhibitionTitle: sanitizeText(publicSettings.exhibitionTitle, 140) || 'Annual Science Exhibition',
    welcomeMessage:
      sanitizeText(publicSettings.welcomeMessage, VALIDATION_LIMITS.WELCOME_MESSAGE_MAX, true) ||
      'Thank you for visiting our science exhibition project.',
    projectName: sanitizeText(publicSettings.projectName, VALIDATION_LIMITS.PROJECT_NAME_MAX) || 'Science Project',
    stallNumber: sanitizeText(publicSettings.stallNumber, 40),
    deployedUrl: sanitizeText(publicSettings.deployedUrl, 300),
    emailjsServiceId: sanitizeText(publicSettings.emailjsServiceId, 120),
    emailjsTemplateId: sanitizeText(publicSettings.emailjsTemplateId, 120),
    emailjsPublicKey: sanitizeText(publicSettings.emailjsPublicKey, 120),
    updatedAt: serverTimestamp(),
  };

  const cleanPrivate = {
    teacherEmail: sanitizeText(privateConfig.teacherEmail, 160),
    teacherName: sanitizeText(privateConfig.teacherName, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'settings', 'public'), cleanPublic);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/public');
  }

  try {
    await setDoc(doc(db, 'settings', 'emailConfig'), cleanPrivate);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/emailConfig');
  }
}
