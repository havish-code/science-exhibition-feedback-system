import type {
  EmailStatus,
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStats,
  PublicRatingStats,
  StarDistribution,
} from '../types/feedback';

export interface FeedbackFilterCriteria {
  searchQuery: string;
  ratingFilter: number | 'all';
  categoryFilter: FeedbackCategory | 'all';
  emailStatusFilter: EmailStatus | 'all';
}

export function createEmptyStarDistribution(): StarDistribution {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

export function createEmptyPublicRatingStats(): PublicRatingStats {
  return {
    totalCount: 0,
    behaviourSum: 0,
    projectSum: 0,
    behaviourDistribution: createEmptyStarDistribution(),
    projectDistribution: createEmptyStarDistribution(),
    updatedAt: null,
  };
}

function clampStar(value: number): 1 | 2 | 3 | 4 | 5 {
  const rounded = Number.isFinite(value) ? Math.round(value) : 5;
  return Math.min(5, Math.max(1, rounded)) as 1 | 2 | 3 | 4 | 5;
}

export function applySubmissionToPublicStats(
  current: PublicRatingStats,
  behaviourRating: number,
  projectRating: number,
): PublicRatingStats {
  const b = clampStar(behaviourRating);
  const p = clampStar(projectRating);
  return {
    totalCount: current.totalCount + 1,
    behaviourSum: current.behaviourSum + b,
    projectSum: current.projectSum + p,
    behaviourDistribution: {
      ...current.behaviourDistribution,
      [b]: (current.behaviourDistribution[b] || 0) + 1,
    },
    projectDistribution: {
      ...current.projectDistribution,
      [p]: (current.projectDistribution[p] || 0) + 1,
    },
    updatedAt: new Date(),
  };
}

export function computePublicStatsFromRecords(records: FeedbackRecord[]): PublicRatingStats {
  const stats = createEmptyPublicRatingStats();
  for (const record of records) {
    const b = clampStar(record.behaviourRating || record.rating);
    const p = clampStar(record.projectRating || record.rating);
    stats.totalCount += 1;
    stats.behaviourSum += b;
    stats.projectSum += p;
    stats.behaviourDistribution[b] += 1;
    stats.projectDistribution[p] += 1;
  }
  stats.updatedAt = records.length > 0 ? new Date() : null;
  return stats;
}

/**
 * Computes real-time summary statistics directly from actual Firestore records.
 * Never fabricates fallback metrics when records are empty.
 */
export function computeFeedbackStats(records: FeedbackRecord[]): FeedbackStats {
  const ratingDistribution = createEmptyStarDistribution();
  const behaviourDistribution = createEmptyStarDistribution();
  const projectDistribution = createEmptyStarDistribution();

  const categoryCounts: Record<FeedbackCategory, number> = {
    Excellent: 0,
    Good: 0,
    Average: 0,
    'Needs Improvement': 0,
  };

  const emailCounts: Record<EmailStatus, number> = {
    sent: 0,
    pending: 0,
    failed: 0,
    unconfigured: 0,
  };

  if (records.length === 0) {
    return {
      totalCount: 0,
      averageRating: 0,
      averageBehaviourRating: 0,
      averageProjectRating: 0,
      positivePercentage: 0,
      ratingDistribution,
      behaviourDistribution,
      projectDistribution,
      categoryCounts,
      emailCounts,
    };
  }

  let ratingSum = 0;
  let behaviourSum = 0;
  let projectSum = 0;
  let positiveCount = 0;

  for (const record of records) {
    const overall = clampStar(record.rating);
    const behaviour = clampStar(record.behaviourRating || record.rating);
    const project = clampStar(record.projectRating || record.rating);

    ratingDistribution[overall] += 1;
    behaviourDistribution[behaviour] += 1;
    projectDistribution[project] += 1;

    ratingSum += overall;
    behaviourSum += behaviour;
    projectSum += project;

    if (record.category in categoryCounts) {
      categoryCounts[record.category] += 1;
    }

    if (record.category === 'Excellent' || record.category === 'Good') {
      positiveCount += 1;
    }

    if (record.emailStatus in emailCounts) {
      emailCounts[record.emailStatus] += 1;
    }
  }

  return {
    totalCount: records.length,
    averageRating: Number((ratingSum / records.length).toFixed(2)),
    averageBehaviourRating: Number((behaviourSum / records.length).toFixed(2)),
    averageProjectRating: Number((projectSum / records.length).toFixed(2)),
    positivePercentage: Math.round((positiveCount / records.length) * 100),
    ratingDistribution,
    behaviourDistribution,
    projectDistribution,
    categoryCounts,
    emailCounts,
  };
}

/**
 * Filters feedback records by search text, rating, category, and email delivery status.
 */
export function filterFeedbackRecords(
  records: FeedbackRecord[],
  criteria: FeedbackFilterCriteria,
): FeedbackRecord[] {
  const q = criteria.searchQuery.trim().toLowerCase();

  return records.filter((record) => {
    if (
      criteria.ratingFilter !== 'all' &&
      record.rating !== criteria.ratingFilter &&
      record.behaviourRating !== criteria.ratingFilter &&
      record.projectRating !== criteria.ratingFilter
    ) {
      return false;
    }
    if (criteria.categoryFilter !== 'all' && record.category !== criteria.categoryFilter) {
      return false;
    }
    if (criteria.emailStatusFilter !== 'all' && record.emailStatus !== criteria.emailStatusFilter) {
      return false;
    }
    if (q.length > 0) {
      const haystack = [
        record.feedbackId,
        record.visitorName || 'anonymous visitor',
        record.comment,
        record.category,
        record.projectName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Escapes a single CSV field according to RFC 4180 and neutralizes
 * spreadsheet formula injection characters (=, +, -, @, tab, CR) even after leading whitespace.
 */
export function escapeCsvCell(value: unknown): string {
  let str = value == null ? '' : String(value);
  if (/^[\s\u00A0]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  if (/[",\r\n]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

export function formatSubmissionDate(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

/**
 * Generates a UTF-8 BOM CSV string ready for Excel / Google Sheets export.
 */
export function buildFeedbackCsv(records: FeedbackRecord[]): string {
  const headers = [
    'Feedback ID',
    'Submitted At (ISO)',
    'Submitted At (Local)',
    'School Name',
    'Project Name',
    'Visitor Name',
    'Students Behaviour Rating',
    'Project Review Rating',
    'Overall Rating',
    'Category',
    'Comment',
    'Email Notification Status',
  ];

  const rows = records.map((record) => [
    escapeCsvCell(record.feedbackId),
    escapeCsvCell(
      record.createdAt instanceof Date && !Number.isNaN(record.createdAt.getTime())
        ? record.createdAt.toISOString()
        : '',
    ),
    escapeCsvCell(formatSubmissionDate(record.createdAt)),
    escapeCsvCell(record.schoolName),
    escapeCsvCell(record.projectName),
    escapeCsvCell(record.visitorName || 'Anonymous Visitor'),
    escapeCsvCell(record.behaviourRating || record.rating),
    escapeCsvCell(record.projectRating || record.rating),
    escapeCsvCell(record.rating),
    escapeCsvCell(record.category),
    escapeCsvCell(record.comment),
    escapeCsvCell(record.emailStatus),
  ]);

  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))];
  return `\uFEFF${lines.join('\r\n')}`;
}
