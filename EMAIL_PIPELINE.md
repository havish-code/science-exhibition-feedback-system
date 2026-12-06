# EMAIL PIPELINE DOCUMENTATION — School Science Exhibition Feedback System

**Date:** December 2026  
**Purpose:** Explain how email notifications work, why they previously failed, what was fixed, and how to verify/test them.

---

## 1. Overview

When a visitor submits feedback through the website, the system is supposed to send an email notification containing:

1. **Review summary** — ratings, comment, visitor name, reference ID, submission timestamp
2. **Review screenshot** — a PNG image of the feedback summary card
3. **Complete feedback notification** — all of the above in a formatted email

**Two recipients are configured:**
1. `akshatsrivastava472@gmail.com`
2. `rasmitac4@gmail.com`

---

## 2. Email Pipeline Architecture

The pipeline runs entirely in the browser (client-side). There is no serverless backend function for email.

### Step-by-Step Flow

```
Visitor submits form
        │
        ▼
┌─────────────────────────────┐
│ 1. Input Validation         │  • behaviourRating, projectRating (1-5)
│    (feedbackValidation.ts)  │  • category, comment (min 3 chars)
│                             │  • honeypot spam check
│                             │  • duplicate/rate-limit guard
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│ 2. Write to Firestore       │  /feedback/{feedbackId}
│    (feedbackService.ts)     │  emailStatus = 'pending'
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│ 3. Update Rating Stats      │  /stats/ratings (live bar graphs)
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│ 4. Generate Screenshot PNG  │  reviewScreenshot.ts (Canvas)
│    (reviewScreenshot.ts)    │  Review summary card image
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│ 5. Send Email               │  sendFormSubmitReviewEmail()
│    (feedbackService.ts)     │  → FormSubmit.co (primary)
│                             │  → EmailJS (optional, if configured)
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│ 6. Write Email Receipt      │  /emailReceipts/{feedbackId}
│    (feedbackService.ts)     │  status: 'sent' | 'failed'
└─────────────────────────────┘
```

### Email Delivery Methods

| Method | Role | Configured By Default? |
|--------|------|------------------------|
| **FormSubmit.co** | Primary email delivery — form POST to `https://formsubmit.co/ajax/{email}` | Yes (no credentials needed) |
| **EmailJS** | Secondary formatted email via EmailJS template | No (requires Service ID, Template ID, Public Key) |

---

## 3. Root Cause Analysis — Why Emails Were Not Arriving

### Root Cause 1: FormSubmit.co Activation Requirement (PRIMARY)

FormSubmit.co is a free form-forwarding service. When you send an email to a new recipient address for the first time, FormSubmit sends a **one-time activation email** to that address. The recipient must click "Activate Form" in their inbox. Until activation:

- All emails to that address are **queued/not delivered**
- The API may return success, but no email actually arrives
- Both `akshatsrivastava472@gmail.com` and `rasmitac4@gmail.com` need separate activation

**Evidence:** The code already detects this (`needsActivation` flag) and displays a message, but users may not see or act on the activation email.

### Root Cause 2: FormSubmit.co Attachment Reliability

The original code tried multipart/form-data with an `attachment` field (PNG screenshot) as the **first** attempt. FormSubmit.co's free tier may not reliably handle file attachments. The attachment could be:
- Silently dropped
- Cause the request to fail
- Exceed size limits

### Root Cause 3: EmailJS Not Configured

The EmailJS fallback path (`isConfigured`) is `false` by default because no EmailJS credentials (Service ID, Template ID, Public Key) are set in environment variables or Firestore settings. When EmailJS is not configured, there is no fallback beyond FormSubmit.

### Root Cause 4: No Automatic Retry

When FormSubmit failed (activation needed or transient error), there was no retry mechanism. The admin had to manually retry from the dashboard.

### Root Cause 5: JSON vs Multipart Order

The original code tried multipart (with attachment) first, then JSON as fallback. JSON is more reliable on FormSubmit. The fix reverses this order.

---

## 4. Fixes Implemented

### Fix A: JSON-First Email Strategy

`sendFormSubmitReviewEmail` now:
1. Tries **JSON POST** first (most reliable on FormSubmit — no attachment parsing issues)
2. Falls back to **multipart FormData with PNG attachment** as best-effort
3. Retries up to **3 times** with exponential backoff (1.5s, 3s, 4.5s)
4. Logs detailed diagnostics to browser console (no PII in logs)

### Fix B: Retry with Exponential Backoff

`sendFormSubmitWithRetry` wraps the FormSubmit call with:
- 3 total attempts
- Delay between attempts: `1500ms × attempt_number`
- Stops early if activation is required (retrying won't help)

### Fix C: Better Error Reporting

- Distinguishes between "needs activation" (user must click link) and "delivery failed" (transient error)
- Email receipt in Firestore records `status` and `errorMessage` for debugging
- Admin dashboard shows failed emails with a "Retry Email" button

### Fix D: Watermark Visibility on Mobile

The creator watermark (`Created by Havish Trivedi`) was hidden on mobile (`hidden sm:inline-flex`). Fixed to be visible on all screen sizes.

---

## 5. How to Verify Email Delivery

### Step 1: Check FormSubmit Activation

1. Send a test feedback submission from the website
2. Check the inbox of `akshatsrivastava472@gmail.com` for a FormSubmit activation email
3. Click "Activate Form" in that email
4. Repeat for `rasmitac4@gmail.com` if a separate activation email arrives
5. After activation, resubmit feedback — emails should now arrive

### Step 2: Use the Admin Dashboard Test Email

1. Sign in as the Science Teacher (Google Sign-In)
2. Go to **Settings** tab
3. Click **Send Test Email**
4. Verify both recipients receive the test email

### Step 3: Check Email Receipts in Admin Dashboard

1. Go to **Responses** tab
2. Look for entries with email status `failed` or `pending`
3. Click **Retry Email** to attempt delivery again
4. Check `emailError` field for diagnostic messages

### Step 4: Browser Console Logs

Open browser DevTools → Console and look for:
```
[EmailPipeline] Attempt 1/3: JSON delivery accepted by FormSubmit
[EmailPipeline] Attempt 1/3: FormSubmit requires activation for ...
[EmailPipeline] Attempt 1/3: retrying in 1500ms
```

---

## 6. Configuration Checklist

Before the exhibition, verify:

- [ ] FormSubmit.co activation completed for both recipient addresses
- [ ] Both `akshatsrivastava472@gmail.com` and `rasmitac4@gmail.com` receive test emails
- [ ] (Optional) EmailJS configured in Admin → Settings if you want formatted HTML emails
- [ ] `VITE_TEACHER_EMAIL` set if you want a third recipient
- [ ] Firebase security rules deployed (`firebase deploy --only firestore:rules`)

---

## 7. Testing (Permanent Regression Suite)

Run the email pipeline regression tests without sending real emails:

```bash
npm test
```

The test file `src/utils/emailPipeline.test.ts` includes 21 tests covering:
- Both recipient addresses are configured
- Recipient list has no duplicates
- EmailJS config resolution (configured vs unconfigured)
- All EmailJS template variables populated
- HTML template contains all handlebars placeholders
- Star rating visual formatting
- Input validation (valid, spam, invalid ratings, short comments)
- Feedback ID generation (matches Firestore regex)
- Duplicate submission detection
- Screenshot generation (graceful null in non-browser)
- Review summary text contains all required fields
- Validation limits (cooldown, duplicate window, comment length)
- Email format validation

**Never send unsolicited emails to real recipients during automated tests.** The test suite uses test mode and controlled assertions only.

---

## 8. Troubleshooting

| Symptom | Likely Cause | Fix |
|---------|--------------|-----|
| Email API returns success but no email arrives | FormSubmit activation not completed | Check inbox for activation email, click link |
| One recipient gets email, other doesn't | Second address not activated separately | Activate each address on FormSubmit |
| Email status shows `failed` with activation message | FormSubmit requires activation | Click activation link, then retry |
| Email status shows `failed` with network error | Transient network issue | Automatic retry (3 attempts) handles this; or manually retry from admin |
| EmailJS not sending | No EmailJS credentials configured | Enter Service ID, Template ID, Public Key in Admin → Settings |
| Screenshot missing from email | FormSubmit may not support attachments reliably | JSON path sends summary without attachment; screenshot is still downloadable from the confirmation screen |

---

## 9. Files Related to Email Pipeline

| File | Role |
|------|------|
| `src/services/feedbackService.ts` | Core email dispatch (`sendFormSubmitReviewEmail`, `sendFormSubmitWithRetry`, `sendTestTeacherEmail`, `retryFeedbackEmail`) |
| `src/utils/emailTemplate.ts` | EmailJS params builder, HTML template, recipient list |
| `src/utils/reviewScreenshot.ts` | Canvas PNG screenshot generation |
| `src/utils/emailPipeline.test.ts` | Permanent regression tests (21 tests) |
| `src/components/AdminSettingsPanel.tsx` | EmailJS config UI, test email button |
| `src/components/AdminDashboard.tsx` | Retry email UI, failed email listing |
| `docs/emailjs-template.html` | Ready-to-paste EmailJS HTML template |

---
