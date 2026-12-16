# Pathways security review — 16 December 2026

This review covers the application source, Prisma schema and migrations, browser client, mail integration source, npm dependencies and Render release. Functional checks use disposable local accounts. Live verification uses read-only checks.

## Changes and regression checks

- Counselor drafts and submitted notes belong to a reservation. The server locks that active reservation and verifies counselor ownership before writing. A cancellation and rebooking makes old drafts invalid. Reload any counselor tab opened before this release.
- New school creators confirm their email address before registration. A 15-minute signed code binds the address and expiration. The unique account email prevents a second registration. This confirms mailbox access only. School affiliation still needs independent verification.
- Hosted invitations go only to the recipient. Unconfirmed delivery invalidates that invitation. Reset and invitation fragments are removed after loading. To retry after refreshing the page, reopen the original email.
- Role and school authorization use server-side sessions. The client also supplies its expected account ID to detect account changes between tabs. Registration and login recheck the password hash before issuing a session.
- API responses use no-store. Same-origin browser checks supplement the required write header and Strict cookies. CSP restricts content to this origin and disallows embedding. HTTPS deployments set Secure cookies and HSTS.
- Request limits cover authentication, email, assessment, reflection and writes. Only the local development server without a mail transport may issue manual links or skip creator verification.

## Verification

Run `npm ci`, `npm audit`, `npm test`, `npx prisma validate` and `npm run build`. Run `node scripts/check-accounts.js` against a disposable local server and database without a mail transport. It checks school isolation, role restrictions, browser request protections, invitation use, progress, cancellation, stale notes, session revocation and booking visibility.

For mail-enabled staging, use an isolated sender or mock inbox. Check that a new school requires its emailed code, an invitation returns no token to the admin, and a reset invalidates the old password, existing sessions and the used link. Repeat the assessment, booking and note flow in separate browser contexts.

## Remaining operational boundaries

- In-memory rate limits reset on restart. Use a shared store before scaling to multiple instances.
- Review school onboarding, data retention, staff offboarding and access to historical student records before broad use with minors. Existing accounts were not reverified.
- Review provider access, backup restoration, sender quotas and secret rotation separately. The Apps Script source checks signed message freshness but has no duplicate-delivery store. Treat unexpected duplicate delivery as an operational issue and revoke affected invitations.
- This review does not certify infrastructure, third-party services or regulatory compliance. Report concerns privately to the repository owner without student records, reset links, cookies or credentials.

## Release controls · 16 December 2026

This section supersedes the earlier note about in-memory limits. Authentication, write, mail and factor-change limits now use shared, expiring PostgreSQL counters. The four-hour GitHub availability check tests the home page and database connectivity. Review failed runs and Render logs by request ID. GitHub Actions outages can also interrupt checks. This does not provide independent paging or continuous uptime coverage.

New hosted schools require mailbox confirmation and enter affiliation review. The operator should obtain an official school contact independently, confirm the administrator's authority and record a ticket without student details. After confirming the exact pending school ID in the intended database, use the restricted operations environment to run `node scripts/approve-school.mjs SCHOOL_ID REVIEW-123456` with that ticket number. There is no public approval endpoint. Existing schools retain their prior access without gaining a verified badge.

The Account tab supports voluntary authenticator enrollment. Preserve PATHWAYS_FACTOR_SECRET in a restricted secret manager. Changing it requires re-encryption or re-enrollment. Recovery codes work once after password authentication and remove the old factor. Re-enroll immediately. Suspending students and counselors revokes sessions and reset links while preserving records. Reassign existing bookings manually. Administrators cannot suspend peer administrators. Review activity events and deletion requests in Account.

Feedback is opt-in and stores the latest rating only. Withdrawal clears it. A request for deletion records a pending review and does not automatically erase active records or archives. Establish authority, guardian permissions, retention periods, removal procedures including backup expiry and handling of restored records, and response deadlines with each school before onboarding real minors.

## Release checks

Use a branch under codex/ and confirm Pathways release checks passes before merging. Render auto-deploys main. Build runs unit tests. CI provisions disposable PostgreSQL and exercises API, browser and concurrent requests using synthetic records. Never point staging or load scripts at an existing school. For local reproduction create an empty database named pathways_release_test on 127.0.0.1, set DATABASE_URL and PORT, unset mail and production configuration, and follow .github/workflows/release-checks.yml. The first migration for controls is additive. Never use migrate reset on a hosted instance. Rolling back to code predating suspension or authenticator support would bypass those controls. Keep access restricted during recovery and roll forward with a compatible build.
