import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ImageDown, Printer, QrCode } from 'lucide-react';
import type { ExhibitionSettings } from '../types/feedback';
import { isValidHttpUrl } from '../utils/feedbackValidation';

interface QrPosterPanelProps {
  settings: ExhibitionSettings;
  onSaveUrl: (url: string) => Promise<void>;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(/\s+/);
  let line = '';
  let y = startY;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

export function QrPosterPanel({ settings, onSaveUrl }: QrPosterPanelProps) {
  const defaultOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const [targetUrl, setTargetUrl] = useState<string>(settings.deployedUrl || defaultOrigin);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [savingUrl, setSavingUrl] = useState<boolean>(false);

  useEffect(() => {
    if (settings.deployedUrl) {
      setTargetUrl(settings.deployedUrl);
    }
  }, [settings.deployedUrl]);

  const effectiveUrl = targetUrl.trim() || defaultOrigin;

  useEffect(() => {
    let active = true;
    if (!effectiveUrl || !isValidHttpUrl(effectiveUrl)) {
      setQrDataUrl('');
      setQrError('Please enter a valid http:// or https:// website URL.');
      return;
    }
    setQrError('');

    QRCode.toDataURL(effectiveUrl, {
      errorCorrectionLevel: 'H',
      margin: 2,
      width: 640,
      color: {
        dark: '#0B1528',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrError('Could not generate QR code for this URL.');
      });

    return () => {
      active = false;
    };
  }, [effectiveUrl]);

  function handleDownloadQrPng() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `science-exhibition-qr.png`;
    link.click();
  }

  async function handleDownloadPosterPng() {
    if (!qrDataUrl) return;

    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // White poster sheet
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer technical border
    ctx.strokeStyle = '#0B1528';
    ctx.lineWidth = 12;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

    // Top dark navy exhibition header block
    ctx.fillStyle = '#0B1528';
    ctx.fillRect(42, 42, canvas.width - 84, 340);

    // School Name
    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(settings.schoolName.toUpperCase(), canvas.width / 2, 130);

    // Exhibition Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
    wrapCanvasText(ctx, settings.exhibitionTitle, canvas.width / 2, 210, 980, 64);

    // Project Name subtitle
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 30px "DM Sans", sans-serif';
    const stallLabel = settings.stallNumber ? `${settings.stallNumber} · ` : '';
    wrapCanvasText(
      ctx,
      `${stallLabel}${settings.projectName}`,
      canvas.width / 2,
      320,
      980,
      40,
    );

    // Main callout message
    ctx.fillStyle = '#0B1528';
    ctx.font = '800 52px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('SCAN TO SHARE YOUR FEEDBACK', canvas.width / 2, 490);

    ctx.fillStyle = '#0891B2';
    ctx.font = '600 34px "DM Sans", sans-serif';
    ctx.fillText('Your feedback helps us improve!', canvas.width / 2, 555);

    // QR Code framed cleanly
    const qrImg = new Image();
    qrImg.src = qrDataUrl;
    await new Promise<void>((resolve, reject) => {
      qrImg.onload = () => resolve();
      qrImg.onerror = () => reject(new Error('QR image failed to load'));
    });

    const qrSize = 620;
    const qrX = (canvas.width - qrSize) / 2;
    const qrY = 620;

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.strokeRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

    // Footer instructions
    ctx.fillStyle = '#334155';
    ctx.font = '500 28px "DM Sans", sans-serif';
    ctx.fillText(
      'Open your Android or iPhone camera and point it at the code above.',
      canvas.width / 2,
      1350,
    );

    ctx.fillStyle = '#64748B';
    ctx.font = '500 24px "DM Sans", sans-serif';
    ctx.fillText('No sign-in, email, or phone number required · Takes 20 seconds', canvas.width / 2, 1405);

    ctx.fillStyle = '#2563EB';
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillText(effectiveUrl.slice(0, 72), canvas.width / 2, 1485);

    const posterUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = posterUrl;
    link.download = 'science-exhibition-feedback-poster.png';
    link.click();
  }

  async function handleCopyUrl() {
    if (!effectiveUrl) return;
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  async function handleSaveTargetUrl() {
    if (!isValidHttpUrl(targetUrl)) return;
    setSavingUrl(true);
    try {
      await onSaveUrl(targetUrl.trim());
    } finally {
      setSavingUrl(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: QR Controls & URL Configuration */}
      <div className="no-print lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-[#0B1528]">Exhibition QR Code</h2>
          <p className="text-sm text-slate-600 mt-1">
            Display this single QR code at your stall. Standard Android and iPhone cameras open the visitor feedback form immediately.
          </p>
        </div>

        <div>
          <label
            htmlFor="qr-deployed-url"
            className="block text-sm font-semibold text-slate-900 mb-1.5"
          >
            Deployed Website URL
          </label>
          <div className="flex gap-2">
            <input
              id="qr-deployed-url"
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder={defaultOrigin}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              aria-label="Copy feedback website URL"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          {qrError ? (
            <p className="mt-1.5 text-xs font-medium text-rose-600">{qrError}</p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500">
              Defaults automatically to your live hosted website URL.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveTargetUrl}
          disabled={savingUrl || Boolean(qrError)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors cursor-pointer disabled:opacity-50"
        >
          {savingUrl ? 'Saving URL...' : 'Save Deployed URL'}
        </button>

        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            onClick={handleDownloadQrPng}
            disabled={!qrDataUrl}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Download QR Code (PNG)
          </button>

          <button
            type="button"
            onClick={handleDownloadPosterPng}
            disabled={!qrDataUrl}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0B1528] hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ImageDown className="w-4 h-4" aria-hidden="true" />
            Download Printable Poster (PNG)
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!qrDataUrl}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-[#0B1528] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print Stall Poster
          </button>
        </div>
      </div>

      {/* Right: Printable QR Poster Live Preview */}
      <div className="lg:col-span-7 flex justify-center">
        <article
          data-testid="printable-qr-poster"
          className="print-poster-only w-full max-w-xl bg-white border-2 border-[#0B1528] rounded-2xl overflow-hidden"
        >
          <div className="bg-[#0B1528] text-white px-6 py-7 text-center">
            <p className="text-xs font-semibold tracking-wider uppercase text-[#38BDF8] mb-1.5">
              {settings.schoolName}
            </p>
            <h3 className="text-2xl font-bold text-white leading-tight">
              {settings.exhibitionTitle}
            </h3>
            <p className="text-sm text-slate-300 mt-2">
              {settings.stallNumber ? `${settings.stallNumber} · ` : ''}
              {settings.projectName}
            </p>
          </div>

          <div className="px-6 py-8 text-center">
            <h4 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B1528]">
              SCAN TO SHARE YOUR FEEDBACK
            </h4>
            <p className="text-base font-semibold text-[#0891B2] mt-2 mb-7">
              Your feedback helps us improve!
            </p>

            <div className="inline-flex items-center justify-center p-4 bg-white border border-slate-200 rounded-2xl mb-6">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code linking to ${effectiveUrl}`}
                  className="w-56 h-56 sm:w-64 sm:h-64 block"
                />
              ) : (
                <div className="w-56 h-56 flex flex-col items-center justify-center text-slate-400">
                  <QrCode className="w-12 h-12 mb-2" aria-hidden="true" />
                  <span className="text-xs">Enter a valid URL</span>
                </div>
              )}
            </div>

            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Point your Android or iPhone camera at the code above. No login, email, or phone number required.
            </p>
            <p className="mt-3 text-xs font-mono text-[#2563EB] break-all">
              {effectiveUrl}
            </p>
          </div>
        </article>
      </div>
    </div>
  );
}
