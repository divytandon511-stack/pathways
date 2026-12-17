import { Evaluation, StudentPermission } from './Reviews.jsx';
import React, { useState, useEffect } from 'react';
import { ShieldCheck, Download, CalendarPlus } from 'lucide-react';

function download(file, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Reminder({ slot }) {
  const utc = (x) => new Date(x).toISOString().replace(/[-:]/g, '').replace('.000', '');
  return (
    <button
      onClick={() =>
        download(
          'pathways.ics',
          [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Pathways//Mentorship//EN',
            'BEGIN:VEVENT',
            'UID:' + slot.reservationId + '@pathways',
            'DTSTAMP:' + utc(Date.now()),
            'DTSTART:' + utc(slot.starts),
            'DTEND:' + utc(Date.parse(slot.starts) + 1800000),
            'SUMMARY:Pathways meeting',
            'BEGIN:VALARM',
            'TRIGGER:-PT30M',
            'ACTION:DISPLAY',
            'DESCRIPTION:Pathways meeting',
            'END:VALARM',
            'END:VEVENT',
            'END:VCALENDAR',
            '',
          ].join('\r\n'),
          'text/calendar',
        )
      }
    >
      <CalendarPlus />
      Calendar reminder
    </button>
  );
}
const setupKey = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    (v) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[v % 32],
  ).join('');
export function Controls({ api, user, refresh }) {
  const [info, set] = useState(),
    [key, start] = useState(''),
    [recovery, save] = useState(''),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [notice, tell] = useState('');
  const load = () => api('controls').then(set);
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, []);
  async function action(fn, message) {
    lock(true);
    fail('');
    tell('');
    try {
      await fn();
      tell(message);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const privacy = (actionName) =>
    action(
      () => api('privacy', 'POST', { action: actionName }),
      'Updated your privacy preferences.',
    );
  const name = (id) => info.members.find((u) => u.id === id)?.name || 'Operator';
  return (
    <fieldset className="workspace controls" disabled={busy}>
      <h1>Account & privacy</h1>
      <p>
        {user.email} · {user.school.name}
      </p>
      {error && <aside role="alert">{error}</aside>}
      <div role="status">{notice}</div>
      {info && (
        <>
          <section className="sheet">
            <small>
              <ShieldCheck /> SIGN-IN PROTECTION
            </small>
            <h2>Authenticator app · {info.factor ? 'enabled' : 'off'}</h2>
            {recovery && (
              <aside role="status">
                Keep this single-use recovery code offline. It replaces the authenticator if you
                lose your device. <strong>{recovery}</strong>{' '}
                <button onClick={() => save('')}>I saved it</button>
              </aside>
            )}
            {!key ? (
              <>
                <p>
                  Require a second code when signing in. Changing this setting signs out other
                  devices.
                </p>
                <button onClick={() => start(info.factor ? 'disable' : setupKey())}>
                  {info.factor ? 'Disable authenticator' : 'Set up authenticator'}
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  action(async () => {
                    const result = await api('factor', 'POST', {
                      ...Object.fromEntries(new FormData(form)),
                      secret: info.factor ? null : key,
                    });
                    start('');
                    save(result.recovery);
                  }, 'Sign-in settings updated.');
                }}
              >
                {!info.factor && (
                  <p>
                    Add a time-based account in your authenticator app. Enter this private setup key
                    manually <strong>{key}</strong>
                  </p>
                )}
                <label>
                  Current password
                  <input name="password" autoComplete="current-password" type="password" required />
                </label>
                <label>
                  Fresh six-digit code
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button className="primary">Confirm change</button>{' '}
                <button type="button" onClick={() => start('')}>
                  Cancel
                </button>
              </form>
            )}
          </section>
          <section className="sheet">
            <small>YOUR INFORMATION</small>
            <h2>Data choices</h2>
            {user.role === 'STUDENT' && (
              <details className="permission">
                <summary>Pause guidance activity</summary>
                <p>
                  This pauses new submissions and bookings and hides your assessment summary from
                  school staff. You can export your data or cancel a session. Your school will need
                  to record permission to resume.
                </p>
                <button onClick={() => action(() => api('withdraw', 'POST'), 'Guidance paused.')}>
                  Confirm pause
                </button>
              </details>
            )}
            <p>
              Your school uses your profile, assessments and progress for guidance. Assigned
              counselors see progress and shared notes. School administrators see member activity.
              Ask your school about guardian permission and retention. Deletion requests go to your
              administrator for review. Existing records and encrypted backups remain until reviewed
              under school policy.
            </p>
            {user.role === 'STUDENT' && (
              <>
                <button
                  onClick={() =>
                    action(
                      async () =>
                        download(
                          'pathways-records.json',
                          JSON.stringify(await api('export'), null, 2),
                          'application/json',
                        ),
                      'Saved a private copy. Keep it secure.',
                    )
                  }
                >
                  <Download />
                  Export my records
                </button>
                <p>
                  Optional feedback helps evaluate recommendations. Withdrawing permission removes
                  your feedback.
                </p>
                <button onClick={() => privacy(info.consentAt ? 'withdraw' : 'acknowledge')}>
                  {info.consentAt
                    ? 'Withdraw feedback permission'
                    : 'Allow recommendation feedback'}
                </button>
              </>
            )}
            <button onClick={() => privacy(info.removalAt ? 'cancel' : 'request')}>
              {info.removalAt ? 'Cancel deletion request' : 'Request deletion review'}
            </button>
          </section>
          {user.role !== 'STUDENT' && <Evaluation api={api} admin={!!info.members} />}
          {info.members && (
            <>
              <section className="sheet">
                <small>SCHOOL ADMINISTRATION</small>
                <h2>Member access</h2>
                {info.readiness && (
                  <section aria-label="School review queue" className="review-grid">
                    {Object.entries({
                      existing: 'Existing access without a review',
                      pending: 'Awaiting permission',
                      overdue: 'Overdue reviews',
                      withdrawn: 'Permission withdrawn',
                      dueSoon: 'Reviews due within 7 days',
                      removals: 'Open removal requests',
                    }).map(([key, label]) => (
                      <div key={key}>
                        <strong>{info.readiness[key]}</strong> {label}
                      </div>
                    ))}
                  </section>
                )}
                <p>
                  {!info.review
                    ? 'Existing school · affiliation has not been independently verified.'
                    : info.review.approvedAt
                      ? 'School affiliation reviewed.'
                      : 'Invites are paused. Ask the Pathways operator to verify your school through its official contact. Reference ' +
                        user.schoolId}
                </p>
                <p>
                  Suspending access ends sessions and keeps existing bookings and records. Review
                  upcoming meetings before proceeding.
                </p>
                <p>
                  Review any pending requests with the school. At expiry, new guidance activity
                  pauses and staff summaries are restricted. Records remain available for review and
                  export.
                </p>
                <strong>
                  {
                    info.members.filter(
                      (m) =>
                        m.role === 'STUDENT' &&
                        (!m.studentReview?.reviewDue ||
                          Date.parse(m.studentReview.reviewDue) <= Date.now() ||
                          m.policy?.removalAt),
                    ).length
                  }{' '}
                  students need attention
                </strong>
                {info.members.map((m) => (
                  <div className="row" key={m.id}>
                    <div>
                      <strong>
                        {m.name} · {m.policy?.disabled ? 'Suspended' : 'Active'}
                      </strong>
                      <p>
                        {m.email} · {m.role.replace('_', ' ')}
                      </p>
                      {m.policy?.removalAt && (
                        <strong>
                          Deletion review requested ·{' '}
                          {new Date(m.policy.removalAt).toLocaleDateString('en-IN')}
                        </strong>
                      )}
                    </div>
                    {m.role === 'STUDENT' && (
                      <StudentPermission member={m} api={api} action={action} />
                    )}
                    {m.role !== 'SCHOOL_ADMIN' && (
                      <details>
                        <summary>{m.policy?.disabled ? 'Restore' : 'Suspend'} access</summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const form = e.currentTarget;
                            const password = form.elements.password.value;
                            form.reset();
                            action(
                              () =>
                                api('members/' + m.id, 'PATCH', {
                                  disabled: !m.policy?.disabled,
                                  password,
                                }),
                              'Access updated for ' + m.name,
                            );
                          }}
                        >
                          <label>
                            Your admin password
                            <input
                              name="password"
                              type="password"
                              autoComplete="current-password"
                              required
                            />
                          </label>
                          <button>Confirm for {m.name}</button>
                        </form>
                      </details>
                    )}
                  </div>
                ))}
              </section>
              <section className="sheet">
                <small>LATEST 50 EVENTS</small>
                <h2>Activity history</h2>
                {info.events.map((e) => (
                  <div className="row" key={e.id}>
                    <span>
                      {name(e.actorId)} · {e.action}
                      {e.targetId && info.members.some((m) => m.id === e.targetId)
                        ? ' · ' + name(e.targetId)
                        : ''}
                    </span>
                    <time>
                      {new Date(e.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
                      IST
                    </time>
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
