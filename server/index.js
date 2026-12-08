import 'dotenv/config';
import express from 'express';
import {PrismaClient} from '@prisma/client';
import {accounts,role} from './accounts.js';
import {meetings,schedule} from './meetings.js';
import {careers,rank,valid,tasks} from './domain.js';
const db=new PrismaClient();
for(const c of careers) await db.career.upsert({where:{id:c.id},create:c,update:c});
const app=express();
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.get('/healthz',async(_req,res)=>{
  await db.$queryRaw`SELECT 1`;
  res.sendStatus(200);
});
app.use(express.json({limit:'24kb'}));
accounts(app,db);
meetings(app,db);
app.get('/api/state',async(req,res)=>{
  const where={workspaceId:req.workspace};
  const [catalog,assessment,saves,slots,count]=await Promise.all([
    db.career.findMany({orderBy:{id:'asc'}}),db.assessment.findFirst({where,orderBy:{createdAt:'desc'}}),
    db.saved.findMany({where}),schedule(db,req.user),db.assessment.count({where})]);
  res.json({user:req.user,catalog,assessment,saves:saves.map(s=>s.careerId),slots,count,tasks:tasks.map(({correct,...q})=>q)});
});
app.post('/api/assessment',role('STUDENT'),async(req,res)=>{
  if(!valid(req.body)) return res.status(422).json({error:'Complete each stage before submitting.'});
  const answers=Object.fromEntries(['building','design','analysis','scale','sequence','pattern','subjects','grade'].map(k=>[k,req.body[k]]));
  await db.assessment.create({data:{workspaceId:req.workspace,answers,results:rank(answers,careers)}});
  res.sendStatus(201);
});
app.put('/api/saves/:id',role('STUDENT'),async(req,res)=>{
  if(!careers.some(c=>c.id===req.params.id)||typeof req.body.saved!=='boolean') return res.sendStatus(400);
  const key={workspaceId:req.workspace,careerId:req.params.id};
  if(req.body.saved) await db.saved.upsert({where:{workspaceId_careerId:key},create:key,update:{}});
  else await db.saved.deleteMany({where:key});
  res.sendStatus(204);
});
app.get('/api/school',role('SCHOOL_ADMIN'),async(req,res)=>{
  const scope={workspace:{account:{schoolId:req.user.schoolId,role:'STUDENT'}}};
  const [preferences,runs,bookings]=await Promise.all([db.saved.groupBy({by:['careerId'],where:scope,_count:true}),db.assessment.findMany({where:scope,select:{answers:true}}),db.reservation.count({where:{active:true,student:{schoolId:req.user.schoolId}}})]);
  res.json({preferences,runs:runs.length,bookings,practice:tasks.map(t=>({dimension:t.dimension,revisit:runs.filter(r=>r.answers[t.key]!==t.correct).length}))});
});
app.post('/api/reflection',role('STUDENT'),async(req,res)=>{
  const a=await db.assessment.findFirst({where:{workspaceId:req.workspace},orderBy:{createdAt:'desc'}});
  if(!a)return res.sendStatus(409);
  const top=a.results[0],career=careers.find(c=>c.id===top.id);
  const fallback={question:'Which part of '+career.title.toLowerCase()+' work could I try before choosing a course?',mode:'Guided prompt'};
  if(!process.env.GEMINI_API_KEY)return res.json(fallback);
  try{
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_MODEL||'gemini-2.5-flash')+':generateContent',{method:'POST',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:'Write one short question a school student could ask a counselor to explore '+career.title+'. Avoid eligibility claims. Evidence: '+top.reason}]}],generationConfig:{responseMimeType:'application/json',responseSchema:{type:'OBJECT',properties:{question:{type:'STRING'}},required:['question']}}})});
    if(!response.ok)throw Error();const payload=await response.json();const {question}=JSON.parse(payload.candidates[0].content.parts[0].text);
    if(typeof question!=='string'||question.length>300||!question.trim())throw Error();res.json({question,mode:'AI reflection'});
  }catch{res.json(fallback);}
});
app.use('/api',(_req,res)=>res.sendStatus(404));
app.use(express.static('dist'));
app.use((err,req,res,next)=>{if(err.code==='P2002')return res.status(409).json({error:'This account, time slot or booking already exists.'});console.error(err.name);res.status(500).json({error:'Unable to complete this request.'})});
app.listen(Number(process.env.PORT||3100),process.env.HOST || (process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1'),()=>console.log('Pathways ready on port '+(process.env.PORT||3100)));
