import {defaults, validConfig, slotsFor, lessonData, dohaDay, need, lessonSlots, startsThatFit, validateDuration} from './config.js';
import {available,exists,insertEvent} from './calendar.js';
import {HOUR} from '../public/duration.js';
import {deliver} from './messages.js';
const required=['ICLOUD_USER','ICLOUD_APP_PASSWORD','ICLOUD_CALENDAR_URL','WA_PHONE_ID','WA_TOKEN','TUTOR_WHATSAPP','WA_REQUEST_TEMPLATE','WA_DECISION_TEMPLATE','WA_GRAPH_VERSION','TUTOR_KEY'];
const ready=env=>!!env.DB && required.every(k=>typeof env[k]==='string' && env[k].trim()) && env.TUTOR_KEY.length>=32;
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

async function freeSlots(env,possible){
  if(!possible.length) return [];
  const {results}=await env.DB.prepare('SELECT slot, '+heldEnd+' AS endTime FROM bookings WHERE '+overlapsHeld)
    .bind(possible.at(-1)+HOUR,possible[0]).all();
  return available(env,possible.filter(t=>!results.some(r=>r.slot<t+HOUR && r.endTime>t)));
}
async function queueDecision(env,row,status,data){
  const db=env.DB;
  const before=status==='confirmed'?'approving':'pending';
  const result=await db.batch([db.prepare('UPDATE bookings SET status=?,data=? WHERE id=? AND status=?').bind(status,JSON.stringify(data),row.id,before),db.prepare('INSERT OR IGNORE INTO messages(booking,kind) SELECT id,? FROM bookings WHERE id=? AND status=?').bind(status,row.id,status)]);
  need(result[0].meta.changes || (await db.prepare('SELECT status FROM bookings WHERE id=?').bind(row.id).first()).status===status,'The request has changed. Refresh the list.',409);
  await deliver(env,{...row,data:JSON.stringify(data)},status);
}
async function decide(env,id,action,quote) {
  const db=env.DB, row=await db.prepare('SELECT * FROM bookings WHERE id=?').bind(id).first();
  need(row,'Request not found.',404);
  const data=JSON.parse(row.data);
  if(action==='decline'){
    need(row.status==='pending','Only pending requests can be declined.',409);
    await queueDecision(env,row,'declined',data);return;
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
    const lock=await db.prepare("UPDATE OR IGNORE bookings SET status='approving',data=? WHERE id=? AND status='pending' AND NOT EXISTS (SELECT 1 FROM bookings WHERE "+overlapsHeld+")")
      .bind(JSON.stringify(data),id,row.slot+duration*HOUR,row.slot).run();
    need(lock.meta.changes,'Another approval already holds this time.',409);
  }
  if(!recovering || !await exists(env,id)){
    const {catalog}=await config(db);
    const day=dohaDay(row.slot);
    const eligible=row.slot>Date.now() && startsThatFit(slotsFor(day,catalog),duration).includes(row.slot);
    if(!eligible || (await available(env,requested)).length!==duration) {
      await db.prepare("UPDATE bookings SET status='pending' WHERE id=? AND status='approving'").bind(id).run();
      need(false,'This time is now blocked. Choose another time with the student or decline the request.',409);
    }
    await insertEvent(env,row,data);
  }
  await queueDecision(env,row,'confirmed',data);
}
async function submit(req,env,b) {
  need(ready(env),'Live booking is not open yet.',503);
  need(typeof b.id==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.id),'Invalid request reference.');
  const db=env.DB, {catalog}=await config(db),data=lessonData(b,catalog);
  const slot=b.slot;
  need(Number.isSafeInteger(slot),'Choose an available time.');
  const key=Array.from(await digest(env.TUTOR_KEY+'|'+(req.headers.get('cf-connecting-ip')||'local')+'|'+data.phone),x=>x.toString(16).padStart(2,'0')).join('');
  const old=await db.prepare('SELECT fingerprint,slot,data FROM bookings WHERE id=?').bind(b.id).first();
  if(old){need(old.fingerprint===key && old.slot===slot && (JSON.parse(old.data).duration??1)===data.duration,'Please start a new request.',409);return;}
  const requested=lessonSlots(slot,data.duration);
  need(startsThatFit(slotsFor(dohaDay(slot),catalog),data.duration).includes(slot) &&
    (await freeSlots(env,requested)).length===data.duration,'The full lesson is no longer available at this time.',409);
  const now=Date.now(), cutoff=now-3600000;
  const saved=await db.batch([db.prepare("INSERT OR IGNORE INTO bookings(id,slot,status,data,created,fingerprint) SELECT ?,?,'pending',?,?,? WHERE (SELECT count(*) FROM bookings WHERE fingerprint=? AND created>?)<6").bind(b.id,slot,JSON.stringify(data),now,key,key,cutoff), db.prepare("INSERT OR IGNORE INTO messages(booking,kind) SELECT id,'request' FROM bookings WHERE id=?").bind(b.id)]);
  const row=await db.prepare('SELECT * FROM bookings WHERE id=?').bind(b.id).first();
  need(row && (saved[0].meta.changes || (row.fingerprint===key && row.slot===slot && (JSON.parse(row.data).duration??1)===data.duration)),'Too many requests. Please try again later.',429);
  await deliver(env,row,'request');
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
  if(p==='/api/catalog' && method==='GET') return json({...await config(db),live:ready(env)});
  if(p==='/api/slots' && method==='GET'){
    const {catalog}=await config(db),slots=slotsFor(url.searchParams.get('day')||'',catalog);
    const duration=validateDuration(Number(url.searchParams.get('duration')??1));
    const open=ready(env)?await freeSlots(env,slots):slots;
    return json({slots:startsThatFit(open,duration),live:ready(env)});
  }
  if(p==='/api/request' && method==='POST'){await submit(req,env,b);return json({ok:true},201);}
  if(p==='/api/tutor/data' && method==='GET'){
    const {results}=await db.prepare("SELECT id,slot,status,data,created FROM bookings WHERE status IN ('pending','approving') OR created>? ORDER BY created DESC").bind(Date.now()-30*86400000).all();
    const notifications=await db.prepare("SELECT booking,kind,state FROM messages WHERE state!='accepted'").all();
    return json({...await config(db),live:ready(env),rows:results.map(r=>({...r,data:JSON.parse(r.data)})),notifications:notifications.results});
  }
  if(p==='/api/tutor/catalog' && method==='POST'){
    validConfig(b.catalog);need(Number.isInteger(b.revision),'Refresh the editor.',409);
    const statement=b.revision===0?db.prepare('INSERT OR IGNORE INTO settings(id,value,revision) VALUES(1,?,1)').bind(JSON.stringify(b.catalog)):db.prepare('UPDATE settings SET value=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(b.catalog),b.revision);
    need((await statement.run()).meta.changes,'Someone edited these settings. Reload before saving.',409);
    return json({ok:true});
  }
  if(p==='/api/tutor/decision' && method==='POST'){need(ready(env),'Connect iCloud and WhatsApp before deciding requests.',503);await decide(env,b.id,b.action,b.quote);return json({ok:true});}
  if(p==='/api/tutor/retry' && method==='POST'){need(ready(env),'Connect WhatsApp first.',503);await retryMessages(env);return json({ok:true});}
  return json({error:'Page not found.'},404);
 }catch(e){return json({error:e.status?e.message:'The service is temporarily unavailable. Please try again.'},e.status||503);}
}
export async function retryMessages(env){
 if(!ready(env))return;
 const {results}=await env.DB.prepare("SELECT b.*,m.kind FROM messages m JOIN bookings b ON b.id=m.booking WHERE m.state='waiting' OR (m.state='sending' AND m.lease<?) ORDER BY b.created LIMIT 20").bind(Date.now()).all();
 for(const row of results) await deliver(env,row,row.kind);
}
