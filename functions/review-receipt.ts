/**
 * functions/review-receipt.ts — Cloudflare Pages Function
 * Always-on backend that runs on Cloudflare's edge network.
 * Your laptop does NOT need to be on for this to work.
 */

interface Env {
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_UPLOAD_PRESET?: string;
  WHATSAPP_PHONE_ID?: string;
  WHATSAPP_TOKEN?: string;
  ADMIN_WHATSAPP_NUMBER?: string;
}

/* ------------------------------------------------------------------ */
/*  1. Modular storage adapter — implement your logic here            */
/* ------------------------------------------------------------------ */
export function saveReviewToSystem(data: Record<string, any>): void {
  console.log('[ReviewReceipt] saveReviewToSystem:', JSON.stringify(data));
  // TODO: Replace with Cloudflare KV, D1, or your own storage:
  // await context.env.REVIEWS_KV.put(data.id, JSON.stringify(data));
}

/* ------------------------------------------------------------------ */
/*  2. Upload screenshot to Cloudinary via REST API                   */
/* ------------------------------------------------------------------ */
async function uploadToCloudinary(
  buffer: ArrayBuffer,
  filename: string,
  env: Env
): Promise<string> {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const uploadPreset = env.CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName) {
    throw new Error('CLOUDINARY_CLOUD_NAME is not configured');
  }

  const screenshotBlob = new Blob([buffer], { type: 'image/png' });
  const formData = new FormData();
  formData.append('file', screenshotBlob, filename);
  if (uploadPreset) {
    formData.append('upload_preset', uploadPreset);
  }

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    { method: 'POST', body: formData }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Cloudinary upload failed (${res.status}): ${text}`);
  }

  const json = await res.json();
  return json.secure_url as string;
}

/* ------------------------------------------------------------------ */
/*  3. Send WhatsApp message via Meta Cloud API (v20.0)               */
/* ------------------------------------------------------------------ */
async function sendWhatsApp(
  secureUrl: string,
  caption: string,
  env: Env
): Promise<void> {
  const phoneId = env.WHATSAPP_PHONE_ID;
  const token = env.WHATSAPP_TOKEN;
  const toNumber = env.ADMIN_WHATSAPP_NUMBER;

  if (!phoneId || !token || !toNumber) {
    throw new Error('WhatsApp credentials not configured');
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
/*  4. Cloudflare Pages Function handler                              */
/* ------------------------------------------------------------------ */
export async function onRequestPost(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  try {
    const formData = await context.request.formData();

    const reviewJsonFile = formData.get('review_json') as File | null;
    const screenshotFile = formData.get('screenshot') as File | null;

    if (!reviewJsonFile || !screenshotFile) {
      return new Response(
        JSON.stringify({ error: 'Missing review_json or screenshot' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const reviewPayload = JSON.parse(
      await reviewJsonFile.text()
    ) as Record<string, any>;

    const screenshotBuffer = await screenshotFile.arrayBuffer();

    // Step 1: Save structured review data (modular adapter)
    saveReviewToSystem(reviewPayload);

    // Step 2: Upload screenshot to Cloudinary (best-effort)
    let secureUrl = '';
    try {
      secureUrl = await uploadToCloudinary(
        screenshotBuffer,
        screenshotFile.name || 'review-screenshot.png',
        context.env
      );
    } catch (uploadErr) {
      console.error('[ReviewReceipt] Cloudinary failed:', uploadErr);
    }

    // Step 3: Send WhatsApp notification (best-effort)
    if (secureUrl && context.env.ADMIN_WHATSAPP_NUMBER) {
      const caption =
        `Behaviour: ${reviewPayload.behaviourRating ?? 'N/A'}/5 | ` +
        `Project: ${reviewPayload.projectRating ?? 'N/A'}/5 | ` +
        `Category: ${reviewPayload.category ?? 'N/A'}`;
      try {
        await sendWhatsApp(secureUrl, caption, context.env);
      } catch (waErr) {
        console.error('[ReviewReceipt] WhatsApp failed:', waErr);
      }
    }

    return new Response(
      JSON.stringify({ success: true, screenshotUrl: secureUrl || null }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
