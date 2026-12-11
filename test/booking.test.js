import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api} from '../server/app.js';
import {defaults,dohaDay,slotsFor} from '../server/config.js';
import {HOUR,lessonRange} from '../public/duration.js';
import {decisionText,whatsappLink,whatsappNumber} from '../public/whatsapp.js';
import {readBusy} from '../server/calendar.js';
function database(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0000_studio.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../drizzle/0002_calendar_blocks.sql',import.meta.url),'utf8'));
 function stmt(query,params=[]){const s=sql.prepare(query);return {bind:(...args)=>stmt(query,args),first:()=>s.get(...params),all:()=>({results:s.all(...params)}),run:()=>({meta:s.run(...params)})};}
 return {prepare:stmt,batch:xs=>{sql.exec('BEGIN');try{const r=xs.map(x=>x.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
test('calendar busy parser handles folded periods, FREE periods and durations',()=>{
 assert.deepEqual(readBusy('BEGIN:VFREEBUSY\r\nFREEBUSY;FBTYPE=FREE:20261212T090000Z/PT1H\r\nFREEBUSY:20261212T100000Z/\r\n PT1H\r\nEND:VFREEBUSY'),[[Date.UTC(2026,11,12,10),Date.UTC(2026,11,12,11)]]);
 assert.throws(()=>readBusy('no calendar'));
});
test('booking, concurrency guard, changed availability, quotes, WhatsApp drafts and protected settings',async t=>{
 const env={DB:database(),ICLOUD_USER:'test',ICLOUD_APP_PASSWORD:'example',ICLOUD_CALENDAR_URL:'https://caldav.icloud.com/test/',TUTOR_WHATSAPP:'+97455550000',TUTOR_KEY:'x'.repeat(40)};
 const call=(p,body,admin=false)=>api(new Request('https://test.example/api/'+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(admin?{authorization:'Bearer '+env.TUTOR_KEY}:{})},body:body?JSON.stringify(body):undefined}),env);
 const tomorrow=dohaDay(Date.now()+86400000),slot=slotsFor(tomorrow,defaults)[0],events=new Set();
 let busy=false,eventBody='';
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(options.method==='REPORT')return new Response('BEGIN:VFREEBUSY\r\n'+(busy?'FREEBUSY:'+new Date(slot+HOUR).toISOString().replace(/[-:]/g,'').replace('.000','')+'/PT1H\r\n':'')+'END:VFREEBUSY');
  if(options.method==='PUT'){events.add(url);eventBody=options.body;return new Response('',{status:201});}
  if(options.method==='GET')return new Response('',{status:404});
  throw new Error('Unexpected outbound request');
 });
 const b={id:crypto.randomUUID(),slot,duration:2,grade:'Year 9',subject:'Help with Coursework/Assignments',format:'In person',rate:null,firstName:'Test',lastName:'Student',newStudent:true,phone:'12345678',pin:[25.28,51.53],address:'Building 23, Street 950 & Zone 1',notes:'Outline review & examples',consent:true};
 assert.equal((await call('tutor/data')).status,403);
 assert.equal((await call('request',{...b,consent:false})).status,400);
 for(const field of ['firstName','lastName']){
   for(const value of [undefined,'','   ']){
     assert.equal((await call('request',{...b,[field]:value,name:'Legacy Full Name'})).status,400);
   }
 }
 for(const duration of [0,-1,1.5,25,null,'2'])assert.equal((await call('request',{...b,duration})).status,400);
 const closingSlot=slotsFor(tomorrow,defaults).at(-1);
 assert.equal((await call('request',{...b,slot:closingSlot})).status,409);
 assert.equal((await call('request',{...b,pin:null})).status,400);
 const first=await call('request',b);
 assert.equal(first.status,201);
 const {whatsappUrl}=await first.json(), draft=new URL(whatsappUrl);
 assert.equal(draft.origin,'https://wa.me');
 assert.equal(draft.pathname,'/97455550000');
 const message=draft.searchParams.get('text');
 for(const value of ['Test Student','New student','+97412345678',b.address,'25.28,51.53',b.notes,'Quote requested','2 hours',b.format,b.grade,b.subject]){
   assert.ok(message.includes(value),value);
 }
 assert.equal((await (await call('request',b)).json()).whatsappUrl,whatsappUrl);
 assert.equal((await call('request',{...b,duration:1})).status,409);
 assert.equal((await call('request',{...b,newStudent:false})).status,409);
 assert.equal(events.size,0);
 assert.equal((await (await call('tutor/data',null,true)).json()).rows[0].status,'pending');
 const other={...b,id:crypto.randomUUID(),slot:slot+HOUR};delete other.duration;
 assert.equal((await call('request',other)).status,201);
 const decision=(id,action,quote)=>call('tutor/decision',{id,action,quote},true);
 assert.equal((await decision(b.id,'approve',null)).status,400);
 busy=true;assert.equal((await decision(b.id,'approve',300)).status,409);assert.equal(events.size,0);
 const starts=(await (await call('slots?day='+tomorrow+'&duration=2')).json()).slots;
 assert.deepEqual(starts,[slot+2*HOUR,slot+3*HOUR]);
 assert.equal((await call('request',{...b,id:crypto.randomUUID()})).status,409);
 busy=false;assert.equal((await decision(b.id,'approve',300)).status,200);assert.equal(events.size,1);
 assert.equal((await decision(other.id,'approve',300)).status,409);
 const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace('.000','');
 assert.ok(eventBody.includes('DTEND:'+stamp(slot+2*HOUR)));
 const remaining=(await (await call('slots?day='+tomorrow)).json()).slots;
 assert.deepEqual(remaining,[slot+2*HOUR,slot+3*HOUR,slot+4*HOUR]);
 const decisions=async()=> (await (await call('tutor/data',null,true)).json()).rows;
 const confirmed=(await decisions()).find(r=>r.id===b.id);
 assert.equal(confirmed.status,'confirmed');
 const confirmation=new URL(whatsappLink(confirmed.data.phone,decisionText(confirmed)));
 assert.equal(confirmation.pathname,'/97412345678');
 assert.match(confirmation.searchParams.get('text'),/confirmed/);
 assert.ok(confirmation.searchParams.get('text').includes(lessonRange(slot,2)));
 assert.match(confirmation.searchParams.get('text'),/600 QAR total/);
 assert.equal((await decision(other.id,'decline',null)).status,200);assert.equal(events.size,1);
 const declined=(await decisions()).find(r=>r.id===other.id);
 assert.match(decisionText(declined),/unable to confirm/);
 // Stale clients may still include a school or a pin. Neither belongs on a returning request.
 const returning={...b,id:crypto.randomUUID(),slot:slot+2*HOUR,newStudent:false,school:'Previous school'};
 const returned=await call('request',returning);
 assert.equal(returned.status,201);
 const returningDraft=new URL((await returned.json()).whatsappUrl).searchParams.get('text');
 assert.doesNotMatch(returningDraft,/School:|Previous school|Address:|Map pin:|maps\.google|Building 23|New student/i);
 const saved=(await decisions()).find(r=>r.id===returning.id).data;
 for(const key of ['pin','address','school'])assert.equal(Object.hasOwn(saved,key),false);
 assert.equal((await decision(returning.id,'approve',300)).status,200);
 assert.match(eventBody,/LOCATION:In person\r\n/);
 assert.doesNotMatch(eventBody,/undefined|Previous school|maps\.google/);
 const noLocation={...returning,id:crypto.randomUUID(),slot:closingSlot,duration:1};
 delete noLocation.pin;delete noLocation.address;delete noLocation.school;
 assert.equal((await call('request',noLocation)).status,201);
 const catalog=structuredClone(defaults);catalog.grades[0].subjects[0].rate=260;
 assert.equal((await call('tutor/catalog',{catalog,revision:0},true)).status,200);
 assert.equal((await call('tutor/catalog',{catalog,revision:0},true)).status,409);
 assert.equal((await (await call('catalog')).json()).catalog.grades[0].subjects[0].rate,260);
 delete env.TUTOR_WHATSAPP;
 assert.equal((await (await call('catalog')).json()).live,false);
 catalog.tutorPhone='+974 5555 1111';
 assert.equal((await call('tutor/catalog',{catalog,revision:1},true)).status,200);
 const publicConfig=await (await call('catalog')).json();
 assert.equal(publicConfig.live,true);
 assert.equal(publicConfig.catalog.tutorPhone,undefined);
 assert.equal(whatsappNumber('abc'),'');
 delete env.ICLOUD_USER;assert.equal((await (await call('catalog')).json()).live,true);
});

test('standalone calendar protects entries and shares availability with student bookings',async t=>{
 const env={DB:database(),TUTOR_KEY:'k'.repeat(40),TUTOR_WHATSAPP:'+97455550000'};
 const outbound=t.mock.method(globalThis,'fetch',()=>{throw Error('Standalone calendar contacted an external service');});
 const call=(path,body,admin=false)=>api(new Request('https://test.example/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(admin?{authorization:'Bearer '+env.TUTOR_KEY}:{})},body:body?JSON.stringify(body):undefined}),env);
 const day=dohaDay(Date.now()+86400000), [first,second,third]=slotsFor(day,defaults);
 const week='tutor/week?day='+day;
 const entries=async()=> (await (await call(week,null,true)).json()).entries;
 const open=async()=> (await (await call('slots?day='+day+'&duration=2')).json()).slots;
 const request={id:crypto.randomUUID(),firstName:'Test',lastName:'Student',duration:2,slot:first,grade:'Year 9',rate:250,subject:'English Language',format:'Online',phone:'12345678',notes:'',consent:true};
 const block={action:'add',start:second+HOUR/2,end:third,label:'Private appointment'};
 const approve=()=>call('tutor/decision',{id:request.id,action:'approve'},true);
 assert.equal((await call(week)).status,403);
 assert.equal((await call('tutor/block',block)).status,403);
 assert.equal((await call('request',request)).status,201);
 assert.deepEqual(await entries(),[]);
 assert.equal((await call('tutor/block',block,true)).status,200);
 assert.ok(!(await open()).includes(first));
 assert.equal((await call('request',{...request,id:crypto.randomUUID()})).status,409);
 assert.equal((await approve()).status,409);
 const [busy]=await entries();
 assert.equal(busy.label,block.label);
 assert.equal((await call('tutor/block',{action:'remove',id:busy.id},true)).status,200);
 assert.ok((await open()).includes(first));
 assert.equal((await approve()).status,200);
 assert.deepEqual((await entries()).map(({label,start,end,kind})=>[label,start,end,kind]),[['Test Student',first,third,'lesson']]);
 assert.ok(!(await open()).includes(second));
 assert.equal((await call('tutor/block',block,true)).status,409);
 assert.equal((await call('tutor/block',{...block,start:third,end:third+HOUR},true)).status,200);
 assert.equal(outbound.mock.callCount(),0);
});
