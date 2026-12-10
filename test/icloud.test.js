import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api} from '../server/app.js';
import {withSavedCalendar} from '../server/icloud.js';

const props=(href,body)=>'<d:response><d:href>'+href+'</d:href><d:propstat><d:prop>'+body+'</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
const multi=rows=>new Response('<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'+rows+'</d:multistatus>',{status:207});
const collection=(name,privilege)=>props('/cal/'+name+'/', '<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>'+name+' &amp; Lessons</d:displayname><d:current-user-privilege-set><d:privilege><d:'+privilege+'/></d:privilege></d:current-user-privilege-set><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>');

test('private calendar setup discovers, verifies and stores only an encrypted connection', async t=>{
  const sql=new DatabaseSync(':memory:');
  for(const file of ['0000_studio','0001_calendar_connection'])sql.exec(readFileSync(new URL('../drizzle/'+file+'.sql',import.meta.url),'utf8'));
  const db={prepare(query){
    const statement=sql.prepare(query);
    function bound(args){return {bind:(...values)=>bound(values),first:()=>statement.get(...args),run:()=>({meta:statement.run(...args)}),all:()=>({results:statement.all(...args)})};}
    return bound([]);
  }};
  const env={DB:db,TUTOR_KEY:'test-only'.repeat(5),CALENDAR_STORAGE_KEY:btoa('x'.repeat(32)),TUTOR_WHATSAPP:'+97455551111'};
  const input={email:'tutor@example.test',password:'aaaa-bbbb-cccc-dddd',action:'list'};
  const post=(body,auth=true)=>api(new Request('https://example.test/api/tutor/calendar',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{authorization:'Bearer '+env.TUTOR_KEY}:{})},body:JSON.stringify(body)}),env);
  let denied=false,badRedirect=false,failAvailability=false;
  const fetchMock=t.mock.method(globalThis,'fetch',async(url,options)=>{
    const u=new URL(url);
    assert.match(u.hostname,/^(p01-)?caldav\.icloud\.com$/);
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers.Authorization,'Basic '+btoa(input.email+':'+input.password));
    if(denied)return new Response('',{status:401});
    if(badRedirect)return new Response('',{status:307,headers:{Location:'https://outside.example.test/private'}});
    if(options.method==='REPORT')return failAvailability?new Response('',{status:500}):new Response('BEGIN:VFREEBUSY\r\nEND:VFREEBUSY');
    assert.equal(options.method,'PROPFIND');
    if(u.hostname==='caldav.icloud.com')return new Response('',{status:307,headers:{Location:'https://p01-caldav.icloud.com/'}});
    if(u.pathname==='/')return multi(props('/','<d:current-user-principal><d:href>/principal/</d:href></d:current-user-principal>'));
    if(u.pathname==='/principal/')return multi(props('/principal/','<c:calendar-home-set><d:href>/cal/</d:href></c:calendar-home-set>'));
    return multi(collection('Kayla','bind')+collection('Shared','read'));
  });
  assert.equal((await post(input,false)).status,403);
  assert.equal((await post({...input,password:'not-an-app-specific-password'})).status,400);
  assert.equal(fetchMock.mock.callCount(),0);
  denied=true;assert.equal((await post(input)).status,400);denied=false;
  badRedirect=true;assert.equal((await post(input)).status,502);badRedirect=false;
  const calendar={name:'Kayla & Lessons',url:'https://p01-caldav.icloud.com/cal/Kayla/'};
  assert.deepEqual(await (await post(input)).json(),{calendars:[calendar]});
  assert.equal((await post({...input,action:'connect',url:'https://outside.example.test/'})).status,400);
  const selected={...input,action:'connect',url:calendar.url};
  failAvailability=true;assert.equal((await post(selected)).status,503);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM calendar_connection').get().n,0);
  failAvailability=false;
  assert.deepEqual(await (await post(selected)).json(),{connected:true,name:calendar.name});
  const stored=sql.prepare('SELECT * FROM calendar_connection').get();
  for(const secret of [input.email,input.password,calendar.url])assert.ok(!JSON.stringify(stored).includes(secret));
  const effective=await withSavedCalendar(env);
  assert.equal(effective.ICLOUD_CALENDAR_URL,calendar.url);
  assert.equal(effective.ICLOUD_APP_PASSWORD,input.password);
  const publicCatalog=await (await api(new Request('https://example.test/api/catalog'),env)).json();
  assert.equal(publicCatalog.live,true);
  const tutor=await (await api(new Request('https://example.test/api/tutor/data',{headers:{Authorization:'Bearer '+env.TUTOR_KEY}}),env)).json();
  assert.equal(tutor.calendarConnected,true);assert.equal(tutor.calendarName,calendar.name);
  for(const secret of [input.password,input.email,calendar.url,stored.ciphertext])assert.ok(!JSON.stringify([publicCatalog,tutor]).includes(secret));
  denied=true;await post(selected);
  assert.deepEqual(sql.prepare('SELECT * FROM calendar_connection').get(),stored);
  sql.close();
});
