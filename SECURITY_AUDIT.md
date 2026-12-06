# SECURITY AUDIT — School Science Exhibition Feedback System

**Date:** December 2026  
**Auditor:** Autonomous Engineering Agent (Cybersecurity Specialist)  
**Scope:** Frontend, backend service layer, Firebase configuration, Firestore security rules, email pipeline

---

## 1. Executive Summary

The School Feedback System has **strong security foundations**. Firestore security rules are hardened (default-deny, schema validation, admin-only reads), input validation is comprehensive (honeypot, rate limiting, duplicate detection, sanitization), and no secrets are exposed in frontend code.

**No critical vulnerabilities were found.** The security posture is good for a client-side Firebase application.

---

## 2. Security Controls — Verified

### 2.1 Firestore Security Rules (`firestore.rules`)

| Control | Status | Details |
|---------|--------|---------|
| Default deny | ✅ | `allow read, write: if false` on `/**` global safety net |
| Visitor write-only | ✅ | Visitors can CREATE `/feedback` only; cannot read/list/update/delete |
| Admin-only reads | ✅ | `/feedback`, `/emailReceipts`, `/settings/emailConfig`, `/admins` all require `isAdmin()` |
| Public settings read | ✅ | `/settings/public` GET allowed publicly (zero PII) |
| Public stats read | ✅ | `/stats/ratings` GET allowed publicly (zero PII) |
| Public reviews read | ✅ | `/reviews` GET/LIST allowed publicly; CREATE with validated fields (comment, ratings, category, visitor name, timestamp); Admin-only DELETE |
| Email receipt integrity | ✅ | Parent feedback must exist before receipt can be created |
| Admin identity verified | ✅ | Requires `email_verified == true` + bootstrap email or `/admins/{uid}` |
| Immutable submissions | ✅ | Admin updates restricted to `emailStatus`, `emailError`, `emailLastAttemptAt` only |
| Server timestamps | ✅ | `createdAt`, `updatedAt`, `emailLastAttemptAt` must equal `request.time` |
| ID validation | ✅ | All document IDs match `^[a-zA-Z0-9_\-]+$` with length bounds |
| Volumetric limits | ✅ | String field size limits (comment ≤1500, name ≤80, etc.) |
| Rating constraints | ✅ | `rating`, `behaviourRating`, `projectRating` are integers 1-5 |
| Category allowlist | ✅ | Only `Excellent`, `Good`, `Average`, `Needs Improvement` |

### 2.2 "Dirty Dozen" Adversarial Tests

All 12 attack vectors from `security_spec.md` are verified by `firestore.rules.test.ts`:

| # | Attack Vector | Result |
|---|---------------|--------|
| 1 | Public read scraping (`/feedback` list) | ✅ PERMISSION_DENIED |
| 2 | Direct document read | ✅ PERMISSION_DENIED |
| 3 | Ghost/shadow field injection | ✅ PERMISSION_DENIED |
| 4 | Out-of-range star rating | ✅ PERMISSION_DENIED |
| 5 | Invalid category poisoning | ✅ PERMISSION_DENIED |
| 6 | Resource exhaustion (oversized comment) | ✅ PERMISSION_DENIED |
| 7 | Path ID poisoning | ✅ PERMISSION_DENIED |
| 8 | Client timestamp forgery | ✅ PERMISSION_DENIED |
| 9 | Initial status tampering | ✅ PERMISSION_DENIED |
| 10 | Orphan email receipt injection | ✅ PERMISSION_DENIED |
| 11 | Teacher PII extraction | ✅ PERMISSION_DENIED |
| 12 | Privilege escalation / unverified email spoof | ✅ PERMISSION_DENIED |

### 2.3 Input Validation (`feedbackValidation.ts`)

| Control | Status | Details |
|---------|--------|---------|
| Honeypot spam detection | ✅ | Hidden field; if filled, submission rejected as spam |
| Cooldown rate limiting | ✅ | 30-second cooldown between submissions (browser localStorage) |
| Duplicate detection | ✅ | 5-minute duplicate comment signature window |
| Rating validation | ✅ | 1-5 integer stars required |
| Category validation | ✅ | Must be one of 4 allowlisted values |
| Comment length | ✅ | 3-1500 characters |
| Visitor name length | ✅ | Max 80 characters, optional |
| HTML stripping | ✅ | `sanitizeText` strips `<`, `>` and control characters |
| XSS prevention | ✅ | No raw user input rendered without sanitization |

### 2.4 CSV Export Security (`analytics.ts`)

| Control | Status | Details |
|---------|--------|---------|
| Formula injection prevention | ✅ | Leading `=`, `+`, `-`, `@`, tab, CR neutralized with prefix quote |
| Quote escaping | ✅ | RFC 4180 compliant CSV escaping |
| UTF-8 BOM | ✅ | Excel-compatible encoding |

### 2.5 Secrets & Credentials

| Item | Status | Details |
|------|--------|---------|
| Firebase API key in frontend | ✅ Normal | `firebase-applet-config.json` contains client-safe public identifiers (Firebase is designed for client-side use with security rules) |
| EmailJS Public Key in frontend | ✅ Normal | Public key is client-safe by design |
| EmailJS Private Key | ✅ Not present | Never stored in frontend code |
| Teacher email in `/settings/public` | ✅ Isolated | Stored only in `/settings/emailConfig` (admin-only) |
| No `.env` with real secrets | ✅ | Only `.env.example` exists; real values injected at deploy time |
| No PII in logs | ✅ | `handleFirestoreError` logs auth info but no feedback comments or email content |

### 2.6 HTTP Headers (`firebase.json`, `netlify.toml`)

| Header | Value | Purpose |
|--------|-------|---------|
| `X-Content-Type-Options` | `nosniff` | Prevent MIME type sniffing |
| `X-Frame-Options` | `DENY` | Prevent clickjacking |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Limit referrer leakage |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | Disable sensitive device APIs |
| `Strict-Transport-Security` | `max-age=31536000` | Enforce HTTPS |
| `Content-Security-Policy` | Restricted | Limit script/style sources to trusted domains |
| `form-action` | `'self' https://formsubmit.co` | Restrict form submissions |

---

## 3. Residual Risks & Recommendations

### 3.1 Client-Side Email Sending (Design Limitation)

**Risk:** All email sending happens in the browser. FormSubmit.co and EmailJS calls are made from client-side code, which means:
- CORS exposure to third-party endpoints
- No server-side retry or background processing
- Email provider API keys are visible in browser network traffic (EmailJS Public Key is client-safe by design)

**Recommendation:** For higher-volume production use, consider migrating email delivery to a serverless function (Firebase Functions or Netlify Functions) that calls the email provider server-side. This is a future enhancement, not a current vulnerability.

### 3.2 FormSubmit.co Third-Party Dependency

**Risk:** Email delivery relies on FormSubmit.co, a free third-party service with no SLA. Emails require per-address activation.

**Recommendation:** Configure EmailJS as a more reliable alternative, or migrate to a serverless email solution. The system already supports EmailJS as a fallback.

### 3.3 Client-Side Duplicate Prevention Only

**Risk:** Duplicate/rate-limit protection is in browser localStorage, which can be cleared or bypassed by determined users. Firestore does not enforce server-side deduplication.

**Recommendation:** For production, consider adding a server-side duplicate check via Firebase Functions. For a 1-2 day school exhibition, client-side protection is sufficient.

---

## 4. Files Related to Security

| File | Role |
|------|------|
| `firestore.rules` | Firestore security rules (hardened) |
| `firestore.rules.test.ts` | Security verification tests (Dirty Dozen) |
| `security_spec.md` | Security specification and threat model |
| `src/utils/feedbackValidation.ts` | Input validation, sanitization, spam/honeypot, rate limiting |
| `src/utils/analytics.ts` | CSV export with formula injection prevention |
| `firebase.json` | Hosting security headers, CSP |
| `netlify.toml` | Netlify security headers, CSP |
| `src/lib/firebase.ts` | Firebase initialization, error handling (no PII in logs) |

---

## 5. Security Testing

Run security rules tests:

```bash
npm test
```

This runs `firestore.rules.test.ts` which verifies all 12 Dirty Dozen attack vectors are blocked.

---
