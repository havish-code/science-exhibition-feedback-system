import { useCallback, useEffect, useMemo, useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import {
  AlertCircle,
  BarChart3,
  Download,
  Loader2,
  LogOut,
  MailWarning,
  MessageSquareText,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  Star,
  Trash2,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  deleteFeedbackRecord,
  fetchAdminDashboardData,
  getDefaultPrivateConfig,
  retryFeedbackEmail,
  saveExhibitionSettings,
  syncPublicStatsFromRecords,
} from '../services/feedbackService';
import {
  FEEDBACK_CATEGORIES,
  type AdminPrivateConfig,
  type EmailStatus,
  type ExhibitionSettings,
  type FeedbackCategory,
  type FeedbackRecord,
} from '../types/feedback';
import {
  buildFeedbackCsv,
  computeFeedbackStats,
  filterFeedbackRecords,
  formatSubmissionDate,
} from '../utils/analytics';
import { AdminCharts } from './AdminCharts';
import { AdminSettingsPanel } from './AdminSettingsPanel';
import { QrPosterPanel } from './QrPosterPanel';

type AdminTab = 'overview' | 'responses' | 'qr' | 'settings';

interface AdminDashboardProps {
  user: User;
  settings: ExhibitionSettings;
  onSettingsUpdated: (next: ExhibitionSettings) => void;
}

const EMAIL_STATUS_LABELS: Record<EmailStatus, { label: string; className: string }> = {
  sent: { label: 'Emailed', className: 'text-emerald-700' },
  pending: { label: 'Pending', className: 'text-amber-700' },
  failed: { label: 'Failed', className: 'text-rose-700' },
  unconfigured: { label: 'Not sent (EmailJS unset)', className: 'text-slate-500' },
};

export function AdminDashboard({
  user,
  settings,
  onSettingsUpdated,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [records, setRecords] = useState<FeedbackRecord[]>([]);
  const [privateConfig, setPrivateConfig] = useState<AdminPrivateConfig>(getDefaultPrivateConfig());
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<number | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<FeedbackCategory | 'all'>('all');
  const [emailStatusFilter, setEmailStatusFilter] = useState<EmailStatus | 'all'>('all');

  // Action states
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryingAll, setRetryingAll] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchAdminDashboardData();
      setRecords(data.records);
      setPrivateConfig(data.privateConfig);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? 'Could not load feedback records from Firestore. Verify your administrator permissions.'
          : 'Failed to load dashboard data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const stats = useMemo(() => computeFeedbackStats(records), [records]);

  const filteredRecords = useMemo(
    () =>
      filterFeedbackRecords(records, {
        searchQuery,
        ratingFilter,
        categoryFilter,
        emailStatusFilter,
      }),
    [records, searchQuery, ratingFilter, categoryFilter, emailStatusFilter],
  );

  const undeliveredCount =
    stats.emailCounts.failed + stats.emailCounts.pending + stats.emailCounts.unconfigured;

  function handleExportCsv(sourceRecords: FeedbackRecord[]) {
    const csv = buildFeedbackCsv(sourceRecords);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `science-exhibition-feedback-${dateStamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleRetrySingle(record: FeedbackRecord) {
    setActionNotice('');
    setActionError('');
    setRetryingId(record.feedbackId);
    try {
      const res = await retryFeedbackEmail(record, settings, privateConfig);
      setRecords((prev) =>
        prev.map((item) =>
          item.feedbackId === record.feedbackId
            ? { ...item, emailStatus: res.status, emailError: res.errorMessage }
            : item,
        ),
      );
      if (res.status === 'sent') {
        setActionNotice(`Email notification delivered for ${record.feedbackId}.`);
      } else {
        setActionError(`Retry failed for ${record.feedbackId}: ${res.errorMessage}`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetryingId(null);
    }
  }

  async function handleRetryAllUndelivered() {
    const targets = records.filter((r) => r.emailStatus !== 'sent');
    if (targets.length === 0) return;

    setActionNotice('');
    setActionError('');
    setRetryingAll(true);
    let sent = 0;
    let failed = 0;

    try {
      for (const rec of targets) {
        const res = await retryFeedbackEmail(rec, settings, privateConfig);
        if (res.status === 'sent') sent += 1;
        else failed += 1;
        setRecords((prev) =>
          prev.map((item) =>
            item.feedbackId === rec.feedbackId
              ? { ...item, emailStatus: res.status, emailError: res.errorMessage }
              : item,
          ),
        );
      }
      setActionNotice(`Email retry finished: ${sent} sent, ${failed} failed.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not retry emails.');
    } finally {
      setRetryingAll(false);
    }
  }

  async function handleDelete(feedbackId: string) {
    setActionNotice('');
    setActionError('');
    setDeletingId(feedbackId);
    try {
      await deleteFeedbackRecord(feedbackId);
      const nextRecords = records.filter((item) => item.feedbackId !== feedbackId);
      setRecords(nextRecords);
      void syncPublicStatsFromRecords(nextRecords);
      setActionNotice(`Deleted feedback ${feedbackId}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete feedback.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveQrUrl(nextUrl: string) {
    const updatedPublic = { ...settings, deployedUrl: nextUrl };
    await saveExhibitionSettings(updatedPublic, privateConfig);
    onSettingsUpdated(updatedPublic);
    setActionNotice('Deployed website URL saved.');
  }

  const tabs: { id: AdminTab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'responses', label: `Responses (${records.length})`, icon: MessageSquareText },
    { id: 'qr', label: 'QR Poster', icon: QrCode },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Dashboard Header */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 mb-6">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            Science Teacher Admin · {user.email}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1528] tracking-tight">
            Exhibition Feedback Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Project: <span className="font-semibold text-slate-900">{settings.projectName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => handleExportCsv(records)}
            disabled={records.length === 0}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="no-print flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto mb-6 w-full sm:w-fit"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-[#0B1528] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1528]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Status Notices */}
      {loadError && (
        <div role="alert" className="no-print mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{loadError}</span>
        </div>
      )}
      {actionError && (
        <div role="alert" className="no-print mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{actionError}</span>
        </div>
      )}
      {actionNotice && (
        <div role="status" className="no-print mb-6 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
          {actionNotice}
        </div>
      )}

      {/* TAB 1: OVERVIEW & ANALYTICS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Undelivered Email Alert Banner */}
          {undeliveredCount > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <MailWarning className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-amber-950">
                    {undeliveredCount} feedback {undeliveredCount === 1 ? 'response has' : 'responses have'} not been emailed yet
                  </h2>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Every response is safely stored in Firestore. Configure EmailJS in Settings or click Retry All to deliver pending notifications.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRetryAllUndelivered()}
                disabled={retryingAll}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B1528] hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {retryingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Retry All Emails
              </button>
            </div>
          )}

          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="text-xs font-medium text-slate-500">Total Submissions</div>
              <div className="mt-2 text-3xl font-bold font-mono text-[#0B1528] tabular-nums">
                {loading ? '—' : stats.totalCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Recorded in Firestore</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="text-xs font-medium text-slate-500">Avg Behaviour / Project</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-[#0891B2] tabular-nums">
                  {loading ? '—' : stats.totalCount > 0 ? stats.averageBehaviourRating.toFixed(2) : '0.00'}
                </span>
                <span className="text-xs font-mono text-slate-400">/</span>
                <span className="text-2xl font-bold font-mono text-[#2563EB] tabular-nums">
                  {loading ? '—' : stats.totalCount > 0 ? stats.averageProjectRating.toFixed(2) : '0.00'}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">Out of 5.00 stars each</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="text-xs font-medium text-slate-500">Positive Impressions</div>
              <div className="mt-2 text-3xl font-bold font-mono text-[#0891B2] tabular-nums">
                {loading ? '—' : `${stats.positivePercentage}%`}
              </div>
              <div className="mt-1 text-xs text-slate-500">Excellent or Good</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="text-xs font-medium text-slate-500">Teacher Emails Sent</div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold font-mono text-emerald-700 tabular-nums">
                  {loading ? '—' : stats.emailCounts.sent}
                </span>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  / {stats.totalCount}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {undeliveredCount > 0 ? `${undeliveredCount} awaiting retry` : 'All delivered'}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
              <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin mx-auto mb-2" />
              <p className="text-sm text-slate-500">Loading exhibition analytics...</p>
            </div>
          ) : records.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <h2 className="text-lg font-bold text-[#0B1528] mb-2">No visitor feedback yet</h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto mb-5">
                Real visitor submissions and live charts will appear here as soon as attendees scan your stall QR code and submit feedback.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('qr')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B1528] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                Open Stall QR Poster
              </button>
            </div>
          ) : (
            <AdminCharts stats={stats} />
          )}
        </div>
      )}

      {/* TAB 2: FEEDBACK HISTORY & SEARCH/FILTER */}
      {activeTab === 'responses' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search feedback comments, visitor name, or reference ID"
                placeholder="Search comments, visitor name, or ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by star rating"
                value={ratingFilter}
                onChange={(e) =>
                  setRatingFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:border-[#2563EB]"
              >
                <option value="all">All Ratings</option>
                <option value="5">5 Stars</option>
                <option value="4">4 Stars</option>
                <option value="3">3 Stars</option>
                <option value="2">2 Stars</option>
                <option value="1">1 Star</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Filter by feedback category"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as FeedbackCategory | 'all')
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:border-[#2563EB]"
              >
                <option value="all">All Categories</option>
                {FEEDBACK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by email delivery status"
                value={emailStatusFilter}
                onChange={(e) =>
                  setEmailStatusFilter(e.target.value as EmailStatus | 'all')
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:border-[#2563EB]"
              >
                <option value="all">All Emails</option>
                <option value="sent">Emailed</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
                <option value="unconfigured">Unconfigured</option>
              </select>
            </div>
          </div>

          {/* Results Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <span className="tabular-nums">
              Showing <strong className="text-slate-900">{filteredRecords.length}</strong> of{' '}
              <strong className="text-slate-900">{records.length}</strong> submissions
            </span>
            {filteredRecords.length > 0 && filteredRecords.length !== records.length && (
              <button
                type="button"
                onClick={() => handleExportCsv(filteredRecords)}
                className="text-[#2563EB] hover:underline font-semibold cursor-pointer"
              >
                Export filtered ({filteredRecords.length}) to CSV
              </button>
            )}
          </div>

          {filteredRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              {records.length === 0
                ? 'No visitor feedback has been submitted yet.'
                : 'No feedback entries match your current search or filter.'}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {filteredRecords.map((rec) => {
                const emailMeta = EMAIL_STATUS_LABELS[rec.emailStatus] || EMAIL_STATUS_LABELS.pending;
                return (
                  <article key={rec.feedbackId} className="p-5 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-[#0B1528] tabular-nums">
                            {rec.feedbackId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-800">
                            {rec.visitorName || 'Anonymous Visitor'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatSubmissionDate(rec.createdAt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0891B2] bg-cyan-50 border border-cyan-100 rounded-md px-2 py-0.5 tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#0891B2] text-[#0891B2]" aria-hidden="true" />
                            Behaviour {rec.behaviourRating || rec.rating}/5
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] bg-blue-50 border border-blue-100 rounded-md px-2 py-0.5 tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#2563EB] text-[#2563EB]" aria-hidden="true" />
                            Project {rec.projectRating || rec.rating}/5
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-sm font-semibold text-slate-900">{rec.category}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className={`text-xs font-medium ${emailMeta.className}`}>
                            {emailMeta.label}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {rec.emailStatus !== 'sent' && (
                          <button
                            type="button"
                            onClick={() => void handleRetrySingle(rec)}
                            disabled={retryingId === rec.feedbackId}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {retryingId === rec.feedbackId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5 text-[#2563EB]" />
                            )}
                            Retry Email
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(rec.feedbackId)}
                          disabled={deletingId === rec.feedbackId}
                          aria-label={`Delete feedback ${rec.feedbackId}`}
                          className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-500 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === rec.feedbackId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {rec.comment}
                    </p>
                    {rec.emailError && rec.emailStatus === 'failed' && (
                      <p className="mt-2 text-xs text-rose-600 font-mono">
                        Email error: {rec.emailError}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: QR CODE & PRINTABLE POSTER */}
      {activeTab === 'qr' && (
        <QrPosterPanel settings={settings} onSaveUrl={handleSaveQrUrl} />
      )}

      {/* TAB 4: SETTINGS & EMAILJS SETUP */}
      {activeTab === 'settings' && (
        <AdminSettingsPanel
          settings={settings}
          privateConfig={privateConfig}
          onSettingsSaved={(nextPub, nextPriv) => {
            onSettingsUpdated(nextPub);
            setPrivateConfig(nextPriv);
          }}
        />
      )}
    </main>
  );
}
