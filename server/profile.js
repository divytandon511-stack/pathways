export const traits = ['Practical', 'Investigative', 'Creative', 'Social', 'Enterprising', 'Organised'];
export const interests = [
  'Build a working model from a sketch',
  'Find the reason behind a surprising result',
  'Invent a visual style for an event',
  'Help someone understand a difficult topic',
  'Pitch an idea to a group',
  'Keep track of supplies for a busy team',
  'Use tools to fix everyday objects',
  'Study patterns in a large set of observations',
  'Write a story or make a short film',
  'Listen to someone and help them plan their next step',
  'Lead a project with a deadline',
  'Check a report for small inconsistencies',
  'Spend time working outdoors or in a workshop',
  'Compare explanations by running a fair experiment',
  'Sketch several original solutions to a problem',
  'Organise an activity that includes quieter classmates',
  'Negotiate priorities when a team has limited resources',
  'Turn a complicated process into a clear checklist',
];
export const grades = [
  ['before', 'Studying up to Class 10'],
  ['passed', 'Passed Class 10'],
  ['twelve', 'Passed Class 12'],
];
export const subjects = [
  ['unknown', 'Still exploring'],
  ['mathscience', 'Maths and science'],
  ['biology', 'Biology and science'],
  ['commerce', 'Commerce'],
  ['arts', 'Humanities or arts'],
  ['vocational', 'Related vocational subject'],
  ['other', 'Another combination'],
];
export const skills = [
  'Spatial reasoning',
  'Numerical reasoning',
  'Verbal reasoning',
  'Logical reasoning',
];
export function eligibility(c, grade, subject) {
  if (c.subjectRule === 'degree')
    return grade === 'twelve'
      ? 'Listed Class 12 route matches your stage. Verify course requirements.'
      : 'Future step · complete Class 12 or review an equivalent diploma route.';
  if (grade === 'before')
    return 'Future step · compare subject choices and entry requirements before applying.';
  if (c.subjectRule === 'science' && subject === 'unknown')
    return 'Subject information needed. Check the trade’s requirements.';
  if (c.sector === 'Trades')
    return 'Check the trade listing for minimum class, subjects and workshop requirements.';
  if (grade === 'passed') return 'Plan your Class 11–12 subjects or compare an eligible diploma route.';
  return (
    'Review the programme’s required subjects against your ' +
    (subjects.find(([k]) => k === subject)?.[1].toLowerCase() || 'current') +
    ' background.'
  );
}
