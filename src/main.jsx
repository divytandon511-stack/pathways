import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {eligibility,dimensions} from '../server/domain.js';
import './style.css';
import {Access,Invitations,Recovery} from './Accounts.jsx';

const roles={STUDENT:'Student',COUNSELOR:'Counselor',SCHOOL_ADMIN:'School admin'};
const blank={grade:'before',subjects:'unknown'};
const prompts={building:'I enjoy assembling, testing or repairing physical things.',design:'I enjoy turning spatial ideas into diagrams or plans.',analysis:'I enjoy spotting patterns and explaining measurements.'};
const subjectOptions=[['unknown','Still exploring'],['mathscience','Mathematics and science'],['vocational','Vocational subject in this trade sector'],['other','Another combination']];
async function api(path,method='GET',body){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json','X-Pathways':'web'},body:body===undefined?undefined:JSON.stringify(body)});
  if(r.status===401&&!path.startsWith('auth/'))window.dispatchEvent(new Event('session-ended'));
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Request failed. Try again.');
  return r.status===204||r.status===201?null:r.json();
}
function Atlas({kind='cover'}){
  return <div aria-hidden="true" className={'atlas '+kind}><i/><i/><i/><i/><i/><i/><b/><em/></div>;
}
function Assessment({data,finish}){
  const [a,set]=useState(()=>{try{return JSON.parse(sessionStorage.getItem('draft-'+data.user.id))||data.assessment?.answers||blank}catch{return blank}});
  const [stage,go]=useState(0);
  const change=(k,v)=>{const next={...a,[k]:v};set(next);sessionStorage.setItem('draft-'+data.user.id,JSON.stringify(next))};
  const sections=['Interests','Practice','Background'];
  const options=(key,values)=> <div className="choices">{values.map(([v,label])=><button type="button" aria-pressed={a[key]===v} key={v} onClick={()=>change(key,v)}>{label}</button>)}</div>;
  const complete=stage===0?dimensions.every(k=>a[k]):stage===1?data.tasks.every(t=>a[t.key]!=null):true;
  return <section className="sheet"><small>Stage {stage+1} of 3</small><h2>{sections[stage]}</h2><p>This short exploration helps you choose careers to investigate. Your draft saves in this browser tab.</p>
  {stage===0&&dimensions.map(k=><fieldset key={k}><legend>{prompts[k]}</legend>{options(k,[1,2,3,4,5].map(v=>[v,String(v)]))}<small>1 · Little interest　 5 · Strong interest</small></fieldset>)}
  {stage===1&&data.tasks.map(t=><fieldset key={t.key}><legend>{t.question}</legend>{options(t.key,t.options.map((label,i)=>[i,label]))}</fieldset>)}
  {stage===2&&<><fieldset><legend>Academic stage</legend>{options('grade',[['before','Currently studying'],['passed','Passed Class 10'],['twelve','Passed Class 12']])}</fieldset><fieldset><legend>Subject background</legend>{options('subjects',subjectOptions)}</fieldset></>}
  <div className="actions">{stage>0&&<button onClick={()=>go(stage-1)}>Back</button>}<button disabled={!complete} className="primary" onClick={()=>stage<2?go(stage+1):finish(a)}>{stage===2?'Show my matches':'Continue'}</button></div></section>
}
function Roadmap({career,initial,back}){
  const [grade,setGrade]=useState(initial.grade),[subjects,setSubjects]=useState(initial.subjects);
  return <section className="sheet"><button onClick={back}>Back to careers</button><small className="tag">{career.sector}</small><h2>{career.title}</h2><p>{career.summary}</p><h3>Explore a subject scenario</h3>
  <div className="choices"><label>Academic stage <select value={grade} onChange={e=>setGrade(e.target.value)}><option value="before">Currently studying</option><option value="passed">Passed Class 10</option><option value="twelve">Passed Class 12</option></select></label><label>Subjects <select value={subjects} onChange={e=>setSubjects(e.target.value)}>{subjectOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
  <ol className="steps">{career.steps.map((s,i)=><li key={s}><strong>{s}</strong>{i===0&&<p>{eligibility(career,grade,subjects)}</p>}</li>)}</ol><a target="_blank" rel="noreferrer" href={career.source}>Read the official entry requirements ↗</a>{career.id==='software'&&<div className="outlook"><strong>International market context</strong><p>US software developer employment is projected to grow 10.2% from 2025 to 2035. Geography: United States. This figure is excluded from the fit score.</p><a href="https://www.bls.gov/emp/tables/occupational-projections-and-characteristics.htm" target="_blank" rel="noreferrer">Bureau of Labor Statistics projections ↗</a></div>}<p className="fine">Illustrative pathway. Confirm current admission details with the institute.</p></section>
}
function Compare({catalog,profile}){
  const [first,setFirst]=useState(catalog[0].id),[second,setSecond]=useState(catalog[1].id);
  return <section className="sheet"><h2>Compare two routes</h2><div className="compare">{[[first,setFirst,second],[second,setSecond,first]].map(([id,set,other],index)=>{
    const c=catalog.find(item=>item.id===id);
    return <div key={index}><label>Career {index+1} <select value={id} onChange={e=>set(e.target.value)}>{catalog.map(item=><option disabled={item.id===other} key={item.id} value={item.id}>{item.title}</option>)}</select></label><h3>{c.steps[1]}</h3><p>{eligibility(c,profile.grade,profile.subjects)}</p><p>{c.steps[3]}</p><a href={c.source} target="_blank" rel="noreferrer">Entry requirements ↗</a></div>
  })}</div></section>
}
function Studio({user,logout}){
  const staff=user.role==='COUNSELOR';
  const tabs=staff?['Mentorship']:user.role==='SCHOOL_ADMIN'?['School']:['Explore','Assessment','Mentorship'];
  const [data,setData]=useState(null),[tab,setTab]=useState(tabs[0]),[career,open]=useState(null),[err,error]=useState(''),[busy,lock]=useState(false),[reflection,setReflection]=useState(null),[analytics,setAnalytics]=useState(null),[filter,setFilter]=useState(false),[note,setNote]=useState({});
  async function load(){const fresh=await api('state');setData(fresh);if(user.role==='SCHOOL_ADMIN')setAnalytics(await api('school'))}
  useEffect(()=>{load().catch(e=>error(e.message))},[]);
  async function act(fn){if(busy)return;lock(true);error('');try{await fn();await load()}catch(e){error(e.message)}finally{lock(false)}}
  function navigate(t){setTab(t);open(null);error('')}
  const current=data?.catalog.find(c=>c.id===career);
  const rankings=data?.assessment?.results||[];
  const catalog=(data?.catalog||[]).filter(c=>!filter||data.saves.includes(c.id)).sort((a,b)=>rankings.findIndex(r=>r.id===a.id)-rankings.findIndex(r=>r.id===b.id));
  return <><header><div className="brand"><span>✳</span> Pathways</div><nav>{tabs.map(t=><button key={t} aria-current={tab===t?'page':undefined} onClick={()=>navigate(t)}>{t}</button>)}</nav><div className="identity"><small>{user.name} · {roles[user.role]}<br/>{user.school.name}</small><button onClick={()=>logout().catch(e=>error(e.message))}>Sign out</button></div></header><main>
  {err&&<aside role="alert">{err} <button onClick={()=>act(load)}>Refresh</button></aside>}
  {!data?<p>Opening your studio…</p>:<fieldset disabled={busy} className="workspace">
  {tab==='Explore'&&(current?<Roadmap career={current} initial={data.assessment?.answers||blank} back={()=>open(null)}/>:<>
  <section className="hero"><div><small>STUDENT CAREER STUDIO</small><h1>Where will your<br/><i>interests take you?</i></h1><p>Explore hands-on careers, compare training routes and plan your next conversation.</p><button className="primary" onClick={()=>navigate('Assessment')}>{data.assessment?'Revisit assessment':'Start your assessment'}　↗</button></div><Atlas/></section>
  <div className="sectionhead"><h2>{rankings.length?'Your career matches':'Career field guide'}</h2><button aria-pressed={filter} onClick={()=>setFilter(!filter)}>{filter?'Show all careers':'Saved careers · '+data.saves.length}</button></div>
  <div className="cards">{catalog.map(c=><article key={c.id}><Atlas kind={c.id}/><div className="body"><small>{c.sector}</small><h3>{c.title}</h3><p>{c.summary}</p>{rankings.length>0&&<p className="reason">{rankings.find(r=>r.id===c.id)?.reason}</p>}<div className="actions"><button onClick={()=>open(c.id)}>View roadmap</button><button aria-pressed={data.saves.includes(c.id)} onClick={()=>act(()=>api('saves/'+c.id,'PUT',{saved:!data.saves.includes(c.id)}))}>{data.saves.includes(c.id)?'Saved ✓':'Save'}</button></div></div></article>)}</div>
  {!catalog.length&&<p>Save a career from the field guide to find it here.</p>}
  <Compare catalog={data.catalog} profile={data.assessment?.answers||blank}/>{rankings.length>0&&<section className="sheet"><h3>Prepare for your session</h3><button onClick={()=>act(async()=>setReflection(await api('reflection','POST')))}>Get a reflection question</button>{reflection&&<p>{reflection.question} <small>· {reflection.mode}</small></p>}</section>}</>)}
  {tab==='Assessment'&&<Assessment data={data} finish={a=>act(async()=>{await api('assessment','POST',a);setReflection(null);setFilter(false);navigate('Explore')})}/>}
  {tab==='Mentorship'&&<section className="sheet"><small>MENTORSHIP</small><h2>{staff?'Counselor agenda':'Book a conversation'}</h2><p>30-minute sessions · India Standard Time · school counseling</p>{staff&&<form className="memberform" onSubmit={e=>{e.preventDefault();const time=new FormData(e.currentTarget).get('start');act(()=>api('slots','POST',{starts:new Date(time+'+05:30').toISOString()}))}}><label>Session start (IST, on the hour or half hour)<input name="start" type="datetime-local" step="1800" required/></label><button>Publish slot</button></form>}
  {data.slots.map(s=><div className="row" key={s.id}><div><strong>{staff?(s.student||"Open slot"):s.advisor}</strong><p>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(s.starts))} IST</p>{s.booked&&s.logs.map(n=><p key={n.id}>Session note · {n.text}</p>)}</div>
  {staff?(s.booked&&<form onSubmit={e=>{e.preventDefault();act(async()=>{await api('slots/'+s.id+'/notes','POST',{text:note[s.id]});setNote({...note,[s.id]:''})})}}><input required maxLength={600} aria-label="Shared session note" placeholder="Agreed next step" value={note[s.id]||''} onChange={e=>setNote({...note,[s.id]:e.target.value})}/><button>Save note</button></form>):new Date(s.starts)>new Date()&&<button onClick={()=>act(()=>api('slots/'+s.id,'PATCH',{booked:!s.booked}))}>{s.booked?'Cancel booking':'Book slot'}</button>}</div>)}
  {!data.slots.length&&<p>{staff?"Publish your first slot to open bookings.":"Your school has no available sessions yet."}</p>}</section>}
  {tab==='School'&&analytics&&<section className="sheet"><small>SCHOOL WORKSPACE</small><h2>Guidance overview</h2><p>Student activity at {user.school.name}.</p><div className="metrics">{[[analytics.runs,'Completed assessments'],[analytics.bookings,'Booked sessions'],[analytics.preferences.reduce((n,p)=>n+p._count,0),'Saved careers']].map(([v,k])=><div key={k}><b>{v}</b>{k}</div>)}</div><h3>Career preferences</h3>{analytics.preferences.length?analytics.preferences.map(p=><p key={p.careerId}>{data.catalog.find(c=>c.id===p.careerId)?.title} · {p._count} save</p>):<p>Saved careers will appear here.</p>}<h3>Practice areas to revisit</h3>{analytics.practice.map(p=><div className="row" key={p.dimension}><strong>{p.dimension}</strong><span>{p.revisit} of {analytics.runs} attempts</span></div>)}</section>}
  {tab==='School'&&<Invitations api={api}/>}
  </fieldset>}</main></>
}
function App(){
  const [user,setUser]=useState(undefined),[failure,setFailure]=useState('');
  const [fragment,setFragment]=useState(location.hash);
  useEffect(()=>{
    const update=()=>setFragment(location.hash);
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);
  const params=new URLSearchParams(fragment.slice(1));
  const token=params.get('invite');
  const reset=params.get('reset');
  async function restore(){
    setFailure('');
    try{
      const response=await fetch('/api/auth/me');
      if(response.status===401)setUser(null);
      else if(response.ok)setUser(await response.json());
      else throw Error();
    }catch{setFailure('Could not connect to Pathways.')}
  }
  useEffect(()=>{restore();const ended=()=>setUser(null);window.addEventListener('session-ended',ended);return()=>window.removeEventListener('session-ended',ended)},[]);
  async function logout(){await api('auth/logout','POST');sessionStorage.removeItem('draft-'+user.id);setUser(null)}
  if(reset||fragment==='#forgot')return <Recovery key={fragment} api={api} token={reset}/>;
  if(failure)return <main role="alert">{failure} <button onClick={restore}>Retry</button></main>;
  if(user===undefined)return <main>Opening Pathways…</main>;
  if(user&&token)return <main className="sheet"><h2>School invitation</h2><p>You are signed in as {user.email}. Sign out to accept this invitation.</p><button onClick={()=>logout().catch(e=>setFailure(e.message))}>Sign out</button> <button onClick={()=>{history.replaceState(null,'',location.pathname);setFragment('');setUser({...user})}}>Continue to my workspace</button></main>;
  return user?<Studio key={user.id} user={user} logout={logout}/>:<Access api={api} token={token} onLogin={account=>{setFragment('');setUser(account)}}/>;
}
createRoot(document.getElementById('root')).render(<App/>);
