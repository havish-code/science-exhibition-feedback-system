# Security Specification — School Science Exhibition Feedback System

## 1. Data Invariants

1. **Zero Public Data Leakage**: Visitors submitting feedback at `/feedback/{feedbackId}` and `/emailReceipts/{feedbackId}` can NEVER `get`, `list`, `update`, or `delete` any feedback or delivery receipt document. Only verified Science Teacher admins (`isAdmin()`) may read or manage submissions.
2. **PII Isolation**: The Science Teacher's email address is stored strictly in `/settings/emailConfig` (readable/writable ONLY by `isAdmin()`), never in `/settings/public`.
3. **Immutable Visitor Submissions**: Once created, a feedback document's core fields (`feedbackId`, `projectName`, `schoolName`, `rating`, `behaviourRating`, `projectRating`, `category`, `comment`, `visitorName`, `createdAt`) are strictly immutable. Admin updates are restricted solely to email delivery retry tracking (`emailStatus`, `emailError`, `emailLastAttemptAt`).
4. **Strict Server Timestamps**: All `createdAt`, `updatedAt`, and `emailLastAttemptAt` timestamps MUST equal `request.time`. Client-forged timestamps are rejected.
5. **Relational Integrity for Email Receipts**: An `/emailReceipts/{feedbackId}` document may only be created if the parent `/feedback/{feedbackId}` document already exists (`exists(...)`), preventing orphaned spam records.
6. **Verified Admin Identity**: Admin access requires `request.auth != null && request.auth.token.email_verified == true` combined with either the bootstrapped teacher email or an existing `/admins/{uid}` record. Self-promotion to `/admins/{uid}` is strictly blocked.
7. **Path & Volumetric Guards**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 64 or 128 chars), every string enforces explicit `.size()` min/max bounds, ratings (`rating`, `behaviourRating`, `projectRating`) are constrained to integers `1..5`, and categories are constrained to the 4 allowlisted values.
8. **Zero-PII Public Rating Stats**: `/stats/ratings` exposes only integer star-count buckets for the live Students Behaviour & Project Review bar graphs (`get` only, no `list`, no `delete`). Visitor writes are mathematically constrained to exact monotonic `+1` increments with matching weighted sums.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Malicious Payload / Operation | Expected Result |
|---|---------------|-------------|-------------------------------|-----------------|
| 1 | Public Read Scraping | `/feedback` (`list`) | Unauthenticated visitor lists all feedback | `PERMISSION_DENIED` |
| 2 | Direct Document Read | `/feedback/EXH-2026-ABC123` (`get`) | Unauthenticated or non-admin user reads a feedback doc | `PERMISSION_DENIED` |
| 3 | Ghost / Shadow Field Injection | `/feedback/EXH-2026-ABC123` (`create`) | Valid fields + `{ "isAdmin": true }` | `PERMISSION_DENIED` |
| 4 | Out-of-Range Star Rating | `/feedback/EXH-2026-ABC124` (`create`) | `{ rating: 99 }` or `{ rating: 0 }` or `{ rating: "5" }` | `PERMISSION_DENIED` |
| 5 | Invalid Category Poisoning | `/feedback/EXH-2026-ABC125` (`create`) | `{ category: "Hacked" }` | `PERMISSION_DENIED` |
| 6 | Resource Exhaustion (1MB Comment) | `/feedback/EXH-2026-ABC126` (`create`) | `{ comment: "A".repeat(5000) }` | `PERMISSION_DENIED` |
| 7 | Path ID Poisoning | `/feedback/bad$$id!@#` (`create`) | Non-alphanumeric or oversized doc ID / mismatched `feedbackId` | `PERMISSION_DENIED` |
| 8 | Client Timestamp Forgery | `/feedback/EXH-2026-ABC127` (`create`) | `{ createdAt: "2020-01-01T00:00:00Z" }` instead of `request.time` | `PERMISSION_DENIED` |
| 9 | Initial Status Tampering | `/feedback/EXH-2026-ABC128` (`create`) | Visitor creates feedback with `{ emailStatus: "sent" }` | `PERMISSION_DENIED` |
| 10 | Orphan Email Receipt Injection | `/emailReceipts/NONEXISTENT-999` (`create`) | Creating receipt when `/feedback/NONEXISTENT-999` does not exist | `PERMISSION_DENIED` |
| 11 | Teacher PII Extraction | `/settings/emailConfig` (`get`) | Non-admin authenticated user reads teacher email config | `PERMISSION_DENIED` |
| 12 | Privilege Escalation & Unverified Email Spoof | `/admins/attackerUid` (`create`) & spoofed `email_verified: false` | Attacker writes own admin record or signs in with unverified admin email | `PERMISSION_DENIED` |
