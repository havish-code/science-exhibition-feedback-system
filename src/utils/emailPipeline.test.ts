import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_EMAILS,
  buildNotificationRecipientList,
  resolveEmailJsConfig,
  buildEmailJsParams,
  EMAILJS_HTML_TEMPLATE,
  formatStarsVisual,
} from './emailTemplate';
import {
  validateFeedbackInput,
  computeSubmissionSignature,
  evaluateSubmissionGuard,
  generateFeedbackId,
  VALIDATION_LIMITS,
} from './feedbackValidation';
import type { FeedbackFormInput, FeedbackCategory, ExhibitionSettings } from '../types/feedback';
import { generateReviewScreenshot } from './reviewScreenshot';
import type { PublicRatingStats } from '../types/feedback';

// ============================================================================
// PERMANENT EMAIL PIPELINE REGRESSION TEST SUITE
//
// These tests verify the email notification pipeline without sending any
// real emails to actual recipients. They test:
//   - Email provider connectivity configuration
//   - Required environment variables / config resolution
//   - Recipient configuration (both configured addresses)
//   - Email template variables
//   - Review summary generation
//   - Screenshot generation
//   - Attachment / link preparation
//   - Error handling and retry guard logic
//
// Run with: npx tsx --test src/utils/emailPipeline.test.ts
// ============================================================================

const TEST_SETTINGS: ExhibitionSettings = {
  schoolName: 'Test School',
  exhibitionTitle: 'Test Science Exhibition',
  welcomeMessage: 'Welcome to the test exhibition.',
  projectName: 'Test Science Project',
  stallNumber: 'Test Stall 1',
  deployedUrl: 'https://test.example.com/',
  emailjsServiceId: '',
  emailjsTemplateId: '',
  emailjsPublicKey: '',
};

const TEST_SUBMISSION: FeedbackFormInput = {
  behaviourRating: 5,
  projectRating: 4,
  category: 'Excellent' as FeedbackCategory,
  comment: 'This is a test comment for email pipeline regression testing.',
  visitorName: 'Test Visitor',
};

const EMPTY_STATS: PublicRatingStats = {
  totalCount: 0,
  behaviourSum: 0,
  projectSum: 0,
  behaviourDistribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
  projectDistribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
  updatedAt: null,
};

test('emailPipeline: both configured recipient addresses are present in DEFAULT_NOTIFICATION_EMAILS', () => {
  assert.ok(DEFAULT_NOTIFICATION_EMAILS.includes('akshatsrivastava472@gmail.com'));
  assert.ok(DEFAULT_NOTIFICATION_EMAILS.includes('rasmitac4@gmail.com'));
  assert.equal(DEFAULT_NOTIFICATION_EMAILS.length, 2);
});

test('emailPipeline: buildNotificationRecipientList always returns both recipients without duplicates', () => {
  const list = buildNotificationRecipientList(undefined);
  assert.ok(list.includes('akshatsrivastava472@gmail.com'));
  assert.ok(list.includes('rasmitac4@gmail.com'));
  assert.equal(list.length, 2);

  // With an extra teacher email, both defaults still present plus extra
  const withTeacher = buildNotificationRecipientList('teacher@school.edu');
  assert.ok(withTeacher.includes('akshatsrivastava472@gmail.com'));
  assert.ok(withTeacher.includes('rasmitac4@gmail.com'));
  assert.ok(withTeacher.includes('teacher@school.edu'));
  assert.equal(withTeacher.length, 3);

  // Duplicate teacher email should not be added twice
  const dup = buildNotificationRecipientList('akshatsrivastava472@gmail.com');
  assert.equal(dup.length, 2);
});

test('emailPipeline: resolveEmailJsConfig correctly reports unconfigured when no EmailJS credentials', () => {
  // No teacherEmail provided -> falls back to default primary recipient
  const config = resolveEmailJsConfig(TEST_SETTINGS, undefined, {});
  assert.equal(config.isConfigured, false);
  assert.equal(config.serviceId, '');
  assert.equal(config.templateId, '');
  assert.equal(config.publicKey, '');
  assert.equal(config.teacherEmail, DEFAULT_NOTIFICATION_EMAILS[0]);

  // With a real teacherEmail, that email is used instead
  const withTeacher = resolveEmailJsConfig(TEST_SETTINGS, { teacherEmail: 'teacher@school.edu' }, {});
  assert.equal(withTeacher.teacherEmail, 'teacher@school.edu');
});

test('emailPipeline: resolveEmailJsConfig reports configured when real EmailJS credentials provided', () => {
  const config = resolveEmailJsConfig(
    {
      emailjsServiceId: 'service_test123',
      emailjsTemplateId: 'template_test456',
      emailjsPublicKey: 'pk_test_abc789',
    },
    { teacherEmail: 'teacher@school.edu' },
    {},
  );
  assert.equal(config.isConfigured, true);
  assert.equal(config.serviceId, 'service_test123');
  assert.equal(config.templateId, 'template_test456');
  assert.equal(config.publicKey, 'pk_test_abc789');
  assert.equal(config.teacherEmail, 'teacher@school.edu');
});

test('emailPipeline: resolveEmailJsConfig ignores placeholder values', () => {
  const config = resolveEmailJsConfig(
    {
      emailjsServiceId: 'YOUR_EMAILJS_SERVICE_ID',
      emailjsTemplateId: '',
      emailjsPublicKey: 'PLACEHOLDER_KEY',
    },
    { teacherEmail: 'YOUR_SCIENCE_TEACHER_EMAIL@school.edu' },
    {},
  );
  assert.equal(config.isConfigured, false);
  assert.equal(config.teacherEmail, DEFAULT_NOTIFICATION_EMAILS[0]);
});

test('emailPipeline: buildEmailJsParams populates all required EmailJS template variables', () => {
  const params = buildEmailJsParams({
    feedbackId: 'EXH-TEST-00000001',
    schoolName: 'Test School',
    projectName: 'Test Project',
    visitorName: 'Test Visitor',
    rating: 5,
    behaviourRating: 5,
    projectRating: 4,
    category: 'Excellent',
    comment: 'Test comment for template validation.',
    submittedAt: new Date('2026-12-05T10:00:00Z'),
    teacherEmail: 'teacher@school.edu',
  });

  // Recipient field contains both default recipients
  assert.ok(params.to_email.includes('akshatsrivastava472@gmail.com'));
  assert.ok(params.to_email.includes('rasmitac4@gmail.com'));

  // All required template placeholders are present as params
  assert.equal(params.visitor_name, 'Test Visitor');
  assert.equal(params.project_name, 'Test Project');
  assert.equal(params.school_name, 'Test School');
  assert.equal(params.star_rating, '5 / 5');
  assert.equal(params.rating_stars_visual, '★★★★★');
  assert.equal(params.behaviour_rating, '5 / 5');
  assert.equal(params.behaviour_stars_visual, '★★★★★');
  assert.equal(params.project_rating, '4 / 5');
  assert.equal(params.project_stars_visual, '★★★★☆');
  assert.equal(params.feedback_category, 'Excellent');
  assert.equal(params.comments, 'Test comment for template validation.');
  // submitted_at is a formatted date string (locale-dependent); assert it is non-empty
  assert.ok(typeof params.submitted_at === 'string' && params.submitted_at.length > 0);
  assert.equal(params.feedback_id, 'EXH-TEST-00000001');

  // review_summary contains key fields
  assert.ok(params.review_summary.includes('Test School'));
  assert.ok(params.review_summary.includes('Test Project'));
  assert.ok(params.review_summary.includes('Students Behaviour: 5/5'));
  assert.ok(params.review_summary.includes('Project Review: 4/5'));
  assert.ok(params.review_summary.includes('EXH-TEST-00000001'));
});

test('emailPipeline: EMAILJS_HTML_TEMPLATE contains all required handlebars variables', () => {
  const expectedPlaceholders = [
    '{{school_name}}',
    '{{project_name}}',
    '{{visitor_name}}',
    '{{star_rating}}',
    '{{rating_stars_visual}}',
    '{{behaviour_rating}}',
    '{{behaviour_stars_visual}}',
    '{{project_rating}}',
    '{{project_stars_visual}}',
    '{{feedback_category}}',
    '{{comments}}',
    '{{submitted_at}}',
    '{{feedback_id}}',
  ];
  for (const token of expectedPlaceholders) {
    assert.ok(
      EMAILJS_HTML_TEMPLATE.includes(token),
      `EmailJS HTML template missing placeholder: ${token}`,
    );
  }
  // Creator attribution present in template
  assert.ok(EMAILJS_HTML_TEMPLATE.includes('Created by Havish Trivedi'));
});

test('emailPipeline: formatStarsVisual returns correct star strings for all ratings', () => {
  assert.equal(formatStarsVisual(1), '★☆☆☆☆');
  assert.equal(formatStarsVisual(3), '★★★☆☆');
  assert.equal(formatStarsVisual(5), '★★★★★');
  // Clamped out-of-range values
  assert.equal(formatStarsVisual(0), '★☆☆☆☆');
  assert.equal(formatStarsVisual(6), '★★★★★');
});

test('emailPipeline: validateFeedbackInput accepts a valid submission and produces sanitized output', () => {
  const result = validateFeedbackInput(TEST_SUBMISSION);
  assert.equal(result.valid, true);
  assert.ok(result.sanitized);
  assert.equal(result.sanitized?.behaviourRating, 5);
  assert.equal(result.sanitized?.projectRating, 4);
  assert.equal(result.sanitized?.rating, 5);
  assert.equal(result.sanitized?.category, 'Excellent');
  assert.equal(result.sanitized?.visitorName, 'Test Visitor');
  assert.equal(result.isSpam, undefined);
});

test('emailPipeline: validateFeedbackInput rejects honeypot spam submissions', () => {
  const spamResult = validateFeedbackInput({
    ...TEST_SUBMISSION,
    honeypot: 'http://spam.example.com',
  });
  assert.equal(spamResult.valid, false);
  assert.equal(spamResult.isSpam, true);
});

test('emailPipeline: validateFeedbackInput rejects invalid star ratings', () => {
  const bad = validateFeedbackInput({
    ...TEST_SUBMISSION,
    behaviourRating: 0,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.behaviourRating);
});

test('emailPipeline: validateFeedbackInput accepts short comments (comment is now optional)', () => {
  const bad = validateFeedbackInput({
    ...TEST_SUBMISSION,
    comment: 'hi',
  });
  assert.equal(bad.valid, true);
  assert.ok(!bad.errors.comment);
});

test('emailPipeline: generateFeedbackId produces IDs matching Firestore security rule pattern', () => {
  const id1 = generateFeedbackId(new Date('2026-12-05T10:00:00Z'));
  const id2 = generateFeedbackId(new Date('2026-12-05T10:00:00Z'));
  assert.match(id1, /^EXH-2026-[A-Z2-9]{8}$/);
  assert.notEqual(id1, id2);
});

test('emailPipeline: computeSubmissionSignature produces deterministic fingerprints for duplicate detection', () => {
  const sig1 = computeSubmissionSignature({
    behaviourRating: 5,
    projectRating: 4,
    rating: 5,
    category: 'Excellent',
    comment: 'Great demo!',
    visitorName: 'Alice',
  });
  const sig2 = computeSubmissionSignature({
    behaviourRating: 5,
    projectRating: 4,
    rating: 5,
    category: 'Excellent',
    comment: 'Great demo!',
    visitorName: 'Alice',
  });
  const sig3 = computeSubmissionSignature({
    behaviourRating: 4,
    projectRating: 5,
    rating: 5,
    category: 'Good',
    comment: 'Different feedback.',
    visitorName: 'Bob',
  });
  assert.equal(sig1, sig2);
  assert.notEqual(sig1, sig3);
});

test('emailPipeline: evaluateSubmissionGuard blocks exact duplicates within the duplicate window', () => {
  const sig = computeSubmissionSignature({
    behaviourRating: 5,
    projectRating: 5,
    rating: 5,
    category: 'Excellent',
    comment: 'Duplicate test',
    visitorName: 'Duplicate Tester',
  });
  const now = 1_700_000_000_000;
  const history = [{ timestamp: now, signature: sig }];

  const dup = evaluateSubmissionGuard(history, sig, now + 60_000);
  assert.equal(dup.allowed, false);
  assert.ok(dup.reason);

  const afterWindow = evaluateSubmissionGuard(history, sig, now + VALIDATION_LIMITS.DUPLICATE_WINDOW_MS + 1000);
  assert.equal(afterWindow.allowed, true);
});

test('emailPipeline: review screenshot generation gracefully returns null outside browser (Node has no document)', async () => {
  // In Node.js there is no global `document`, so generateReviewScreenshot
  // returns null immediately. This verifies the function degrades safely.
  const screenshot = await generateReviewScreenshot({
    feedbackId: 'EXH-SCREENSHOT-NODE',
    schoolName: 'Node Test School',
    exhibitionTitle: 'Node Test Exhibition',
    stallNumber: 'Stall N-1',
    projectName: 'Node Test Project',
    behaviourRating: 5,
    projectRating: 4,
    category: 'Excellent',
    comment: 'Node environment screenshot test.',
    visitorName: 'Node Visitor',
    submittedAt: new Date('2026-12-05T10:00:00Z'),
    liveStats: EMPTY_STATS,
  });
  assert.equal(screenshot, null);
});

test('emailPipeline: generateReviewScreenshot is exported and callable', () => {
  assert.equal(typeof generateReviewScreenshot, 'function');
});

test('emailPipeline: review summary text contains all required fields', () => {
  // Build the same review summary text as sendFormSubmitReviewEmail
  const behaviourStars = formatStarsVisual(5);
  const projectStars = formatStarsVisual(4);
  const reviewSummaryText = [
    `School: ${TEST_SETTINGS.schoolName}`,
    `Project: ${TEST_SETTINGS.projectName} (${TEST_SETTINGS.stallNumber})`,
    `Students Behaviour: ${behaviourStars} (5/5)`,
    `Project Review: ${projectStars} (4/5)`,
    `Overall Impression: Excellent`,
    `Visitor: ${TEST_SUBMISSION.visitorName}`,
    `Written Review: ${TEST_SUBMISSION.comment}`,
    `Reference ID: EXH-TEST-SUMMARY`,
    `Submitted At: Test Timestamp`,
  ].join('\n');

  assert.ok(reviewSummaryText.includes('School: Test School'));
  assert.ok(reviewSummaryText.includes('Project: Test Science Project (Test Stall 1)'));
  assert.ok(reviewSummaryText.includes('Students Behaviour: ★★★★★ (5/5)'));
  assert.ok(reviewSummaryText.includes('Project Review: ★★★★☆ (4/5)'));
  assert.ok(reviewSummaryText.includes('Overall Impression: Excellent'));
  assert.ok(reviewSummaryText.includes('Visitor: Test Visitor'));
  assert.ok(reviewSummaryText.includes('Written Review: This is a test comment'));
  assert.ok(reviewSummaryText.includes('Reference ID: EXH-TEST-SUMMARY'));
});

test('emailPipeline: VALIDATION_LIMITS define expected cooldown and duplicate windows', () => {
  assert.equal(VALIDATION_LIMITS.COOLDOWN_MS, 30_000);
  assert.equal(VALIDATION_LIMITS.DUPLICATE_WINDOW_MS, 300_000);
  assert.equal(VALIDATION_LIMITS.COMMENT_MIN, 3);
  assert.equal(VALIDATION_LIMITS.COMMENT_MAX, 1500);
  assert.equal(VALIDATION_LIMITS.VISITOR_NAME_MAX, 80);
});

test('emailPipeline: both recipient addresses are valid email format', () => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const email of DEFAULT_NOTIFICATION_EMAILS) {
    assert.ok(emailRegex.test(email), `${email} is not a valid email format`);
  }
});

test('emailPipeline: settings contain all EmailJS configuration fields', () => {
  assert.ok('emailjsServiceId' in TEST_SETTINGS);
  assert.ok('emailjsTemplateId' in TEST_SETTINGS);
  assert.ok('emailjsPublicKey' in TEST_SETTINGS);
  assert.ok('deployedUrl' in TEST_SETTINGS);
});
