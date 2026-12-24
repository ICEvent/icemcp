import test from 'node:test';
import assert from 'node:assert/strict';
import {IDL} from '@icp-sdk/core/candid';
import {readDispatcher,validReadArguments,createReadIdls} from '../dist/readDispatcher.js';
import {tourContextIdls} from '../dist/tourBusinessContext.js';
import {createMcpServer} from '../dist/createServer.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
const c=42n,id=7n,stamp=BigInt(Date.parse('2026-12-24T12:00:00Z')/1000);
const root=(extra={})=>({id,calendar:c,code:'CANTOP-TEST',description:'Tour',arrive:stamp,departure:stamp+86400n,days:2n,tz:'America/Vancouver',adult:10n,child:2n,infant:0n,guide:{name:'Guide',phone:[]},driver:{name:'Driver',phone:[]},op:'Operator',status:{confirmed:null},location:{address:'BC'},...extra});
const supplier={code:'H-1',name:'Hotel',phone:'555',address:'Street',city:'Vancouver',province:'BC',country:'CA',postcode:'X'};
const m={contact:supplier,amount:50,paytype:1n,padult:20,pchild:10,cadult:10n,cchild:2n,count:12n};
const h={contact:supplier,amount:300,paytype:1n,psingle:100,pdouble:75,ptriple:50,pquadruple:40,csingle:1n,cdouble:2n,ctriple:0n,cquadruple:0n};
const day=(extra={})=>({id,day:stamp,from:'A',via:'B',to:'C',memos:['memo'],hotel:h,breakfast:m,lunch:{...m,contact:{...supplier,name:'',code:''}},dinner:m,admissions:[m],...extra});
const event={id,calendar:c,title:'Tour',parent:0n,start:stamp,end:stamp+86400n,tz:'America/Vancouver',status:{confirmed:null},etype:{itinerary:null},attachments:['file-ref']};
const contract={...event,id:8n,parent:id,title:'Contract',etype:{contract:null},solution:{contract:{jon:{name:'Party A'},sam:{name:'Party B'},cost:{amount:120,currency:'CAD'},plan:7n,paymenterm:'net 30'}},attachments:[]};
const note={id:9n,calendar:c,title:'Source',eventids:[id],attachments:['note-ref']};
const req=(extra={})=>({id:11n,calendar:c,source:[{event:id}],title:'Hotel booking',status:{reserved:null},category:{accommodation:null},start:[stamp],end:[],quantity:[2n],updatedAt:1n,attributes:[{key:'itinerary.day',value:String(stamp)},{key:'unrelated',value:'ignore'}],budget:[],...extra});
const reservation={id:12n,calendar:c,requirementId:11n,providerId:100n,status:{confirmed:null},start:[],end:[],updatedAt:1n};
const assignment={id:13n,requirementId:11n,providerId:100n,status:{inProgress:null},updatedAt:1n};
const page=(items,nextCursor=[])=>({items,nextCursor});
const money=(amount)=>({amount,decimals:2,currency:'CAD'});
const invoice=(extra={})=>({id:'INV-1',calendarId:c,planId:[{eventId:id}],invoiceDate:stamp,dueAt:[],subtotal:[money(9007199254740993n)],tax:[],total:[money(9007199254740993n)],lifecycle:{issued:null},paymentStatus:{partial:null},legacyInvoice:[],...extra});
const exp=(extra={})=>({id:41n,calendarId:c,planId:[{eventId:id}],effectiveAt:stamp,code:[],subtotal:[],tax:[],total:[],lifecycle:{posted:null},paymentStatus:{unpaid:null},legacyAccounting:[{amount:10,tax:0,total:10}],...extra});
const base=()=>({
 core:{getTour:async n=>{assert.equal(n,id);return [root()]},getItineries:async n=>{assert.equal(n,id);return [day()]},getEvent:async()=>[event],getSubEvents:async()=>[contract],getCalendarNotes:async n=>{assert.equal(n,c);return [note,{...note,id:10n,title:'UNRELATED_NOTE',eventids:[100n],attachments:['foreign-ref']}] }},
 solutions:{getRequirementsBySourceDetail:async (source,p)=>{assert.deepEqual(source,{event:id});assert.equal(p.limit,50n);return page([req()])},getRequirementDetail:async n=>{assert.equal(n,11n);return [req()]},getRequirementReservationsDetail:async (n,p)=>{assert.equal(n,11n);assert.equal(p.limit,20n);return page([reservation])},getRequirementAssignments:async n=>{assert.equal(n,11n);return {ok:page([assignment])}}},
 ledger:{findInvoicesV2:async (cal,f,p)=>{assert.deepEqual(cal,[c]);assert.deepEqual(f.planId,[{eventId:id}]);assert.equal(f.start,0n);assert.equal(f.end,253402300799n);return p===1n?[invoice()]:[]},findExpensesV2:async (cal,f,p)=>{assert.deepEqual(cal,[c]);assert.deepEqual(f.planId,[{eventId:id}]);return p===1n?[exp()]:[]}}
});
const tool='icevent_private_tour_business_context',args={calendar:String(c),id:String(id)};
const run=(actors=base(),a=args)=>readDispatcher([String(c)],{},{},undefined,undefined,actors)(tool,a);
test('business context reads exact V1 source and native plan links; no invented confirmation, unrelated data or money',async()=>{
 const ctx=await run();const s=ctx.sections;
 assert.equal(ctx.tourKind,'calendar_tour_v1');assert.equal(ctx.tour.status,'confirmed');assert.equal(ctx.tour.arrivalDate,'2026-12-24');assert.equal(ctx.coverage.atomic,false);
 assert.equal(s.itinerary.items[0].localDate,'2026-12-24');assert.equal(s.itinerary.items[0].hotel.configuration,'configured');assert.equal(s.itinerary.items[0].lunch.configuration,'not_configured');
 assert.equal(s.itinerary.items[0].hotel.legacyRecordedPricing.currency,null);assert.equal(s.itinerary.items[0].hotel.bookingEvidence,'not_established_by_legacy_fields');
 assert.deepEqual(s.eventRefs.items[0].attachmentRefs,['file-ref']);assert.equal(s.childEvents.items[0].contract.scheduleCount,7n);assert.equal(s.linkedNotes.items.length,1);
 assert.equal(s.requirements.items[0].reservations.items[0].status,'confirmed');assert.equal(s.requirements.items[0].assignments.items[0].status,'inProgress');assert.equal(s.requirements.items[0].attributes.length,1);
 assert.equal(s.invoices.items[0].total.amount,9007199254740993n);assert.equal(s.expenses.items[0].total,null);assert.equal(s.expenses.items[0].legacySnapshotPresent,true);
 assert.equal(s.todos.status,'unsupported');assert.equal(s.assets.status,'unsupported');assert.equal(s.originalFiles.status,'unsupported');
 assert.ok(!JSON.stringify(ctx,(_,v)=>typeof v==='bigint'?String(v):v).includes('UNRELATED_NOTE'));
});
test('validate input and root calendar before any other actor call',async()=>{
 let calls=0;
 const forbid=()=>{calls++;throw Error('unexpected native read')};
 const actors={core:{getTour:async()=>[root({calendar:43n})],getItineries:forbid,getEvent:forbid,getSubEvents:forbid,getCalendarNotes:forbid},solutions:{getRequirementsBySourceDetail:forbid},ledger:{findInvoicesV2:forbid,findExpensesV2:forbid}};
 for(const invalid of [{...args,calendar:'43'},{...args,id:'0'},{...args,id:7},{...args,method:'getEvent'},{...args,version:'v2'}]){
  assert.equal(validReadArguments(tool,invalid)&&invalid.calendar==='42',false);
  await assert.rejects(run(actors,invalid));
 }
 await assert.rejects(run(actors));assert.equal(calls,0);
});
test('reject child calendar, relationship, duplicate or foreign financial plan; never return unrelated rows',async()=>{
 const cases=[
  a=>a.core.getItineries=async()=>[day({id:99n})],
  a=>a.core.getItineries=async()=>[day(),day()],
  a=>a.core.getEvent=async()=>[{...event,etype:{common:null}}],
  a=>a.core.getSubEvents=async()=>[{...contract,parent:888n}],
  a=>a.core.getCalendarNotes=async()=>[{...note,calendar:43n}],
  a=>a.solutions.getRequirementsBySourceDetail=async()=>page([req({source:[{plan:id}]})]),
  a=>a.solutions.getRequirementsBySourceDetail=async()=>page([req({calendar:43n})]),
  a=>a.solutions.getRequirementReservationsDetail=async()=>page([{...reservation,calendar:43n}]),
  a=>a.solutions.getRequirementAssignments=async()=>({ok:page([{...assignment,requirementId:999n}])}),
  a=>a.solutions.getRequirementDetail=async()=>[req({source:[{event:9n}]})],
  a=>a.ledger.findInvoicesV2=async()=>[invoice({planId:[{todoId:id}]})],
  a=>a.ledger.findExpensesV2=async()=>[exp({calendarId:43n})],
  a=>a.ledger.findInvoicesV2=async()=>[invoice({legacyInvoice:[{calendar:43n,id:'INV-1'}]})],
  a=>a.ledger.findInvoicesV2=async()=>[invoice()]
 ];
 for(const change of cases){const a=base();change(a);await assert.rejects(run(a),undefined,String(change));}
});
test('parent changes while reading reject context; requirement revisions discard child reads',async()=>{
 const a=base();let n=0;a.core.getTour=async()=>[root({adult:++n===1?10n:11n})];await assert.rejects(run(a));
 const b=base();b.solutions.getRequirementDetail=async()=>[req({updatedAt:2n})];
 const r=await run(b);
 assert.equal(r.sections.requirements.status,'partial');assert.equal(r.sections.requirements.items[0].reservations.reason,'requirement_changed_during_read');assert.equal(r.sections.requirements.items[0].reservations.items,undefined);
});
test('partial or unavailable results stay distinct from a successful caller-visible empty scan',async()=>{
 const a=base();a.solutions.getRequirementsBySourceDetail=async()=>page([req()],[11n]);a.solutions.getRequirementAssignments=async()=>({err:'private secret'});
 a.ledger.findInvoicesV2=async (_,__,p)=>[invoice({id:'INV-'+p})];a.ledger.findExpensesV2=async()=>[];
 a.core.getCalendarNotes=async()=>{throw Error('secret')};
 a.core.getItineries=async()=>[day({day:1n})];
 const s=(await run(a)).sections;
 assert.equal(s.requirements.status,'partial');assert.equal(s.requirements.nextCursor,'11');assert.equal(s.requirements.items[0].assignments.status,'unavailable');
 assert.equal(s.invoices.status,'partial');assert.equal(s.invoices.items.length,3);assert.equal(s.expenses.status,'read');assert.deepEqual(s.expenses.items,[]);
 assert.equal(s.linkedNotes.status,'unavailable');assert.equal(s.linkedNotes.items,undefined);assert.equal(s.itinerary.items[0].localDate,null);
});
test('new context ledger Candid projection retains exact native event link; old list projection unchanged',()=>{
 const idls=tourContextIdls(IDL);const core=idls.contextCoreIDL(),solution=idls.contextSolutionsIDL(),ledger=idls.contextLedgerIDL();
 const get=(service,key)=>service._fields.find(([k])=>k===key)[1];
 const type=get(ledger,'findInvoicesV2').retTypes[0];const oldType=get(createReadIdls(IDL).ledgerIDL(),'findInvoicesV2').retTypes[0];
 const native=[{...invoice(),note:''}];const encoded=IDL.encode([type],[native]);assert.deepEqual(IDL.decode([type],encoded)[0][0].planId,[{eventId:id}]);assert.equal(IDL.decode([oldType],encoded)[0][0].planId,undefined);
 const t=get(core,'getTour').retTypes[0];assert.deepEqual(IDL.decode([t],IDL.encode([t],[[root()]]))[0][0].status,{confirmed:null});
 const r=get(solution,'getRequirementsBySourceDetail').retTypes[0];assert.deepEqual(IDL.decode([r],IDL.encode([r],[page([req()])]))[0].items[0].source,[{event:id}]);
});
test('business context exposed only on private remote MCP and blocked on public or legacy even if called directly',async()=>{
 for(const [pub,remote] of [[true,true],[false,false],[false,true]]){
  const reader=Object.assign(async()=>({ok:true}),remote?{remoteReadOnly:true}:{});
  const server=createMcpServer(pub,reader),client=new Client({name:'context-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);assert.equal((await client.listTools()).tools.some(t=>t.name===tool),!pub&&remote);assert.equal(!!(await client.callTool({name:tool,arguments:args})).isError,pub||!remote);}
  finally{await client.close();await server.close();}
 }
});
