import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';

const derive = promisify(scrypt);
const digest = token => createHash('sha256').update(token).digest('hex');
const day = 86_400_000;
const cookieName = 'pathways_session';
const cookieOptions = {httpOnly:true, sameSite:'strict', path:'/', secure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production'};
const publicFields = {id:true, name:true, email:true, role:true, schoolId:true, workspaceId:true, school:{select:{name:true}}};
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const hash = async (password, salt) => (await derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024})).toString('hex');
export const role = (...roles) => (req,res,next) => roles.includes(req.user.role) ? next() : res.status(403).json({error:'Your account does not have access to this action.'});

export function accounts(app, db) {
  const limiter = rateLimit({windowMs:15*60*1000,limit:25,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many attempts. Try again in 15 minutes.'}});
  const tokenOf = req => req.headers.cookie?.match(/(?:^|; )pathways_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  async function signIn(req,res,user){
    const token = randomBytes(32).toString('hex');
    const previous = tokenOf(req);
    await db.$transaction(async tx=>{
      if(previous) await tx.loginSession.deleteMany({where:{digest:digest(previous)}});
      await tx.loginSession.create({data:{digest:digest(token),accountId:user.id,expires:new Date(Date.now()+7*day)}});
    });
    res.cookie(cookieName,token,{...cookieOptions,maxAge:7*day}).json(user);
  }
  app.use('/api',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.method!=='GET' && req.headers['x-pathways']!=='web') return res.sendStatus(403);
    next();
  });
  app.post('/api/auth/login',limiter,async(req,res)=>{
    const {email,password}=req.body??{};
    if(typeof password!=='string'||password.length>256)return res.status(400).json({error:'Enter your email and password.'});
    const account=await db.account.findUnique({where:{email:normalize(email)},select:{...publicFields,passwordHash:true}});
    const [salt,expected]=(account?.passwordHash||('0'.repeat(32)+':'+'0'.repeat(128))).split(':');
    const ok=timingSafeEqual(Buffer.from(await hash(password,salt),'hex'),Buffer.from(expected,'hex'));
    if(!account||!ok)return res.status(401).json({error:'Email or password is incorrect.'});
    const {passwordHash,...user}=account;
    await signIn(req,res,user);
  });
  app.post('/api/auth/register',limiter,async(req,res)=>{
    const {password,invitation}=req.body??{};
    const email=normalize(req.body?.email);
    const name=typeof req.body?.name==='string'?req.body.name.trim():'';
    const schoolName=typeof req.body?.schoolName==='string'?req.body.schoolName.trim():'';
    if(!validEmail(email)||!name||name.length>100||typeof password!=='string'||password.length<12||password.length>256||
       (invitation?!/^[a-f0-9]{64}$/.test(invitation):(!schoolName||schoolName.length>150)))
      return res.status(422).json({error:'Check the form. Use a password of 12–256 characters.'});
    const salt=randomBytes(16).toString('hex');
    const passwordHash=salt+':'+await hash(password,salt);
    const user=await db.$transaction(async tx=>{
      let schoolId, assignedRole;
      if(invitation){
        const where={digest:digest(invitation),email,expires:{gt:new Date()}};
        const invite=await tx.invitation.findFirst({where});
        if(!invite||!(await tx.invitation.deleteMany({where})).count)return null;
        schoolId=invite.schoolId;assignedRole=invite.role;
      }else{
        schoolId=(await tx.school.create({data:{name:schoolName}})).id;
        assignedRole='SCHOOL_ADMIN';
      }
      return tx.account.create({data:{name,email,passwordHash,role:assignedRole,school:{connect:{id:schoolId}},workspace:{create:{id:randomBytes(32).toString('hex')}}},select:publicFields});
    });
    if(!user)return res.status(400).json({error:'Invitation is invalid, expired, already used, or for another email.'});
    await signIn(req,res,user);
  });
  app.use('/api',async(req,res,next)=>{
    const token=tokenOf(req);
    const session=token&&await db.loginSession.findFirst({where:{digest:digest(token),expires:{gt:new Date()}},select:{account:{select:publicFields}}});
    if(!session)return res.status(401).json({error:'Sign in to continue.'});
    req.user=session.account;req.workspace=req.user.workspaceId;next();
  });
  app.get('/api/auth/me',(req,res)=>res.json(req.user));
  app.post('/api/auth/logout',async(req,res)=>{
    await db.loginSession.deleteMany({where:{digest:digest(tokenOf(req))}});
    res.clearCookie(cookieName,cookieOptions).sendStatus(204);
  });
  app.post('/api/invitations',role('SCHOOL_ADMIN'),async(req,res)=>{
    const email=normalize(req.body?.email), assignedRole=req.body?.role;
    if(!validEmail(email)||!['STUDENT','COUNSELOR','SCHOOL_ADMIN'].includes(assignedRole))return res.status(422).json({error:'Choose an email and a valid role.'});
    const token=randomBytes(32).toString('hex');
    await db.$transaction(async tx=>{
      await tx.invitation.deleteMany({where:{schoolId:req.user.schoolId,email}});
      await tx.invitation.create({data:{email,role:assignedRole,schoolId:req.user.schoolId,digest:digest(token),expires:new Date(Date.now()+2*day)}});
    });
    res.json({token});
  });
}
