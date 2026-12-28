import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {componentTools} from '../dist/componentTools.js';
import {privateTools} from '../dist/readDispatcher.js';
const key=randomBytes(32).toString('base64url'),issuer='https://auth.example',token='test.token';
function setup(fetcher){
 return iceauthReader({issuer,key,token,resources:['calendar:682'],fetcher});
}
test('forward scoped read with credentials only to fixed issuer',async()=>{
 const reader=setup(async(url,opts)=>{
  assert.equal(url,issuer+'/internal/read');assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,'Bearer '+token);assert.equal(opts.headers['x-iceauth-service-key'],key);
  assert.deepEqual(JSON.parse(opts.body),{calendar:'682',operation:'tour_v1',input:{id:'1'}});
  return Response.json({result:{id:'1'}});
 });
 assert.deepEqual(await reader('icevent_private_tour_v1',{calendar:'682',id:'1'}),{id:'1'});
});
test('deny unapproved calendar and unsupported operation before network',async()=>{
 const reader=setup(()=>assert.fail('unexpected network'));
 for(const [name,args] of [['icevent_private_tour_v1',{calendar:'999',id:'1'}],['icevent_private_preview_tour_v1',{calendar:'682'}],['icevent_private_tour_v1',{calendar:'682',id:'1',identity:'x'}]])await assert.rejects(reader(name,args));
});
test('sanitize upstream errors and malformed responses',async()=>{
 for(const response of [()=>Response.json({secret:'hidden'},{status:403}),()=>Response.json({secret:'hidden'}),()=>{throw Error('secret detail')}])await assert.rejects(setup(response)('icevent_private_tour_v1',{calendar:'682',id:'1'}),{message:'Unavailable'});
});
test('remote MCP exposes scoped data tools, backward-compatible components, draft validation and audit; rejects hidden calls',async()=>{
 const reader=setup(async()=>Response.json({result:[]}));
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(a);await client.connect(b);
  const {tools}=await client.listTools();
  assert.deepEqual(tools.map(t=>t.name).sort(),[...new Set([...privateTools.map(t=>t.name),...componentTools.map(t=>t.name),'icevent_private_authorization_status','icevent_private_calendars','icevent_private_validate_tour_draft','icevent_private_audit_records','icevent_private_compare_tour_draft','icevent_private_get_event','icevent_private_tour_followup_review_v2','icevent_private_operator_daily_review'])].sort());
  for(const name of ['icevent_private_preview_tour_v1','icevent_private_propose_tour_v1','oneblock_get_profile','icevent_list_public_events'])assert.equal((await client.callTool({name,arguments:{}})).isError,true);
  assert.notEqual((await client.callTool({name:'icevent_private_activities',arguments:{calendar:'682'}})).isError,true);
 }finally{await client.close();await server.close()}
});

test('discovery forwards null calendar and optional cursor',async()=>{
 const reader=setup(async(url,opts)=>{
  assert.equal(url,issuer+'/internal/read');
  assert.deepEqual(JSON.parse(opts.body),{calendar:null,operation:'calendars',input:{cursor:'5'}});
  return Response.json({result:{items:[],nextCursor:null}});
 });
 assert.deepEqual(await reader('icevent_private_calendars',{cursor:'5'}),{items:[],nextCursor:null});
});
test('discovery rejects resource injection and invalid cursors before network',async()=>{
 const reader=setup(()=>assert.fail('unexpected network'));
 for(const args of [{calendar:'682'},{cursor:'-1'},{cursor:'1000'},{cursor:5},{resources:['calendar:682']}])await assert.rejects(reader('icevent_private_calendars',args));
});
test('discovery hidden outside remote mode',async()=>{
 for(const publicOnly of [true,false]){
  const reader=async()=>assert.fail('unexpected reader');
  const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try{
   await server.connect(a);await client.connect(b);
   assert(!(await client.listTools()).tools.some(t=>t.name==='icevent_private_calendars'));
   assert.equal((await client.callTool({name:'icevent_private_calendars',arguments:{}})).isError,true);
  }finally{await client.close();await server.close()}
 }
});

test('existing named Calendar todo and role tools retain original argument formats',async()=>{
 const seen=[];const reader=setup(async(url,opts)=>{seen.push(JSON.parse(opts.body));return Response.json({result:[]})});
 await reader('icevent_private_calendar_todos',{calendar:'682',status:'progress',type:'issue',page:'0'});
 await reader('icevent_private_calendar_role',{calendar:'682'});
 await assert.rejects(reader('icevent_private_calendar_todos',{calendar:'682',status:'1'}));
 assert.deepEqual(seen,[{calendar:'682',operation:'calendar_todos',input:{status:'progress',type:'issue',page:'0'}},{calendar:'682',operation:'calendar_role',input:{}}]);
});

test('change plan forwards strict scoped targets only to fixed read endpoint, even with event writes enabled',async()=>{
 let calls=0;
 const reader=iceauthReader({issuer,key,token,resources:['calendar:682'],allowEventWrite:true,fetcher:async(url,opts)=>{
  calls++;assert.equal(url,issuer+'/internal/read');assert.equal(opts.redirect,'error');
  assert.deepEqual(JSON.parse(opts.body),{calendar:'682',operation:'tour_change_plan',input:{id:'7',adult:'12',expectedPlanFingerprint:'a'.repeat(64)}});
  return Response.json({result:{status:'review_required',executionAuthorized:false}});
 }});
 const name='icevent_private_tour_change_plan',a={calendar:'682',id:'7',adult:'12',expectedPlanFingerprint:'a'.repeat(64)};
 assert.deepEqual(await reader(name,a),{status:'review_required',executionAuthorized:false});
 for(const args of [{...a,calendar:'999'},{...a,snapshot:{}},{...a,adultDelta:'2'},{calendar:'682',id:'7'}])await assert.rejects(reader(name,args));
 assert.equal(calls,1);
});

test('transaction preflight is only forwarded to authenticated read endpoint even with write enabled',async()=>{
 let calls=0;
 const reader=iceauthReader({issuer,key,token,resources:['calendar:682'],allowEventWrite:true,fetcher:async(url,opts)=>{
  calls++;assert.equal(url,issuer+'/internal/read');
  assert.deepEqual(JSON.parse(opts.body),{calendar:'682',operation:'tour_transaction_preflight',input:{id:'7',adult:'12',expectedPlanFingerprint:'a'.repeat(64)}});
  return Response.json({result:{status:'execution_blocked',executionAuthorized:false,journalPersisted:false}});
 }});
 const name='icevent_private_tour_transaction_preflight',a={calendar:'682',id:'7',adult:'12',expectedPlanFingerprint:'a'.repeat(64)};
 assert.equal((await reader(name,a)).executionAuthorized,false);
 for(const args of [{...a,calendar:'999'},{...a,approved:true},{calendar:'682',id:'7',adult:'12'}])await assert.rejects(reader(name,args));
 await assert.rejects(reader('icevent_private_execute_tour_transaction',a));assert.equal(calls,1);
});

test('canonical count preview is discovered only by authenticated remote MCP and routed as a read',async()=>{
 const name='icevent_private_tour_count_change_preview_v2';
 const args={calendar:'682',id:'7',adult:'18',child:'0'};
 let calls=0;
 const reader=setup(async(url,opts)=>{
  calls++;assert.equal(url,issuer+'/internal/read');
  assert.deepEqual(JSON.parse(opts.body),{calendar:'682',operation:'tour_count_change_preview_v2',input:{id:'7',adult:'18',child:'0'}});
  return Response.json({result:{status:'review_required',executionAllowed:false}});
 });
 for(const [publicOnly,selected,visible] of [[false,reader,true],[true,reader,false],[false,async()=>assert.fail('local reader used'),false]]){
  const server=createMcpServer(publicOnly,selected),client=new Client({name:'test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try{
   await server.connect(a);await client.connect(b);
   assert.equal((await client.listTools()).tools.some(t=>t.name===name),visible);
   assert.equal(Boolean((await client.callTool({name,arguments:args})).isError),!visible);
  }finally{await client.close();await server.close()}
 }
 assert.equal(calls,1);
});

test('workflow preview is private remote only and forwards exact read arguments',async()=>{
 const name='icevent_private_tour_workflow_preview_v2',args={calendar:'682',id:'7',changeKind:'itinerary_move',itemId:'3',targetDayId:'2',targetPosition:'0'};
 let calls=0;const reader=setup(async(url,opts)=>{
  calls++;assert.equal(url,issuer+'/internal/read');
  assert.deepEqual(JSON.parse(opts.body),{calendar:'682',operation:'tour_workflow_preview_v2',input:{id:'7',changeKind:'itinerary_move',itemId:'3',targetDayId:'2',targetPosition:'0'}});
  return Response.json({result:{status:'review_required',executionAllowed:false,tasksPersisted:false}});
 });
 for(const [pub,r,visible] of [[false,reader,true],[true,reader,false],[false,async()=>assert.fail('legacy reader called'),false]]){
  const server=createMcpServer(pub,r),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);assert.equal((await client.listTools()).tools.some(t=>t.name===name),visible);assert.equal(Boolean((await client.callTool({name,arguments:args})).isError),!visible)}finally{await client.close();await server.close()}
 }
 assert.equal(calls,1);
});

test('follow-up MCP aggregates authorized V2 reads and returns unsaved tasks only',async()=>{
 const calls=[];
 const reader=setup(async(url,opts)=>{
  assert.equal(url,issuer+'/internal/read');const request=JSON.parse(opts.body);calls.push(request);
  assert.equal(request.calendar,'682');
  if(request.operation==='tours_v2')return Response.json({result:[{id:'7',calendar:'682'},{id:'8',calendar:'682'},{id:'9',calendar:'682'}]});
  assert.equal(request.operation,'tour_business_context_v2');
  const id=request.input.id;
  if(id==='9')return Response.json({},{status:403});
  return Response.json({result:{calendar:'682',tourId:id,resourceId:'tour:v2:'+id,readOnly:true,executionAllowed:false,tour:{id,calendar:'682',status:'draft',title:'Tour '+id},revision:{status:'read',value:'1'},
    occurrences:{status:'read',items:id==='7'?[{id:'1',status:'scheduled',start:'200',timezone:'UTC'}]:[]},itinerary:{status:'read',days:[],items:[]}}});
 });
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(a);await client.connect(b);
  const name='icevent_private_tour_followup_review_v2',args={calendar:'682',start:'100',end:'300'};
  const tool=(await client.listTools()).tools.find(t=>t.name===name);assert.equal(tool.annotations.readOnlyHint,true);
  const r=await client.callTool({name,arguments:args});assert.notEqual(r.isError,true);
  const data=JSON.parse(r.content[0].text);assert.equal(data.nextCursor,'9');assert.equal(data.tasksPersisted,false);assert.equal(data.executionAllowed,false);
  assert.deepEqual(data.tours.map(t=>t.selection),['in_window','undated','unavailable']);
  assert.deepEqual(data.tours[0].findings.map(t=>t.code),['itinerary_incomplete']);
  assert.deepEqual(data.tours[1].findings.map(t=>t.code),['departure_unknown','itinerary_incomplete']);
  assert.equal((await client.callTool({name,arguments:{...args,calendar:'999'}})).isError,true);
  assert.equal((await client.callTool({name,arguments:{...args,create:true}})).isError,true);
  assert.equal(calls.length,4);
 }finally{await client.close();await server.close()}
});
test('follow-up tool is hidden and denied on public or non-remote reader',async()=>{
 for(const publicOnly of [true,false]){
  const server=createMcpServer(publicOnly,async()=>assert.fail('unexpected read')),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);const name='icevent_private_tour_followup_review_v2';
   assert.ok(!(await client.listTools()).tools.some(t=>t.name===name));assert.equal((await client.callTool({name,arguments:{calendar:'682',start:'100',end:'300'}})).isError,true);
  }finally{await client.close();await server.close()}
 }
});
