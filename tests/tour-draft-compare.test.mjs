import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {compareDraftTool,compareTourDraft} from '../dist/tourDraftCompare.js';
const calendar='29',id='8', sec=s=>String(Date.parse(s)/1000);
const day=(day,date,patch={})=>({day,date,from:'A',via:null,to:'B',hotel:null,restaurant:null,vehicle:null,guide:null,driver:null,bookingNotes:null,sourceReference:'row '+day,...patch});
const fixture=()=>({calendar,id,draft:{version:1,status:'unsaved',source:{name:'synthetic.xlsx',kind:'excel'},
 tour:{code:'ABC',arrival:'2027-04-01',departure:'2027-04-03',timezone:'America/Vancouver',adult:3,child:null,infant:0},
 days:[day(1,'2027-04-01',{to:'C'}),day(3,'2027-04-03')],issues:[]}});
const record=()=>({overview:{calendar,id,code:'ABC',arrive:sec('2027-04-02T01:00:00Z'),departure:sec('2027-04-04T00:00:00Z'),
 tz:'America/Vancouver',days:'3',adult:'2',child:'1',infant:'0'},
 itinerary:[{id,day:'1',from:'A',via:'Stop',to:'B'},{id,day:'2',from:'B',via:'',to:'A'}]});
test('compare one selected tour with local dates, explicit unknown values, and both directions of route gaps',async()=>{
 const input=fixture(),before=structuredClone(input);
 const calls=[];
 const result=await compareTourDraft(input,async(name,args)=>{calls.push({name,args});return record()});
 assert.deepEqual(calls,[{name:'icevent_private_tour_v1',args:{calendar,id}}]);
 assert.equal(result.status,'unsaved_comparison');
 assert.equal(result.requiresConfirmation,true);
 assert.deepEqual(result.summary.arrival,{current:'2027-04-01',draft:'2027-04-01',status:'same'});
 assert.deepEqual(result.summary.departure,{current:'2027-04-03',draft:'2027-04-03',status:'same'});
 assert.deepEqual(result.summary.adult,{current:'2',draft:'3',status:'different'});
 assert.deepEqual(result.summary.child,{current:'1',draft:null,status:'source_unknown'});
 assert.deepEqual(result.summary.infant,{current:'0',draft:'0',status:'same'});
 assert.deepEqual(result.routes.map(x=>x.status),['both','source_missing','draft_only']);
 assert.deepEqual(result.routes[0].via,{current:'Stop',draft:null,status:'source_unknown'});
 assert.deepEqual(result.routes[0].to,{current:'B',draft:'C',status:'different'});
 assert.ok(result.uncomparedFields.includes('hotel'));
 assert.ok(result.limitations.some(s=>s.includes('not instructions')));assert.deepEqual(input,before);
});
test('date, timezone and code changes require review, and routes stay matched by day number only',async()=>{
 const input=fixture();input.draft.tour.code='NEW';input.draft.tour.timezone='America/Toronto';
 input.draft.tour.arrival='2027-03-31';input.draft.days=[day(1,'2027-03-31')];
 const data=record();data.overview.days='4';
 const r=await compareTourDraft(input,async()=>data);
 assert.equal(r.summary.timezone.status,'different');assert.equal(r.summary.code.status,'different');
 assert.equal(r.summary.arrival.status,'different');assert.equal(r.reviewNotes.length,3);
 assert.ok(r.reviewNotes.some(x=>x.includes('day number')));
});
test('reject malformed, oversized, and semantically invalid drafts before any read',async()=>{
 const read=()=>assert.fail('no read allowed');
 for(const input of [{...fixture(),operation:'edit'},{...fixture(),calendar:'0'}, {...fixture(),id:'-1'}, {...fixture(),draft:{...fixture().draft,status:'saved'}}, {...fixture(),draft:{...fixture().draft,source:{name:'x'.repeat(2*1024*1024),kind:'word'}}}])
  await assert.rejects(compareTourDraft(input,read));
 const invalid=fixture();invalid.draft.days[1].day=1;
 assert.equal((await compareTourDraft(invalid,read)).status,'invalid_draft');
});
test('malformed, substituted or duplicate returned records fail closed',async()=>{
 for(const mutate of [
  r=>r.overview.calendar='99',r=>r.overview.id='99',r=>r.itinerary[0].id='99',
  r=>r.itinerary.push({...r.itinerary[0]}),r=>r.itinerary[0].day='0',
  r=>r.overview.tz='bad',r=>r.overview.adult='-1',r=>r.overview.arrive='99999999999999999999',
  r=>delete r.overview.code,r=>delete r.itinerary
 ]){
  const r=record();mutate(r);await assert.rejects(compareTourDraft(fixture(),async()=>r));
 }
});
async function use(publicOnly,reader,fn){
 const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);await fn(client)}finally{await client.close();await server.close()}
}
test('only remote read-only private MCP exposes comparison and forwards no source document to ICEAuth',async()=>{
 let requests=0;
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'test.token',resources:['calendar:'+calendar],fetcher:async(url,opts)=>{
  requests++;assert.equal(url,'https://auth.example/internal/read');
  assert.deepEqual(JSON.parse(opts.body),{calendar,operation:'tour_v1',input:{id}});
  return Response.json({result:record()});
 }});
 await use(false,reader,async c=>{
  const tool=(await c.listTools()).tools.find(t=>t.name===compareDraftTool.name);assert.equal(tool.annotations.readOnlyHint,true);
  const call=args=>c.callTool({name:tool.name,arguments:args});
  const r=await call(fixture());assert.notEqual(r.isError,true);
  assert.equal(JSON.parse(r.content[0].text).status,'unsaved_comparison');
  assert.equal((await call({...fixture(),calendar:'99'})).isError,true);assert.equal(requests,1);
  assert.equal((await c.callTool({name:'icevent_private_propose_tour_v1',arguments:{}})).isError,true);
 });
 for(const [publicOnly,legacy] of [[true,reader],[false,undefined],[false,async()=>assert.fail('unexpected read')]])
  await use(publicOnly,legacy,async c=>{
   assert.ok(!(await c.listTools()).tools.some(t=>t.name===compareDraftTool.name));
   assert.equal((await c.callTool({name:compareDraftTool.name,arguments:fixture()})).isError,true);
  });
});
test('failures are sanitized',async()=>{
 const reader=Object.assign(async()=>{throw Error('secret credential')},{remoteReadOnly:true});
 await use(false,reader,async c=>{
  const r=await c.callTool({name:compareDraftTool.name,arguments:fixture()});
  assert.equal(r.isError,true);assert.doesNotMatch(JSON.stringify(r),/secret credential/);
 });
});
