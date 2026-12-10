import {defaults, validConfig, slotsFor, lessonData, dohaDay, need, lessonSlots, startsThatFit, validateDuration} from './config.js';
import {calendarSetup,withSavedCalendar} from './icloud.js';
import {addressForPin} from './address.js';
import {available,exists,insertEvent} from './calendar.js';
import {HOUR} from '../public/duration.js';
import {whatsappLink, whatsappNumber, requestText} from '../public/whatsapp.js';
const calendarReady=env=>!!env.DB && !!env.ICLOUD_USER && !!env.ICLOUD_APP_PASSWORD && !!env.ICLOUD_CALENDAR_URL && env.TUTOR_KEY?.length>=32;
const tutorNumber=(env,catalog)=>whatsappNumber(catalog.tutorPhone ?? env.TUTOR_WHATSAPP);
const ready=(env,catalog)=>Boolean(env.DB && env.TUTOR_KEY?.length>=32 && tutorNumber(env,catalog));
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
async function config(db) {
  const row=db && await db.prepare('SELECT value,revision FROM settings WHERE id=1').first();
  return row?{catalog:JSON.parse(row.value),revision:row.revision}:{catalog:defaults,revision:0};
}
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))}
async function tutor(req,env){
  const header=req.headers.get('authorization')||'';
  need(env.TUTOR_KEY?.length>=32 && header.startsWith('Bearer '),'Open your private tutor bookmark.',403);
  const [a,b]=await Promise.all([digest(header.slice(7)),digest(env.TUTOR_KEY)]);
  let diff=0;for(let i=0;i<a.length;i++) diff|=a[i]^b[i];
  need(diff===0,'Open your private tutor bookmark.',403);
}
// Legacy booking snapshots without a duration occupy one hour.
const heldEnd = "slot + COALESCE(json_extract(data,'$.duration'),1) * " + HOUR;
const overlapsHeld = "status IN ('approving','confirmed') AND slot < ? AND " + heldEnd + " > ?";

const overlapsBlock = 'start < ? AND end > ?';
const noBlock = 'NOT EXISTS (SELECT 1 FROM calendar_blocks WHERE '+overlapsBlock+')';

async function freeSlots(env,possible){
  if(!possible.length) return [];
  const {results}=await env.DB.prepare('SELECT slot AS start, '+heldEnd+' AS end FROM bookings WHERE '+overlapsHeld+
    ' UNION ALL SELECT start,end FROM calendar_blocks WHERE '+overlapsBlock)
    .bind(possible.at(-1)+HOUR,possible[0],possible.at(-1)+HOUR,possible[0]).all();
  const open=possible.filter(t=>!results.some(r=>r.start<t+HOUR && r.end>t));
  return calendarReady(env)?available(env,open):open;
}

async function tutorWeek(db,day){
  need(/^\d{4}-\d\d-\d\d$/.test(day),'Choose a date.');
  const start=Date.parse(day+'T00:00:00+03:00');
  need(Number.isFinite(start) && dohaDay(start)===day,'Choose a valid date.');
  const end=start+7*24*HOUR;
  const query="SELECT id,slot AS start,"+heldEnd+" AS end,'lesson' AS kind,json_extract(data,'$.name') AS label,json_extract(data,'$.subject') AS subject,json_extract(data,'$.format') AS format FROM bookings WHERE status='confirmed' AND slot < ? AND "+heldEnd+
    " > ? UNION ALL SELECT id,start,end,'block',label,NULL,NULL FROM calendar_blocks WHERE "+overlapsBlock+" ORDER BY start";
  const {results}=await db.prepare(query).bind(end,start,end,start).all();
  return {entries:results};
}

async function editBlock(db,b){
  if(b.action==='remove'){
    need(typeof b.id==='string','Choose a block.');
    await db.prepare('DELETE FROM calendar_blocks WHERE id=?').bind(b.id).run();
    return;
  }
  need(b.action==='add','Choose a calendar action.');
  const {start,end}=b;
  need(Number.isSafeInteger(start) && Number.isSafeInteger(end) && end>Math.max(Date.now(),start) &&
    end-start<=24*HOUR && start%60000===0 && end%60000===0,'Choose a valid time range of up to one day.');
  need(typeof b.label==='string' && b.label.trim().length<=80,'Use a label of up to 80 characters.');
  const result=await db.prepare('INSERT INTO calendar_blocks(id,start,end,label) SELECT ?,?,?,? WHERE '+noBlock+
    ' AND NOT EXISTS (SELECT 1 FROM bookings WHERE '+overlapsHeld+')')
    .bind(crypto.randomUUID(),start,end,b.label.trim()||'Unavailable',end,start,end,start).run();
  need(result.meta.changes,'This overlaps a lesson or another block.',409);
}
async function saveDecision(db,row,status,data){
  const before=status==='confirmed'?'approving':'pending';
  const change=await db.prepare('UPDATE bookings SET status=?,data=? WHERE id=? AND status=?')
    .bind(status,JSON.stringify(data),row.id,before).run();
  need(change.meta.changes || (await db.prepare('SELECT status FROM bookings WHERE id=?').bind(row.id).first()).status===status,'The request has changed. Refresh the list.',409);
}
async function decide(env,id,action,quote) {
  const db=env.DB, row=await db.prepare('SELECT * FROM bookings WHERE id=?').bind(id).first();
  need(row,'Request not found.',404);
  const data=JSON.parse(row.data);
  if(action==='decline'){
    need(row.status==='pending','Only pending requests can be declined.',409);
    await saveDecision(db,row,'declined',data);return;
  }
  need(action==='approve' && ['pending','approving'].includes(row.status),'This request has already been decided.',409);
  const recovering=row.status==='approving';
  const duration=data.duration??1;
  const requested=lessonSlots(row.slot,duration);
  if(!recovering){
    need(row.slot>Date.now(),'This time has passed. Decline this request.',409);
    if(data.rate===null){
      need(typeof quote==='number' && Number.isFinite(quote) && quote>0 && quote<=10000,'Enter the agreed hourly quote before confirming.');
      data.rate=quote;
    }
    const lock=await db.prepare("UPDATE OR IGNORE bookings SET status='approving',data=? WHERE id=? AND status='pending' AND NOT EXISTS (SELECT 1 FROM bookings WHERE "+overlapsHeld+") AND "+noBlock)
      .bind(JSON.stringify(data),id,row.slot+duration*HOUR,row.slot,row.slot+duration*HOUR,row.slot).run();
    need(lock.meta.changes,'This time is already booked or blocked.',409);
  }
  const external=calendarReady(env);
  if(!recovering || !external || !await exists(env,id)){
    const {catalog}=await config(db);
    const day=dohaDay(row.slot);
    const eligible=row.slot>Date.now() && startsThatFit(slotsFor(day,catalog),duration).includes(row.slot);
    if(!eligible || (external && (await available(env,requested)).length!==duration)) {
      await db.prepare("UPDATE bookings SET status='pending' WHERE id=? AND status='approving'").bind(id).run();
      need(false,'This time is now blocked. Choose another time with the student or decline the request.',409);
    }
    if(external)await insertEvent(env,row,data);
  }
  await saveDecision(db,row,'confirmed',data);
}
async function submit(req,env,b) {
  const {catalog}=await config(env.DB);
  need(ready(env,catalog),'Live booking is not open yet.',503);
  need(typeof b.id==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.id),'Invalid request reference.');
  const db=env.DB,data=lessonData(b,catalog);
  const slot=b.slot;
  need(Number.isSafeInteger(slot),'Choose an available time.');
  const key=Array.from(await digest(env.TUTOR_KEY+'|'+(req.headers.get('cf-connecting-ip')||'local')+'|'+data.phone),x=>x.toString(16).padStart(2,'0')).join('');
  const old=await db.prepare('SELECT fingerprint,slot,data FROM bookings WHERE id=?').bind(b.id).first();
  const draftFor=row=>whatsappLink(tutorNumber(env,catalog),requestText(b.id,row.slot,JSON.parse(row.data)));
  const sameRequest=row=>{
    const previous=JSON.parse(row.data);
    return row.fingerprint===key && row.slot===slot && (previous.duration??1)===data.duration &&
      Boolean(previous.pin)===Boolean(data.pin);
  };
  if(old){
    need(sameRequest(old),'Please start a new request.',409);
    return draftFor(old);
  }
  const requested=lessonSlots(slot,data.duration);
  need(startsThatFit(slotsFor(dohaDay(slot),catalog),data.duration).includes(slot) &&
    (await freeSlots(env,requested)).length===data.duration,'The full lesson is no longer available at this time.',409);
  const now=Date.now(), cutoff=now-3600000;
  await db.prepare("INSERT OR IGNORE INTO bookings(id,slot,status,data,created,fingerprint) SELECT ?,?,'pending',?,?,? WHERE (SELECT count(*) FROM bookings WHERE fingerprint=? AND created>?)<6")
    .bind(b.id,slot,JSON.stringify(data),now,key,key,cutoff).run();
  const row=await db.prepare('SELECT fingerprint,slot,data FROM bookings WHERE id=?').bind(b.id).first();
  need(row,'Too many requests. Please try again later.',429);
  need(sameRequest(row),'Please start a new request.',409);
  return draftFor(row);
}
export async function api(req,env) {
 try {
  const url=new URL(req.url),p=url.pathname,method=req.method, db=env.DB;
  let b;
  if(method==='POST'){
    need(!req.headers.get('origin') || req.headers.get('origin')===url.origin,'Origin mismatch.',403);
    need(req.headers.get('content-type')?.startsWith('application/json'),'JSON required.',415);
    const raw=await req.text();need(raw.length<=65536,'Request too large.',413);
    try{b=JSON.parse(raw)}catch{need(false,'Invalid request.')}
    need(b && typeof b==='object','Invalid request.');
  }
  if(p.startsWith('/api/tutor/')) {await tutor(req,env);need(db,'Booking storage is unavailable.',503);}
  if(p==='/api/address' && method==='POST')return json(await addressForPin(b.pin));
  if(p==='/api/tutor/calendar' && method==='POST'){
    need(b.action==='list' || b.action==='connect','Choose a calendar setup action.');
    return json(await calendarSetup(env,b));
  }
  if(p==='/api/tutor/week' && method==='GET')return json(await tutorWeek(db,url.searchParams.get('day')||''));
  if(p==='/api/tutor/block' && method==='POST'){await editBlock(db,b);return json({ok:true});}
  env=await withSavedCalendar(env);
  if(p==='/api/catalog' && method==='GET'){
    const {catalog,revision}=await config(db);
    return json({catalog:{grades:catalog.grades,hours:catalog.hours},revision,live:ready(env,catalog)});
  }
  if(p==='/api/slots' && method==='GET'){
    const {catalog}=await config(db),slots=slotsFor(url.searchParams.get('day')||'',catalog);
    const duration=validateDuration(Number(url.searchParams.get('duration')??1));
    const open=ready(env,catalog)?await freeSlots(env,slots):slots;
    return json({slots:startsThatFit(open,duration),live:ready(env,catalog)});
  }
  if(p==='/api/request' && method==='POST'){const whatsappUrl=await submit(req,env,b);return json({ok:true,whatsappUrl},201);}
  if(p==='/api/tutor/data' && method==='GET'){
    const {results}=await db.prepare("SELECT id,slot,status,data,created FROM bookings WHERE status IN ('pending','approving') OR created>? ORDER BY created DESC").bind(Date.now()-30*86400000).all();
    const {catalog,revision}=await config(db);
    return json({catalog:{...catalog,tutorPhone:tutorNumber(env,catalog)},revision,calendarConnected:calendarReady(env),calendarName:env.calendarName||'',live:ready(env,catalog),rows:results.map(r=>({...r,data:JSON.parse(r.data)}))});
  }
  if(p==='/api/tutor/catalog' && method==='POST'){
    validConfig(b.catalog);
    if(b.catalog.tutorPhone!==undefined){
      need(typeof b.catalog.tutorPhone==='string' && (!b.catalog.tutorPhone.trim() || whatsappNumber(b.catalog.tutorPhone)),'Enter a valid tutor WhatsApp number with its country code.');
      b.catalog.tutorPhone=whatsappNumber(b.catalog.tutorPhone);
    }
    need(Number.isInteger(b.revision),'Refresh the editor.',409);
    const statement=b.revision===0?db.prepare('INSERT OR IGNORE INTO settings(id,value,revision) VALUES(1,?,1)').bind(JSON.stringify(b.catalog)):db.prepare('UPDATE settings SET value=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(b.catalog),b.revision);
    need((await statement.run()).meta.changes,'Someone edited these settings. Reload before saving.',409);
    return json({ok:true});
  }
  if(p==='/api/tutor/decision' && method==='POST'){await decide(env,b.id,b.action,b.quote);return json({ok:true});}
  return json({error:'Page not found.'},404);
 }catch(e){return json({error:e.status?e.message:'The service is temporarily unavailable. Please try again.'},e.status||503);}
}
