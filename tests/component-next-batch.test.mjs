import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReadIdls,readDispatcher,privateTools,validReadArguments} from '../dist/readDispatcher.js';
import {IDL} from '@icp-sdk/core/candid';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {randomBytes} from 'node:crypto';
const cal='42', id='7', good={calendar:cal,id}, row={id:7n,calendar:42n};
const prefix='icevent_private_';
const forbidden=()=>assert.fail('unexpected actor call');
const setup=(core={},sol={})=>readDispatcher([cal],core,sol);
const next=['note_categories','sub_todos','note_metadata','note_events','search_contacts','contract','appointment_booking_settings'];
test('new schemas are explicitly read-only and have strict args',()=>{
 for(const name of next){
  const tool=privateTools.find(t=>t.name===prefix+name);
  assert.equal(tool.annotations.readOnlyHint,true);
  assert.equal(tool.annotations.destructiveHint,false);
  assert.equal(tool.inputSchema.additionalProperties,false);
 }
 for(const query of ['', '   ','abc\n','a'.repeat(201),123])assert.equal(validReadArguments(prefix+'search_contacts',{calendar:cal,query}),false);
 assert.equal(validReadArguments(prefix+'search_contacts',{calendar:cal,query:'北京 hotel'}),true);
});
test('subtodos validate parent and every child before pagination',async()=>{
 const child={calendar:42n,id:8n,parent:7n};
 const read=setup({getTodo:async()=>({ok:row}),getSubTodos:async id=>{assert.equal(id,7n);return [child]}});
 assert.deepEqual(await read(prefix+'sub_todos',good),[child]);
 for(const invalid of [{...child,calendar:43n},{...child,parent:8n},{...child,id:7n}])
  await assert.rejects(setup({getTodo:async()=>({ok:row}),getSubTodos:async()=>[invalid]})(prefix+'sub_todos',good));
 await assert.rejects(setup({getTodo:async()=>({ok:{...row,calendar:43n}}),getSubTodos:forbidden})(prefix+'sub_todos',good));
});
test('category aggregation reads only scoped notes; no personal category query',async()=>{
 const read=setup({getCalendarNotes:async c=>{assert.equal(c,42n);return [{...row,category:0n},{...row,id:8n,category:9n},{...row,id:9n,category:9n}]},getMyCategories:forbidden});
 assert.deepEqual(await read(prefix+'note_categories',{calendar:cal}),[{category:0n,noteCount:1},{category:9n,noteCount:2}]);
 await assert.rejects(setup({getCalendarNotes:async()=>[{...row,calendar:43n,category:9n}]})(prefix+'note_categories',{calendar:cal}));
});
test('note metadata and linked events enforce exact note, event and calendar',async()=>{
 const note={...row,eventids:[8n]}, metadata={noteId:7n,fields:[]}, event={id:8n,calendar:42n};
 const read=setup({getNote:async()=>[note],getNoteMetadata:async()=>[metadata],getNoteEvents:async()=>[event]});
 assert.deepEqual(await read(prefix+'note_metadata',good),metadata);
 assert.deepEqual(await read(prefix+'note_events',good),[event]);
 assert.equal(await setup({getNote:async()=>[note],getNoteMetadata:async()=>[]})(prefix+'note_metadata',good),null);
 await assert.rejects(setup({getNote:async()=>[note],getNoteMetadata:async()=>[{...metadata,noteId:9n}]})(prefix+'note_metadata',good));
 for(const invalid of [{...event,calendar:43n},{...event,id:9n}])
  await assert.rejects(setup({getNote:async()=>[note],getNoteEvents:async()=>[invalid]})(prefix+'note_events',good));
 for(const n of ['note_metadata','note_events'])await assert.rejects(setup({getNote:async()=>[{...note,calendar:43n}],getNoteMetadata:forbidden,getNoteEvents:forbidden})(prefix+n,good));
});
test('contact search passes only calendar variant, text, native type and first-based page',async()=>{
 const search=setup({searchContacts:async (...args)=>{assert.deepEqual(args,['Hotel',{calendar:42n},[2n],1n]);return [row]}});
 assert.deepEqual(await search(prefix+'search_contacts',{calendar:cal,query:' Hotel ',type:'2'}),[row]);
 await assert.rejects(setup({searchContacts:forbidden})(prefix+'search_contacts',{calendar:'43',query:'Hotel'}));
 await assert.rejects(setup({searchContacts:async()=>[{...row,calendar:43n}]})(prefix+'search_contacts',{calendar:cal,query:'Hotel'}));
});
test('contract details check event type and omit signatures and private party fields',async()=>{
 const contract={jon:{name:'A',email:'secret'},sam:{name:'B',phone:'secret'},cost:{currency:'CAD',amount:20},paymenterm:'On delivery',plan:2n,chargetype:{one:null},signature:'secret'};
 const event={...row,etype:{contract:null},solution:[{contract}]};
 const result=await setup({getEvent:async()=>[event]})(prefix+'contract',good);
 assert.equal(result.contract.cost.currency,'CAD');
 assert.equal(result.contract.jon.name,'A');
 assert.equal(result.contract.paymenterm,'On delivery');
 assert.equal(result.solution,undefined);
 assert.equal(result.contract.signature,undefined);
 assert.equal(result.contract.jon.email,undefined);
 for(const invalid of [{...event,calendar:43n},{...event,etype:{common:null}},{...event,solution:[]}])await assert.rejects(setup({getEvent:async()=>[invalid]})(prefix+'contract',good));
});
test('appointment settings only for appointment calendars, never claim available',async()=>{
 const settings={tz:'America/Vancouver',bookstart:'09:00',bookend:'17:00',slotlength:{minutes:30}};
 const data={id:42n,ctype:{appointment:null},solution:[{appointment:settings}]};
 const read=setup({getCalendar:async()=>({ok:data})});
 assert.deepEqual(await read(prefix+'appointment_booking_settings',{calendar:cal}),{calendar:42n,settings,availabilityConfirmed:false});
 assert.equal((await read(prefix+'calendar',{calendar:cal})).solution,undefined);
 for(const invalid of [{...data,id:43n},{...data,ctype:{common:null}},{...data,solution:[]}])await assert.rejects(setup({getCalendar:async()=>({ok:invalid})})(prefix+'appointment_booking_settings',{calendar:cal}));
});
test('Tour V1 itinerary rejects unrelated parent id',async()=>{
 await assert.rejects(setup({getTour:async()=>[row],getItineries:async()=>[{id:8n,day:1n}]})(prefix+'tour_v1',good));
 assert.deepEqual((await setup({getTour:async()=>[row],getItineries:async()=>[{id:7n,day:1n}]})(prefix+'tour_v1',good)).itinerary,[{id:7n,day:1n}]);
});
test('Candid method signatures for newly mapped native queries',()=>{
 const fields=Object.fromEntries(createReadIdls(IDL).coreIDL()._fields);
 for(const n of ['getSubTodos','getNoteEvents','getNoteMetadata','searchContacts'])assert.deepEqual(fields[n].annotations,['query']);
 assert.equal(fields.searchContacts.argTypes.length,4);
 assert.equal(fields.getNoteMetadata.argTypes.length,1);
});
test('MCP discovery and relay expose new components read-only, not in public server',async()=>{
 const calls=[];
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'a.b.c',resources:['calendar:42'],fetcher:async(_url,opts)=>{calls.push(JSON.parse(opts.body));return Response.json({result:[]})}});
 for(const publicOnly of [true,false]){
  const [a,b]=InMemoryTransport.createLinkedPair(),server=createMcpServer(publicOnly,reader),client=new Client({name:'next-batch',version:'1'});
  try{
   await server.connect(a);await client.connect(b);
   const tools=(await client.listTools()).tools;
   for(const name of next)assert.equal(tools.some(t=>t.name===prefix+name),!publicOnly);
   const result=await client.callTool({name:prefix+'search_contacts',arguments:{calendar:cal,query:'Hotel'}});
   assert.equal(!!result.isError,publicOnly);
   const denied=await client.callTool({name:prefix+'search_contacts',arguments:{calendar:'43',query:'Hotel'}});
   assert.equal(denied.isError,true);
  }finally{await client.close();await server.close()}
 }
 assert.deepEqual(calls,[{calendar:cal,operation:'search_contacts',input:{query:'Hotel'}}]);
});

test('Candid decodes actual wider contract event and drops signatures and party PII',()=>{
 const I=IDL,n=I.Nat,t=I.Text;
 const v=(...keys)=>I.Variant(Object.fromEntries(keys.map(k=>[k,I.Null])));
 const event={id:n,calendar:n,title:t,description:t,parent:n,start:n,end:n,tz:t,status:v('new','confirmed','finished','canceled'),etype:v('common','activity','appointment','schedule','itinerary','contract'),ispublic:I.Bool};
 const full=I.Record({jon:I.Record({name:t,email:t}),sam:I.Record({name:t,phone:t}),cost:I.Record({currency:t,amount:I.Float64}),plan:n,paymenterm:t,chargetype:I.Variant({one:I.Null,mult:t}),signature:I.Opt(t)});
 const wire=I.Opt(I.Record({...event,solution:I.Variant({contract:full,common:I.Null,appointment:I.Null,schedule:I.Null,activity:I.Null,itinerary:I.Null})}));
 const native=[{...row,title:'Contract',description:'',parent:0n,start:1n,end:2n,tz:'UTC',status:{new:null},etype:{contract:null},ispublic:false,solution:{contract:{jon:{name:'A',email:'secret'},sam:{name:'B',phone:'secret'},cost:{currency:'CAD',amount:20},plan:2n,paymenterm:'On delivery',chargetype:{one:null},signature:['secret']}}}];
 const projection=Object.fromEntries(createReadIdls(I).coreIDL()._fields).getEvent.retTypes;
 const [[decoded]]=I.decode(projection,I.encode([wire],[native]));
 assert.deepEqual(decoded.solution[0].contract.jon,{name:'A'});
 assert.equal(decoded.solution[0].contract.signature,undefined);
});
