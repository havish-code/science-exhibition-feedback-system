/**
 * review-receipt.ts — Standalone backend endpoint for POST /api/review-receipt.
 *
 * Parses multipart/form-data (review_json + screenshot PNG), saves the
 * structured JSON via saveReviewToSystem(), uploads the screenshot to
 * Cloudinary, and sends the secure_url to WhatsApp via Meta Cloud API.
 *
 * Deploy this file as an Express route handler, Netlify function, or any
 * serverless platform that supports Express-style (req, res) handlers.
 *
 * Required .env keys:
 *   CLOUDINARY_CLOUD_NAME
 *   CLOUDINARY_UPLOAD_PRESET   (optional; set if using unsigned uploads)
 *   WHATSAPP_PHONE_ID
 *   WHATSAPP_TOKEN
 *   ADMIN_WHATSAPP_NUMBER
 */

import type { Request, Response } from 'express';
import multer from 'multer';

/* ------------------------------------------------------------------ */
/*  Multer configuration — memory storage for both fields in one pass */
/* ------------------------------------------------------------------ */

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
}).fields([
  { name: 'review_json', maxCount: 1 },
  { name: 'screenshot', maxCount: 1 },
]);

/* ------------------------------------------------------------------ */
/*  1. Modular adapter — implement your storage logic here            */
/* ------------------------------------------------------------------ */

export function saveReviewToSystem(data: Record<string, any>): void {
  console.log(
    '[ReviewReceipt] saveReviewToSystem called with:',
    JSON.stringify(data, null, 2)
  );
  // TODO: Replace with your actual storage logic, e.g.:
  // await db.collection('reviews').insertOne(data);
  // await fs.promises.appendFile('reviews.json', JSON.stringify(data) + '\n');
}

/* ------------------------------------------------------------------ */
/*  2. Cloudinary upload via REST API                                 */
/* ------------------------------------------------------------------ */

async function uploadToCloudinary(
  buffer: Buffer,
  filename: string
): Promise<string> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName) {
    throw new Error('CLOUDINARY_CLOUD_NAME is not configured');
  }

  const base64 = buffer.toString('base64');
  const dataUri = `data:image/png;base64,${base64}`;

  const formData = new FormData();
  formData.append('file', dataUri);
  if (uploadPreset) {
    formData.append('upload_preset', uploadPreset);
  }

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Cloudinary upload failed (${res.status}): ${text}`
    );
  }

  const json = await res.json();
  return json.secure_url as string;
}

/* ------------------------------------------------------------------ */
/*  3. WhatsApp notification via Meta Cloud API (v20.0)               */
/* ------------------------------------------------------------------ */

async function sendWhatsAppTextWithUrl(
  secureUrl: string,
  caption: string,
  toNumber: string
): Promise<void> {
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const token = process.env.WHATSAPP_TOKEN;

  if (!phoneId || !token || !toNumber) {
    throw new Error(
      'WhatsApp credentials not configured: set WHATSAPP_PHONE_ID, WHATSAPP_TOKEN, ADMIN_WHATSAPP_NUMBER'
    );
  }

  const res = await fetch(
    `https://graph.facebook.com/v20.0/${phoneId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toNumber,
        type: 'text',
        text: {
          body: `📊 New Review Receipt\n${caption}\n📷 Screenshot: ${secureUrl}`,
        },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`WhatsApp API failed (${res.status}): ${text}`);
  }
}

/* ------------------------------------------------------------------ */
/*  4. Express route handler                                          */
/* ------------------------------------------------------------------ */

export async function reviewReceiptHandler(
  req: Request,
  res: Response
): Promise<void> {
  // Parse multipart/form-data (review_json + screenshot)
  upload(req, res, async (multerErr?: unknown) => {
    if (multerErr) {
      console.error('[ReviewReceipt] Multer error:', multerErr);
      res.status(400).json({ error: 'Failed to parse multipart request' });
      return;
    }

    try {
      const reviewJsonFile = (
        req.files as Record<string, Express.Multer.File[]> | undefined
      )?.['review_json']?.[0];
      const screenshotFile = (
        req.files as Record<string, Express.Multer.File[]> | undefined
      )?.['screenshot']?.[0];

      if (!reviewJsonFile || !screenshotFile) {
        res.status(400).json({
          error: 'Missing review_json or screenshot file',
        });
        return;
      }

      const reviewPayload = JSON.parse(
        reviewJsonFile.buffer.toString('utf-8')
      ) as Record<string, any>;

      // Step 1: Save structured review data to your system
      saveReviewToSystem(reviewPayload);

      // Step 2: Upload screenshot to Cloudinary (best-effort)
      let secureUrl = '';
      try {
        secureUrl = await uploadToCloudinary(
          screenshotFile.buffer,
          screenshotFile.originalname || 'review-screenshot.png'
        );
      } catch (uploadErr) {
        console.error(
          '[ReviewReceipt] Cloudinary upload failed:',
          uploadErr
        );
        // Continue — review data is already saved
      }

      // Step 3: Send WhatsApp notification with screenshot URL (best-effort)
      const adminNumber = process.env.ADMIN_WHATSAPP_NUMBER;
      if (secureUrl && adminNumber) {
        const caption =
          `Behaviour: ${reviewPayload.behaviourRating ?? 'N/A'}/5 | ` +
          `Project: ${reviewPayload.projectRating ?? 'N/A'}/5 | ` +
          `Category: ${reviewPayload.category ?? 'N/A'}`;
        try {
          await sendWhatsAppTextWithUrl(secureUrl, caption, adminNumber);
        } catch (waErr) {
          console.error(
            '[ReviewReceipt] WhatsApp notification failed:',
            waErr
          );
        }
      }

      res.status(200).json({
        success: true,
        message: 'Review receipt processed',
        screenshotUrl: secureUrl || null,
      });
    } catch (err) {
      console.error('[ReviewReceipt] Handler error:', err);
      res.status(500).json({
        error: 'Internal server error',
        details:
          err instanceof Error ? err.message : String(err),
      });
    }
  });
}

export default reviewReceiptHandler;
