import { Controls, Reminder } from './Controls.jsx';
import { ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Explore, Assessment, Compare } from './Explore.jsx';
import { Dashboard } from './Dashboard.jsx';
import {
  LogOut,
  RefreshCw,
  Compass,
  CalendarDays,
  LayoutDashboard,
  ClipboardList,
  Columns2,
} from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '@fontsource/dm-serif-text/latin-400.css';
import '@fontsource/dm-serif-text/latin-400-italic.css';
import './style.css';
import './studio.css';
import { Access, Recovery, Brand } from './Accounts.jsx';

const roles = { STUDENT: 'Student', COUNSELOR: 'Counselor', SCHOOL_ADMIN: 'School admin' };
let currentAccount;
async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Pathways': 'web',
      ...(currentAccount ? { 'X-Pathways-Account': currentAccount } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401 && (!path.startsWith('auth/') || path === 'auth/logout'))
    window.dispatchEvent(new Event('session-ended'));
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'Request failed. Try again.');
  return r.status === 204 || r.status === 201 ? null : r.json();
}
function Studio({ user, logout }) {
  const staff = user.role === 'COUNSELOR';
  const tabs = staff
    ? ['Overview', 'Mentorship']
    : user.role === 'SCHOOL_ADMIN'
      ? ['School']
      : ['Explore', 'Assessment', 'Compare', 'Mentorship'];
  const [data, setData] = useState(null),
    [tab, setTab] = useState(tabs[0]),
    [err, error] = useState(''),
    [busy, lock] = useState(false),
    [analytics, setAnalytics] = useState(null),
    [slotView, showSlots] = useState('All'),
    [note, setNote] = useState({});
  const now = Date.now();
  const scheduleViews = {
    All: data?.slots || [],
    Booked: (data?.slots || []).filter((s) => s.booked && Date.parse(s.starts) > now),
    Available: (data?.slots || []).filter((s) => !s.booked && Date.parse(s.starts) > now),
    Past: (data?.slots || []).filter((s) => Date.parse(s.starts) <= now),
  };
  async function load() {
    const [fresh, report] = await Promise.all([
      api('state'),
      user.role === 'STUDENT' ? null : api('dashboard'),
    ]);
    if (fresh.user.id !== user.id) {
      location.reload();
      return;
    }
    setData(fresh);
    setAnalytics(report);
  }
  useEffect(() => {
    load().catch((e) => error(e.message));
  }, []);
  async function act(fn = async () => {}) {
    if (busy) return;
    lock(true);
    error('');
    try {
      await fn();
      await load();
    } catch (e) {
      error(e.message);
    } finally {
      lock(false);
    }
  }
  function navigate(t) {
    if (t === 'Mentorship') showSlots('All');
    setTab(t);
    requestAnimationFrame(() =>
      document.getElementById('workspace')?.focus({ preventScroll: true }),
    );
    window.scrollTo(0, 0);
    error('');
  }
  tabs.push('Account');
  const paused = data?.permission && ['pending', 'withdrawn', 'overdue'].includes(data.permission);
  const icons = {
    Account: ShieldCheck,
    Explore: Compass,
    Assessment: ClipboardList,
    Compare: Columns2,
    Mentorship: CalendarDays,
    Overview: LayoutDashboard,
    School: LayoutDashboard,
  };
  return (
    <>
      <a
        className="skip-main"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('workspace')?.focus();
        }}
      >
        Skip to main content
      </a>
      <header>
        <Brand />
        <nav aria-label="Workspace">
          {tabs.map((t) => {
            const Icon = icons[t];
            return (
              <button
                key={t}
                aria-current={tab === t ? 'page' : undefined}
                onClick={() => navigate(t)}
              >
                <Icon />
                {t}
              </button>
            );
          })}
        </nav>
        <div className="identity">
          <span className="avatar" aria-hidden="true">
            {user.name.trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <strong>{user.name}</strong>
            <p>{roles[user.role]}</p>
          </div>
          <button
            aria-label="Refresh workspace"
            title="Refresh workspace"
            disabled={busy}
            onClick={() => act()}
          >
            <RefreshCw />
          </button>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={() => logout().catch((e) => error(e.message))}
          >
            <LogOut />
          </button>
        </div>
      </header>
      <main id="workspace" aria-label={tab} tabIndex={-1}>
        {err && (
          <aside role="alert">
            {err} <button onClick={() => act()}>Refresh</button>
          </aside>
        )}
        {!data ? (
          <p>Opening your studio…</p>
        ) : (
          <fieldset disabled={busy} className="workspace">
            {paused && (
              <aside role="status">
                Guidance paused · {data.permission}. Ask your school to review permission. You can
                explore careers, export your records and cancel existing bookings.
              </aside>
            )}
            {data.permission === 'existing' && tab === 'Account' && (
              <p>
                Your account predates permission reviews. Ask your school to confirm your record.
              </p>
            )}
            {tab === 'Explore' && <Explore data={data} api={api} act={act} navigate={navigate} />}
            {tab === 'Compare' && <Compare data={data} />}
            {tab === 'Assessment' && !paused && (
              <Assessment
                data={data}
                finish={(a) =>
                  act(async () => {
                    await api('assessment', 'POST', a);
                    sessionStorage.removeItem('draft-' + user.id);
                    navigate('Explore');
                  })
                }
              />
            )}
            {tab === 'Account' && <Controls api={api} user={user} refresh={load} />}
            {analytics && tab !== 'Account' && tab !== 'Mentorship' && (
              <Dashboard
                data={data}
                report={analytics}
                api={api}
                act={act}
                staff={staff}
                navigate={navigate}
              />
            )}
            {tab === 'Mentorship' && (
              <section className="sheet meetings">
                <small>MENTORSHIP</small>
                <h2>{staff ? 'Counselor agenda' : 'Book a conversation'}</h2>
                <p>30-minute sessions · India Standard Time · school counseling</p>
                {staff && (
                  <form
                    className="memberform"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fields = new FormData(e.currentTarget);
                      const time = fields.get('start'),
                        weeks = Number(fields.get('weeks'));
                      act(() =>
                        api('slots', 'POST', {
                          weeks,
                          starts: new Date(time + '+05:30').toISOString(),
                        }),
                      );
                    }}
                  >
                    <label>
                      Session start (IST, on the hour or half hour)
                      <input name="start" type="datetime-local" step="1800" required />
                    </label>
                    <label>
                      Weekly sessions
                      <input name="weeks" type="number" min="1" max="8" defaultValue="1" />
                    </label>
                    <button>Publish slot</button>
                  </form>
                )}
                {data.slots.length > 0 && (
                  <div className="session-filters" role="group" aria-label="Filter sessions">
                    {Object.entries(scheduleViews).map(([key, items]) => (
                      <button
                        key={key}
                        aria-pressed={key === slotView}
                        onClick={() => showSlots(key)}
                      >
                        {key} <span>{items.length}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!!data.slots.length && !scheduleViews[slotView].length && (
                  <p role="status">
                    No sessions in this view.{' '}
                    <button onClick={() => showSlots('All')}>Show all sessions</button>
                  </p>
                )}
                {scheduleViews[slotView].map((s) => (
                  <div className="row meeting" key={s.id}>
                    <time dateTime={s.starts} className="calendar-tile" aria-hidden="true">
                      {new Date(s.starts).toLocaleString('en-IN', {
                        month: 'short',
                        timeZone: 'Asia/Kolkata',
                      })}
                      <b>
                        {new Date(s.starts).toLocaleString('en-IN', {
                          day: '2-digit',
                          timeZone: 'Asia/Kolkata',
                        })}
                      </b>
                    </time>
                    <div>
                      <strong>{staff ? s.student || 'Open slot' : s.advisor}</strong>
                      <span className="slot-state">
                        {Date.parse(s.starts) <= now ? 'Past' : s.booked ? 'Booked' : 'Available'}
                      </span>
                      <p>
                        {new Intl.DateTimeFormat('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: 'Asia/Kolkata',
                        }).format(new Date(s.starts))}{' '}
                        IST
                      </p>
                      {s.booked && new Date(s.starts) > new Date() && <Reminder slot={s} />}
                      {!staff && s.booked && !s.logs.length && new Date(s.starts) > new Date() && (
                        <details>
                          <summary>Reschedule</summary>
                          <p>
                            Save a new reminder and remove your old calendar entry after changing
                            slots.
                          </p>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const id = e.currentTarget.elements.destination.value;
                              act(() => api('slots/' + id, 'PATCH', { booked: true, from: s.id }));
                            }}
                          >
                            <select
                              aria-label="New meeting time"
                              name="destination"
                              required
                              defaultValue=""
                            >
                              <option value="">Choose another slot</option>
                              {data.slots
                                .filter((t) => !t.booked)
                                .map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.advisor} ·{' '}
                                    {new Date(t.starts).toLocaleString('en-IN', {
                                      timeZone: 'Asia/Kolkata',
                                    })}{' '}
                                    IST
                                  </option>
                                ))}
                            </select>
                            <button>Move booking</button>
                          </form>
                        </details>
                      )}
                      {s.booked &&
                        s.logs.map((n) => (
                          <p className="shared-note" key={n.id}>
                            <strong>Shared note</strong>
                            {n.text}
                          </p>
                        ))}
                    </div>
                    {staff
                      ? s.booked && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              act(async () => {
                                await api('slots/' + s.id + '/notes', 'POST', {
                                  reservationId: s.reservationId,
                                  text: note[s.reservationId],
                                });
                                setNote({ ...note, [s.reservationId]: '' });
                              });
                            }}
                          >
                            <input
                              required
                              maxLength={600}
                              aria-label="Shared session note"
                              placeholder="Agreed next step"
                              value={note[s.reservationId] || ''}
                              onChange={(e) =>
                                setNote({ ...note, [s.reservationId]: e.target.value })
                              }
                            />
                            <button>Save note</button>
                          </form>
                        )
                      : new Date(s.starts) > new Date() && (
                          <button
                            className={s.booked ? 'cancel-slot' : 'primary'}
                            onClick={() =>
                              act(() => api('slots/' + s.id, 'PATCH', { booked: !s.booked }))
                            }
                          >
                            {s.booked ? 'Cancel booking' : 'Book slot'}
                          </button>
                        )}
                  </div>
                ))}
                {!data.slots.length && (
                  <p>
                    {staff
                      ? 'Publish your first slot to open bookings.'
                      : 'Your school has no available sessions yet.'}
                  </p>
                )}
              </section>
            )}
          </fieldset>
        )}
      </main>
    </>
  );
}
function App() {
  const [user, setUser] = useState(undefined),
    [failure, setFailure] = useState('');
  const [fragment, setFragment] = useState(location.hash);
  useEffect(() => {
    function readFragment() {
      const value = location.hash;
      if (/^#(?:reset|invite)=/.test(value)) history.replaceState(null, '', location.pathname);
      setFragment(value);
    }
    readFragment();
    window.addEventListener('hashchange', readFragment);
    return () => window.removeEventListener('hashchange', readFragment);
  }, []);
  const params = new URLSearchParams(fragment.slice(1));
  const token = params.get('invite');
  const reset = params.get('reset');
  async function restore() {
    setFailure('');
    try {
      const response = await fetch('/api/auth/me');
      if (response.status === 401) setUser(null);
      else if (response.ok) {
        const account = await response.json();
        currentAccount = account.id;
        setUser(account);
      } else throw Error();
    } catch {
      setFailure('Could not connect to Pathways.');
    }
  }
  useEffect(() => {
    restore();
    const ended = () => {
      if (currentAccount) sessionStorage.removeItem('draft-' + currentAccount);
      currentAccount = undefined;
      setUser(null);
    };
    window.addEventListener('session-ended', ended);
    return () => window.removeEventListener('session-ended', ended);
  }, []);
  async function logout() {
    await api('auth/logout', 'POST');
    sessionStorage.removeItem('draft-' + user.id);
    currentAccount = undefined;
    setUser(null);
  }
  if (reset || fragment === '#forgot') return <Recovery key={fragment} api={api} token={reset} />;
  if (failure)
    return (
      <main role="alert">
        {failure} <button onClick={restore}>Retry</button>
      </main>
    );
  if (user === undefined)
    return (
      <main className="boot" role="status">
        <Brand />
        <progress aria-label="Opening Pathways" />
        Opening Pathways…
      </main>
    );
  if (user && token)
    return (
      <main className="sheet">
        <h2>School invitation</h2>
        <p>You are signed in as {user.email}. Sign out to accept this invitation.</p>
        <button onClick={() => logout().catch((e) => setFailure(e.message))}>Sign out</button>{' '}
        <button
          onClick={() => {
            history.replaceState(null, '', location.pathname);
            setFragment('');
            setUser({ ...user });
          }}
        >
          Continue to my workspace
        </button>
      </main>
    );
  return user ? (
    <Studio key={user.id} user={user} logout={logout} />
  ) : (
    <Access
      key={fragment}
      api={api}
      token={token}
      onLogin={(account) => {
        currentAccount = account.id;
        setFragment('');
        setUser(account);
      }}
    />
  );
}
createRoot(document.getElementById('root')).render(<App />);
