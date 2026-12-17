import { Plan, Report, Estimate, Market } from './Guidance.jsx';
import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  Search,
  Check,
  Compass,
  ChartNoAxesColumn,
  Milestone,
} from 'lucide-react';
import { grades, subjects, interests, traits, skills, eligibility } from '../server/profile.js';

const labels = [
  'School subjects',
  'Admissions',
  'Study route',
  'Core skills',
  'First project',
  'Entry roles',
];
const blank = { grade: 'before', subjects: 'unknown', version: 2, goal: '' };
const photo = (c) => '/images/' + c.sector.toLowerCase() + '.jpg';
function Select({ label, items, value, change }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {items.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Bars({ items, max }) {
  return (
    <div className="bars">
      {items.map(({ name, count }) => (
        <div key={name}>
          <span>{name}</span>
          <progress aria-label={name} max={max || 1} value={count} />
          <b>{count}</b>
        </div>
      ))}
    </div>
  );
}
export function Assessment({ data, finish }) {
  const key = 'draft-' + data.user.id;
  const [a, set] = useState(() => {
    const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (draft?.version === 2) return draft;
    return {
      ...blank,
      grade: data.assessment?.answers.grade || 'before',
      subjects: data.assessment?.answers.subjects || 'unknown',
    };
  });
  const [page, go] = useState(0);
  function change(k, v) {
    const next = { ...a, [k]: v };
    set(next);
    sessionStorage.setItem(key, JSON.stringify(next));
  }
  const questions =
    page < 3
      ? interests.map((question, i) => ({ question, key: 'i' + i })).slice(page * 6, page * 6 + 6)
      : data.exercises.slice((page - 3) * 4, (page - 2) * 4);
  const complete = page === 6 || questions.every((q) => a[q.key] != null);
  function move(n) {
    go(n);
    window.scrollTo(0, 0);
  }
  return (
    <section className="sheet quiz">
      <small>
        Step {page + 1} of 7 · {page < 3 ? 'Interests' : page < 6 ? 'Aptitude' : 'Background'}
      </small>
      <progress aria-label="Assessment progress" value={page + 1} max="7" />
      <h1>
        {page < 3
          ? 'What sounds enjoyable?'
          : page < 6
            ? 'Try a few puzzles'
            : 'Your school journey'}
      </h1>
      <p>
        {page < 3
          ? 'Rate each activity from 1 (little interest) to 5 (strong interest).'
          : page < 6
            ? 'Choose one answer per question. Each area has three practice questions.'
            : 'Your subjects help tailor suggested routes. Keep personal details out of your goal.'}
      </p>
      {page < 6 ? (
        questions.map((q) => (
          <fieldset key={q.key}>
            <legend>{q.question}</legend>
            <div className="choices">
              {(q.options || [1, 2, 3, 4, 5]).map((v, i) => {
                const value = q.options ? i : v;
                return (
                  <button
                    key={v}
                    aria-pressed={a[q.key] === value}
                    onClick={() => change(q.key, value)}
                  >
                    {v}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))
      ) : (
        <div className="stack">
          <Select
            label="Academic stage"
            items={grades}
            value={a.grade}
            change={(v) => change('grade', v)}
          />
          <Select
            label="Subject background"
            items={subjects}
            value={a.subjects}
            change={(v) => change('subjects', v)}
          />
          <label>
            What would you like to work on? (optional)
            <textarea
              rows={3}
              maxLength={300}
              value={a.goal}
              placeholder="For example, designing apps or studying wildlife"
              onChange={(e) => change('goal', e.target.value)}
            />
          </label>
          <p>
            Goal matching uses English keywords. You can leave the goal blank and discuss it in any
            language with your counselor. This exploration is a starting point for a conversation.
            It has no clinical or admissions use. Your school can see your progress and results.
            Counselors you book with can see the same summary.
          </p>
        </div>
      )}
      <div className="actions">
        <button disabled={!page} onClick={() => move(page - 1)}>
          Back
        </button>
        <button
          className="primary"
          disabled={!complete}
          onClick={() => (page === 6 ? finish(a) : move(page + 1))}
        >
          {page === 6 ? 'See my matches' : 'Continue'}
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}

function Roadmap({ career: c, data, back, act, api }) {
  const [grade, setGrade] = useState(data.assessment?.answers.grade || 'before');
  const [subject, setSubject] = useState(data.assessment?.answers.subjects || 'unknown');
  const steps = data.milestones.filter((m) => m.careerId === c.id).map((m) => m.step);
  const result = data.assessment?.results.find((r) => r.id === c.id);
  return (
    <div className="road">
      <button onClick={back}>
        <ChevronLeft /> Careers
      </button>
      <section className="sheet">
        <img className="cover" src={photo(c)} alt="" />
        <small>{c.sector}</small>
        <h1>{c.title}</h1>
        <Market sector={c.sector} />
        {result && (
          <div className="hint">
            <strong>Why this route appeared</strong>
            <p>{result.reason}</p>
            <Plan career={c} data={data} api={api} act={act} />
          </div>
        )}
        <div className="choices">
          <Select label="Academic stage" value={grade} change={setGrade} items={grades} />
          <Select label="Subject scenario" value={subject} change={setSubject} items={subjects} />
        </div>
        <p className="hint">{eligibility(c, grade, subject)}</p>
        <div className="sectionhead">
          <h2>Your roadmap</h2>
          <span>{steps.length} / 6 complete</span>
        </div>
        <progress aria-label="Roadmap milestones" max="6" value={steps.length} />
        {c.steps.map((step, i) => (
          <button
            key={i}
            className="step"
            aria-pressed={steps.includes(i)}
            onClick={() =>
              act(() => api('progress/' + c.id, 'PUT', { step: i, done: !steps.includes(i) }))
            }
          >
            <b>{steps.includes(i) ? <Check /> : i + 1}</b>
            <span>
              <small>{labels[i]}</small>
              {step}
            </span>
          </button>
        ))}
        <h3>Research this route</h3>
        <p>
          These are example routes in India. Confirm current subject rules, fees, selection tests
          and professional registration with your chosen institute.
        </p>
        <div className="choices">
          <a target="_blank" rel="noreferrer" href={c.source}>
            Indian education resource ↗
          </a>
          <a
            target="_blank"
            rel="noreferrer"
            href={'https://www.onetonline.org/link/summary/' + data.occupations[c.id]}
          >
            Occupation profile (US) ↗
          </a>
        </div>
        {c.id === 'software' && (
          <p>
            <a
              target="_blank"
              rel="noreferrer"
              href="https://www.bls.gov/emp/tables/occupational-projections-and-characteristics.htm"
            >
              US employment projections ↗
            </a>
          </p>
        )}
      </section>
    </div>
  );
}
export function Compare({ data }) {
  const list = [...data.catalog].sort((a, b) => a.title.localeCompare(b.title));
  const [selection, set] = useState(
    data.assessment?.results.slice(0, 2).map((r) => r.id) || [list[0].id, list[1].id],
  );
  const profile = data.assessment?.answers || blank;
  return (
    <section className="sheet">
      <h1>Compare routes</h1>
      <div className="compare">
        {selection.map((id, i) => {
          const c = list.find((item) => item.id === id);
          return (
            <div key={i}>
              <Select
                label={'Career ' + (i + 1)}
                value={id}
                change={(v) => set(selection.map((x, j) => (i === j ? v : x)))}
                items={list.filter((x) => x.id !== selection[1 - i]).map((x) => [x.id, x.title])}
              />
              <p>{eligibility(c, profile.grade, profile.subjects)}</p>
              <Estimate key={id} career={c} />
              <Market sector={c.sector} />
              {c.steps.map((s, k) => (
                <div key={s} className="compareRow">
                  <small>{labels[k]}</small>
                  {s}
                </div>
              ))}
              <a target="_blank" rel="noreferrer" href={c.source}>
                Explore education options ↗
              </a>
            </div>
          );
        })}
      </div>
    </section>
  );
}
export function Explore({ data, navigate, api, act }) {
  const [query, search] = useState(''),
    [sector, choose] = useState(''),
    [saved, filter] = useState(false),
    [current, open] = useState(null),
    [limit, more] = useState(9),
    [prompt, setPrompt] = useState(null);
  const rankings = data.assessment?.results || [];
  const matches = new Map(rankings.map((item, i) => [item.id, { ...item, position: i }]));
  // Alternate fields for discovery until the student has a ranked profile.
  const fields = [...new Set(data.catalog.map((c) => c.sector))];
  const groups = fields.map((field) => data.catalog.filter((c) => c.sector === field));
  const browse = Array.from({ length: Math.max(...groups.map((g) => g.length)) }, (_, i) =>
    groups.map((g) => g[i]).filter(Boolean),
  ).flat();
  const sorted = browse.sort(
    (a, b) => (matches.get(a.id)?.position ?? 999) - (matches.get(b.id)?.position ?? 999),
  );
  const list = sorted.filter(
    (c) =>
      (!saved || data.saves.includes(c.id)) &&
      (!sector || c.sector === sector) &&
      [c.title, c.sector, ...c.steps].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const sectors = fields.sort();
  function view(c) {
    open(c);
    window.scrollTo(0, 0);
  }
  if (current)
    return <Roadmap career={current} data={data} api={api} act={act} back={() => view(null)} />;
  return (
    <>
      <section className="hero studio-banner">
        <small>
          <Compass /> Student studio
        </small>
        <h1>{data.summary ? 'Explore your matches' : 'Where could your interests take you?'}</h1>
        <p>
          {data.summary
            ? 'Your strongest match is ' +
              sorted[0].title +
              '. Compare it with another route or start your first project.'
            : 'Find a direction with 60 career paths, practical projects and guidance from your school.'}
        </p>
        <button
          className="primary"
          onClick={() => (data.summary ? view(sorted[0]) : navigate('Assessment'))}
        >
          {data.summary ? 'Open top roadmap' : 'Start assessment'}
          <ArrowUpRight />
        </button>
      </section>
      {data.summary && (
        <section className="sheet">
          <div className="sectionhead">
            <h2>My profile</h2>
            <button onClick={() => navigate('Assessment')}>Retake assessment</button>
          </div>
          <div className="compare">
            <div>
              <h3>Interests · out of 5</h3>
              <Bars
                max={5}
                items={traits.map((name, i) => ({
                  name,
                  count: +data.summary.ratings[i].toFixed(1),
                }))}
              />
            </div>
            <div>
              <h3>Practice · out of 3</h3>
              <Bars
                max={3}
                items={skills.map((name, i) => ({ name, count: data.summary.practice[i] }))}
              />
            </div>
          </div>
          <details>
            <summary>How the recommendations work</summary>
            <p>
              We compare your ratings with O*NET occupational interests, then factor in practice
              answers and subjects. A text classifier trained on job tasks matches words from your
              goal to occupations. These suggestions help you explore and do not determine
              eligibility.
            </p>
          </details>
        </section>
      )}
      <Report data={data} />
      {rankings.length > 0 && (
        <div className="hint">
          <button onClick={() => act(async () => setPrompt(await api('reflection', 'POST')))}>
            Prepare a counselor question
          </button>
          {prompt && (
            <p>
              {prompt.question} · {prompt.mode}
            </p>
          )}
          {!data.summary && (
            <p>
              Your original four results are preserved. Take the new assessment to rank all 60
              paths.
            </p>
          )}
        </div>
      )}
      <div className="sectionhead">
        <h2>Career explorer</h2>
        <button aria-pressed={saved} onClick={() => filter(!saved)}>
          <Bookmark />
          Saved ({data.saves.length})
        </button>
      </div>
      <div className="tools">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search careers"
            placeholder="Search careers, skills or courses"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Field" value={sector} onChange={(e) => choose(e.target.value)}>
          <option value="">All fields</option>
          {sectors.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button onClick={() => navigate('Compare')}>
          <ChartNoAxesColumn /> Compare
        </button>
      </div>
      <div className="result-meta">
        <p role="status">
          {list.length} careers · {rankings.length ? 'Sorted by match' : 'Browse all fields'}
        </p>
        {(query || sector || saved) && (
          <button
            onClick={() => {
              search('');
              choose('');
              filter(false);
              more(9);
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <div className="cards">
        {list.slice(0, limit).map((c) => {
          const savedCareer = data.saves.includes(c.id),
            match = matches.get(c.id);
          const done = data.milestones.filter((m) => m.careerId === c.id).length;
          return (
            <article key={c.id}>
              <div className="photo">
                <img loading="lazy" src={photo(c)} alt="" />
                <button
                  aria-label={(savedCareer ? 'Unsave ' : 'Save ') + c.title}
                  aria-pressed={savedCareer}
                  onClick={() => act(() => api('saves/' + c.id, 'PUT', { saved: !savedCareer }))}
                >
                  <Bookmark fill={savedCareer ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="body">
                <small>
                  {c.sector}
                  {match?.position < 3 ? ' · Top ' + (match.position + 1) : ''}
                </small>
                <h3>{c.title}</h3>
                <p>{match?.reason || c.steps[2]}</p>
                <div className="actions">
                  <button onClick={() => view(c)}>
                    View roadmap <ArrowRight />
                  </button>
                  {done > 0 && (
                    <span>
                      <Milestone /> {done}/6
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {!list.length && <p>Try a different field or clear your filters.</p>}
      {limit < list.length && (
        <button className="more" onClick={() => more(limit + 9)}>
          Show more careers
        </button>
      )}
      <footer>
        Occupational profiles and task data adapted from{' '}
        <a href="https://www.onetcenter.org/database.html">O*NET® 30.0</a>, U.S. Department of
        Labor, Employment and Training Administration (USDOL/ETA), under{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Indian study routes
        are illustrative. O*NET® is a trademark of USDOL/ETA. These adaptations have not been
        approved, endorsed or tested by USDOL/ETA.
      </footer>
    </>
  );
}
