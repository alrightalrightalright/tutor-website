import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/app.js';

test('address lookup sends only the pin and avoids guessing distant buildings', async t=>{
 const pin=[25.28842,51.53220];
 let result={address:{Match_addr:'0109500023'},location:{x:pin[1],y:pin[0]}};
 const mock=t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(url.hostname,'services.gisqatar.org.qa');
   assert.equal(url.searchParams.get('location'),'51.53220,25.28842');
   return Response.json(result);
 });
 const lookup=p=>api(new Request('https://example.test/api/address',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:p})
 }),{});
 assert.equal((await lookup([0,0])).status,400);
 assert.equal(mock.mock.callCount(),0);
 assert.deepEqual(await (await lookup(pin)).json(),{address:'Building 23, Street 950, Zone 1, Qatar'});
 result.location.y+=0.0006;
 assert.deepEqual(await (await lookup(pin)).json(),{address:'Street 950, Zone 1, Qatar'});
 result.location.y+=0.01;
 assert.deepEqual(await (await lookup(pin)).json(),{address:''});
 result={error:{code:400}};
 assert.deepEqual(await (await lookup(pin)).json(),{address:''});
 result={error:{code:503}};
 assert.equal((await lookup(pin)).status,503);
});
