# Talking through Pathways

## A 30-second introduction

I built Pathways for students who have a career idea but need help deciding what to try next. A student can explore 60 careers, track a study plan and meet a school counselor. The part I would show you first is a booking race. Two people can both see the last opening. I used a PostgreSQL constraint to settle who gets it and tied notes to the reservation so that a later student never inherits the previous conversation.

## Walkthrough cues

| Time | Show | Explain |
| --- | --- | --- |
| 00–15s | Interest questions and profile | The student can inspect why a route appears. |
| 15–25s | Graphic design and progress | An academic scenario changes guidance. Milestones survive a reload. |
| 25–35s | Available and confirmed slot | The browser can have stale information. The database decides availability. |
| 35–50s | Counselor agenda and student note | One reservation binds the participants and the message. |
| 50–60s | School overview | The counts come from six fictional profiles and one booking. |

## Questions worth rehearsing

**Why separate Appointment and Reservation?** An appointment represents time offered by a counselor. A reservation represents a particular student taking that time. Cancellation deactivates that reservation. Rebooking creates a new identity. An old note still points to its original reservation.

**How would you prove that?** Show the [partial unique index](../prisma/migrations/202612080002_accounts/migration.sql). Then walk through [the race test](../scripts/staging.mjs). Two concurrent requests produce one 204 and one 409. A separate test tries moving the winner into an occupied slot and checks the original booking still exists. Disabling a button alone would leave a second browser free to race.

**How does scoring work?** Interests contribute up to 65 points, reasoning 15, goal text 15 and subjects 5. A local classifier scores words against occupation profiles. The student can compare options even if Gemini is unavailable. Explain that these are exploration scores. They have no validated probability interpretation. Before expanding use, evaluate ranking quality with counselors across languages and subject groups.

**How do you separate schools?** Use the signed-in account to resolve school and role on the server. Check ownership again for sensitive writes. Demonstrate a cross-school member change returning 404 and an unauthorized student change returning 403. Discuss how testing both roles and tenants catches different errors.

**Why keep one service?** A single deployment and same-origin cookies simplify solo operations. The tradeoff is shared compute for scoring and HTTP requests. Measure database pool waits, request latency and CPU before splitting services. Retain database constraints across replicas.

**How would you recover?** Separate an uploaded file, a verified encrypted copy and a successful restore. Describe how the [restore drill](../BACKUP.md) compares rows and constraints inside an isolated cluster. A successful upload alone cannot establish recoverability.

**What can you claim?** The demo uses fictional data. The [synthetic workload](../scripts/load-local.mjs) measures the test environment only. Describe design choices and reproducible checks. Avoid claims about adoption, uptime, accuracy or learning outcomes without real measurements.
