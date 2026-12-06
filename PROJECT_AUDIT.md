# PROJECT AUDIT — School Science Exhibition Feedback System

**Date:** December 2026  
**Auditor:** Autonomous Engineering Agent (Senior Full-Stack Architect / Security / QA)  
**Project:** School Feedback System — QR-based visitor feedback with dual star ratings, live graphs, and email notifications

---

## 1. Executive Summary

The School Feedback System is a functional, well-designed React + Vite application that collects visitor feedback at a school science exhibition. The frontend is polished and complete. The backend (client-side Firebase + email pipeline) is structurally sound but has **recurring email delivery failures** due to third-party service activation requirements and lack of automatic retry logic.

All findings, fixes, and recommendations are documented below.

---

## 2. Architecture Map

### Data Flow Through the Application

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  EXTERNAL SERVICES                                                          │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐   │
│  │ Firebase    │  │ Firebase     │  │ FormSubmit.co│  │ EmailJS        │   │
│  │ Authentication│ │ Firestore    │  │ (email       │  │ (optional      │   │
│  │ (Google     │  │ (database)   │  │  delivery)   │  │  email service) │   │
│  │  Sign-In)   │  │              │  │              │  │                  │   │
│  └──────┬──────┘  └──────┬───────┘  └──────┬───────┘  └───────┬────────┘   │
│         │                │                 │                  │            │
└─────────┼────────────────┼─────────────────┼──────────────────┼────────────┘
          │                │                 │                  │
          ▼                ▼                 ▼                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  FRONTEND (React + Vite + Tailwind) — src/                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐ │
│  │ App.tsx      │  │ Visitor      │  │ Admin        │  │ WelcomeIntro   │ │
│  │ (routing,    │  │ FeedbackView │  │ Dashboard    │  │ (animation)    │ │
│  │  watermark)  │  │ (form)       │  │ (retry, CSV) │  │                │ │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬────────┘ │
│         │                 │                 │                 │            │
│         ▼                 ▼                 ▼                 ▼            │
│  ┌──────────────────────────────────────────────────────────────────┐     │
│  │ Services & Utilities                                              │     │
│  │  feedbackService.ts  — submit, retry, email send (FormSubmit+EJS)│     │
│  │  firebase.ts         — Firebase init (app, auth, firestore)     │     │
│  │  reviewScreenshot.ts — Canvas PNG generation                    │     │
│  │  emailTemplate.ts    — EmailJS params + HTML template           │     │
│  │  feedbackValidation.ts — Validation, duplicate guard, rate limit│     │
│  │  analytics.ts        — Stats computation, CSV export            │     │
│  └──────────────────────────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Component Classification

| Layer | Files | Responsibility |
|-------|-------|----------------|
| **Frontend (UI)** | `src/App.tsx`, `src/components/*.tsx` | Pages, forms, charts, QR generator, admin dashboard |
| **Service Layer** | `src/services/feedbackService.ts` | Business logic, Firestore writes, email dispatch, public review writing |
| **Firebase Client** | `src/lib/firebase.ts` | Firebase app/auth/firestore initialization |
| **Utilities** | `src/utils/*.ts` | Validation, email templates, screenshots, analytics |
| **Database** | Firebase Firestore | `/feedback`, `/emailReceipts`, `/reviews`, `/settings/*`, `/admins/*`, `/stats/ratings` |
| **Auth** | Firebase Authentication | Google Sign-In for Science Teacher admin |
| **Email (External)** | FormSubmit.co, EmailJS | Notification delivery to two recipients |
| **Static Assets** | `public/`, `src/assets/` | Favicon, hero image, QR poster output |

### Firestore Collections

| Collection | Access | Purpose |
|------------|--------|---------|
| `/feedback/{feedbackId}` | Visitor: CREATE only; Admin: read/update/delete | Visitor feedback submissions |
| `/emailReceipts/{feedbackId}` | Visitor: CREATE (with parent); Admin: read/delete | Email delivery status receipts |
| `/reviews/{reviewId}` | Public: GET/LIST; Visitor: CREATE; Admin: delete | Public customer reviews (e-commerce style) |
| `/settings/public` | Public: GET; Admin: write | Exhibition branding (zero PII) |
| `/settings/emailConfig` | Admin only | Private teacher email configuration |
| `/admins/{uid}` | Admin only | Teacher admin allowlist |
| `/stats/ratings` | Public: GET; Visitor: +1 increment; Admin: write | Live rating aggregates |

---

## 3. Environment Variables Required

| Variable | Purpose | Example |
|----------|---------|---------|
| `VITE_SCHOOL_NAME` | School display name | `Lakshmipat Singhania Public School` |
| `VITE_EXHIBITION_TITLE` | Exhibition heading | `Annual Science Exhibition 2026` |
| `VITE_PROJECT_NAME` | Project name | `Solar-Powered Water Purification...` |
| `VITE_STALL_NUMBER` | Stall identifier | `Stall A-12` |
| `VITE_WELCOME_MESSAGE` | Welcome text | `Thank you for visiting...` |
| `VITE_TEACHER_EMAIL` | Science Teacher email | `akshatsrivastava472@gmail.com` |
| `VITE_EMAILJS_SERVICE_ID` | EmailJS service ID (optional) | `service_xxx` |
| `VITE_EMAILJS_TEMPLATE_ID` | EmailJS template ID (optional) | `template_xxx` |
| `VITE_EMAILJS_PUBLIC_KEY` | EmailJS public key (optional) | `pk_xxx` |
| `VITE_DEPLOYED_URL` | Deployed site URL (for QR) | `https://lsps-feedback.netlify.app/` |

Firebase configuration is embedded in `firebase-applet-config.json` (client-safe public identifiers — this is normal for Firebase).

---

## 4. Configuration Files

| File | Purpose |
|------|---------|
| `firebase-applet-config.json` | Firebase project config (apiKey, authDomain, projectId, etc.) |
| `firebase.json` | Firebase hosting + Firestore rules configuration |
| `firestore.rules` | Firestore security rules (hardened, default-deny) |
| `netlify.toml` | Netlify build/publish/headers/redirects config |
| `vite.config.ts` | Vite build config, asset copying, env injection |
| `tsconfig.json` | TypeScript configuration |
| `firestore.rules.test.ts` | Security rules verification tests ("Dirty Dozen") |
| `.env.example` | Template for environment variables |
| `package.json` | Dependencies, scripts (dev, build, lint, test) |

---

## 5. Dependencies (Production)

| Package | Purpose |
|---------|---------|
| `react` / `react-dom` | UI framework |
| `motion` | Animations (Framer Motion) |
| `chart.js` / `react-chartjs-2` | Live rating graphs |
| `firebase` | Firebase client SDK (auth, firestore) |
| `@emailjs/browser` | EmailJS client (optional email delivery) |
| `qrcode` | QR code generation |
| `lucide-react` | Icons |
| `@tailwindcss/vite` / `tailwindcss` | Styling |
| `dotenv` | Environment variable loading |

---

## 6. Known Limitations (Pre-Existing)

1. **Email delivery depends on FormSubmit.co activation** — FormSubmit.co sends a one-time activation link to each recipient address. Until clicked, emails are not delivered.
2. **EmailJS is not configured** — No EmailJS credentials are set by default, so the EmailJS fallback path is inactive.
3. **All email sending is client-side** — No serverless backend function; retries happen in the browser.
4. **No `.env` file exists** — Only `.env.example` is present; real values must be provided by the deployer.

---

## 7. Files Modified During This Audit

| File | Change |
|------|--------|
| `src/services/feedbackService.ts` | Rewrote `sendFormSubmitReviewEmail` → `sendFormSubmitWithRetry` with JSON-first strategy, multipart fallback, exponential backoff retry (3 attempts), detailed console logging; added `writePublicReview()` for e-commerce style public reviews |
| `src/App.tsx` | Made creator watermark visible on mobile (removed `hidden sm:inline-flex`); later removed watermark entirely per user request |
| `package.json` | Added `"test"` script; fixed `typescript` from `^7.0.2` (invalid) to `^5.8.0`; fixed `esbuild` from `^0.25.0` to `^0.28.0` (required by vite@8.4.1) |
| `package-lock.json` | Regenerated to match updated `package.json` |
| `bun.lock` | Deleted (stale — will be regenerated by build environment) |
| `src/utils/emailPipeline.test.ts` | **NEW** — Permanent email pipeline regression test suite (21 tests) |
| `src/components/ReviewsSection.tsx` | **NEW** — Public customer reviews component (e-commerce style display of submitted reviews) |
| `firestore.rules` | Added `/reviews/{reviewId}` collection rules: public read/list, visitor create with validation, admin delete |
| `src/types/feedback.ts` | Added `PublicReview` interface |

---
