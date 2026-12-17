import React, { useEffect, useState } from 'react';
const date = (v) =>
  new Date(v).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
export function StudentPermission({ member, api, action }) {
  const review = member.studentReview;
  const overdue = review?.reviewDue && Date.parse(review.reviewDue) <= Date.now();
  const labels = {
    pending: 'Awaiting review',
    guardian: 'Guardian permission on record',
    adult: 'Adult consent on record',
    withdrawn: 'Paused',
  };
  return (
    <details className="permission">
      <summary>
        {overdue ? 'Review overdue' : labels[review?.decision] || 'Review existing access'}
      </summary>
      {review && (
        <p>
          Updated {date(review.changedAt)} {review.reference}{' '}
          {review.reviewDue && ' · Next review ' + date(review.reviewDue)}
        </p>
      )}
      <p>
        Check the school record for the student’s age and the guardian’s authority. Record a
        reference only. Keep identity documents and consent forms with the school.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          action(async () => {
            await api('reviews/' + member.id, 'PUT', {
              decision: f.get('decision'),
              days: Number(f.get('days')),
              reference: f.get('reference'),
              confirmed: f.has('confirmed'),
            });
            form.reset();
          }, 'Review recorded for ' + member.name);
        }}
      >
        <label>
          Decision
          <select name="decision" defaultValue="" required>
            <option value="">Choose a decision</option>
            <option value="guardian">Guardian verified and consent recorded</option>
            <option value="adult">Adult student consent recorded</option>
            <option value="withdrawn">Pause processing</option>
          </select>
        </label>
        <label>
          School reference
          <input
            name="reference"
            placeholder="CASE-000001"
            pattern="CASE-[A-Z0-9]{6,16}"
            required
          />
        </label>
        <label>
          Days until review (enter 1 for immediate pause)
          <input type="number" min="1" max="365" name="days" required />
        </label>
        <label>
          <input name="confirmed" type="checkbox" required /> I checked the school record and this
          decision.
        </label>
        <button>Save review</button>
      </form>
    </details>
  );
}
export function Evaluation({ api, admin }) {
  const [data, set] = useState(),
    [error, fail] = useState(''),
    [busy, lock] = useState(false);
  const [revealed, reveal] = useState({});
  const load = () => api('evaluation').then(set);
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, []);
  async function rate(key, verdict) {
    lock(true);
    fail('');
    try {
      await api('evaluation/' + key, 'PUT', { version: data.modelVersion, verdict });
      await load();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="sheet">
      <small>GUIDANCE QUALITY</small>
      <h2>Review sample recommendations</h2>
      <p>
        Fictional profiles only. These reviews do not change student rankings or certify the
        assessment.
      </p>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p>
            Model {data.modelVersion.slice(0, 8)} · {data.votes.length}{' '}
            {admin ? 'school' : 'personal'} reviews
          </p>
          <p role="status">
            {new Set(data.votes.map((v) => v.caseKey)).size} of {data.cases.length} scenarios
            reviewed ·{' '}
            {
              new Set(data.votes.filter((v) => v.verdict !== 'reasonable').map((v) => v.caseKey))
                .size
            }{' '}
            flagged for discussion
          </p>
          {data.cases.map((item) => {
            const votes = data.votes.filter((v) => v.caseKey === item.key);
            return (
              <details key={item.key} className="permission">
                <summary>
                  {item.goal} · {votes.length || 'No'} reviews
                </summary>
                <p>
                  {item.stage} · Subject area · {item.subjects} · Interest · {item.interest}
                </p>
                {!admin && !votes.length && !revealed[item.key] ? (
                  <>
                    <p>
                      Before seeing the suggestions, think of two suitable routes and a prerequisite
                      to check. Consider cost, language and vocational alternatives.
                    </p>
                    <button onClick={() => reveal((prev) => ({ ...prev, [item.key]: true }))}>
                      Show suggested routes
                    </button>
                  </>
                ) : (
                  <>
                    <ol>
                      {item.paths.map((p) => (
                        <li key={p.title}>
                          <strong>{p.title}</strong> · {p.reason}
                        </li>
                      ))}
                    </ol>
                    <p>
                      Consider fit, unnecessary barriers and whether other routes deserve attention.
                    </p>
                    {['reasonable', 'review', 'unsuitable'].map((v) =>
                      admin ? (
                        <span key={v}>
                          {v} · {votes.filter((x) => x.verdict === v).length}　
                        </span>
                      ) : (
                        <button
                          disabled={busy}
                          key={v}
                          aria-pressed={votes[0]?.verdict === v}
                          onClick={() => rate(item.key, v)}
                        >
                          {
                            {
                              reasonable: 'Reasonable',
                              review: 'Needs review',
                              unsuitable: 'Unsuitable',
                            }[v]
                          }
                        </button>
                      ),
                    )}
                  </>
                )}
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}
