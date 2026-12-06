import { useEffect, useState } from 'react';
import { Star, User, Clock } from 'lucide-react';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { PublicReview } from '../types/feedback';
import { formatStarsVisual } from '../utils/emailTemplate';

interface ReviewsSectionProps {
  projectName?: string;
}

export function ReviewsSection({ projectName }: ReviewsSectionProps) {
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const loadReviews = async () => {
      try {
        const q = query(
          collection(db, 'reviews'),
          orderBy('createdAt', 'desc'),
          limit(50),
        );
        const snap = await getDocs(q);
        const data: PublicReview[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            reviewId: typeof d.reviewId === 'string' ? d.reviewId : docSnap.id,
            feedbackId: typeof d.feedbackId === 'string' ? d.feedbackId : '',
            behaviourRating: typeof d.behaviourRating === 'number' ? d.behaviourRating : 0,
            projectRating: typeof d.projectRating === 'number' ? d.projectRating : 0,
            category: (d.category as 'Excellent' | 'Good' | 'Average' | 'Needs Improvement') || 'Good',
            comment: typeof d.comment === 'string' ? d.comment : '',
            visitorName: typeof d.visitorName === 'string' ? d.visitorName : 'Anonymous Visitor',
            createdAt: (() => {
              const raw = d.createdAt;
              if (raw && typeof raw.toDate === 'function') return raw.toDate();
              if (raw instanceof Date) return raw;
              if (typeof raw === 'string' || typeof raw === 'number') {
                const parsed = new Date(raw);
                if (!Number.isNaN(parsed.getTime())) return parsed;
              }
              return new Date();
            })(),
          };
        });
        if (active) setReviews(data);
      } catch {
        // Reviews collection may not be deployed yet; gracefully show empty
        if (active) setReviews([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadReviews();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <section
        aria-label="Customer reviews"
        className="mt-8 sm:mt-12 bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm"
      >
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-400 rounded-full animate-spin" />
        </div>
      </section>
    );
  }

  if (reviews.length === 0) {
    return (
      <section
        aria-label="Customer reviews"
        className="mt-8 sm:mt-12 bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm"
      >
        <div className="text-center py-12">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
            <Star className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-lg font-bold text-[#0B1528] mb-2">No reviews yet</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Be the first to share your experience with {projectName || 'this project'}!
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Customer reviews"
      className="mt-8 sm:mt-12 bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm"
    >
      <div className="mb-6">
        <h2 className="text-lg sm:text-xl font-bold text-[#0B1528] mb-2">
          Customer Reviews
        </h2>
        <p className="text-sm text-slate-600">
          {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'} shared by visitors
        </p>
      </div>

      <div className="space-y-4">
        {reviews.map((review) => (
          <article
            key={review.reviewId}
            className="border border-slate-200 rounded-xl p-4 sm:p-5 bg-slate-50/50"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <div className="flex items-end gap-1">
                  {formatStarsVisual(review.behaviourRating)
                    .split('')
                    .map((star, i) => (
                      <span
                        key={i}
                        className="text-xs text-[#0891B2]"
                        aria-hidden="true"
                      >
                        {star}
                      </span>
                    ))}
                </div>
                <span className="text-xs sm:text-sm font-medium text-slate-900">
                  {review.visitorName || 'Anonymous Visitor'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-sm text-slate-500">
                <Clock className="w-3 h-3" aria-hidden="true" />
                <time dateTime={review.createdAt.toISOString()}>
                  {new Intl.DateTimeFormat('en-US', {
                    month: 'short',
                    day: 'numeric',
                  }).format(review.createdAt)}
                </time>
              </div>
            </div>

            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                Project Review
              </span>
              <div className="flex items-end gap-1">
                {formatStarsVisual(review.projectRating)
                  .split('')
                  .map((star, i) => (
                    <span key={i} className="text-xs text-[#2563EB]" aria-hidden="true">
                      {star}
                    </span>
                  ))}
              </div>
              <span className="text-xs text-slate-400">
                {review.projectRating}/5
              </span>
            </div>

            <div className="mb-2">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-1 block">
                Overall Impression
              </span>
              <span className="text-sm sm:text-base font-semibold text-slate-700">
                {review.category}
              </span>
            </div>

            <div className="border border-slate-200 rounded-lg bg-white p-3">
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-wrap">
                {review.comment}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
