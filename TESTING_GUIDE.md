# TESTING GUIDE — School Science Exhibition Feedback System

**Date:** December 2026  
**Purpose:** Instructions for running tests, verifying the email pipeline, and validating the complete system.

---

## 1. Test Suite Overview

| Test File | Tests | Purpose |
|-----------|-------|---------|
| `src/utils/analytics.test.ts` | 7 | Stats computation, CSV export, formula injection prevention |
| `src/utils/emailTemplate.test.ts` | 5 | EmailJS config, recipient list, template params, HTML template |
| `src/utils/feedbackValidation.test.ts` | 6 | Input validation, sanitization, spam detection, ID generation, duplicate guard |
| `src/utils/emailPipeline.test.ts` | 21 | **Email pipeline regression tests** (NEW) |
| `src/utils/uiRender.test.tsx` | 4 | Component rendering (WelcomeIntro, VisitorFeedbackView, LiveRatingGraphs, App watermark) |
| `firestore.rules.test.ts` | 11 | Security rules verification (Dirty Dozen + invariants) |
| **Total** | **51** | All pass |

---

## 2. Running Tests

### Run All Tests

```bash
npm test
```

This runs all 51 tests via `tsx --test`. Expected output: **51 pass, 0 fail**.

### Run Only Email Pipeline Tests

```bash
npx tsx --test src/utils/emailPipeline.test.ts
```

This runs the 21 email pipeline regression tests without sending any real emails.

### Run Only Security Tests

```bash
npx tsx --test firestore.rules.test.ts
```

This runs the 11 Firestore security rule tests ("Dirty Dozen" adversarial payloads).

---

## 3. Email Pipeline Regression Testing (Permanent)

The file `src/utils/emailPipeline.test.ts` is a **permanent regression test suite** that verifies the email pipeline without sending real emails to actual recipients.

### What It Tests

| Category | Tests |
|----------|-------|
| Recipient configuration | Both `akshatsrivastava472@gmail.com` and `rasmitac4@gmail.com` are present; no duplicates |
| EmailJS config resolution | Configured vs unconfigured states; placeholder rejection |
| EmailJS template variables | All 14+ handlebars parameters populated correctly |
| HTML template | All required placeholders present; creator attribution included |
| Star rating visuals | `★☆☆☆☆` through `★★★★★` formatting |
| Input validation | Valid submissions accepted; spam/honeypot rejected; invalid ratings rejected; short comments rejected |
| Duplicate prevention | Feedback ID generation; signature fingerprinting; duplicate/cooldown guard |
| Screenshot generation | Graceful null return in non-browser (Node) environments |
| Review summary | All required fields present in summary text |
| Validation limits | Cooldown (30s), duplicate window (5min), comment length (3-1500) |
| Email format | Both recipient addresses pass email regex |

### How to Run Again After Future Changes

```bash
npm test
```

or specifically:

```bash
npx tsx --test src/utils/emailPipeline.test.ts
```

**Never send unsolicited emails to real recipients during automated tests.** The test suite uses controlled assertions and test mode only.

---

## 4. Manual Testing Checklist

### 4.1 Feedback Submission

- [ ] Open the website on desktop and mobile
- [ ] Scan the QR code (or navigate directly)
- [ ] Welcome animation displays, then transitions to feedback form
- [ ] Fill in both star ratings (1-5)
- [ ] Select a category
- [ ] Write a comment (at least 3 characters)
- [ ] Optionally enter a visitor name
- [ ] Click "Submit Feedback"
- [ ] Confirmation screen shows: Feedback ID, ratings, email status, recipients
- [ ] Review screenshot PNG is displayed and downloadable
- [ ] "Submit Another Response" clears the form

### 4.2 Form Validation

- [ ] Submit with no ratings → error shown
- [ ] Submit with no category → error shown
- [ ] Submit with comment < 3 characters → error shown
- [ ] Submit with honeypot filled → submission rejected as spam
- [ ] Submit twice rapidly → cooldown message shown
- [ ] Submit exact duplicate within 5 minutes → duplicate message shown

### 4.3 Firebase Connectivity

- [ ] Feedback is written to Firestore (check Admin Dashboard → Responses)
- [ ] Live bar graphs update after submission
- [ ] Email receipt is created (`/emailReceipts/{feedbackId}`)

### 4.4 Email Notification Triggers

- [ ] FormSubmit activation email received at `akshatsrivastava472@gmail.com`
- [ ] Click "Activate Form" link
- [ ] FormSubmit activation email received at `rasmitac4@gmail.com` (if separate)
- [ ] Click "Activate Form" link
- [ ] Submit feedback → both recipients receive email with review summary
- [ ] Check browser console for `[EmailPipeline]` log messages

### 4.5 Both Recipient Addresses

- [ ] `akshatsrivastava472@gmail.com` receives notification
- [ ] `rasmitac4@gmail.com` receives notification (via `_cc`)
- [ ] Confirmation screen shows both recipients listed

### 4.6 Review Summary Generation

- [ ] Email contains school name, project name, stall number
- [ ] Email contains behaviour rating (stars + number)
- [ ] Email contains project rating (stars + number)
- [ ] Email contains category, visitor name, written comment
- [ ] Email contains reference ID (Feedback ID)
- [ ] Email contains submission timestamp (IST)

### 4.7 Screenshot Generation & Delivery

- [ ] Canvas PNG screenshot is generated on submission
- [ ] Screenshot preview shown on confirmation screen
- [ ] "Download PNG" button works
- [ ] Screenshot attached to FormSubmit email (best effort)
- [ ] Screenshot file named `review-screenshot-{feedbackId}.png`

### 4.8 Email Delivery Status

- [ ] Confirmation screen shows email status: `sent`, `failed`, or `needs activation`
- [ ] Admin Dashboard → Responses shows email status per record
- [ ] Failed emails show error message
- [ ] "Retry Email" button works for individual failed records
- [ ] "Retry All Emails" button works for batch retry

### 4.9 Error Handling & Retry

- [ ] Network disruption → automatic retry (3 attempts with backoff)
- [ ] FormSubmit activation required → clear message shown
- [ ] Admin can retry failed emails from dashboard
- [ ] Email receipt records `status` and `errorMessage`

### 4.10 Duplicate Submission Prevention

- [ ] Same comment within 5 minutes → blocked as duplicate
- [ ] Different comment within 30 seconds → blocked by cooldown
- [ ] Different comment after 30 seconds → allowed

### 4.11 Security Rules

- [ ] Unauthenticated user cannot read `/feedback` (list denied)
- [ ] Unauthenticated user cannot read specific `/feedback/{id}` (get denied)
- [ ] Only signed-in verified admin can access Admin Dashboard
- [ ] Unverified Google account cannot access admin features

### 4.12 Mobile Responsiveness

- [ ] Feedback form works on mobile (tap stars, type comment)
- [ ] Welcome animation displays correctly on mobile
- [ ] QR poster generates and downloads correctly
- [ ] Live bar graphs render on mobile
- [ ] Customer Reviews section displays submitted reviews
- [ ] Reviews show star ratings, visitor name, comment, category, and date

### 4.13 Production Build

- [ ] `npm run build` completes without errors
- [ ] `npm run lint` (TypeScript) completes without errors
- [ ] `npm test` completes with all 51 tests passing

---

## 5. Email Delivery Verification (Without Sending Real Emails)

To verify the email pipeline **without** sending real emails:

1. Run the regression test suite: `npm test`
2. All 21 email pipeline tests should pass
3. Check that both recipient addresses are in `DEFAULT_NOTIFICATION_EMAILS`
4. Check that `buildNotificationRecipientList` returns both without duplicates
5. Check that `buildEmailJsParams` populates all template variables

To verify **actual email delivery** (requires FormSubmit activation):

1. Submit feedback through the website
2. Check both recipient inboxes for the email
3. If not received, check for FormSubmit activation email
4. Check Admin Dashboard → Responses for email status
5. Check browser console for `[EmailPipeline]` diagnostic logs

---

## 6. CI / Automation Integration

Add to your CI pipeline (GitHub Actions, etc.):

```yaml
- name: Install dependencies
  run: npm install
- name: Run tests
  run: npm test
- name: TypeScript check
  run: npm run lint
- name: Build
  run: npm run build
```

The `npm test` command runs all 51 tests including the permanent email pipeline regression suite.

---

## 7. Missing Credentials / External Access Required

The following are **not** present in the repository and must be configured for actual email delivery:

| Item | Required For | How to Configure |
|------|--------------|------------------|
| FormSubmit.co activation | FormSubmit email delivery | Check `akshatsrivastava472@gmail.com` and `rasmitac4@gmail.com` inboxes; click activation links |
| EmailJS Service ID | EmailJS formatted emails | Admin → Settings → EmailJS Service ID |
| EmailJS Template ID | EmailJS formatted emails | Admin → Settings → EmailJS Template ID |
| EmailJS Public Key | EmailJS formatted emails | Admin → Settings → EmailJS Public Key |
| `.env` file | Local development | Copy `.env.example` to `.env` and fill in values |

**Do not invent credentials.** Do not commit real secret keys to Git.

---

## 8. Test Data Used (No Real PII)

All tests use synthetic data:

- School: `Test School` / `Lakshmipat Singhania Public School`
- Project: `Test Science Project` / `Solar-Powered Water Purification...`
- Visitor: `Test Visitor` / `Anonymous Visitor`
- Feedback IDs: `EXH-TEST-...`, `EXH-2026-...`
- Emails: Only the two configured recipient addresses (used in assertions, not actual sends)

No real student feedback or confidential information is used in tests.

---

## 9. Troubleshooting Tests

| Issue | Likely Cause | Fix |
|-------|--------------|-----|
| `npm test` command not found | `tsx` not installed | Run `npm install` first |
| Test failures in `emailPipeline.test.ts` | Date format locale differences | Tests assert on non-locale-dependent fields only |
| Security test failures | `firestore.rules` modified | Verify rules still block all Dirty Dozen payloads |
| Build failures | TypeScript errors | Run `npm run lint` to see errors |

---
