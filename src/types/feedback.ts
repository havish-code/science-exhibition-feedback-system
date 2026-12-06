export type FeedbackCategory =
  | 'Excellent'
  | 'Good'
  | 'Average'
  | 'Needs Improvement';

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  'Excellent',
  'Good',
  'Average',
  'Needs Improvement',
] as const;

export type EmailStatus = 'pending' | 'sent' | 'failed' | 'unconfigured';

export type StarDistribution = Record<1 | 2 | 3 | 4 | 5, number>;

export interface FeedbackRecord {
  feedbackId: string;
  projectName: string;
  schoolName: string;
  rating: number;
  behaviourRating: number;
  projectRating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
  emailStatus: EmailStatus;
  emailError?: string;
  createdAt: Date;
  emailLastAttemptAt?: Date | null;
}

export interface ExhibitionSettings {
  schoolName: string;
  exhibitionTitle: string;
  welcomeMessage: string;
  projectName: string;
  stallNumber: string;
  deployedUrl: string;
  emailjsServiceId: string;
  emailjsTemplateId: string;
  emailjsPublicKey: string;
}

export interface AdminPrivateConfig {
  teacherEmail: string;
  teacherName: string;
}

export interface FeedbackFormInput {
  behaviourRating: number;
  projectRating: number;
  rating?: number;
  category: FeedbackCategory | '';
  comment: string;
  visitorName: string;
  /** Hidden anti-spam honeypot field — must remain empty for real visitors */
  honeypot?: string;
}

export interface SubmissionResult {
  feedbackId: string;
  projectName: string;
  schoolName: string;
  rating: number;
  behaviourRating: number;
  projectRating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
  submittedAt: Date;
  emailStatus: EmailStatus;
  emailMessage: string;
  emailRecipients: string[];
  emailNeedsActivation?: boolean;
  screenshotDataUrl?: string;
}

export interface PublicRatingStats {
  totalCount: number;
  behaviourSum: number;
  projectSum: number;
  behaviourDistribution: StarDistribution;
  projectDistribution: StarDistribution;
  updatedAt: Date | null;
}

export interface FeedbackStats {
  totalCount: number;
  averageRating: number;
  averageBehaviourRating: number;
  averageProjectRating: number;
  positivePercentage: number;
  ratingDistribution: StarDistribution;
  behaviourDistribution: StarDistribution;
  projectDistribution: StarDistribution;
  categoryCounts: Record<FeedbackCategory, number>;
  emailCounts: Record<EmailStatus, number>;
}

export interface PublicReview {
  reviewId: string;
  feedbackId: string;
  behaviourRating: number;
  projectRating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
  createdAt: Date;
}
