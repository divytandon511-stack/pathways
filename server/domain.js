export const careers = [
  {id:'software',title:'Software developer',sector:'Computing & IT',summary:'Design and test applications that solve everyday problems.',dimension:'analysis',source:'https://www.ignou.ac.in/viewFile/services/common_prospectus/common-prospectus-july-2026-V-L-1-1.pdf#page=44',subjectRule:'degree',steps:['Check Class 12 or equivalent qualification','Explore the IGNOU Bachelor of Computer Applications','Build and test an application with real users','Explore junior developer roles']},

  {id:'electronics',title:'Electronics technician',sector:'Electronics & hardware',summary:'Trace a fault, test a circuit and bring a device back to life.',dimension:'building',source:'https://dgt.gov.in/en/node/4878',subjectRule:'science',steps:['Check Class 10 entry subjects','Explore Electronics Mechanic training under CTS','Ask a training institute about practical placements','Explore junior electronics service roles']},
  {id:'drafting',title:'Civil draughtsperson',sector:'Built environment',summary:'Turn plans and measurements into drawings that people can build from.',dimension:'design',source:'https://dgt.gov.in/en/node/4874',subjectRule:'general',steps:['Check Class 10 completion','Explore Draughtsman (Civil) training under CTS','Build a portfolio of scaled drawings','Explore junior drafting roles']},
  {id:'instruments',title:'Instrumentation technician',sector:'Industrial systems',summary:'Measure, calibrate and troubleshoot the instruments behind production lines.',dimension:'analysis',source:'https://dgt.gov.in/en/node/1061',subjectRule:'science',steps:['Check Class 10 entry subjects','Explore Instrument Mechanic training under CTS','Practise recording and interpreting measurements','Explore instrumentation maintenance roles']}
];
export const dimensions=['building','design','analysis'];
export const tasks=[
  {key:'sequence',dimension:'building',question:'A device needs power before its sensor can be tested. Which step comes first?',options:['Check the power supply','Replace the sensor','Record a final result'],correct:0},
  {key:'scale',dimension:'design',question:'A wall is 4 m long. On a 1:100 drawing, how long should it be?',options:['40 cm','4 cm','0.4 cm'],correct:1},
  {key:'pattern',dimension:'analysis',question:'A meter reads 3, 6, 12, 24. If the pattern continues, what comes next?',options:['30','36','48'],correct:2}
];
export function valid(a) {
  return a && dimensions.every(k=>Number.isInteger(a[k]) && a[k]>=1 && a[k]<=5)
    && tasks.every(t=>Number.isInteger(a[t.key]) && a[t.key]>=0 && a[t.key]<3)
    && ['before','passed','twelve'].includes(a.grade) && ['mathscience','vocational','other','unknown'].includes(a.subjects);
}
export function rank(a,catalog) {
  return catalog.map(c=>{
    const t=tasks.find(q=>q.dimension===c.dimension);
    const correct=a[t.key]===t.correct;
    const score=Math.round(75*(a[c.dimension]-1)/4+25*Number(correct));
    return {id:c.id,score,reason:`You rated ${c.dimension} ${a[c.dimension]}/5. ${correct?'You solved':'You can revisit'} the related practice exercise.`};
  }).sort((x,y)=>y.score-x.score || x.id.localeCompare(y.id));
}
export function eligibility(c,grade,subjects){
  if(c.subjectRule==='degree') return grade==='twelve'?'Listed Class 12 route matches':'Future step · complete Class 12 or review the equivalent diploma route';
  if(grade==='before') return 'Future step · complete Class 10';
  if(c.subjectRule==='general' || ['mathscience','vocational'].includes(subjects)) return 'Listed academic route matches';
  return subjects==='other'?'Ask about an equivalent qualification':'Subject information needed';
}
