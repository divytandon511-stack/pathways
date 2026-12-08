import {role} from './accounts.js';
export async function schedule(db,user){
  if(user.role==='SCHOOL_ADMIN')return [];
  const staff=user.role==='COUNSELOR';
  const slots=await db.appointment.findMany({where:staff?{counselorId:user.id}:{counselor:{schoolId:user.schoolId},OR:[{starts:{gt:new Date()},reservations:{none:{active:true}}},{reservations:{some:{studentId:user.id,active:true}}}]},
    include:{counselor:{select:{name:true}},reservations:{where:{active:true,...(staff?{}:{studentId:user.id})},include:{student:{select:{name:true}},notes:{orderBy:{createdAt:'asc'}}}}},orderBy:{starts:'asc'}});
  return slots.map(s=>({id:s.id,starts:s.starts,advisor:s.counselor.name,student:s.reservations[0]?.student.name,booked:!!s.reservations.length,logs:s.reservations[0]?.notes.map(n=>({id:n.id,text:n.text}))||[]}));
}
export function meetings(app,db){
  app.post('/api/slots',role('COUNSELOR'),async(req,res)=>{
    const starts=new Date(req.body.starts);
    if(!Number.isFinite(+starts)||starts<=new Date()||+starts%1800000!==0)return res.status(422).json({error:'Select a future half-hour starting at :00 or :30.'});
    await db.appointment.create({data:{starts,counselorId:req.user.id}});res.sendStatus(201);
  });
  app.patch('/api/slots/:id',role('STUDENT'),async(req,res)=>{
    const booked=req.body?.booked;
    if(typeof booked!=='boolean')return res.sendStatus(422);
    const ok=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id=${req.user.id} FOR UPDATE`;
      const appointment=await tx.appointment.findFirst({where:{id:req.params.id,counselor:{schoolId:req.user.schoolId},starts:{gt:new Date()}}});
      if(!appointment)return false;
      if(!booked)return !!(await tx.reservation.updateMany({where:{appointmentId:appointment.id,studentId:req.user.id,active:true},data:{active:false}})).count;
      const overlap=await tx.reservation.count({where:{studentId:req.user.id,active:true,appointment:{starts:appointment.starts}}});
      if(overlap)return false;
      await tx.reservation.create({data:{appointmentId:appointment.id,studentId:req.user.id}});return true;
    });
    if(!ok)return res.status(409).json({error:'This appointment is unavailable or conflicts with your schedule.'});
    res.sendStatus(204);
  });
  app.post('/api/slots/:id/notes',role('COUNSELOR'),async(req,res)=>{
    const text=typeof req.body?.text==='string'?req.body.text.trim():'';
    if(!text||text.length>600)return res.sendStatus(422);
    const booking=await db.reservation.findFirst({where:{appointmentId:req.params.id,active:true,appointment:{counselorId:req.user.id}}});
    if(!booking)return res.sendStatus(404);
    await db.meetingNote.create({data:{reservationId:booking.id,text}});res.sendStatus(201);
  });
}
