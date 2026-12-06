import type { FeedbackCategory, PublicRatingStats } from '../types/feedback';
import { formatSubmissionDate } from './analytics';
import { formatStarsVisual } from './emailTemplate';

export interface ReviewScreenshotPayload {
  feedbackId: string;
  schoolName: string;
  exhibitionTitle?: string;
  stallNumber?: string;
  projectName: string;
  behaviourRating: number;
  projectRating: number;
  category: FeedbackCategory;
  comment: string;
  visitorName: string;
  submittedAt: Date;
  liveStats?: PublicRatingStats;
}

export interface GeneratedReviewScreenshot {
  blob: Blob;
  dataUrl: string;
  fileName: string;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length < maxLines) lines.push('');
      continue;
    }

    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
        if (lines.length >= maxLines) break;
      } else {
        currentLine = candidate;
      }
    }
    if (lines.length >= maxLines) break;
    if (currentLine) lines.push(currentLine);
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/**
 * Generates a high-resolution PNG screenshot summary card of the visitor's review
 * so it can be attached to teacher emails and downloaded as a visual receipt.
 */
export async function generateReviewScreenshot(
  payload: ReviewScreenshotPayload,
): Promise<GeneratedReviewScreenshot | null> {
  if (typeof document === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 820;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  // Page background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer card surface
  drawRoundedRect(ctx, 32, 32, canvas.width - 64, canvas.height - 64, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header band
  ctx.save();
  drawRoundedRect(ctx, 32, 32, canvas.width - 64, 152, 24);
  ctx.clip();
  const headerGrad = ctx.createLinearGradient(32, 32, canvas.width - 32, 184);
  headerGrad.addColorStop(0, '#0B1528');
  headerGrad.addColorStop(1, '#162C52');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(32, 32, canvas.width - 64, 152);
  ctx.restore();

  // Header eyebrow
  ctx.fillStyle = '#38BDF8';
  ctx.font = '600 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  const eyebrow = payload.stallNumber
    ? `${payload.schoolName} · ${payload.stallNumber}`
    : payload.schoolName;
  ctx.fillText(eyebrow.toUpperCase().slice(0, 68), 64, 80);

  // Main title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 32px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Science Exhibition Review Snapshot', 64, 122);

  // Project name subtitle
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 18px "DM Sans", Arial, sans-serif';
  ctx.fillText(`Project: ${payload.projectName.slice(0, 62)}`, 64, 154);

  // Feedback ID pill
  drawRoundedRect(ctx, canvas.width - 300, 64, 236, 44, 12);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#E0F2FE';
  ctx.font = '600 16px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(payload.feedbackId, canvas.width - 182, 92);

  // Two side-by-side Rating Cards (Students Behaviour & Project Review)
  const cardWidth = 458;
  const cardY = 212;
  const cardHeight = 136;

  // Card 1: Students Behaviour
  drawRoundedRect(ctx, 64, cardY, cardWidth, cardHeight, 16);
  ctx.fillStyle = '#ECFEFF';
  ctx.fill();
  ctx.strokeStyle = '#A5F3FC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0E7490';
  ctx.font = '700 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('STUDENTS BEHAVIOUR', 88, cardY + 36);

  ctx.fillStyle = '#0891B2';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.fillText(formatStarsVisual(payload.behaviourRating), 88, cardY + 84);

  ctx.fillStyle = '#0B1528';
  ctx.font = '800 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${payload.behaviourRating} / 5`, 64 + cardWidth - 24, cardY + 84);

  ctx.fillStyle = '#475569';
  ctx.font = '500 14px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Politeness, clarity & presentation conduct', 88, cardY + 114);

  // Card 2: Project Review
  const card2X = 558;
  drawRoundedRect(ctx, card2X, cardY, cardWidth, cardHeight, 16);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('PROJECT REVIEW', card2X + 24, cardY + 36);

  ctx.fillStyle = '#2563EB';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.fillText(formatStarsVisual(payload.projectRating), card2X + 24, cardY + 84);

  ctx.fillStyle = '#0B1528';
  ctx.font = '800 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${payload.projectRating} / 5`, card2X + cardWidth - 24, cardY + 84);

  ctx.fillStyle = '#475569';
  ctx.font = '500 14px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Innovation, scientific model & explanation', card2X + 24, cardY + 114);

  // Metadata strip (Impression, Visitor, Submitted Time)
  const metaY = 372;
  drawRoundedRect(ctx, 64, metaY, 952, 68, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px "DM Sans", Arial, sans-serif';
  ctx.fillText('OVERALL IMPRESSION', 88, metaY + 25);
  ctx.fillText('VISITOR NAME', 390, metaY + 25);
  ctx.fillText('SUBMITTED AT', 710, metaY + 25);

  ctx.fillStyle = '#0B1528';
  ctx.font = '700 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(payload.category, 88, metaY + 50);
  ctx.fillText((payload.visitorName.trim() || 'Anonymous Visitor').slice(0, 26), 390, metaY + 50);

  ctx.font = '600 15px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#334155';
  ctx.fillText(formatSubmissionDate(payload.submittedAt), 710, metaY + 50);

  // Custom Written Review box
  const reviewY = 464;
  drawRoundedRect(ctx, 64, reviewY, 952, 200, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '700 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('CUSTOM WRITTEN REVIEW', 88, reviewY + 32);

  ctx.fillStyle = '#0F172A';
  ctx.font = '400 20px "DM Sans", Arial, sans-serif';
  const lines = wrapTextLines(ctx, payload.comment.trim(), 900, 5);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 88, reviewY + 70 + idx * 28);
  });

  // Live Aggregate Stats Bar (if available)
  const statsY = 684;
  drawRoundedRect(ctx, 64, statsY, 952, 54, 12);
  ctx.fillStyle = '#0B1528';
  ctx.fill();

  const totalCount = payload.liveStats?.totalCount ?? 1;
  const behaviourAvg =
    payload.liveStats && payload.liveStats.totalCount > 0
      ? (payload.liveStats.behaviourSum / payload.liveStats.totalCount).toFixed(2)
      : payload.behaviourRating.toFixed(2);
  const projectAvg =
    payload.liveStats && payload.liveStats.totalCount > 0
      ? (payload.liveStats.projectSum / payload.liveStats.totalCount).toFixed(2)
      : payload.projectRating.toFixed(2);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 15px "DM Sans", Arial, sans-serif';
  ctx.fillText(
    `Live Exhibition Standings (${totalCount} review${totalCount === 1 ? '' : 's'}):   Behaviour Avg ${behaviourAvg}/5   ·   Project Avg ${projectAvg}/5`,
    88,
    statsY + 33,
  );

  // Footer watermark
  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px "DM Sans", Arial, sans-serif';
  ctx.fillText('Verified Review Screenshot · Auto-generated on submission', 64, 766);

  ctx.fillStyle = '#475569';
  ctx.font = '700 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Created by Havish Trivedi', canvas.width - 64, 766);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
  });

  if (!blob) {
    return null;
  }

  return {
    blob,
    dataUrl,
    fileName: `review-screenshot-${payload.feedbackId}.png`,
  };
}
