# Pathways pilot operations

## School intake and retention

This is a proposed operating procedure for the school to approve before handling real minors' records. A software check cannot establish a person's authority.

1. Identify the school data owner, privacy contact, counselor lead and independent reviewer. Confirm the institution independently before approving a new workspace. Record the approval outside Pathways.
2. Before inviting a student, give the family a plain-language notice covering assessment answers, optional feedback, meeting notes, recipients, providers, purpose, retention, withdrawal, access and complaints. Confirm age and the applicable permission with the school. Keep signed evidence in the school's restricted records. Avoid storing documents, phone numbers or dates of birth in Pathways.
3. In Account → Member access, record a guardian or adult decision using an opaque case reference and school-approved review interval of 1 to 365 days. This is the review interval, not a legal retention period. Existing accounts retain access and must be reviewed manually. No positive decision is inferred from an existing login.
4. At expiry or withdrawal, pause new guidance activity, restrict assessment summaries and counselor notes, and keep data export and booking cancellation available. Existing appointments stay on the calendar. Review them with the student. Staff should check outstanding decisions and deletion requests each school day.
5. For access or deletion requests, confirm identity separately, record the case, acknowledge it, review required holds, and document a decision and deadline under school policy. Escalate to the school data owner. The app deliberately does not erase records automatically. Disable access if appropriate. Fulfil approved removals with a reviewed, scoped plan including derived data, exports and backup expiry. Never apply a bulk database reset. Track removal obligations separately and reapply them before reopening a restored database.
6. Review staff access at departure, school transfer and term end. Keep administrative access separate. Enable authenticator protection and keep recovery codes offline. Review high-risk actions with a second person.

## Independent review package

Use a disposable school with synthetic records. Give an independent security and privacy reviewer the exact commit, schema, roles, SECURITY.md, BACKUP.md, cloud provider configuration with values redacted, and the release check results. Do not distribute production credentials or student records. Request findings on school isolation, session lifecycle, student visibility, removal and retention, recovery, provider access, audit coverage, accessibility, incident response and guardian authority. Track owner, target date, evidence of repair and reviewer sign-off for every finding. No independent approval has been granted.

## Guidance review

In Account → Review sample recommendations counselors can rate six fictional scenarios. School admins can see verdict counts. The version identifies the scoring inputs, model and fixtures. Ratings never change student results. A qualified independent panel should define expected options before viewing results, evaluate additional representative Indian profiles, review prerequisites, equity, language accessibility and unintended exclusions, and record disagreements with specific corrections. Repeat on every model change. A positive sample review does not validate the instrument.

The server retrieves the all-India active vacancy figure from the official National Career Service homepage on demand, cached up to one day per process. A missing or ambiguous value leaves only dated sources. No profile goes to NCS. The aggregate is excluded from individual scoring. Sector examples remain historical and need editorial review.

## Reliability

Release CI provisions disposable PostgreSQL and exercises five synthetic schools, 500 students, 2,000 requests and batches up to 200 concurrent requests. The staging budget is zero failed requests and p95 under ten seconds per phase. This is a regression threshold. Establish a service objective with the school and repeat on an isolated production-sized replica with equivalent database networking, cold starts, realistic traffic and a longer soak before promising capacity.

The standalone Vercel project runs monitor/api/watch.js independently of GitHub. It checks Render and the current scheduled receipt daily, with no school data access. Only a verified scheduled original run qualifies. A missing receipt may coexist with a successful recovery. Check the separate recovery email. A probe request never sends email or creates a receipt. After two failed checks the Vercel monitor sends a signed message directly to Google Apps Script using its production-only mail settings. The scheduled check runs once daily. A short outage between checks can go undetected. Delivery depends on Vercel, Apps Script and Gmail. Review Vercel logs if delivery fails. An authenticated POST to /api/watch with X-Pathways-Test set to outage skips Render entirely and sends a labeled test message. Match the reference with the inbox message. Keep the monitor and Render mail settings in sync when rotating sender credentials. Treat a missing daily email as a reason to inspect Actions and Drive.

## Pilot acceptance record

Use a separate test environment with fictional accounts. Record the commit, browser and device, role, task, expected result, actual result, severity, reviewer and date for each observation. Keep credentials and student data out of evidence. Stop rollout on any cross-school access, permission bypass, incorrect booking or lost record.

| Reviewer | Exercise | Acceptance evidence |
| --- | --- | --- |
| School owner | Open Account → Member access. Compare existing, pending, expired, withdrawn, due within seven days and removal counts with a synthetic roster. | No unrelated school appears. The reviewer can identify each priority case. A removal request may overlap a permission category. |
| Independent privacy reviewer | Approve a fictional student, book a session, then withdraw permission. Check staff summaries, notes, student export and cancellation in separate sessions. Repeat after expiry. | Guidance writes pause, summaries and counselor note access are restricted, and permitted export and cancellation remain available. Record how expired archives and removal requests are handled. |
| Counselor panel | For each of the twelve cases independently list acceptable paths and prerequisites before revealing suggestions. Compare the mixed-subject, vocational, undecided and Hindi examples. | Record omitted options, misleading prerequisites, barriers and disagreements by case key and scoring version. Flag questionable results for discussion. Check current admissions sources before giving advice. |
| Student and counselor | Complete assessment, compare two routes, book and reschedule, then share a note across two devices. | Each can explain which information is shared. The same booking and note appear only for the intended participants. No duplicate slot remains. |
| Accessibility reviewer | Use keyboard only, then VoiceOver with Safari and NVDA with Firefox. Try 200% zoom and interrupted connectivity during submission. | Verify reading order, skip link, status announcements, choice labels, error recovery and absence of duplicate submissions. |

Automated coverage includes generated combinations of all three academic stages, seven subject groups and six interest patterns. It verifies route coverage, bounded scores and invariance to unused identity fields. These tests cannot measure societal bias or counseling quality. Free text currently matches English terms. Counselors should discuss other languages directly. Human validation remains open.

## Availability monitor

The standalone Google Apps Script in integrations/availability/Code.gs runs under the operator account. Save updates to the existing script. On a fresh installation, run install once (sends two simulated alerts), then enableWatchdog. Maintain one checkPathways trigger every 30 minutes and one verifyMonitor trigger every six hours. Never add credentials or student data to the script.

The homepage gets a second chance after a cold start. When healthy, the script checks /service-check roughly hourly and on each half-hour run during a service incident. It retries after 15 seconds. Separate incidents track homepage and backend recovery. A stale check older than 90 minutes is flagged at the next six-hour watchdog run. The watchdog shares Google's failure domain. GitHub separately checks availability every four hours and Vercel checks the overnight receipt daily.

The service endpoint resolves core database tables and reports a generic 503 for a recent mail acknowledgement failure, three server errors or five slow API responses over ten minutes. A single aggregate expiry survives sleep for about one hour when the database accepts the write. Counters before threshold are process-local. Inspect Render logs for service_threshold and request IDs. Test in an isolated environment. Never stop production to simulate failure. Review shared Render hours, Neon compute, Drive storage, mail quota and Actions minutes in provider dashboards before adding schools.

To rehearse service emails, select testServiceAlerts in the separate Pathways Availability project. The drill injects two simulated failed checks followed by recovery into the service checker. Its temporary state never reads or updates incident properties. Expect exactly two messages marked [TEST] with a common ID. It sends real mail to the operator but makes no requests to the site. It does not stop the database or verify detection of an actual outage.
