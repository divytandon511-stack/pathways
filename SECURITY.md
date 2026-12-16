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
