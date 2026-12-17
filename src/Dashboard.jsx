import React, { useState } from 'react';
import {
  Users,
  CalendarDays,
  BookOpen,
  Bookmark,
  Search,
  ArrowRight,
  MailPlus,
} from 'lucide-react';
import { Bars } from './Explore.jsx';
import { Invitations } from './Accounts.jsx';
import { skills } from '../server/profile.js';

const date = (value) =>
  new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }) + ' IST';
const roles = { SCHOOL_ADMIN: 'School admin', STUDENT: 'Student', COUNSELOR: 'Counselor' };
export function Dashboard({ data, report, api, act, navigate, staff }) {
  const [query, search] = useState(''),
    [filter, setFilter] = useState(''),
    [expanded, select] = useState('');
  const { people, preferences, participants, gaps, invites } = report;
  const students = people.filter((p) => p.role === 'STUDENT');
  const priorities = [...new Set(students.map((s) => s.action))]
    .map((name) => ({ name, count: students.filter((s) => s.action === name).length }))
    .sort((a, b) => b.count - a.count);
  const assessed = students.filter((s) => s.assessments).length;
  const stats = [
    [Users, 'Students', students.length],
    [BookOpen, 'Assessed students', assessed],
    [CalendarDays, 'Booked sessions', students.reduce((n, s) => n + s.bookings, 0)],
    [Bookmark, 'Saved careers', students.reduce((n, s) => n + s.saved.length, 0)],
  ];
  const members = people.filter(
    (p) =>
      (!filter || (p.action === filter && p.role === 'STUDENT')) &&
      [p.name, p.email, roles[p.role]].join(' ').toLowerCase().includes(query.toLowerCase()),
  );
  const title = (id) => data.catalog.find((c) => c.id === id)?.title;
  return (
    <>
      <section className="lead studio-banner">
        <div>
          <small>{staff ? 'Counselor' : 'School'} workspace</small>
          <h1>{staff ? 'Student progress' : 'Guidance overview'}</h1>
          <p>{staff ? 'Students with active bookings on your agenda' : data.user.school.name}</p>
        </div>
        <button
          className="primary"
          onClick={() =>
            staff
              ? navigate('Mentorship')
              : document.querySelector('#invite input[type=email]')?.focus()
          }
        >
          {staff ? <CalendarDays /> : <MailPlus />}
          {staff ? 'Open agenda' : 'Invite member'}
        </button>
      </section>
      <div className="metrics">
        {stats.map(([Icon, label, n]) => (
          <section key={label}>
            <Icon />
            <b>{n}</b>
            {label}
          </section>
        ))}
      </div>
      {students.length > 0 && (
        <section className="completion" aria-label="Assessment completion">
          <strong>Assessment completion</strong>
          <progress aria-label="Students assessed" max={students.length} value={assessed} />
          <span>
            {assessed} of {students.length} · {Math.round((assessed / students.length) * 100)}%
          </span>
        </section>
      )}
      <div className="compare">
        <section className="sheet">
          <h2>Career preferences</h2>
          <p>Students who saved each career</p>
          {preferences.length ? (
            <Bars
              items={preferences.slice(0, 5).map((p) => ({ name: p.title, count: p.count }))}
              max={students.length}
            />
          ) : (
            <div className="empty-chart">
              <Bookmark aria-hidden="true" />
              <strong>No saved careers yet</strong>
              <span>Students can bookmark careers in Explore.</span>
            </div>
          )}
        </section>
        <section className="sheet">
          <h2>Practice priorities</h2>
          <p>
            Students with fewer than two correct answers per skill · {participants} completed
            profiles
          </p>
          {participants ? (
            <Bars items={gaps} max={participants} />
          ) : (
            <div className="empty-chart">
              <BookOpen aria-hidden="true" />
              <strong>Waiting for assessments</strong>
              <span>Skill summaries appear after students finish the assessment.</span>
            </div>
          )}
        </section>
      </div>
      {priorities.length > 0 && (
        <div className="priorities">
          <strong>Follow up</strong>
          {priorities.map(({ name, count }) => (
            <button
              key={name}
              aria-pressed={filter === name}
              onClick={() => {
                search('');
                setFilter(filter === name ? '' : name);
              }}
            >
              {name} · {count}
            </button>
          ))}
        </div>
      )}
      <section className="sheet">
        <div className="sectionhead">
          <h2>{staff ? 'My students' : 'School members'}</h2>
          <span>
            {assessed} of {students.length} students assessed
          </span>
        </div>
        <div className="tools">
          <label className="search">
            <Search />
            <input
              aria-label="Find member"
              value={query}
              placeholder="Find by name or role"
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="Next action"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All next steps</option>
            {[...new Set(students.map((s) => s.action))].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </div>
        {members.map((p) => (
          <div key={p.id} className="person">
            <div className="row">
              <div className="person-name">
                <span className="avatar" aria-hidden="true">
                  {p.name.charAt(0).toUpperCase()}
                </span>
                <div>
                  <strong>{p.name}</strong>
                  <p>
                    {roles[p.role]} {p.email && '· ' + p.email}
                  </p>
                </div>
              </div>
              {p.role === 'STUDENT' && (
                <>
                  <span className="pill">{p.action}</span>
                  <button
                    aria-expanded={expanded === p.id}
                    onClick={() => select(expanded === p.id ? '' : p.id)}
                  >
                    {expanded === p.id ? 'Close' : 'Progress'}
                    <ArrowRight />
                  </button>
                </>
              )}
            </div>
            {expanded === p.id && (
              <div className="hint">
                <h3>{p.match ? 'Top match · ' + title(p.match) : 'Waiting for an assessment'}</h3>
                {p.assessed && (
                  <p>
                    {p.assessments} {p.assessments === 1 ? 'assessment' : 'assessments'} · Latest on{' '}
                    {date(p.assessed)}
                  </p>
                )}
                <p>Shortlist · {p.saved.map(title).join(', ') || 'No saves yet'}</p>
                <p>
                  {p.milestones} roadmap steps completed · {p.bookings} bookings
                </p>
                {p.practice && (
                  <Bars items={skills.map((name, i) => ({ name, count: p.practice[i] }))} max={3} />
                )}
                {p.previousPractice && p.practice && (
                  <p>
                    Change since the previous assessment ·{' '}
                    {skills
                      .map(
                        (name, i) =>
                          name +
                          ' ' +
                          new Intl.NumberFormat('en-IN', { signDisplay: 'exceptZero' }).format(
                            p.practice[i] - p.previousPractice[i],
                          ),
                      )
                      .join(' · ')}
                  </p>
                )}
                <p>{p.next ? 'Next session · ' + date(p.next) : 'No upcoming session'}</p>
                <strong>Suggested next step · {p.action}</strong>
                {staff && <button onClick={() => navigate('Mentorship')}>Open agenda</button>}
              </div>
            )}
          </div>
        ))}
        {!members.length && <p>No members match this view.</p>}
      </section>
      {!staff && (
        <div id="invite">
          <section className="sheet">
            <small>VOLUNTARY FEEDBACK</small>
            <h3>Recommendation usefulness</h3>
            <p>
              {report.rating
                ? report.rating.helpful +
                  ' of ' +
                  report.rating.total +
                  ' students found their last rated suggestion useful.'
                : 'Results appear after five students rate a suggestion.'}
            </p>
          </section>
          <Invitations api={api} onSent={() => act()} />
          <section className="sheet">
            <h2>Open invitations</h2>
            {!invites.length && <p>No outstanding invitations.</p>}
            {invites.map((i) => (
              <div className="row" key={i.email}>
                <div>
                  <strong>{i.email}</strong>
                  <p>
                    {roles[i.role]} · {new Date(i.expires) > new Date() ? 'Expires' : 'Expired'}{' '}
                    {date(i.expires)}
                  </p>
                </div>
                <button
                  onClick={() => {
                    if (window.confirm('Revoke the invitation for ' + i.email + '?'))
                      act(() => api('invitations', 'DELETE', { email: i.email }));
                  }}
                >
                  Revoke
                </button>
              </div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
