import { readFileSync } from 'node:fs';
import { interests, traits, grades, subjects, skills } from './profile.js';
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const model = JSON.parse(read('./model.json'));
const cues = {
  Technology: [
    'Explore maths, computing and a small programming project.',
    'Check BCA, BSc and diploma eligibility separately.',
  ],
  Engineering: [
    'Compare maths, physics and science combinations with diploma options.',
    'Check JEE Main where accepted, state entrances and polytechnic admissions.',
  ],
  Design: [
    'Keep a sketchbook and study how people use everyday objects.',
    'Explore NID DAT for participating design routes and check portfolio requirements.',
  ],
  Health: [
    'Check the science and biology prerequisites for your chosen programme.',
    'Verify recognition, clinical placements and registration with the relevant council.',
  ],
  Science: [
    'Compare maths, biology and chemistry options against course prerequisites.',
    'Check CUET subject combinations at participating universities and institute tests.',
  ],
  Commerce: [
    'Explore economics, accounts, mathematics and business studies.',
    'Compare CUET and direct admission options, including maths prerequisites.',
  ],
  Humanities: [
    'Try languages, history, psychology and social science projects.',
    'Check programme eligibility and CUET subjects at participating universities.',
  ],
  Media: [
    'Practise storytelling in two formats and build a sample portfolio.',
    'Check portfolio reviews, interviews and institute-specific entrance tests.',
  ],
  Environment: [
    'Explore geography, biology and maths through field observations.',
    'Compare university entrance subjects and fieldwork opportunities.',
  ],
  Trades: [
    'Check the minimum school qualification and subjects for this trade.',
    'Look up state ITI admissions and compare workshops, certificates and apprenticeships.',
  ],
};
const guides = {
  Engineering: 'https://jeemain.nta.nic.in/',
  Design: 'https://admissions.nid.edu/',
  Trades: 'https://dgt.gov.in/en/cts-details',
  Health: 'https://www.ncs.gov.in/',
};
const oldSources = {
  electronics: 'https://dgt.gov.in/en/node/4878',
  instruments: 'https://dgt.gov.in/en/node/1061',
  drafting: 'https://dgt.gov.in/en/node/4874',
  software:
    'https://www.ignou.ac.in/viewFile/services/common_prospectus/common-prospectus-july-2026-V-L-1-1.pdf#page=44',
};
export const catalog = [];
let sector;
for (const row of read('./routes.txt').trim().split(/\r?\n/)) {
  if (row.startsWith('#')) {
    sector = row.slice(1);
    continue;
  }
  const [id, title, , training, focus, project, entry] = row.split('|');
  const [school, exam] = cues[sector];
  const dimension = traits[model[id].profile.indexOf(Math.max(...model[id].profile))];
  const subjectRule =
    { software: 'degree', electronics: 'science', instruments: 'science' }[id] || 'general';
  const steps = [
    school,
    exam,
    training,
    'Practise ' + focus + '.',
    project + '.',
    'Explore roles such as ' + entry + '.',
  ];
  catalog.push({
    id,
    title,
    sector,
    summary: project + '.',
    subjectRule,
    dimension,
    steps,
    source: oldSources[id] || guides[sector] || 'https://cuet.nta.nic.in/',
  });
}
export const occupations = Object.fromEntries(catalog.map((c) => [c.id, model[c.id].code]));
export const exercises = [
  [
    'A square is folded in half twice. A hole goes through all layers away from the folds. How many holes appear?',
    ['2', '4', '8'],
    1,
  ],
  ['Six notebooks cost ₹90. What do ten cost at the same rate?', ['₹135', '₹140', '₹150'], 2],
  ['Choose the closest meaning of concise.', ['Brief', 'Complex', 'Exact'], 0],
  [
    'All guides are readers. Mira is a guide. What follows?',
    ['Mira writes books', 'Mira is a reader', 'All readers are guides'],
    1,
  ],
  [
    'You face west, turn right and then turn around. Which way are you facing?',
    ['North', 'East', 'South'],
    2,
  ],
  ['A ₹500 ticket drops by 20%. What is its new price?', ['₹400', '₹450', '₹480'], 0],
  ['Editor is to manuscript as curator is to…', ['Camera', 'Exhibition', 'Keyboard'], 1],
  ['A comes before B. C comes after B. Which must be last?', ['A', 'B', 'C'], 2],
  ['A plan uses 1 cm for 2 m. How long is a 7 m wall on the plan?', ['3.5 cm', '7 cm', '14 cm'], 0],
  ['Find the median of 2, 4, 9, 11 and 18.', ['4', '9', '11'], 1],
  [
    'The team postponed the meeting. What changed?',
    ['The venue', 'The attendees', 'The date or time'],
    2,
  ],
  ['What follows 3, 6, 12, 24?', ['48', '36', '30'], 0],
].map(([question, options, correct], i) => ({
  key: 'q' + i,
  dimension: skills[i % 4],
  question,
  options,
  correct,
}));
export function validProfile(a) {
  return (
    a?.version === 2 &&
    interests.every((_, i) => Number.isInteger(a['i' + i]) && a['i' + i] >= 1 && a['i' + i] <= 5) &&
    exercises.every((t) => Number.isInteger(a[t.key]) && a[t.key] >= 0 && a[t.key] < 3) &&
    grades.some(([k]) => k === a.grade) &&
    subjects.some(([k]) => k === a.subjects) &&
    typeof a.goal === 'string' &&
    a.goal.length <= 300
  );
}
export function profile(a) {
  const ratings = traits.map((_, i) => (a['i' + i] + a['i' + (i + 6)] + a['i' + (i + 12)]) / 3);
  const practice = skills.map(
    (skill) => exercises.filter((t) => t.dimension === skill && a[t.key] === t.correct).length,
  );
  return { ratings, practice };
}
const practiceBySector = {
  Technology: 3,
  Design: 0,
  Media: 2,
  Engineering: 0,
  Science: 1,
  Health: 3,
  Commerce: 1,
  Humanities: 2,
  Trades: 0,
  Environment: 3,
};
const subjectSectors = {
  mathscience: ['Technology', 'Science', 'Engineering'],
  biology: ['Health', 'Environment', 'Science'],
  commerce: ['Commerce'],
  arts: ['Humanities', 'Design', 'Media'],
  vocational: ['Trades'],
};
export function recommend(a) {
  const { ratings, practice } = profile(a);
  const words = [...new Set(a.goal.toLowerCase().match(/[a-z]{3,}/g) || [])];
  return catalog
    .map((c) => {
      const { terms, profile: target } = model[c.id];
      const weight = (word) => {
        const stem =
          word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
        if (!Object.hasOwn(terms, stem)) return 0;
        return terms[stem] + (c.title.toLowerCase().split(' ').includes(stem) ? 2 : 0);
      };
      const hits = words
        .filter(weight)
        .sort((x, y) => weight(y) - weight(x))
        .slice(0, 4);
      const evidence = hits.reduce((sum, w) => sum + weight(w), 0);
      const weights = target.map((v) => (v - 1) ** 2);
      const alignment = weights.map((w, i) => (w * (ratings[i] - 1)) / 4);
      const affinity = alignment.reduce((a, b) => a + b) / weights.reduce((a, b) => a + b);
      const best = alignment.indexOf(Math.max(...alignment));
      const skill = practiceBySector[c.sector];
      const related = subjectSectors[a.subjects]?.includes(c.sector);
      const score =
        65 * affinity +
        (15 * practice[skill]) / 3 +
        (related ? 5 : 0) +
        15 * (1 - Math.exp(-evidence / 4));
      const interest = affinity
        ? traits[best] + ' interests (' + ratings[best].toFixed(1) + '/5)'
        : 'Exploration option';
      const reason =
        interest +
        ' · ' +
        skills[skill].toLowerCase() +
        ' ' +
        practice[skill] +
        '/3.' +
        (hits.length ? ' Your goal overlaps with work involving ' + hits.join(', ') + '.' : '') +
        (related ? ' Builds on your subject background.' : '');
      const points = [
        65 * affinity,
        5 * practice[skill],
        related ? 5 : 0,
        15 * (1 - Math.exp(-evidence / 4)),
      ].map((x) => Math.round(x * 100) / 100);
      return { id: c.id, points, skill, score: Math.round(score * 100) / 100, reason };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
