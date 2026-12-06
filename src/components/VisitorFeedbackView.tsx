import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FlaskConical,
  Loader2,
  MailCheck,
  MailWarning,
  RotateCcw,
  Send,
  Sparkles,
  Star,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  readLocalPublicRatingStats,
  submitVisitorFeedback,
  subscribeToPublicRatingStats,
} from '../services/feedbackService';
import {
  FEEDBACK_CATEGORIES,
  type ExhibitionSettings,
  type FeedbackCategory,
  type PublicRatingStats,
  type SubmissionResult,
} from '../types/feedback';
import { formatSubmissionDate } from '../utils/analytics';
import {
  VALIDATION_LIMITS,
  validateFeedbackInput,
  type ValidationErrors,
} from '../utils/feedbackValidation';
import { LiveRatingGraphs } from './LiveRatingGraphs';
import { ReviewsSection } from './ReviewsSection';

const HERO_IMAGE_PATH = '/src/assets/images/science_exhibition_hero_1796467296714.jpg';

const BEHAVIOUR_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Fair',
  3: 'Polite & clear',
  4: 'Very helpful',
  5: 'Outstanding conduct',
};

const PROJECT_LABELS: Record<number, string> = {
  1: 'Needs major work',
  2: 'Fair',
  3: 'Good effort',
  4: 'Very impressive',
  5: 'Outstanding exhibit',
};

const QUICK_REVIEW_CHIPS = [
  'Clear explanation',
  'Innovative working model',
  'Polite & confident team',
  'Well-organized display',
] as const;

interface VisitorFeedbackViewProps {
  settings: ExhibitionSettings;
  loadingSettings: boolean;
}

export function VisitorFeedbackView({
  settings,
  loadingSettings,
}: VisitorFeedbackViewProps) {
  const [behaviourRating, setBehaviourRating] = useState<number>(0);
  const [hoverBehaviour, setHoverBehaviour] = useState<number>(0);
  const [projectRating, setProjectRating] = useState<number>(0);
  const [hoverProject, setHoverProject] = useState<number>(0);

  const [category, setCategory] = useState<FeedbackCategory | ''>('');
  const [comment, setComment] = useState<string>('');
  const [visitorName, setVisitorName] = useState<string>('');
  const [honeypot, setHoneypot] = useState<string>('');

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [receipt, setReceipt] = useState<SubmissionResult | null>(null);
  const [imageFailed, setImageFailed] = useState<boolean>(false);

  const [liveStats, setLiveStats] = useState<PublicRatingStats>(readLocalPublicRatingStats);

  useEffect(() => {
    const unsubscribe = subscribeToPublicRatingStats((nextStats) => {
      setLiveStats(nextStats);
    });
    return unsubscribe;
  }, []);

  const activeBehaviour = hoverBehaviour || behaviourRating;
  const activeProject = hoverProject || projectRating;

  function handleAppendQuickPhrase(phrase: string) {
    setComment((prev) => {
      const trimmed = prev.trim();
      if (trimmed.toLowerCase().includes(phrase.toLowerCase())) {
        return prev;
      }
      const next = trimmed ? `${trimmed}. ${phrase}` : `${phrase}`;
      return next.slice(0, VALIDATION_LIMITS.COMMENT_MAX);
    });
    setErrors((prev) => ({ ...prev, comment: undefined }));
  }

  function handleDownloadScreenshot() {
    if (!receipt?.screenshotDataUrl) return;
    const link = document.createElement('a');
    link.href = receipt.screenshotDataUrl;
    link.download = `review-screenshot-${receipt.feedbackId}.png`;
    link.click();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError('');
    const check = validateFeedbackInput({
      behaviourRating,
      projectRating,
      category,
      comment,
      visitorName,
      honeypot,
    });

    if (!check.valid) {
      setErrors(check.errors);
      if (check.errors.form) {
        setSubmitError(check.errors.form);
      }
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await submitVisitorFeedback(
        {
          behaviourRating,
          projectRating,
          category,
          comment,
          visitorName,
          honeypot,
        },
        settings,
      );
      setReceipt(result);
    } catch (err) {
      let friendly = 'Could not save your feedback. Please check your internet connection and try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed && typeof parsed.error === 'string') {
            friendly = 'Unable to save feedback to the database right now. Please try again in a moment.';
          } else {
            friendly = err.message;
          }
        } catch {
          friendly = err.message;
        }
      }
      setSubmitError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleResetForAnother() {
    setBehaviourRating(0);
    setHoverBehaviour(0);
    setProjectRating(0);
    setHoverProject(0);
    setCategory('');
    setComment('');
    setVisitorName('');
    setHoneypot('');
    setErrors({});
    setSubmitError('');
    setReceipt(null);
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* Left Column: Exhibition Showcase & Project Context */}
        <section
          aria-label="Exhibition project information"
          className="lg:col-span-5 space-y-5"
        >
          <div className="bg-[#0B1528] text-white rounded-2xl overflow-hidden border border-slate-800 shadow-sm">
            <div className="relative h-28 sm:h-48 lg:h-60 w-full bg-[#0F1E3A] overflow-hidden">
              {!imageFailed ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="School Science Exhibition showcase apparatus featuring optical prisms, molecular models, and solar purification unit"
                  referrerPolicy="no-referrer"
                  onError={() => setImageFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1528] via-[#13294B] to-[#083344] p-6 text-center">
                  <FlaskConical className="w-10 h-10 text-[#38BDF8] mb-2" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-300">
                    {settings.schoolName}
                  </span>
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0B1528] via-[#0B1528]/35 to-transparent"
              />
            </div>

            <div className="p-4 sm:p-7 -mt-5 relative z-10">
              {settings.stallNumber ? (
                <p
                  aria-busy={loadingSettings}
                  className="text-xs sm:text-sm font-medium text-[#38BDF8] tracking-wide mb-1"
                >
                  {settings.stallNumber}
                  {settings.exhibitionTitle ? ` · ${settings.exhibitionTitle}` : ''}
                </p>
              ) : null}
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-white leading-tight mb-2 sm:mb-3">
                {settings.schoolName}
              </h1>
              <p className="text-xs sm:text-base text-slate-300 leading-relaxed mb-4 sm:mb-5">
                {settings.welcomeMessage}
              </p>

              <div className="pt-3.5 sm:pt-4 border-t border-slate-700/80">
                <div className="text-xs font-medium text-slate-400 mb-1">
                  Featured Exhibition Project
                </div>
                <div
                  data-testid="project-name-display"
                  className="text-sm sm:text-lg font-semibold text-white leading-snug"
                >
                  {settings.projectName}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Dual-Rating Visitor Feedback Form OR Verified Confirmation Screen */}
        <section
          aria-label="Visitor feedback submission"
          className="lg:col-span-7"
        >
          {receipt ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              data-testid="submission-confirmation"
              className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm"
            >
              <div className="flex items-start gap-4 mb-6">
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-[#0B1528] leading-tight">
                    Thank you for your feedback!
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Your response for <span className="font-semibold text-slate-900">{receipt.projectName}</span> has updated the live bar graphs below.
                  </p>
                </div>
              </div>

              {/* Delivery status banner */}
              <div
                className={`rounded-xl border p-4 mb-6 flex items-start gap-3 ${
                  receipt.emailStatus === 'sent'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : receipt.emailNeedsActivation
                      ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                      : 'bg-sky-50/70 border-sky-200 text-slate-800'
                }`}
              >
                {receipt.emailStatus === 'sent' ? (
                  <MailCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <MailWarning
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      receipt.emailNeedsActivation ? 'text-amber-700' : 'text-[#0891B2]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <div className="text-sm leading-relaxed">
                  <div className="font-semibold mb-0.5">
                    {receipt.emailStatus === 'sent'
                      ? 'Review Screenshot & Summary Emailed'
                      : receipt.emailNeedsActivation
                        ? 'Inbox Activation Needed Once'
                        : 'Saved in Exhibition Database'}
                  </div>
                  <p className="text-slate-700">{receipt.emailMessage}</p>
                  <p className="mt-1 text-xs font-mono text-slate-500">
                    Recipients: {receipt.emailRecipients.join(', ')}
                  </p>
                </div>
              </div>

              {/* Structured Receipt Details */}
              <dl className="divide-y divide-slate-100 border-t border-b border-slate-200 text-sm mb-6">
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Feedback ID</dt>
                  <dd
                    data-testid="confirmation-feedback-id"
                    className="font-mono font-semibold text-[#0B1528] tabular-nums"
                  >
                    {receipt.feedbackId}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Students Behaviour</dt>
                  <dd className="font-semibold text-[#0891B2] tabular-nums">
                    {receipt.behaviourRating} / 5 Stars
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Project Review</dt>
                  <dd className="font-semibold text-[#2563EB] tabular-nums">
                    {receipt.projectRating} / 5 Stars · {receipt.category}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Visitor</dt>
                  <dd className="text-slate-900 font-medium">
                    {receipt.visitorName || 'Anonymous Visitor'}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-slate-500">Submitted At</dt>
                  <dd className="font-mono text-xs text-slate-600 tabular-nums">
                    {formatSubmissionDate(receipt.submittedAt)}
                  </dd>
                </div>
              </dl>

              {/* Generated Review Screenshot Preview */}
              {receipt.screenshotDataUrl && (
                <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-slate-700">
                      Attached Review Screenshot & Summary Card
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadScreenshot}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download PNG
                    </button>
                  </div>
                  <img
                    src={receipt.screenshotDataUrl}
                    alt={`Review summary screenshot for ${receipt.feedbackId}`}
                    className="w-full rounded-lg border border-slate-200 shadow-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleResetForAnother}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] text-sm font-semibold text-[#0B1528] bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Submit Another Response
                </button>
                {receipt.screenshotDataUrl && (
                  <button
                    type="button"
                    onClick={handleDownloadScreenshot}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] text-sm font-semibold text-white bg-[#0B1528] hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download Review Screenshot
                  </button>
                )}
              </div>
            </motion.div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6 shadow-sm"
            >
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-xl sm:text-2xl font-bold text-[#0B1528]">
                  Share Your Feedback
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Rate both Students Behaviour and Project Review, then write your custom review below.
                </p>
              </div>

              {/* Hidden anti-spam honeypot field */}
              <div aria-hidden="true" className="hidden">
                <label htmlFor="visitor-website-check">Website</label>
                <input
                  id="visitor-website-check"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* 1. Star System 1: Students Behaviour (1 to 5) */}
              <fieldset>
                <legend className="text-sm font-semibold text-slate-900 mb-2.5 flex items-center justify-between w-full gap-2">
                  <span>
                    1. Students Behaviour <span className="text-rose-600">*</span>
                  </span>
                  <span className="text-xs font-medium text-[#0891B2] tabular-nums">
                    {activeBehaviour > 0
                      ? `${activeBehaviour}/5 · ${BEHAVIOUR_LABELS[activeBehaviour]}`
                      : 'Tap a star'}
                  </span>
                </legend>
                <div
                  role="radiogroup"
                  aria-label="Students Behaviour star rating from 1 to 5"
                  className="grid grid-cols-5 gap-2 sm:gap-3"
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const selected = star <= activeBehaviour;
                    const isExact = star === behaviourRating;
                    return (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={isExact}
                        aria-label={`Rate Students Behaviour ${star} out of 5 stars — ${BEHAVIOUR_LABELS[star]}`}
                        onClick={() => {
                          setBehaviourRating(star);
                          setErrors((prev) => ({ ...prev, behaviourRating: undefined }));
                        }}
                        onMouseEnter={() => setHoverBehaviour(star)}
                        onMouseLeave={() => setHoverBehaviour(0)}
                        className={`min-h-[56px] sm:min-h-[60px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0891B2] focus-visible:outline-offset-2 active:scale-[0.97] ${
                          selected
                            ? 'bg-cyan-50 border-[#0891B2] text-[#0891B2]'
                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300 hover:bg-white'
                        }`}
                      >
                        <Star
                          className={`w-6 h-6 transition-transform ${
                            selected ? 'fill-[#0891B2] text-[#0891B2] scale-105' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-xs font-mono font-semibold tabular-nums ${
                            selected ? 'text-[#0E7490]' : 'text-slate-500'
                          }`}
                        >
                          {star}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.behaviourRating && (
                  <p role="alert" className="mt-2 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.behaviourRating}
                  </p>
                )}
              </fieldset>

              {/* 2. Star System 2: Project Review (1 to 5) */}
              <fieldset>
                <legend className="text-sm font-semibold text-slate-900 mb-2.5 flex items-center justify-between w-full gap-2">
                  <span>
                    2. Project Review <span className="text-rose-600">*</span>
                  </span>
                  <span className="text-xs font-medium text-[#2563EB] tabular-nums">
                    {activeProject > 0
                      ? `${activeProject}/5 · ${PROJECT_LABELS[activeProject]}`
                      : 'Tap a star'}
                  </span>
                </legend>
                <div
                  role="radiogroup"
                  aria-label="Project Review star rating from 1 to 5"
                  className="grid grid-cols-5 gap-2 sm:gap-3"
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const selected = star <= activeProject;
                    const isExact = star === projectRating;
                    return (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={isExact}
                        aria-label={`Rate Project Review ${star} out of 5 stars — ${PROJECT_LABELS[star]}`}
                        onClick={() => {
                          setProjectRating(star);
                          setErrors((prev) => ({ ...prev, projectRating: undefined }));
                        }}
                        onMouseEnter={() => setHoverProject(star)}
                        onMouseLeave={() => setHoverProject(0)}
                        className={`min-h-[56px] sm:min-h-[60px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 active:scale-[0.97] ${
                          selected
                            ? 'bg-[#EFF6FF] border-[#2563EB] text-[#2563EB]'
                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300 hover:bg-white'
                        }`}
                      >
                        <Star
                          className={`w-6 h-6 transition-transform ${
                            selected ? 'fill-[#2563EB] text-[#2563EB] scale-105' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-xs font-mono font-semibold tabular-nums ${
                            selected ? 'text-[#1D4ED8]' : 'text-slate-500'
                          }`}
                        >
                          {star}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.projectRating && (
                  <p role="alert" className="mt-2 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.projectRating}
                  </p>
                )}
              </fieldset>

              {/* 3. Overall Impression */}
              <fieldset>
                <legend className="text-sm font-semibold text-slate-900 mb-2.5">
                  3. Overall impression <span className="text-rose-600">*</span>
                </legend>
                <div
                  role="radiogroup"
                  aria-label="Feedback category"
                  className="grid grid-cols-2 gap-2.5 sm:gap-3"
                >
                  {FEEDBACK_CATEGORIES.map((option) => {
                    const isSelected = category === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setCategory(option);
                          setErrors((prev) => ({ ...prev, category: undefined }));
                        }}
                        className={`min-h-[48px] px-4 py-3 rounded-xl border text-sm font-semibold transition-all text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 active:scale-[0.98] ${
                          isSelected
                            ? 'bg-[#0B1528] border-[#0B1528] text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-[#2563EB]/50 hover:bg-slate-50'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
                {errors.category && (
                  <p role="alert" className="mt-2 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.category}
                  </p>
                )}
              </fieldset>

              {/* 4. Custom Written Reviews */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="feedback-comment"
                    className="text-sm font-semibold text-slate-900"
                  >
                    4. Custom Written Review
                  </label>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {comment.length} / {VALIDATION_LIMITS.COMMENT_MAX}
                  </span>
                </div>

                {/* Quick optional review prompt chips */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {QUICK_REVIEW_CHIPS.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => handleAppendQuickPhrase(phrase)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-[#1D4ED8] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      {phrase}
                    </button>
                  ))}
                </div>

                <textarea
                  id="feedback-comment"
                  name="comment"
                  rows={4}
                  maxLength={VALIDATION_LIMITS.COMMENT_MAX}
                  placeholder="Write your custom review about the students' explanation, behaviour, and science project..."
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    if (errors.comment) {
                      setErrors((prev) => ({ ...prev, comment: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(errors.comment)}
                  className={`w-full rounded-xl border px-4 py-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-colors resize-y ${
                    errors.comment
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                      : 'border-slate-300 focus:border-[#2563EB] focus:ring-[#2563EB]/20'
                  }`}
                />
                {errors.comment && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.comment}
                  </p>
                )}
              </div>

              {/* 5. Optional Visitor Name */}
              <div>
                <label
                  htmlFor="visitor-name"
                  className="block text-sm font-semibold text-slate-900 mb-2"
                >
                  5. Your name <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="visitor-name"
                  name="visitorName"
                  type="text"
                  maxLength={VALIDATION_LIMITS.VISITOR_NAME_MAX}
                  placeholder="Leave blank to submit anonymously"
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-4 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 bg-white focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
                />
              </div>

              {/* Form-level error alert */}
              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Primary Submit Action */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[52px] px-6 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-base flex items-center justify-center gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 active:scale-[0.99]"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      Saving & Sending Review...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" aria-hidden="true" />
                      Submit Feedback
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Bottom Full-Width Section: Live Auto-Updating Dual Bar Graphs visible to everyone */}
      <LiveRatingGraphs stats={liveStats} />

      {/* Public Customer Reviews (e-commerce style) */}
      <ReviewsSection projectName={settings.projectName} />
    </main>
  );
}
