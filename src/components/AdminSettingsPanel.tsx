import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mail,
  Save,
  Send,
} from 'lucide-react';
import {
  saveExhibitionSettings,
  sendTestTeacherEmail,
} from '../services/feedbackService';
import type { AdminPrivateConfig, ExhibitionSettings } from '../types/feedback';
import { EMAILJS_HTML_TEMPLATE, resolveEmailJsConfig } from '../utils/emailTemplate';
import { isValidEmailAddress, isValidHttpUrl } from '../utils/feedbackValidation';

interface AdminSettingsPanelProps {
  settings: ExhibitionSettings;
  privateConfig: AdminPrivateConfig;
  onSettingsSaved: (nextPublic: ExhibitionSettings, nextPrivate: AdminPrivateConfig) => void;
}

export function AdminSettingsPanel({
  settings,
  privateConfig,
  onSettingsSaved,
}: AdminSettingsPanelProps) {
  const [pub, setPub] = useState<ExhibitionSettings>(settings);
  const [priv, setPriv] = useState<AdminPrivateConfig>(privateConfig);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailMessage, setTestEmailMessage] = useState('');
  const [testEmailError, setTestEmailError] = useState('');
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  useEffect(() => {
    setPub(settings);
  }, [settings]);

  useEffect(() => {
    setPriv(privateConfig);
  }, [privateConfig]);

  const env = import.meta.env as Record<string, string | undefined>;
  const resolvedEmail = resolveEmailJsConfig(pub, priv, env);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveMessage('');
    setSaveError('');

    if (!pub.schoolName.trim() || !pub.exhibitionTitle.trim() || !pub.projectName.trim()) {
      setSaveError('School Name, Exhibition Title, and Project Name are required.');
      return;
    }
    if (!isValidEmailAddress(priv.teacherEmail)) {
      setSaveError('Please enter a valid Science Teacher email address.');
      return;
    }
    if (!isValidHttpUrl(pub.deployedUrl)) {
      setSaveError('Deployed URL must start with https:// or http://.');
      return;
    }

    setSaving(true);
    try {
      await saveExhibitionSettings(pub, priv);
      onSettingsSaved(pub, priv);
      setSaveMessage('Exhibition and EmailJS settings saved to Firestore.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTestEmail() {
    setTestEmailMessage('');
    setTestEmailError('');
    setTestingEmail(true);
    try {
      const resultMsg = await sendTestTeacherEmail(pub, priv);
      setTestEmailMessage(resultMsg);
    } catch (err) {
      setTestEmailError(
        err instanceof Error ? err.message : 'Could not send test email. Verify your Email configuration.',
      );
    } finally {
      setTestingEmail(false);
    }
  }

  async function handleCopyTemplate() {
    try {
      await navigator.clipboard.writeText(EMAILJS_HTML_TEMPLATE);
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left: Exhibition Project Details */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-[#0B1528]">Exhibition Details</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Displayed publicly on the visitor feedback page and printable QR poster.
            </p>
          </div>

          <div>
            <label htmlFor="cfg-school" className="block text-sm font-semibold text-slate-900 mb-1.5">
              School Name
            </label>
            <input
              id="cfg-school"
              type="text"
              maxLength={140}
              required
              value={pub.schoolName}
              onChange={(e) => setPub({ ...pub, schoolName: e.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="cfg-title" className="block text-sm font-semibold text-slate-900 mb-1.5">
                Exhibition Heading
              </label>
              <input
                id="cfg-title"
                type="text"
                maxLength={140}
                required
                value={pub.exhibitionTitle}
                onChange={(e) => setPub({ ...pub, exhibitionTitle: e.target.value })}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
            <div>
              <label htmlFor="cfg-stall" className="block text-sm font-semibold text-slate-900 mb-1.5">
                Stall Number
              </label>
              <input
                id="cfg-stall"
                type="text"
                maxLength={40}
                value={pub.stallNumber}
                onChange={(e) => setPub({ ...pub, stallNumber: e.target.value })}
                placeholder="Stall A-12"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-project" className="block text-sm font-semibold text-slate-900 mb-1.5">
              Preconfigured Project Name
            </label>
            <input
              id="cfg-project"
              type="text"
              maxLength={140}
              required
              value={pub.projectName}
              onChange={(e) => setPub({ ...pub, projectName: e.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          <div>
            <label htmlFor="cfg-welcome" className="block text-sm font-semibold text-slate-900 mb-1.5">
              Welcome Message
            </label>
            <textarea
              id="cfg-welcome"
              rows={3}
              maxLength={500}
              required
              value={pub.welcomeMessage}
              onChange={(e) => setPub({ ...pub, welcomeMessage: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>
        </section>

        {/* Right: EmailJS & Private Teacher Email Config */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1528]">Email Notification Setup</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically sends review screenshots and summaries to{' '}
                <span className="font-mono text-slate-700">akshatsrivastava472@gmail.com</span> and{' '}
                <span className="font-mono text-slate-700">rasmitac4@gmail.com</span> (plus optional EmailJS).
              </p>
            </div>
            <span
              className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                resolvedEmail.isConfigured ? 'text-emerald-700' : 'text-sky-700'
              }`}
            >
              {resolvedEmail.isConfigured ? 'EmailJS + FormSubmit' : 'FormSubmit Active'}
            </span>
          </div>

          <div>
            <label htmlFor="cfg-teacher-email" className="block text-sm font-semibold text-slate-900 mb-1.5">
              Science Teacher Email <span className="font-normal text-slate-500">(Admin-only private)</span>
            </label>
            <input
              id="cfg-teacher-email"
              type="email"
              maxLength={160}
              value={priv.teacherEmail}
              onChange={(e) => setPriv({ ...priv, teacherEmail: e.target.value })}
              placeholder="science.teacher@school.edu"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              Stored in admin-only Firestore document <code className="font-mono">settings/emailConfig</code> (never exposed publicly). Also set this email as "To Email" inside your EmailJS Template.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-ejs-service" className="block text-sm font-semibold text-slate-900 mb-1.5">
                EmailJS Service ID
              </label>
              <input
                id="cfg-ejs-service"
                type="text"
                maxLength={120}
                value={pub.emailjsServiceId}
                onChange={(e) => setPub({ ...pub, emailjsServiceId: e.target.value })}
                placeholder="service_xxxxxxx"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div>
              <label htmlFor="cfg-ejs-template" className="block text-sm font-semibold text-slate-900 mb-1.5">
                EmailJS Template ID
              </label>
              <input
                id="cfg-ejs-template"
                type="text"
                maxLength={120}
                value={pub.emailjsTemplateId}
                onChange={(e) => setPub({ ...pub, emailjsTemplateId: e.target.value })}
                placeholder="template_xxxxxxx"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-ejs-public" className="block text-sm font-semibold text-slate-900 mb-1.5">
              EmailJS Public Key
            </label>
            <input
              id="cfg-ejs-public"
              type="text"
              maxLength={120}
              value={pub.emailjsPublicKey}
              onChange={(e) => setPub({ ...pub, emailjsPublicKey: e.target.value })}
              placeholder="Your EmailJS Public Key (never Private Key)"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>

          {saveError && (
            <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              {saveError}
            </div>
          )}

          {saveMessage && (
            <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              {saveMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-300 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Settings
            </button>

            <button
              type="button"
              onClick={handleSendTestEmail}
              disabled={testingEmail}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {testingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send Test Email
            </button>
          </div>

          {testEmailMessage && (
            <p className="text-xs font-medium text-emerald-700">{testEmailMessage}</p>
          )}
          {testEmailError && (
            <p className="text-xs font-medium text-rose-600">{testEmailError}</p>
          )}
        </section>
      </form>

      {/* Ready-to-Paste Professional HTML Email Template */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-[#0B1528] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              EmailJS HTML Template
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Copy and paste this HTML into your EmailJS Template editor. Variables used:{' '}
              <span className="font-mono text-slate-800">
                {'{{school_name}}'}, {'{{project_name}}'}, {'{{visitor_name}}'}, {'{{behaviour_rating}}'}, {'{{project_rating}}'}, {'{{star_rating}}'}, {'{{feedback_category}}'}, {'{{comments}}'}, {'{{submitted_at}}'}, {'{{feedback_id}}'}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyTemplate}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedTemplate ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                Copied HTML
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy HTML Template
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 p-4 rounded-xl bg-[#0B1528] text-slate-200 text-xs font-mono overflow-x-auto max-h-64 leading-relaxed">
          <code>{EMAILJS_HTML_TEMPLATE}</code>
        </pre>
      </section>
    </div>
  );
}
