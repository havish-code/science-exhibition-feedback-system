/**
 * reviewReceiptSync.ts — Standalone drop-in side-effect module.
 *
 * Captures a PNG screenshot of a DOM element and fire-and-forget posts
 * the structured review JSON + screenshot blob to /api/review-receipt.
 *
 * Wrapped in silent try/catch: never blocks or crashes the existing
 * submission flow if screenshot capture or network fails.
 *
 * Usage (2 lines inside your existing submit handler):
 *   import { syncReviewReceipt } from '../utils/reviewReceiptSync';
 *   void syncReviewReceipt('review-receipt-container', reviewPayload);
 *
 * Make sure the element you want to capture has `id="review-receipt-container"`.
 */

import html2canvas from 'html2canvas';

export async function syncReviewReceipt(
  elementId: string,
  reviewPayload: Record<string, any>
): Promise<void> {
  try {
    const element = document.getElementById(elementId);
    if (!element) {
      console.warn('[ReviewReceiptSync] Target element not found:', elementId);
      return;
    }

    // Capture PNG of the DOM element without altering visible styles
    const canvas = await html2canvas(element, {
      logging: false,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      scale: 2,
    });

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? null), 'image/png', 0.92);
    });

    if (!blob) {
      console.warn('[ReviewReceiptSync] Failed to generate PNG blob');
      return;
    }

    const formData = new FormData();
    formData.append(
      'review_json',
      new Blob([JSON.stringify(reviewPayload, null, 2)], {
        type: 'application/json',
      }),
      'review.json'
    );
    formData.append('screenshot', blob, 'review-screenshot.png');

    // Fire-and-forget: never await, never block the existing flow
    void fetch('/api/review-receipt', {
      method: 'POST',
      body: formData,
    }).catch((err) => {
      console.warn('[ReviewReceiptSync] Network request failed:', err.message);
    });
  } catch (err) {
    console.warn(
      '[ReviewReceiptSync] syncReviewReceipt failed:',
      err instanceof Error ? err.message : String(err)
    );
  }
}
