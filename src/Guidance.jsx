import React, { useState } from 'react';
import { skills } from '../server/profile.js';
const activities = [
  'Sketch a room from above, then draw it from the doorway. Mark three matching objects in both views.',
  'Compare two course fee schedules. Calculate the total for each and explain the difference as a percentage.',
  'Read a job listing. Rewrite the required skills in three sentences and ask someone to check your summary.',
  'List the prerequisites for a course. Draw a decision tree and try it with two different student profiles.',
];
export function Plan({ data, career, api, act }) {
  const evidence = data.explanations?.find((x) => x.id === career.id);
  if (!evidence) return null;
  const { points, skill } = evidence;
  const score = data.summary.practice[skill];
  const voted =
    data.feedback?.assessmentId === data.assessment.id && data.feedback?.careerId === career.id;
  return (
    <section className="plan">
      <h3>How the match was calculated</h3>
      {['Interest fit', 'Practice', 'Subjects', 'Goal language'].map((label, i) => (
        <div key={label}>
          <span>{label}</span>
          <progress aria-label={label} value={points[i]} max={[65, 15, 5, 15][i]} />
          <b>
            {points[i].toFixed(1)} / {[65, 15, 5, 15][i]}
          </b>
        </div>
      ))}
      <p>
        Points reflect your answers. Three practice questions per skill give a starting point for
        exploration. They cannot predict career success.
      </p>
      <h3>
        This week · {skills[skill]} · {score}/3
      </h3>
      <p>
        {score < 3
          ? activities[skill]
          : 'Try the project below without a guide. Explain your reasoning to a classmate.'}
      </p>
      <p>
        Next, {career.summary.charAt(0).toLowerCase() + career.summary.slice(1)} Bring your work to
        a counselor and discuss one improvement.
      </p>
      {data.canReview ? (
        <>
          <p>Was this suggestion useful? Saving a response replaces your last rating.</p>
          {[true, false].map((helpful) => (
            <button
              key={String(helpful)}
              aria-pressed={voted && data.feedback.helpful === helpful}
              onClick={() => act(() => api('feedback', 'PUT', { careerId: career.id, helpful }))}
            >
              {helpful ? 'Useful' : 'Needs work'}
            </button>
          ))}
        </>
      ) : (
        <p>To rate recommendations, allow feedback in Account.</p>
      )}
    </section>
  );
}
export function Market({ sector }) {
  const [snapshot, show] = React.useState(null);
  React.useEffect(() => {
    fetch('/api/market')
      .then((r) => (r.ok ? r.json() : null))
      .then(show)
      .catch(() => show(null));
  }, []);
  const health = sector === 'Health',
    industry = ['Trades', 'Engineering'].includes(sector);
  const [note, url] = health
    ? [
        'Health · 47,448 vacancies recorded in FY 2025–26 through 31 October 2025.',
        'https://www.ncs.gov.in/Documents/NCS%20E-Newsletter_October%202025.pdf#page=7',
      ]
    : industry
      ? [
          'Related sector · Manufacturing recorded 45,441 vacancies in June 2025.',
          'https://www.ncs.gov.in/Documents/NCS%20E-Newsletter_June%202025.pdf#page=7',
        ]
      : [
          'All sectors · More than 3.43 crore vacancies recorded in FY 2025–26 as reported in February 2026.',
          'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2223849&lang=1&reg=1',
        ];
  return (
    <div className="compareRow">
      <small>INDIA · NATIONAL CAREER SERVICE</small>
      {snapshot && (
        <>
          <strong>
            About {snapshot.count.toLocaleString('en-IN')} active vacancies across India
          </strong>
          <p>
            Portal snapshot checked {new Date(snapshot.checked).toLocaleDateString('en-IN')}. All
            occupations combined. This figure does not affect your match.
          </p>
        </>
      )}
      <small>Historical context</small>
      {note}
      <p>
        National Career Service portal totals cover different periods and many occupations. Check
        current openings for your city.
      </p>
      <a href={url} target="_blank" rel="noreferrer">
        Source ↗
      </a>{' '}
      ·{' '}
      <a href="https://www.ncs.gov.in/" target="_blank" rel="noreferrer">
        Search NCS ↗
      </a>
    </div>
  );
}
export function Estimate({ career }) {
  const [years, setYears] = useState(''),
    [cost, setCost] = useState('');
  return (
    <div className="compareRow">
      <small>ESTIMATE FROM A COURSE PROSPECTUS</small>
      <label>
        Years of study
        <input
          type="number"
          min="0"
          step=".5"
          value={years}
          onChange={(e) => setYears(e.target.value)}
        />
      </label>
      <label>
        Annual fees (₹)
        <input type="number" min="0" value={cost} onChange={(e) => setCost(e.target.value)} />
      </label>
      {Number(years) > 0 && cost !== '' && Number(cost) >= 0 && (
        <output>
          {career.title} · ₹{(years * cost).toLocaleString('en-IN')} tuition before aid, excluding
          living costs
        </output>
      )}
    </div>
  );
}
export function Report({ data }) {
  if (!data.summary) return null;
  return (
    <section className="sheet report">
      <div className="sectionhead">
        <h2>My guidance report</h2>
        <button onClick={() => window.print()}>Print or save PDF</button>
      </div>
      <p>
        {data.user.name} · {new Date(data.assessment.createdAt).toLocaleDateString('en-IN')} · For
        discussion with your counselor
      </p>
      {data.assessment.results.slice(0, 3).map((r, i) => {
        const c = data.catalog.find((x) => x.id === r.id);
        const complete = data.milestones.filter((m) => m.careerId === r.id).map((m) => m.step);
        return (
          <div key={r.id} className="compareRow">
            <small>
              OPTION {i + 1} · {complete.length}/6 STEPS
            </small>
            <h3>{c.title}</h3>
            <p>{r.reason}</p>
            <strong>
              Next step ·{' '}
              {c.steps.find((_, j) => !complete.includes(j)) ||
                'Review your completed plan with a counselor.'}
            </strong>
          </div>
        );
      })}
      <h3>Practice priorities</h3>
      {skills.map((skill, i) => (
        <p key={skill}>
          {skill} · {data.summary.practice[i]}/3 ·{' '}
          {data.summary.practice[i] < 3 ? activities[i] : 'Try a more challenging example.'}
        </p>
      ))}
      <p>
        These suggestions are exploratory. Confirm fees and admission requirements with each
        institution.
      </p>
    </section>
  );
}
