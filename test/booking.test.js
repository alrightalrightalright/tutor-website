import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api,retryMessages} from '../server/app.js';
import {defaults,dohaDay,HOUR,slotsFor} from '../server/config.js';
import {readBusy} from '../server/calendar.js';
function database(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0000_studio.sql',import.meta.url),'utf8'));
 function stmt(query,params=[]){const s=sql.prepare(query);return {bind:(...args)=>stmt(query,args),first:()=>s.get(...params),all:()=>({results:s.all(...params)}),run:()=>({meta:s.run(...params)})};}
 return {prepare:stmt,batch:xs=>{sql.exec('BEGIN');try{const r=xs.map(x=>x.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
test('calendar busy parser handles folded periods, FREE periods and durations',()=>{
 assert.deepEqual(readBusy('BEGIN:VFREEBUSY\r\nFREEBUSY;FBTYPE=FREE:20261212T090000Z/PT1H\r\nFREEBUSY:20261212T100000Z/\r\n PT1H\r\nEND:VFREEBUSY'),[[Date.UTC(2026,11,12,10),Date.UTC(2026,11,12,11)]]);
 assert.throws(()=>readBusy('no calendar'));
});
test('booking, concurrency guard, changed availability, quotes, notification retries and protected settings',async t=>{
 const env={DB:database(),ICLOUD_USER:'test',ICLOUD_APP_PASSWORD:'example',ICLOUD_CALENDAR_URL:'https://caldav.icloud.com/test/',WA_PHONE_ID:'100',WA_TOKEN:'test',WA_GRAPH_VERSION:'v1.0',TUTOR_WHATSAPP:'+97400000000',WA_REQUEST_TEMPLATE:'request',WA_DECISION_TEMPLATE:'decision',TUTOR_KEY:'x'.repeat(40)};
 const call=(p,body,admin=false)=>api(new Request('https://test.example/api/'+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(admin?{authorization:'Bearer '+env.TUTOR_KEY}:{})},body:body?JSON.stringify(body):undefined}),env);
 const tomorrow=dohaDay(Date.now()+86400000),slot=slotsFor(tomorrow,defaults)[0],events=new Set(),alerts=[];
 let busy=false,failMessage=false;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(options.method==='REPORT')return new Response('BEGIN:VFREEBUSY\r\n'+(busy?'FREEBUSY:'+new Date(slot).toISOString().replace(/[-:]/g,'').replace('.000','')+'/PT1H\r\n':'')+'END:VFREEBUSY');
  if(options.method==='PUT'){events.add(url);return new Response('',{status:201});}
  if(options.method==='GET')return new Response('',{status:404});
  if(failMessage)return new Response('',{status:503});
  alerts.push(JSON.parse(options.body));return Response.json({messages:[{id:'ok'}]});
 });
 const b={id:crypto.randomUUID(),slot,grade:'Year 9',subject:'Help with Coursework/Assignments',format:'In person',rate:null,name:'Test Student',school:'Example',phone:'12345678',pin:[25.28,51.53],notes:'Outline review',consent:true};
 assert.equal((await call('tutor/data')).status,403);
 assert.equal((await call('request',{...b,consent:false})).status,400);
 assert.equal((await call('request',b)).status,201);
 assert.equal((await call('request',b)).status,201);
 assert.equal(events.size,0);assert.equal(alerts.length,1);
 assert.equal(alerts[0].template.components[0].parameters.length,10);
 const other={...b,id:crypto.randomUUID()};await call('request',other);
 const decision=(id,action,quote)=>call('tutor/decision',{id,action,quote},true);
 assert.equal((await decision(b.id,'approve',null)).status,400);
 busy=true;assert.equal((await decision(b.id,'approve',300)).status,409);assert.equal(events.size,0);
 assert.equal((await (await call('slots?day='+tomorrow)).json()).slots.includes(slot),false);
 busy=false;failMessage=true;assert.equal((await decision(b.id,'approve',300)).status,200);assert.equal(events.size,1);
 assert.equal((await decision(other.id,'approve',300)).status,409);
 failMessage=false;await retryMessages(env);
 assert.equal(alerts.at(-1).template.components[0].parameters[1].text,'confirmed');
 assert.equal((await decision(other.id,'decline',null)).status,200);assert.equal(events.size,1);
 assert.equal(alerts.at(-1).template.components[0].parameters[1].text,'declined');
 const catalog=structuredClone(defaults);catalog.grades[0].subjects[0].rate=260;
 assert.equal((await call('tutor/catalog',{catalog,revision:0},true)).status,200);
 assert.equal((await call('tutor/catalog',{catalog,revision:0},true)).status,409);
 assert.equal((await (await call('catalog')).json()).catalog.grades[0].subjects[0].rate,260);
 delete env.WA_TOKEN;assert.equal((await call('request',{...b,id:crypto.randomUUID()})).status,503);
});
