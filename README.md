# Pathways · School career guidance

**[Watch the 60-second demo](https://divytandon.tech/project-pathways.html#demo) · [Open Pathways](https://pathways-career-studio.onrender.com) · [Read the case study](https://divytandon.tech/project-pathways.html)**

A student interested in visual design can explore a career, plan what to study and book time with a counselor. The counselor can share a practical exercise. School staff can see how many students have taken that next step.

[![Pathways walkthrough with fictional school data](docs/demo.jpg)](https://divytandon.tech/pathways-demo.mp4)

Independent full-stack project by Divy Tandon. The walkthrough uses a disposable PostgreSQL database and fictional accounts. It requires no login. The hosted school workspace requires authentication.

## One journey across three roles

| Role | Workflow | Design decision |
| --- | --- | --- |
| Student | Answer 18 interest and 12 reasoning questions, compare 60 careers, save options and track six milestones per route | Show the evidence behind a match and let students explore other routes |
| Counselor | Publish 30-minute sessions, review bookings and share notes | Attach notes to a specific reservation so they cannot follow a slot to another student |
| School administrator | Invite members, manage access and review assessment, preference and booking trends | Scope access to the authenticated school and separate staff responsibilities |

## Architecture

![React and Express with PostgreSQL, local ranking, optional Gemini, Apps Script mail and independent operations](docs/architecture.svg)

A single Render service serves the Vite build and Express API on one origin. The server resolves the session, school and role before handling requests. Prisma connects to Neon PostgreSQL. The browser never receives database credentials.

- **Guidance** runs locally on the server. An optional Gemini call drafts one question for the counselor using a career title and an editorial step. The server checks the JSON response and supplies a local question if generation fails.
- **Account mail** uses signed requests to Google Apps Script for verification, invitations and password recovery.
- **Operations** run separately. GitHub Actions encrypts scheduled snapshots before uploading to Drive. A receipt monitor checks backup status. Independent Apps Script probes can report outages even when Render is unavailable. See the [recovery procedure](BACKUP.md) and [pilot checklist](PILOT.md).

## Database design

![Core school, account, workspace, assessment, appointment, reservation and note relationships](docs/database.svg)

Arrows run from parent to dependent. A workspace can exist without an account. Each account references one unique workspace. See the [Prisma schema](prisma/schema.prisma) and [SQL migrations](prisma/migrations) for the full model.

| Boundary | Stored relationships and guarantees |
| --- | --- |
| Identity | School owns accounts and invitations. LoginSession uses a digest key. AccessPolicy, StudentReview and SchoolReview capture additional controls. |
| Exploration | Assessment stores versioned answers and results. Saved uses the workspace and career as a composite key. Milestone adds the step number. |
| Booking | Appointment is unique per counselor and start. A partial unique index allows one active Reservation per appointment while preserving canceled rows. MeetingNote references the reservation. |
| Operations | AuditEvent records school activity. RequestWindow and BackupReceipt support throttling and backup checks. |

**Concurrency example.** Two students can load the same available slot. When they submit at once, the database accepts one active reservation. The other request receives HTTP 409. A failed reschedule preserves the original appointment. The [staging suite](scripts/staging.mjs) exercises both cases.

## Run locally

Use a fresh checkout with Node.js 22.12+ and PostgreSQL command-line tools. Keep production credentials out of this shell. Setup initializes a local database on port 55439 and writes local configuration when DATABASE_URL is unset.

```sh
npm ci
npm run setup
npm start
```

Open [localhost](http://127.0.0.1:3100). Use fictional accounts in separate browser profiles. Without mail configured, local development skips creator email verification and supports manual invitation links. Keep this mode private.

## Verification

```sh
npm test
node --test monitor/test/*.cjs
```

The [release workflow](.github/workflows/release-checks.yml) provisions disposable PostgreSQL for integration checks. Run data-writing checks only against isolated fixtures. The [security review](SECURITY.md) documents safeguards and limits. Schools need their own consent, retention and access procedures before handling real student records.

## Walkthrough
1. Choose **Create a school workspace** on the login screen. Verify your email using the 15-minute code before the workspace is created. The creator becomes its first administrator. Creating another school with the same display name creates a separate workspace.
2. From the school overview, enter a member’s email, choose their role, and send the invitation. It can be redeemed once within 48 hours. The recipient opens the link and chooses their password. On Render only the recipient receives the link. If delivery fails, send a new invitation.
3. A counselor can publish 30-minute slots in **Mentorship**. Students from the same school can book available slots, cancel upcoming appointments, and see shared session notes. Counselors can add notes to their own bookings.
4. Students can complete the assessment, compare roadmaps, and save careers. School administrators see aggregate assessments, saved careers, practice gaps, and active bookings.

## Recommendation model

The expanded profile has 18 interest ratings, 12 reasoning items, academic background and an optional goal. It is an exploratory inventory without psychometric validation. Existing results retain the original four-career ranking until a student retakes it.

A local text classifier uses a smoothed multinomial likelihood ratio against the pooled occupational vocabulary. Goal evidence uses up to four matching words and a title bonus. The ranking blends occupational interest alignment (65 points), reasoning practice (15), goal evidence (15) and subject context (5). Grade affects roadmap guidance. Scores are sorting signals rather than probabilities. Goals stay on the Pathways server. English words and simple plurals are supported.

To rebuild server/model.json, extract the O*NET 30.0 text database and run `python3 scripts/train.py /path/to/extracted/files`. The model uses adapted occupation, task and interest data from the [O*NET® 30.0 database](https://www.onetcenter.org/db_releases.html), U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). O*NET® is a trademark of USDOL/ETA. USDOL/ETA has not approved, endorsed or tested these modifications. The occupation links explain the US reference profiles. Study routes and activities are editorial examples for India. Confirm current admissions and registration rules with the institutions. Photography from Unsplash.

## Optional AI
Set GEMINI_API_KEY and optionally GEMINI_MODEL before starting the server. Only a career title and editorial roadmap step are sent. On timeout, invalid output or missing credentials the app returns a labelled local counselor question.

## Authentication and hosting

Passwords use salted scrypt hashes. The server stores hashes of session and invitation tokens. HTTP-only session cookies expire after seven days. Signing out immediately revokes the current session. The API checks the role and school from the authenticated session. Anonymous demo records stay in the database without being assigned to new accounts.

For local use, open the loopback address above. Invitation links use the web origin, so a localhost link works only on the computer serving Pathways. For remote users, serve the application through an HTTPS reverse proxy and set NODE_ENV=production for Secure cookies. Set APP_ORIGIN to the public HTTPS origin. Deploy integrations/google-mail/Code.gs as a Google Apps Script web app running as the sender. Set PATHWAYS_MAIL_SECRET to the same random 32-byte hex string in Script Properties and on the server, and PATHWAYS_MAIL_URL to the deployed /exec URL on the server. Keep the signing secret private. Forgot password sends a single-use link valid for 30 minutes and successful resets revoke existing sessions.

## Account integration checks

Local development without a mail transport allows manual links and skips creator verification. Never expose this mode publicly. With the local server running on port 3100 and DATABASE_URL pointing to the same database, run `node scripts/check-accounts.js`. The checks create temporary accounts across two schools, exercise invited registration, login, permission boundaries, bookings, shared notes and logout, then remove their records.

## Engineering walkthrough

[Interview notes and demo timestamps](docs/INTERVIEW.md) cover the main tradeoffs and reproducible checks.
