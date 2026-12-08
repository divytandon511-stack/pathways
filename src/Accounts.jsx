import React,{useState} from 'react';

export function Access({api,onLogin,token}){
  const [mode,setMode]=useState(token?'join':'login');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);setError('');
    try{
      if(mode==='join')fields.invitation=token;
      const user=await api('auth/'+(mode==='login'?'login':'register'),'POST',fields);
      history.replaceState(null,'',location.pathname);
      onLogin(user);
    }catch(err){setError(err.message)}finally{setBusy(false)}
  }
  return <><header><div className="brand"><span>✳</span> Pathways</div></header><main><section className="sheet access"><small>PATHWAYS CAREER STUDIO</small><h1>{mode==='join'?'Join your school':mode==='create'?'Create a school workspace':'Welcome back'}</h1><p>{mode==='join'?'Use the email address on your invitation.':mode==='create'?'You will administer a new school workspace and invite its members.':'Sign in to your school workspace.'}</p><form key={mode} onSubmit={submit}>
  {mode!=='login'&&<label>Your name<input name="name" autoComplete="name" maxLength="100" required/></label>}
  {mode==='create'&&<label>School name<input name="schoolName" autoComplete="organization" maxLength="150" required/></label>}
  <label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input type="password" name="password" minLength={mode==='login'?1:12} maxLength="256" autoComplete={mode==='login'?'current-password':'new-password'} required/></label>{mode!=='login'&&<small>Use at least 12 characters.</small>}
  {error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy}>{mode==='login'?'Sign in':mode==='join'?'Accept invitation':'Create school'}</button></form><button disabled={busy} onClick={()=>{setMode(mode==='login'?(token?'join':'create'):'login');setError('')}}>{mode==='login'?(token?'Accept invitation':'Create a school workspace'):'Back to sign in'}</button></section></main></>
}
export function Invitations({api}){
  const [link,setLink]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault();setError('');setLink('');setBusy(true);
    try{const result=await api('invitations','POST',Object.fromEntries(new FormData(e.currentTarget)));setLink(location.origin+location.pathname+'#invite='+result.token)}catch(err){setError(err.message)}finally{setBusy(false)}
  }
  return <section className="sheet"><h2>Invite a school member</h2><form className="memberform" onSubmit={submit}><label>Email<input type="email" name="email" required/></label><label>Role<select name="role"><option value="STUDENT">Student</option><option value="COUNSELOR">Counselor</option><option value="SCHOOL_ADMIN">School admin</option></select></label><button disabled={busy}>Create invitation</button></form>{error&&<p role="alert">{error}</p>}{link&&<label>Share this single-use link privately. It expires in 48 hours.<input aria-label="Invitation link" readOnly value={link} onFocus={e=>e.target.select()}/></label>}</section>
}
