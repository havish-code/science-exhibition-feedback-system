import test from 'node:test';
import assert from 'node:assert/strict';
import type { FeedbackRecord } from '../types/feedback';
import {
  applySubmissionToPublicStats,
  buildFeedbackCsv,
  computeFeedbackStats,
  createEmptyPublicRatingStats,
  escapeCsvCell,
  filterFeedbackRecords,
} from './analytics';

const SAMPLE_RECORDS: FeedbackRecord[] = [
  {
    feedbackId: 'EXH-2026-AAAA1111',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 5,
    behaviourRating: 5,
    projectRating: 5,
    category: 'Excellent',
    comment: 'Incredible live demonstration, very clear explanation.',
    visitorName: 'Dr. Priya Nair',
    emailStatus: 'sent',
    createdAt: new Date('2026-12-05T10:15:00Z'),
  },
  {
    feedbackId: 'EXH-2026-BBBB2222',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 4,
    behaviourRating: 5,
    projectRating: 3,
    category: 'Good',
    comment: 'Neat prototype, could add a cost chart.',
    visitorName: '',
    emailStatus: 'failed',
    emailError: 'Network timeout',
    createdAt: new Date('2026-12-05T11:30:00Z'),
  },
  {
    feedbackId: 'EXH-2026-CCCC3333',
    projectName: 'Solar Water Purifier',
    schoolName: 'Horizon Science Academy',
    rating: 2,
    behaviourRating: 2,
    projectRating: 2,
    category: 'Needs Improvement',
    comment: '=SUM(A1:A10) "Needs brighter lighting"',
    visitorName: 'Visitor Three',
    emailStatus: 'pending',
    createdAt: new Date('2026-12-05T12:00:00Z'),
  },
];

test('computeFeedbackStats returns exact zero state when empty', () => {
  const empty = computeFeedbackStats([]);
  assert.equal(empty.totalCount, 0);
  assert.equal(empty.averageRating, 0);
  assert.equal(empty.averageBehaviourRating, 0);
  assert.equal(empty.averageProjectRating, 0);
  assert.equal(empty.positivePercentage, 0);
  assert.equal(empty.ratingDistribution[5], 0);
  assert.equal(empty.behaviourDistribution[5], 0);
  assert.equal(empty.projectDistribution[5], 0);
});

test('computeFeedbackStats calculates totals, dual averages, distributions, and categories accurately', () => {
  const stats = computeFeedbackStats(SAMPLE_RECORDS);
  assert.equal(stats.totalCount, 3);
  assert.equal(stats.averageRating, 3.67);
  assert.equal(stats.averageBehaviourRating, 4);
  assert.equal(stats.averageProjectRating, 3.33);
  assert.equal(stats.positivePercentage, 67);
  assert.equal(stats.behaviourDistribution[5], 2);
  assert.equal(stats.behaviourDistribution[2], 1);
  assert.equal(stats.projectDistribution[5], 1);
  assert.equal(stats.projectDistribution[3], 1);
  assert.equal(stats.projectDistribution[2], 1);
  assert.equal(stats.categoryCounts.Excellent, 1);
  assert.equal(stats.categoryCounts.Good, 1);
  assert.equal(stats.categoryCounts['Needs Improvement'], 1);
  assert.equal(stats.emailCounts.sent, 1);
  assert.equal(stats.emailCounts.failed, 1);
  assert.equal(stats.emailCounts.pending, 1);
});

test('applySubmissionToPublicStats increments both behaviour and project distributions atomically', () => {
  const initial = createEmptyPublicRatingStats();
  const afterFirst = applySubmissionToPublicStats(initial, 5, 4);
  assert.equal(afterFirst.totalCount, 1);
  assert.equal(afterFirst.behaviourSum, 5);
  assert.equal(afterFirst.projectSum, 4);
  assert.equal(afterFirst.behaviourDistribution[5], 1);
  assert.equal(afterFirst.projectDistribution[4], 1);

  const afterSecond = applySubmissionToPublicStats(afterFirst, 4, 5);
  assert.equal(afterSecond.totalCount, 2);
  assert.equal(afterSecond.behaviourDistribution[4], 1);
  assert.equal(afterSecond.behaviourDistribution[5], 1);
  assert.equal(afterSecond.projectDistribution[4], 1);
  assert.equal(afterSecond.projectDistribution[5], 1);
});

test('filterFeedbackRecords filters by search, rating, category, and email status', () => {
  const bySearch = filterFeedbackRecords(SAMPLE_RECORDS, {
    searchQuery: 'priya',
    ratingFilter: 'all',
    categoryFilter: 'all',
    emailStatusFilter: 'all',
  });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].feedbackId, 'EXH-2026-AAAA1111');

  const byFailed = filterFeedbackRecords(SAMPLE_RECORDS, {
    searchQuery: '',
    ratingFilter: 4,
    categoryFilter: 'Good',
    emailStatusFilter: 'failed',
  });
  assert.equal(byFailed.length, 1);
  assert.equal(byFailed[0].feedbackId, 'EXH-2026-BBBB2222');
});

test('escapeCsvCell neutralizes spreadsheet formula injection including leading spaces and escapes quotes', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('  =CMD()'), "'  =CMD()");
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
});

test('buildFeedbackCsv includes UTF-8 BOM, dual rating headers, and escaped visitor rows', () => {
  const csv = buildFeedbackCsv(SAMPLE_RECORDS);
  assert.ok(csv.startsWith('\uFEFFFeedback ID,'));
  assert.ok(csv.includes('Students Behaviour Rating'));
  assert.ok(csv.includes('Project Review Rating'));
  assert.ok(csv.includes('EXH-2026-AAAA1111'));
  assert.ok(csv.includes('Anonymous Visitor'));
  // Formula injection neutralized inside quoted CSV cell
  assert.ok(csv.includes(`"'=SUM(A1:A10) ""Needs brighter lighting"""`));
});
