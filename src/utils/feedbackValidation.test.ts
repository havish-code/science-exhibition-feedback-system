import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALIDATION_LIMITS,
  computeSubmissionSignature,
  evaluateSubmissionGuard,
  generateFeedbackId,
  isValidEmailAddress,
  isValidHttpUrl,
  sanitizeText,
  validateFeedbackInput,
} from './feedbackValidation';

test('sanitizeText strips HTML tags, control chars, and enforces maxLength', () => {
  const dirty = '  Hello <script>alert(1)</script>\u0000 world!  ';
  const clean = sanitizeText(dirty, 100, false);
  assert.equal(clean, 'Hello scriptalert(1)/script world!');
  assert.equal(sanitizeText('abcdef', 4), 'abcd');
});

test('validateFeedbackInput rejects empty/invalid dual ratings, category, comment, and honeypot bots', () => {
  const empty = validateFeedbackInput({
    behaviourRating: 0,
    projectRating: 0,
    category: '',
    comment: 'hi',
    visitorName: '',
  });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.behaviourRating);
  assert.ok(empty.errors.projectRating);
  assert.ok(empty.errors.category);
  // Comment is optional — no error for short comment

  const bot = validateFeedbackInput({
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid looking spam text',
    visitorName: 'Bot',
    honeypot: 'http://spam.example',
  });
  assert.equal(bot.valid, false);
  assert.equal(bot.isSpam, true);
});

test('validateFeedbackInput accepts valid dual star ratings with optional blank visitor name', () => {
  const res = validateFeedbackInput({
    behaviourRating: 5,
    projectRating: 4,
    category: 'Excellent',
    comment: 'Loved the solar desalination working model and student team!',
    visitorName: '',
  });
  assert.equal(res.valid, true);
  assert.equal(res.sanitized?.behaviourRating, 5);
  assert.equal(res.sanitized?.projectRating, 4);
  assert.equal(res.sanitized?.rating, 5);
  assert.equal(res.sanitized?.category, 'Excellent');
  assert.equal(res.sanitized?.visitorName, '');
});

test('generateFeedbackId matches Firestore security rule ID regex', () => {
  const id1 = generateFeedbackId(new Date('2026-12-05T10:00:00Z'));
  const id2 = generateFeedbackId(new Date('2026-12-05T10:00:00Z'));
  assert.match(id1, /^EXH-2026-[A-Z2-9]{8}$/);
  assert.notEqual(id1, id2);
});

test('evaluateSubmissionGuard blocks accidental duplicates and enforces cooldown', () => {
  const sigA = computeSubmissionSignature({
    behaviourRating: 5,
    projectRating: 5,
    rating: 5,
    category: 'Excellent',
    comment: 'Amazing demonstration',
    visitorName: 'Meera',
  });
  const sigB = computeSubmissionSignature({
    behaviourRating: 4,
    projectRating: 5,
    rating: 5,
    category: 'Good',
    comment: 'Very informative stall',
    visitorName: 'Rohan',
  });

  const t0 = 1_700_000_000_000;
  const history = [{ timestamp: t0, signature: sigA }];

  // Exact duplicate within duplicate window -> blocked
  const dupCheck = evaluateSubmissionGuard(history, sigA, t0 + 60_000);
  assert.equal(dupCheck.allowed, false);
  assert.match(dupCheck.reason ?? '', /already submitted/i);

  // Different payload within 30s cooldown -> blocked
  const fastCheck = evaluateSubmissionGuard(history, sigB, t0 + 10_000);
  assert.equal(fastCheck.allowed, false);
  assert.equal(fastCheck.waitSeconds, 20);

  // Different payload after cooldown -> allowed
  const okCheck = evaluateSubmissionGuard(history, sigB, t0 + VALIDATION_LIMITS.COOLDOWN_MS + 1000);
  assert.equal(okCheck.allowed, true);
});

test('email and URL validators handle valid and invalid inputs', () => {
  assert.equal(isValidEmailAddress('teacher@school.edu'), true);
  assert.equal(isValidEmailAddress(''), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);

  assert.equal(isValidHttpUrl('https://science-expo.web.app'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
});
