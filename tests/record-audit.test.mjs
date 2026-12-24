import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {auditRecords,recordAuditTool} from '../dist/recordAudit.js';
const sec=s=>String(Date.parse(s)/1000);
const calendar='29',id='8';
const event={calendar,id,title:'Tour 1',start:sec('2027-04-01T16:00:00Z'),end:sec('2027-04-02T16:00:00Z'),tz:'America/Vancouver',ispublic:true,etype:{itinerary:null}};
const scope={kind:'calendar_events',calendar,start:sec('2027-04-01T00:00:00Z'),end:sec('2027-04-03T00:00:00Z')};
const tour={calendar,id,code:'X',arrive:event.start,departure:event.end,tz:event.tz,days:'2',adult:'2',child:'0',infant:'0'};
const route={id,day:'1',from:'A',via:'',to:'B'};
const has=(r,code)=>r.findings.some(f=>f.code===code);
test('calendar page checks IDs, time, missing fields and visibility; no business write',async()=>{
 const calls=[];
 const r=await auditRecords(scope,async(name,args)=>{calls.push({name,args});return [event,{...event,title:'',end:'1',tz:'bad'}]});
 assert.deepEqual(calls,[{name:'icevent_private_calendar_events',args:{calendar,start:scope.start,end:scope.end}}]);
 assert.equal(r.checked,2);assert.equal(r.coverage,'partial_page');assert.equal(r.nextRequest.page,'1');
 for(const code of ['duplicate_id','missing_text','reversed_time','invalid_timezone','public_visibility'])assert.ok(has(r,code),code);
 assert.deepEqual(r.publicEventIds,[id,id]);assert.deepEqual(r.tourV1Candidates,[id,id]);
 assert.ok(r.limitations.some(s=>s.includes('Contracts')));
});
test('calendar audit cap and empty page are explicit',async()=>{
 const r=await auditRecords({...scope,page:'100'},async()=>[event]);
 assert.equal(r.limitReached,true);assert.equal(r.nextRequest,null);assert.ok(has(r,'page_cap'));
 const empty=await auditRecords(scope,async()=>[]);assert.equal(empty.checked,0);assert.equal(empty.nextRequest,null);assert.equal(empty.coverage,'returned_scope_only');
});
test('Tour V1 audit checks actual saved overview and route integrity',async()=>{
 const r=await auditRecords({kind:'tour_v1',calendar,id},async()=>({overview:{...tour,adult:'-1',days:'3'},itinerary:[route,{...route,from:''},{...route,day:'4'}]}));
 for(const code of ['invalid_count','date_day_count_mismatch','duplicate_route_day','route_day_out_of_range','missing_route_endpoint','missing_itinerary_days'])assert.ok(has(r,code),code);
 assert.equal(r.checked,1);assert.equal(r.routeRowsChecked,3);assert.ok(r.limitations.some(s=>s.includes('booking')));
 const ok=await auditRecords({kind:'tour_v1',calendar,id},async()=>({overview:tour,itinerary:[route,{...route,day:'2'}]}));
 assert.deepEqual(ok.findingCounts,{error:0,warning:0,info:0});
});
test('reject mismatched calendar, detail and route target instead of exposing data',async()=>{
 await assert.rejects(auditRecords(scope,async()=>[{...event,calendar:'99'}]));
 for(const data of [{overview:{...tour,id:'99'},itinerary:[]},{overview:tour,itinerary:[{...route,id:'99'}]}])
  await assert.rejects(auditRecords({kind:'tour_v1',calendar,id},async()=>data));
});
test('summaries and access indicators use their own coverage',async()=>{
 const v2={id,calendar,code:'',title:'X',travellers:{adult:'0',child:'0',infant:'0'},status:{draft:null}};
 const r=await auditRecords({kind:'tours_v2',calendar},async()=>[v2]);
 assert.ok(has(r,'missing_text'));assert.ok(has(r,'zero_travellers'));assert.equal(r.nextRequest.cursor,id);
 const calendars=await auditRecords({kind:'calendars'},async()=>({items:[{id:calendar,name:'Agency',role:'viewer'}],nextCursor:'5'}));
 assert.equal(calendars.nextRequest.cursor,'5');assert.ok(calendars.limitations.some(s=>s.includes('not a complete member')));
 for(const kind of ['activities','appointments']){
  const r=await auditRecords({kind,calendar,cursor:'2'},async()=>({items:[{id,calendar,title:'',status:{unknown:null}}],nextCursor:'2'}));
  assert.ok(has(r,'unknown_state'));assert.ok(has(r,'invalid_cursor'));assert.equal(r.limitReached,true);
 }
});
test('strict audit inputs cannot select writes, bypass scope or trigger unexpected reads',async()=>{
 for(const input of [{kind:'approve',calendar,id},{...scope,calendar:'0'},{...scope,token:'injection'},{...scope,end:scope.start},{...scope,page:'101'}])
  await assert.rejects(auditRecords(input,async()=>assert.fail('unexpected read')));
});
async function use(publicOnly,reader,fn){
 const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);await fn(client)}finally{await client.close();await server.close()}
}
test('audit MCP calls same approved ICEAuth read and denies unauthorized calendar without network',async()=>{
 let requests=0;
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'test.token',resources:['calendar:'+calendar],fetcher:async(url,opts)=>{
  requests++;assert.equal(url,'https://auth.example/internal/read');assert.deepEqual(JSON.parse(opts.body),{calendar,operation:'calendar_events',input:{start:scope.start,end:scope.end}});
  return Response.json({result:[event]});
 }});
 await use(false,reader,async client=>{
  const tool=(await client.listTools()).tools.find(t=>t.name===recordAuditTool.name);assert.equal(tool.annotations.readOnlyHint,true);
  const call=args=>client.callTool({name:tool.name,arguments:args});
  const result=await call(scope);assert.notEqual(result.isError,true);assert.equal(JSON.parse(result.content[0].text).checked,1);
  assert.equal((await call({...scope,calendar:'99'})).isError,true);assert.equal(requests,1);
  assert.equal((await client.callTool({name:'icevent_private_propose_tour_v1',arguments:{}})).isError,true);
 });
});
test('audit tool is unavailable on public, anonymous and legacy private servers',async()=>{
 for(const [publicOnly,reader] of [[true,async()=>assert.fail('unexpected')],[false,undefined],[false,async()=>assert.fail('unexpected')]])
  await use(publicOnly,reader,async c=>{
   assert.ok(!(await c.listTools()).tools.some(t=>t.name===recordAuditTool.name));
   assert.equal((await c.callTool({name:recordAuditTool.name,arguments:scope})).isError,true);
  });
});
test('audit failures are sanitized and never presented as clean results',async()=>{
 const reader=Object.assign(async()=>{throw Error('secret credential')},{remoteReadOnly:true});
 await use(false,reader,async c=>{
  const r=await c.callTool({name:recordAuditTool.name,arguments:scope});assert.equal(r.isError,true);assert.doesNotMatch(JSON.stringify(r),/secret credential/);
 });
});
