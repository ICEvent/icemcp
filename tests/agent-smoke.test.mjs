import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {randomBytes} from 'node:crypto';
import {checkAgentTools,parseAgentSmokeArgs} from '../scripts/check-agent-tools.mjs';
const calendar='29',id='8',sec=s=>String(Date.parse(s)/1000);
const record={overview:{calendar,id,code:'TEST',arrive:sec('2027-05-01T18:00:00Z'),departure:sec('2027-05-02T18:00:00Z'),tz:'America/Vancouver',days:'2',adult:'2',child:'0',infant:'0'},itinerary:[]};
async function run(options){
 const calls=[],logs=[];
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'test.token',resources:['calendar:'+calendar],fetcher:async(url,opts)=>{
  const data=JSON.parse(opts.body);calls.push(data);
  if(data.operation==='calendars')return Response.json({result:{items:[{id:calendar,name:'Agency',role:'viewer'}],nextCursor:null}});
  if(data.operation==='tour_v1'&&data.calendar===calendar&&data.input.id===id)return Response.json({result:record});
  assert.fail('Unexpected read');
 }});
 const server=createMcpServer(false,reader),client=new Client({name:'smoke',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);
  const outcome=await checkAgentTools(client,{calendar,...options},s=>logs.push(s));return {outcome,calls,logs};
 }finally{await client.close();await server.close()}
}
test('agent smoke performs only scoped read operations and tests all three new tools',async()=>{
 const {outcome,calls,logs}=await run({tourId:id});
 assert.equal(outcome.comparison,'passed');
 assert.deepEqual(calls,[{calendar:null,operation:'calendars',input:{}},{calendar,operation:'tour_v1',input:{id}}]);
 assert.ok(logs.every(s=>s.startsWith('PASS')));
 assert.ok(logs.every(s=>!s.includes('TEST')&&!s.includes('Agency')));
});
test('no explicit Tour V1 ID means a reported skip, not a pass',async()=>{
 const {outcome,calls,logs}=await run({});
 assert.equal(outcome.comparison,'skipped');assert.equal(calls.length,1);
 assert.ok(logs.some(s=>s.startsWith('SKIP selected')));
});
test('CLI options reject invalid or repeated targets and unknown flags',()=>{
 assert.deepEqual(parseAgentSmokeArgs(['--tour-id=8']),{tourId:'8',draft:undefined});
 for(const args of [['--tour-id=0'],['--tour-id=8','--tour-id=9'],['--other'],['--draft-file=']])
  assert.throws(()=>parseAgentSmokeArgs(args));
});
