# Pathways
A career exploration studio for Indian school students. React and Express share a PostgreSQL database through Prisma. Members sign in with an email and password. Each account belongs to one school and has a student, counselor, or school administrator role.

## Run
Use Node 22.12+ and PostgreSQL. Install packages with `npm ci`. Run `npm run setup` and then `npm start`. Open http://127.0.0.1:3100. Setup creates a password-protected local database on port 55439 using PostgreSQL tools on PATH or the macOS PostgreSQL 18 installation. Alternatively export DATABASE_URL for both setup and startup. Test with `npm test`.

## Walkthrough
1. Choose **Create a school workspace** on the login screen. Verify your email using the 15-minute code before the workspace is created. The creator becomes its first administrator. Creating another school with the same display name creates a separate workspace.
2. From **School**, enter a member’s email, choose their role, and send the invitation. It can be redeemed once within 48 hours. The recipient opens the link and chooses their password. On Render only the recipient receives the link. If delivery fails, send a new invitation.
3. A counselor can publish 30-minute slots in **Mentorship**. Students from the same school can book available slots, cancel upcoming appointments, and see shared session notes. Counselors can add notes to their own bookings.
4. Students can complete the assessment, compare roadmaps, and save careers. School administrators see aggregate assessments, saved careers, practice gaps, and active bookings.

## Recommendation model

The expanded profile has 18 interest ratings, 12 reasoning items, academic background and an optional goal. It is an exploratory inventory without psychometric validation. Existing results retain the original four-career ranking until a student retakes it.

A local text classifier uses a smoothed multinomial likelihood ratio against the pooled occupational vocabulary. Goal evidence uses up to four matching words and a title bonus. The ranking blends occupational interest alignment (65 points), reasoning practice (15), goal evidence (15) and subject context (5). Grade affects roadmap guidance. Scores are sorting signals rather than probabilities. Goals stay on the Pathways server. English words and simple plurals are supported.

To rebuild server/model.json, extract the O*NET 30.0 text database and run `python3 scripts/train.py /path/to/extracted/files`. The model uses adapted occupation, task and interest data from the [O*NET® 30.0 database](https://www.onetcenter.org/db_releases.html), U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). O*NET® is a trademark of USDOL/ETA. USDOL/ETA has not approved, endorsed or tested these modifications. The occupation links explain the US reference profiles. Study routes and activities are editorial examples for India. Confirm current admissions and registration rules with the institutions. Photography from Unsplash.

## Optional AI
Set GEMINI_API_KEY and optionally GEMINI_MODEL before starting the server. Only a career title and templated match reason are sent. On timeout, invalid output or missing credentials the app returns a labelled local counselor question.

## Authentication and hosting

Passwords use salted scrypt hashes. The server stores hashes of session and invitation tokens. HTTP-only session cookies expire after seven days. Signing out immediately revokes the current session. The API checks the role and school from the authenticated session. Anonymous demo records stay in the database without being assigned to new accounts.

The server listens on localhost. Invitation links use the web origin, so a localhost link works only on the computer serving Pathways. For remote users, serve the application through an HTTPS reverse proxy and set NODE_ENV=production for Secure cookies. Set APP_ORIGIN to the public HTTPS origin. Deploy integrations/google-mail/Code.gs as a Google Apps Script web app running as the sender. Set PATHWAYS_MAIL_SECRET to the same random 32-byte hex string in Script Properties and on the server, and PATHWAYS_MAIL_URL to the deployed /exec URL on the server. Keep the signing secret private. Forgot password sends a single-use link valid for 30 minutes and successful resets revoke existing sessions.

## Account integration checks

Local development without a mail transport allows manual links and skips creator verification. Never expose this mode publicly. With the local server running on port 3100 and DATABASE_URL pointing to the same database, run `node scripts/check-accounts.js`. The checks create temporary accounts across two schools, exercise invited registration, login, permission boundaries, bookings, shared notes and logout, then remove their records.
