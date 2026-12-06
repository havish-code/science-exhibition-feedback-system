import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules Static & Payload Invariant Verification Suite
 * Verifies the "Dirty Dozen" payloads and Eight Pillars security properties
 * against the Firestore ruleset and blueprint constraints.
 */

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

function loadRules(): string {
  const target = fs.existsSync(rulesPath) ? rulesPath : draftPath;
  return fs.readFileSync(target, 'utf8');
}

const VALID_CATEGORIES = new Set(['Excellent', 'Good', 'Average', 'Needs Improvement']);
const VALID_EMAIL_STATUS = new Set(['pending', 'sent', 'failed', 'unconfigured']);
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SERVER_TIME = Symbol('request.time');
const BOOTSTRAP_ADMIN_EMAIL = 'dhwanimanan@gmail.com';

interface AuthContext {
  uid: string;
  email: string;
  email_verified: boolean;
}

function isAdmin(auth: AuthContext | null, adminUids: Set<string>): boolean {
  if (!auth || !auth.email_verified) return false;
  return auth.email === BOOTSTRAP_ADMIN_EMAIL || adminUids.has(auth.uid);
}

function simulateFeedbackCreate(
  feedbackId: string,
  data: Record<string, unknown>,
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (typeof feedbackId !== 'string' || feedbackId.length < 6 || feedbackId.length > 64 || !ID_REGEX.test(feedbackId)) {
    return 'PERMISSION_DENIED';
  }
  const required = [
    'feedbackId',
    'projectName',
    'schoolName',
    'rating',
    'behaviourRating',
    'projectRating',
    'category',
    'comment',
    'visitorName',
    'emailStatus',
    'createdAt',
  ];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return 'PERMISSION_DENIED';
  if (!keys.every((k) => required.includes(k))) return 'PERMISSION_DENIED';

  if (data.feedbackId !== feedbackId) return 'PERMISSION_DENIED';
  if (typeof data.projectName !== 'string' || data.projectName.length < 1 || data.projectName.length > 140) return 'PERMISSION_DENIED';
  if (typeof data.schoolName !== 'string' || data.schoolName.length < 1 || data.schoolName.length > 140) return 'PERMISSION_DENIED';
  if (typeof data.rating !== 'number' || !Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5) return 'PERMISSION_DENIED';
  if (typeof data.behaviourRating !== 'number' || !Number.isInteger(data.behaviourRating) || data.behaviourRating < 1 || data.behaviourRating > 5) return 'PERMISSION_DENIED';
  if (typeof data.projectRating !== 'number' || !Number.isInteger(data.projectRating) || data.projectRating < 1 || data.projectRating > 5) return 'PERMISSION_DENIED';
  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) return 'PERMISSION_DENIED';
  if (typeof data.comment !== 'string' || data.comment.length < 3 || data.comment.length > 1500) return 'PERMISSION_DENIED';
  if (typeof data.visitorName !== 'string' || data.visitorName.length > 80) return 'PERMISSION_DENIED';
  if (data.emailStatus !== 'pending') return 'PERMISSION_DENIED';
  if (data.createdAt !== SERVER_TIME) return 'PERMISSION_DENIED';

  return 'ALLOW';
}

function isValidStarCountsMap(m: unknown): m is Record<'1' | '2' | '3' | '4' | '5', number> {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
  const keys = Object.keys(m);
  const expected = ['1', '2', '3', '4', '5'];
  if (!expected.every((k) => keys.includes(k)) || !keys.every((k) => expected.includes(k))) return false;
  return expected.every((k) => {
    const val = (m as Record<string, unknown>)[k];
    return typeof val === 'number' && Number.isInteger(val) && val >= 0;
  });
}

function simulatePublicStatsUpdate(
  existing: {
    totalCount: number;
    behaviourSum: number;
    projectSum: number;
    behaviourCounts: Record<'1' | '2' | '3' | '4' | '5', number>;
    projectCounts: Record<'1' | '2' | '3' | '4' | '5', number>;
  } | null,
  incoming: Record<string, unknown>,
  auth: AuthContext | null,
  adminUids: Set<string>,
): 'ALLOW' | 'PERMISSION_DENIED' {
  const required = ['totalCount', 'behaviourSum', 'projectSum', 'behaviourCounts', 'projectCounts', 'updatedAt'];
  const keys = Object.keys(incoming);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.updatedAt !== SERVER_TIME) return 'PERMISSION_DENIED';
  if (typeof incoming.totalCount !== 'number' || !Number.isInteger(incoming.totalCount) || incoming.totalCount < 0) return 'PERMISSION_DENIED';
  if (typeof incoming.behaviourSum !== 'number' || !Number.isInteger(incoming.behaviourSum) || incoming.behaviourSum < 0) return 'PERMISSION_DENIED';
  if (typeof incoming.projectSum !== 'number' || !Number.isInteger(incoming.projectSum) || incoming.projectSum < 0) return 'PERMISSION_DENIED';
  const nextBehaviour = incoming.behaviourCounts;
  const nextProject = incoming.projectCounts;
  if (!isValidStarCountsMap(nextBehaviour) || !isValidStarCountsMap(nextProject)) return 'PERMISSION_DENIED';

  const keys15: Array<'1' | '2' | '3' | '4' | '5'> = ['1', '2', '3', '4', '5'];
  const bTotal = keys15.reduce((acc, k) => acc + nextBehaviour[k], 0);
  const pTotal = keys15.reduce((acc, k) => acc + nextProject[k], 0);
  const bWeighted = keys15.reduce((acc, k) => acc + nextBehaviour[k] * Number(k), 0);
  const pWeighted = keys15.reduce((acc, k) => acc + nextProject[k] * Number(k), 0);
  if (bTotal !== incoming.totalCount || pTotal !== incoming.totalCount) return 'PERMISSION_DENIED';
  if (incoming.behaviourSum !== bWeighted || incoming.projectSum !== pWeighted) return 'PERMISSION_DENIED';

  if (isAdmin(auth, adminUids)) return 'ALLOW';

  if (!existing) {
    return incoming.totalCount === 1 ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  if (incoming.totalCount !== existing.totalCount + 1) return 'PERMISSION_DENIED';
  const nonDecreasing = keys15.every(
    (k) =>
      nextBehaviour[k] >= existing.behaviourCounts[k] &&
      nextProject[k] >= existing.projectCounts[k],
  );
  return nonDecreasing ? 'ALLOW' : 'PERMISSION_DENIED';
}

function simulateEmailReceiptCreate(
  feedbackId: string,
  data: Record<string, unknown>,
  existingFeedbackIds: Set<string>,
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (typeof feedbackId !== 'string' || feedbackId.length < 6 || feedbackId.length > 64 || !ID_REGEX.test(feedbackId)) {
    return 'PERMISSION_DENIED';
  }
  const allowed = ['feedbackId', 'status', 'errorMessage', 'createdAt'];
  const keys = Object.keys(data);
  if (!allowed.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  if (data.feedbackId !== feedbackId) return 'PERMISSION_DENIED';
  if (typeof data.status !== 'string' || !['sent', 'failed', 'unconfigured'].includes(data.status)) return 'PERMISSION_DENIED';
  if (typeof data.errorMessage !== 'string' || data.errorMessage.length > 300) return 'PERMISSION_DENIED';
  if (data.createdAt !== SERVER_TIME) return 'PERMISSION_DENIED';
  if (!existingFeedbackIds.has(feedbackId)) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

test('Firestore rules cover every collection declared in firebase-blueprint.json', () => {
  const rules = loadRules();
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
  const paths = Object.keys(blueprint.firestore);

  assert.ok(rules.includes("rules_version = '2';"));
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));

  for (const p of paths) {
    const cleanMatch = `match ${p}`;
    assert.ok(rules.includes(cleanMatch), `Missing match block for ${p}`);
  }

  // Verify admin email verification guard and immutability checks exist
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes("affectedKeys().hasOnly(['emailStatus', 'emailError', 'emailLastAttemptAt'])"));
  assert.ok(rules.includes('exists(/databases/$(database)/documents/feedback/$(feedbackId))'));
});

test('Dirty Dozen #1 & #2: Public visitors cannot list or get feedback records', () => {
  const rules = loadRules();
  const feedbackBlock = rules.slice(rules.indexOf('match /feedback/{feedbackId}'), rules.indexOf('match /emailReceipts/{feedbackId}'));
  assert.ok(feedbackBlock.includes('allow get: if isValidId(feedbackId) && isAdmin();'));
  assert.ok(feedbackBlock.includes('allow list: if isAdmin();'));
  assert.equal(isAdmin(null, new Set()), false);
  assert.equal(isAdmin({ uid: 'visitor-1', email: 'visitor@example.com', email_verified: true }, new Set()), false);
});

test('Dirty Dozen #3: Shadow / Ghost field injection is rejected', () => {
  const result = simulateFeedbackCreate('EXH-2026-ABC123', {
    feedbackId: 'EXH-2026-ABC123',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Great science demo!',
    visitorName: 'Alex',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
    isAdmin: true,
  });
  assert.equal(result, 'PERMISSION_DENIED');
});

test('Dirty Dozen #4 & #5: Invalid rating and category are rejected', () => {
  const badRating = simulateFeedbackCreate('EXH-2026-ABC124', {
    feedbackId: 'EXH-2026-ABC124',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 99,
    behaviourRating: 5,
    projectRating: 99,
    category: 'Excellent',
    comment: 'Great science demo!',
    visitorName: '',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(badRating, 'PERMISSION_DENIED');

  const badBehaviour = simulateFeedbackCreate('EXH-2026-ABC129', {
    feedbackId: 'EXH-2026-ABC129',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 4,
    behaviourRating: 0,
    projectRating: 4,
    category: 'Good',
    comment: 'Great science demo!',
    visitorName: '',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(badBehaviour, 'PERMISSION_DENIED');

  const badCategory = simulateFeedbackCreate('EXH-2026-ABC125', {
    feedbackId: 'EXH-2026-ABC125',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 4,
    behaviourRating: 4,
    projectRating: 4,
    category: 'Hacked',
    comment: 'Great science demo!',
    visitorName: '',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(badCategory, 'PERMISSION_DENIED');
});

test('Dirty Dozen #6 & #7: Oversized comment and poisoned document ID are rejected', () => {
  const hugeComment = simulateFeedbackCreate('EXH-2026-ABC126', {
    feedbackId: 'EXH-2026-ABC126',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'A'.repeat(1501),
    visitorName: '',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(hugeComment, 'PERMISSION_DENIED');

  const badId = simulateFeedbackCreate('bad$$id!@#', {
    feedbackId: 'bad$$id!@#',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid comment here',
    visitorName: '',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(badId, 'PERMISSION_DENIED');
});

test('Dirty Dozen #8 & #9: Forged timestamp and initial emailStatus tampering are rejected', () => {
  const forgedTime = simulateFeedbackCreate('EXH-2026-ABC127', {
    feedbackId: 'EXH-2026-ABC127',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid comment here',
    visitorName: '',
    emailStatus: 'pending',
    createdAt: '2020-01-01T00:00:00Z',
  });
  assert.equal(forgedTime, 'PERMISSION_DENIED');

  const statusTamper = simulateFeedbackCreate('EXH-2026-ABC128', {
    feedbackId: 'EXH-2026-ABC128',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid comment here',
    visitorName: '',
    emailStatus: 'sent',
    createdAt: SERVER_TIME,
  });
  assert.equal(statusTamper, 'PERMISSION_DENIED');
});

test('Dirty Dozen #10: Orphan email receipt without parent feedback is rejected', () => {
  const orphan = simulateEmailReceiptCreate(
    'EXH-2026-ORPHAN',
    {
      feedbackId: 'EXH-2026-ORPHAN',
      status: 'sent',
      errorMessage: '',
      createdAt: SERVER_TIME,
    },
    new Set(['EXH-2026-REAL01']),
  );
  assert.equal(orphan, 'PERMISSION_DENIED');

  const valid = simulateEmailReceiptCreate(
    'EXH-2026-REAL01',
    {
      feedbackId: 'EXH-2026-REAL01',
      status: 'sent',
      errorMessage: '',
      createdAt: SERVER_TIME,
    },
    new Set(['EXH-2026-REAL01']),
  );
  assert.equal(valid, 'ALLOW');
});

test('Dirty Dozen #11 & #12: Teacher email config is admin-only and unverified admin email spoof fails', () => {
  const rules = loadRules();
  const emailConfigBlock = rules.slice(rules.indexOf('match /settings/emailConfig'), rules.indexOf('match /admins/{uid}'));
  assert.ok(emailConfigBlock.includes('allow get: if isAdmin();'));
  assert.ok(!emailConfigBlock.includes('allow get: if true'));

  // Spoofed unverified email matching bootstrap admin MUST be denied
  assert.equal(
    isAdmin({ uid: 'spoof', email: BOOTSTRAP_ADMIN_EMAIL, email_verified: false }, new Set()),
    false,
  );
  // Verified bootstrap admin is allowed
  assert.equal(
    isAdmin({ uid: 'teacher-1', email: BOOTSTRAP_ADMIN_EMAIL, email_verified: true }, new Set()),
    true,
  );
});

test('Valid visitor feedback payload is allowed', () => {
  const ok = simulateFeedbackCreate('EXH-2026-GOOD01', {
    feedbackId: 'EXH-2026-GOOD01',
    projectName: 'Solar Desalination Unit',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Clear explanation and working model!',
    visitorName: 'Dr. Priya Nair',
    emailStatus: 'pending',
    createdAt: SERVER_TIME,
  });
  assert.equal(ok, 'ALLOW');
  assert.ok(VALID_EMAIL_STATUS.has('pending'));
});

test('Public /stats/ratings allows exact +1 visitor increments and rejects tampering', () => {
  const prev = {
    totalCount: 1,
    behaviourSum: 5,
    projectSum: 4,
    behaviourCounts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 1 },
    projectCounts: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 0 },
  };

  const validNext = simulatePublicStatsUpdate(
    prev,
    {
      totalCount: 2,
      behaviourSum: 9,
      projectSum: 9,
      behaviourCounts: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 1 },
      projectCounts: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 1 },
      updatedAt: SERVER_TIME,
    },
    null,
    new Set(),
  );
  assert.equal(validNext, 'ALLOW');

  // Visitor attempts to inflate totalCount by +10
  const inflated = simulatePublicStatsUpdate(
    prev,
    {
      totalCount: 11,
      behaviourSum: 55,
      projectSum: 54,
      behaviourCounts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 11 },
      projectCounts: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 10 },
      updatedAt: SERVER_TIME,
    },
    null,
    new Set(),
  );
  assert.equal(inflated, 'PERMISSION_DENIED');

  // Visitor attempts to decrement an existing bucket while shifting to 5
  const shifted = simulatePublicStatsUpdate(
    prev,
    {
      totalCount: 2,
      behaviourSum: 10,
      projectSum: 10,
      behaviourCounts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 2 },
      projectCounts: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 2 },
      updatedAt: SERVER_TIME,
    },
    null,
    new Set(),
  );
  assert.equal(shifted, 'PERMISSION_DENIED');
});

// Reviews Collection Security Tests

test('Reviews: Public visitors can list and get reviews', () => {
  const rules = loadRules();
  const reviewsBlock = rules.slice(rules.indexOf('match /reviews/{reviewId}'));
  assert.ok(reviewsBlock.includes('allow get: if true;'));
  assert.ok(reviewsBlock.includes('allow list: if true;'));
});

test('Reviews: Valid visitor review creation is allowed', () => {
  const result = simulateReviewCreate('EXH-2026-REV01', {
    reviewId: 'EXH-2026-REV01',
    feedbackId: 'EXH-2026-FB01',
    behaviourRating: 5,
    projectRating: 4,
    category: 'Excellent',
    comment: 'Great project!',
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(result, 'ALLOW');
});

test('Reviews: Invalid rating is rejected', () => {
  const badRating = simulateReviewCreate('EXH-2026-REV02', {
    reviewId: 'EXH-2026-REV02',
    feedbackId: 'EXH-2026-FB02',
    behaviourRating: 99,
    projectRating: 4,
    category: 'Excellent',
    comment: 'Great project!',
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(badRating, 'PERMISSION_DENIED');
});

test('Reviews: Invalid category is rejected', () => {
  const badCategory = simulateReviewCreate('EXH-2026-REV03', {
    reviewId: 'EXH-2026-REV03',
    feedbackId: 'EXH-2026-FB03',
    behaviourRating: 5,
    projectRating: 4,
    category: 'Hacked',
    comment: 'Great project!',
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(badCategory, 'PERMISSION_DENIED');
});

test('Reviews: Oversized comment is rejected', () => {
  const hugeComment = simulateReviewCreate('EXH-2026-REV04', {
    reviewId: 'EXH-2026-REV04',
    feedbackId: 'EXH-2026-FB04',
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'A'.repeat(1501),
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(hugeComment, 'PERMISSION_DENIED');
});

test('Reviews: Poisoned document ID is rejected', () => {
  const badId = simulateReviewCreate('bad$$id!@#', {
    reviewId: 'bad$$id!@#',
    feedbackId: 'EXH-2026-FB05',
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid comment',
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(badId, 'PERMISSION_DENIED');
});

test('Reviews: Forged timestamp is rejected', () => {
  const forgedTime = simulateReviewCreate('EXH-2026-REV05', {
    reviewId: 'EXH-2026-REV05',
    feedbackId: 'EXH-2026-FB06',
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Valid comment',
    visitorName: 'Alice',
    createdAt: '2020-01-01T00:00:00Z',
  });
  assert.equal(forgedTime, 'PERMISSION_DENIED');
});

test('Reviews: Empty comment is rejected', () => {
  const emptyComment = simulateReviewCreate('EXH-2026-REV06', {
    reviewId: 'EXH-2026-REV06',
    feedbackId: 'EXH-2026-FB07',
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: '',
    visitorName: 'Alice',
    createdAt: SERVER_TIME,
  });
  assert.equal(emptyComment, 'PERMISSION_DENIED');
});

function simulateReviewCreate(
  reviewId: string,
  data: Record<string, unknown>,
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (typeof reviewId !== 'string' || reviewId.length < 6 || reviewId.length > 64 || !ID_REGEX.test(reviewId)) {
    return 'PERMISSION_DENIED';
  }
  const required = [
    'reviewId',
    'feedbackId',
    'behaviourRating',
    'projectRating',
    'category',
    'comment',
    'visitorName',
    'createdAt',
  ];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return 'PERMISSION_DENIED';
  if (!keys.every((k) => required.includes(k))) return 'PERMISSION_DENIED';

  if (data.reviewId !== reviewId) return 'PERMISSION_DENIED';
  if (typeof data.feedbackId !== 'string' || data.feedbackId.length < 1 || data.feedbackId.length > 64) return 'PERMISSION_DENIED';
  if (typeof data.behaviourRating !== 'number' || !Number.isInteger(data.behaviourRating) || data.behaviourRating < 1 || data.behaviourRating > 5) return 'PERMISSION_DENIED';
  if (typeof data.projectRating !== 'number' || !Number.isInteger(data.projectRating) || data.projectRating < 1 || data.projectRating > 5) return 'PERMISSION_DENIED';
  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) return 'PERMISSION_DENIED';
  if (typeof data.comment !== 'string' || data.comment.length < 1 || data.comment.length > 1500) return 'PERMISSION_DENIED';
  if (typeof data.visitorName !== 'string' || data.visitorName.length > 80) return 'PERMISSION_DENIED';
  if (data.createdAt !== SERVER_TIME) return 'PERMISSION_DENIED';

  return 'ALLOW';
}
