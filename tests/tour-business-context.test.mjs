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

const auditTool='icevent_private_tour_business_audit';
const auditRun=(actors=base(),a=args)=>readDispatcher([String(c)],{},{},undefined,undefined,actors)(auditTool,a);
const finding=(r,rule)=>r.findings.find(f=>f.rule===rule);
test('audit reports traceable observations, not operational confirmation or invented financial totals',async()=>{
 const r=await auditRun();
 assert.equal(r.auditKind,'calendar_tour_v1_business_audit');
 assert.equal(r.readOnly,true);assert.equal(r.readiness,'not_certified');assert.equal(r.status,'review_needed');
 assert.equal(finding(r,'visible_itinerary_date_gap').evidence[0].localDate,'2026-12-25');
 assert.equal(finding(r,'hotel_nominal_capacity_review').evidence[0].observed,'5');
 assert.ok(finding(r,'service_configuration_review').evidence.some(e=>e.field==='lunch'));
 assert.ok(finding(r,'invoice_payment_status_review'));assert.ok(finding(r,'formal_record_total_unavailable'));
 assert.equal(r.observations.finance.invoices.totals[0].amount,'9007199254740993');
 assert.equal(r.observations.finance.expenses.totals,null);
 assert.equal(finding(r,'reserved_confirmation_not_visible'),undefined);
 assert.ok(r.checks.find(x=>x.domain==='finance').hasUnassessedCoverage);
 assert.equal(r.coverage.sections.find(x=>x.section==='originalFiles').visibleRows,null);
});
test('partial visibility cannot be treated as empty; financial aggregate withheld for capped scan',async()=>{
 const a=base();a.core.getItineries=async()=>{throw Error('secret')};a.core.getCalendarNotes=async()=>{throw Error('secret')};
 a.solutions.getRequirementsBySourceDetail=async()=>page([req()],[11n]);
 a.solutions.getRequirementReservationsDetail=async()=>page([{...reservation,status:{pending:null}}],[12n]);
 a.ledger.findInvoicesV2=async (_,__,p)=>[invoice({id:'INV-'+p})];a.ledger.findExpensesV2=async()=>[];
 const r=await auditRun(a);
 assert.equal(finding(r,'visible_itinerary_date_gap'),undefined);assert.equal(finding(r,'reserved_confirmation_not_visible'),undefined);
 assert.ok(finding(r,'reservation_confirmation_unassessed'));assert.equal(r.checks.find(x=>x.domain==='itinerary').outcome,'not_assessed');
 assert.equal(r.observations.finance.invoices.totals,null);assert.equal(r.observations.visibleNativeItineraryRows,null);
 assert.equal(r.coverage.sections.find(x=>x.section==='linkedNotes').visibleRows,null);
 assert.ok(!JSON.stringify(r,(_,v)=>typeof v==='bigint'?String(v):v).includes('secret'));
});
test('terminal tours require reconciliation, not fresh service planning',async()=>{
 for(const status of [{canceled:null},{finished:null}]){
  const a=base();a.core.getTour=async()=>[root({status,guide:{name:'',phone:[]},driver:{name:'',phone:[]}})];
  const r=await auditRun(a);
  for(const rule of ['guide_name_blank','driver_name_blank','service_configuration_review','requirement_not_terminal_or_reserved'])assert.equal(finding(r,rule),undefined);
  assert.ok(finding(r,'terminal_tour_open_requirement'));assert.equal(r.readiness,'not_certified');
 }
});
test('local dates handle DST, departure-day hotel is optional, meal identity uses recorded price categories',async()=>{
 const a=base(),dates=['2026-03-07T20:00:00Z','2026-03-08T19:00:00Z','2026-03-09T19:00:00Z'].map(d=>BigInt(Date.parse(d)/1000));
 a.core.getTour=async()=>[root({arrive:dates[0],departure:dates[2],days:3n})];
 a.core.getItineries=async()=>dates.map((d,i)=>day({day:d,breakfast:{...m,cadult:2n,cchild:10n,count:i===0?999n:12n},hotel:i===2?{...h,contact:{...supplier,code:'',name:''}}:h}));
 const r=await auditRun(a);
 assert.equal(r.observations.expectedInclusiveLocalDays,3);
 assert.equal(finding(r,'visible_itinerary_date_gap'),undefined);assert.equal(finding(r,'declared_day_count_differs'),undefined);
 assert.equal(finding(r,'meal_count_inconsistent').occurrences,1);
 assert.ok(!finding(r,'service_configuration_review').evidence.some(e=>e.field==='hotel'));
 assert.equal(finding(r,'meal_guest_coverage_review'),undefined);
});
test('audit rejects supplied snapshots, bad calendar, invalid input, and foreign relationships',async()=>{
 let calls=0;const a=base();a.core.getTour=async()=>{calls++;return [root()]};
 for(const invalid of [{...args,snapshot:{}},{...args,id:'0'},{...args,calendar:'43'},{...args,version:'v2'}])await assert.rejects(auditRun(a,invalid));
 assert.equal(calls,0);
 a.ledger.findInvoicesV2=async()=>[invoice({planId:[{todoId:id}]})];await assert.rejects(auditRun(a));
 let roots=0;const b=base();b.core.getTour=async()=>[root({adult:++roots===1?10n:11n})];await assert.rejects(auditRun(b));
});
test('confirmed reservation evidence only from linked current child records',async()=>{
 const a=base();a.solutions.getRequirementReservationsDetail=async()=>page([]);
 assert.ok(finding(await auditRun(a),'reserved_confirmation_not_visible'));
 a.solutions.getRequirementDetail=async()=>[req({updatedAt:2n})];
 const r=await auditRun(a);
 assert.equal(finding(r,'reserved_confirmation_not_visible'),undefined);
 assert.ok(finding(r,'reservation_confirmation_unassessed'));
});
test('financial totals preserve exact minor units, currency and scale; drafts and voids excluded',async()=>{
 const a=base();a.ledger.findInvoicesV2=async (_,__,p)=>p!==1n?[]:[
  invoice(),invoice({id:'INV-2',total:[money(10n)]}),
  invoice({id:'INV-3',total:[{amount:5n,decimals:3,currency:'CAD'}]}),
  invoice({id:'INV-4',total:[{amount:20n,decimals:2,currency:'USD'}],dueAt:[stamp-1n]}),
  invoice({id:'INV-D',lifecycle:{draft:null}}),invoice({id:'INV-V',lifecycle:{voided:null}})
 ];
 const r=await auditRun(a),f=r.observations.finance.invoices;
 assert.equal(f.formalRecords,4);
 assert.deepEqual(f.totals,[{currency:'CAD',decimals:2,amount:'9007199254741003',records:2},{currency:'CAD',decimals:3,amount:'5',records:1},{currency:'USD',decimals:2,amount:'20',records:1}]);
 assert.ok(finding(r,'invoice_due_date_precedes_issue_date'));
});
test('audit evidence samples bounded without dropping occurrence count',async()=>{
 const a=base(),blank={...supplier,code:'',name:''};
 a.core.getTour=async()=>[root({departure:stamp+5n*86400n,days:6n})];
 a.core.getItineries=async()=>Array.from({length:6},(_,i)=>day({day:stamp+BigInt(i)*86400n,hotel:{...h,contact:blank},breakfast:{...m,contact:blank},lunch:{...m,contact:blank},dinner:{...m,contact:blank}}));
 const f=finding(await auditRun(a),'service_configuration_review');
 assert.equal(f.occurrences,23);assert.equal(f.evidence.length,16);assert.equal(f.evidenceTruncated,true);
});
test('audit is private remote-only and rejects direct legacy or public calls',async()=>{
 for(const [pub,remote] of [[true,true],[false,false],[false,true]]){
  const reader=Object.assign(async()=>({ok:true}),remote?{remoteReadOnly:true}:{});
  const server=createMcpServer(pub,reader),client=new Client({name:'audit-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);assert.equal((await client.listTools()).tools.some(t=>t.name===auditTool),!pub&&remote);assert.equal(!!(await client.callTool({name:auditTool,arguments:args})).isError,pub||!remote);}
  finally{await client.close();await server.close();}
 }
});

const changeTool='icevent_private_tour_change_plan';
const changeRun=(targets,actors=base(),a=args)=>readDispatcher([String(c)],{},{},undefined,undefined,actors)(changeTool,{...a,...targets});
const impact=(r,rule)=>r.impacts.find(f=>f.rule===rule);
test('change plan shows explicit before/after and preserves unspecified values without touching business records',async()=>{
 const r=await changeRun({adult:'12'});
 assert.equal(r.planKind,'calendar_tour_v1_change_plan');assert.equal(r.status,'review_required');
 assert.equal(r.readOnly,true);assert.equal(r.executionAuthorized,false);assert.equal(r.requiresHumanReview,true);
 assert.deepEqual(r.changes,[{field:'adult',before:'10',after:'12',delta:'2'}]);
 assert.deepEqual(r.travellers,{before:'12',proposed:'14',delta:'2'});
 assert.equal(r.proposed.child,'2');assert.equal(r.proposed.infant,'0');assert.equal(r.proposed.arrive,String(stamp));
 assert.equal(impact(r,'proposed_nominal_room_capacity_review').evidence[0].proposed,'14');
 assert.ok(impact(r,'proposed_meal_coverage_review'));assert.ok(impact(r,'linked_reservation_review'));
 assert.ok(impact(r,'linked_assignment_review'));assert.ok(impact(r,'linked_record_review_contracts'));
 assert.ok(impact(r,'linked_financial_review_invoices'));assert.ok(impact(r,'linked_financial_review_expenses'));assert.ok(impact(r,'financial_impact_amount_unknown'));
 assert.ok(impact(r,'coverage_assets'));assert.ok(impact(r,'coverage_originalFiles'));
 assert.ok(impact(r,'linked_document_review'));assert.match(r.planFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(impact(r,'visible_day_outside_proposed_range'),undefined);
});
test('count change includes infant and explicit zero; identical target is no-change, not an execution',async()=>{
 const r=await changeRun({adult:'0',child:'0',infant:'1'});
 assert.deepEqual(r.travellers,{before:'12',proposed:'1',delta:'-11'});
 assert.equal(r.changes.length,3);assert.equal(impact(r,'zero_proposed_travellers'),undefined);
 const z=await changeRun({adult:'0',child:'0',infant:'0'});assert.ok(impact(z,'zero_proposed_travellers'));
 const noop=await changeRun({adult:'10'});
 assert.equal(noop.status,'no_change');assert.deepEqual(noop.changes,[]);assert.deepEqual(noop.impacts,[]);assert.equal(noop.executionAuthorized,false);
});
test('date shift finds verified visible day outside target and proposed dates missing, never moves records',async()=>{
 const r=await changeRun({arrive:String(stamp+86400n),departure:String(stamp+2n*86400n)});
 assert.equal(r.dates.proposed.arrival,'2026-12-25');assert.equal(r.dates.proposed.departure,'2026-12-26');
 assert.equal(r.dates.proposed.inclusiveDays,2);assert.equal(r.dates.localDateRangeChanged,true);
 assert.equal(impact(r,'visible_day_outside_proposed_range').level,'conflict');
 assert.deepEqual(impact(r,'proposed_date_without_visible_row').evidence.map(x=>x.localDate),['2026-12-25','2026-12-26']);
 assert.ok(impact(r,'configured_service_timing_review_hotel'));assert.ok(impact(r,'linked_interval_outside_proposed_contracts'));
 assert.ok(impact(r,'linked_time_unassessed_reservations'));assert.equal(impact(r,'proposed_meal_coverage_review'),undefined);
 const time=await changeRun({arrive:String(stamp+3600n)});
 assert.equal(time.dates.localDateRangeChanged,false);assert.equal(impact(time,'visible_day_outside_proposed_range'),undefined);
 assert.equal(impact(time,'proposed_date_without_visible_row'),undefined);assert.ok(impact(time,'itinerary_timing_review'));
});
test('DST uses local calendar dates, incomplete/unverified itinerary never establishes missing dates',async()=>{
 const a=base(),dates=['2026-03-07T20:00:00Z','2026-03-08T19:00:00Z','2026-03-09T19:00:00Z'].map(d=>BigInt(Date.parse(d)/1000));
 a.core.getTour=async()=>[root({arrive:dates[0],departure:dates[1],days:2n})];
 a.core.getItineries=async()=>[day({day:dates[0]}),day({day:1n})];
 const r=await changeRun({departure:String(dates[2])},a);
 assert.equal(r.dates.proposed.inclusiveDays,3);assert.ok(impact(r,'declared_days_recheck'));
 assert.ok(impact(r,'itinerary_day_mapping_unknown'));assert.ok(impact(r,'proposed_date_coverage_unknown'));
 assert.equal(impact(r,'proposed_date_without_visible_row'),undefined);
 a.core.getItineries=async()=>{throw Error('secret')};
 const p=await changeRun({departure:String(dates[2])},a);
 assert.equal(p.coverage.sections.find(s=>s.section==='itinerary').visibleRows,null);
 assert.ok(impact(p,'proposed_date_coverage_unknown'));assert.ok(impact(p,'coverage_itinerary'));
});
test('linked active children remain reviewable even with terminal requirement; partial children stay unknown',async()=>{
 const a=base();
 a.solutions.getRequirementsBySourceDetail=async()=>page([req({status:{fulfilled:null}})]);
 a.solutions.getRequirementDetail=async()=>[req({status:{fulfilled:null}})];
 a.solutions.getRequirementReservationsDetail=async()=>page([reservation],[12n]);
 const r=await changeRun({adult:'12'},a);
 assert.equal(impact(r,'linked_requirement_review'),undefined);
 assert.ok(impact(r,'linked_reservation_review'));assert.ok(impact(r,'linked_assignment_review'));
 assert.ok(impact(r,'linked_child_coverage_reservations'));assert.ok(impact(r,'coverage_requirements'));
});
test('invalid effective dates and terminal/background-invalid tours block instead of suggesting operations',async()=>{
 const invalid=await changeRun({arrive:String(stamp+2n*86400n)});
 assert.equal(invalid.status,'blocked');assert.ok(invalid.blockedReasons.includes('proposed_dates_invalid'));assert.equal(invalid.impacts.length,0);
 const long=await changeRun({departure:String(stamp+367n*86400n)});
 assert.equal(long.status,'blocked');assert.ok(long.blockedReasons.includes('proposed_date_span_exceeds_366_days'));
 for(const status of [{finished:null},{canceled:null}]){
  const a=base();a.core.getTour=async()=>[root({status})];const r=await changeRun({adult:'12'},a);
  assert.equal(r.status,'blocked');assert.ok(r.blockedReasons.includes('terminal_tour_requires_separate_reconciliation'));assert.equal(r.impacts.length,0);
 }
 const a=base();a.core.getTour=async()=>[root({tz:'invalid'})];
 const r=await changeRun({adult:'12'},a);assert.equal(r.status,'blocked');assert.ok(r.blockedReasons.includes('current_summary_not_validated'));
});
test('plan fingerprint verifies exact observed data and targets, reports changed baseline without granting permission',async()=>{
 const p=await changeRun({adult:'12'});
 const same=await changeRun({adult:'12',expectedPlanFingerprint:p.planFingerprint});
 assert.equal(same.planFingerprint,p.planFingerprint);assert.equal(same.fingerprintComparison,'matches_observed_fields_only');
 assert.equal(same.status,'review_required');assert.equal(same.executionAuthorized,false);
 const a=base();a.ledger.findInvoicesV2=async(_,__,p)=>p===1n?[invoice({paymentStatus:{paid:null}})]:[];
 const stale=await changeRun({adult:'12',expectedPlanFingerprint:p.planFingerprint},a);
 assert.equal(stale.status,'stale_review');assert.equal(stale.fingerprintComparison,'baseline_or_request_changed');
 assert.notEqual(stale.planFingerprint,p.planFingerprint);
 const different=await changeRun({adult:'13',expectedPlanFingerprint:p.planFingerprint});
 assert.equal(different.status,'stale_review');assert.equal(different.executionAuthorized,false);
 const rootChanged=base();rootChanged.core.getTour=async()=>[root({adult:11n})];
 const changed=await changeRun({adult:'12',expectedPlanFingerprint:p.planFingerprint},rootChanged);
 assert.equal(changed.status,'stale_review');assert.equal(changed.changes[0].delta,'1');
});
test('strict plan input rejects absent targets, relative or injected changes, out-of-range values and unauthorized scope before any read',async()=>{
 const a=base();let calls=0;a.core.getTour=async()=>{calls++;return [root()]};
 for(const t of [{},{expectedPlanFingerprint:'a'.repeat(64)},{adultDelta:'2'},{adult:12},{adult:'-1'},{adult:'100001'},{adult:'01'},
  {adult:'12',snapshot:{}},{adult:'12',actor:'actor'},{adult:'12',tz:'America/Toronto'},{adult:'12',status:'confirmed'},
  {adult:'12',expectedPlanFingerprint:'x'.repeat(64)},{arrive:'0'},{departure:'253402300800'},{arrive:'2',departure:'1'}]){
  assert.equal(validReadArguments(changeTool,{...args,...t}),false,JSON.stringify(t));
  await assert.rejects(changeRun(t,a));
 }
 await assert.rejects(changeRun({adult:'12'},a,{...args,calendar:'43'}));
 await assert.rejects(changeRun({adult:'12'},a,{...args,id:'0'}));assert.equal(calls,0);
 const b=base();b.solutions.getRequirementReservationsDetail=async()=>page([{...reservation,calendar:43n}]);
 await assert.rejects(changeRun({adult:'12'},b));
 const changed=base();let n=0;changed.core.getTour=async()=>[root({child:++n===1?2n:3n})];await assert.rejects(changeRun({adult:'12'},changed));
});
test('plan caps evidence while retaining occurrence counts and omits new financial amounts',async()=>{
 const a=base();a.core.getTour=async()=>[root({departure:stamp+5n*86400n,days:6n})];
 a.core.getItineries=async()=>Array.from({length:6},(_,i)=>day({day:stamp+BigInt(i)*86400n,lunch:m}));
 const r=await changeRun({adult:'12'},a),f=impact(r,'configured_service_quantity_review_meals');
 assert.equal(f.occurrences,18);assert.equal(f.evidence.length,16);assert.equal(f.evidenceTruncated,true);
 assert.equal(r.newTotal,undefined);assert.ok(!JSON.stringify(r,(_,v)=>typeof v==='bigint'?String(v):v).includes('9007199254740993'));
});
test('change plan private remote-only: discovery and direct call both enforce boundary',async()=>{
 for(const [pub,remote] of [[true,true],[false,false],[false,true]]){
  let calls=0;const reader=Object.assign(async()=>{calls++;return {ok:true}},remote?{remoteReadOnly:true}:{});
  const server=createMcpServer(pub,reader),client=new Client({name:'change-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);const listed=(await client.listTools()).tools.find(t=>t.name===changeTool);
   assert.equal(!!listed,!pub&&remote);if(listed)assert.equal(listed.annotations.readOnlyHint,true);
   assert.equal(!!(await client.callTool({name:changeTool,arguments:{...args,adult:'12'}})).isError,pub||!remote);
   assert.equal(calls,!pub&&remote?1:0);}
  finally{await client.close();await server.close();}
 }
});

const preflightTool='icevent_private_tour_transaction_preflight';
const preflightRun=(targets,actors=base(),a=args)=>readDispatcher([String(c)],{},{},undefined,undefined,actors)(preflightTool,{...a,...targets});
test('matching fresh plan is still execution-blocked by missing native CAS and transaction approval',async()=>{
 const p=await changeRun({adult:'12'});
 const r=await preflightRun({adult:'12',expectedPlanFingerprint:p.planFingerprint});
 assert.equal(r.kind,'calendar_tour_v1_transaction_preflight');assert.equal(r.planFingerprint,p.planFingerprint);
 assert.equal(r.fingerprintComparison,'matches_observed_fields_only');assert.equal(r.status,'execution_blocked');
 assert.equal(r.readOnly,true);assert.equal(r.executionAuthorized,false);assert.equal(r.journalPersisted,false);
 assert.equal(r.candidate.changes[0].delta,'2');assert.ok(r.manualReview.unassessed.some(x=>x.section==='assets'));
 assert.equal(r.gates.find(x=>x.gate==='native_atomic_precondition_and_idempotency').status,'blocked');
 assert.equal(r.gates.find(x=>x.gate==='durable_execution_journal').status,'not_connected');
 assert.equal(r.gates.find(x=>x.gate==='transaction_specific_approval').status,'not_satisfied');
 assert.equal(r.recoveryPolicy.retryAutomatically,false);assert.equal(r.recoveryPolicy.compensateAutomatically,false);
 assert.equal(r.transactionId,undefined);assert.equal(r.manifest,undefined);assert.equal(r.nativePayload,undefined);
});
test('plan change, terminal state and no-op distinguish stale, blocked and no-change with no candidate',async()=>{
 const p=await changeRun({adult:'12'});
 const a=base();a.core.getTour=async()=>[root({adult:11n})];
 const stale=await preflightRun({adult:'12',expectedPlanFingerprint:p.planFingerprint},a);
 assert.equal(stale.status,'stale_review');assert.equal(stale.candidate,null);
 const wrong=await preflightRun({adult:'13',expectedPlanFingerprint:p.planFingerprint});
 assert.equal(wrong.status,'stale_review');assert.equal(wrong.executionAuthorized,false);assert.equal(wrong.candidate,null);
 const terminal=base();terminal.core.getTour=async()=>[root({status:{finished:null}})];
 const stopped=await preflightRun({adult:'12',expectedPlanFingerprint:p.planFingerprint},terminal);
 assert.equal(stopped.status,'blocked');assert.equal(stopped.candidate,null);
 const noop=await changeRun({adult:'10'});const unchanged=await preflightRun({adult:'10',expectedPlanFingerprint:noop.planFingerprint});
 assert.equal(unchanged.status,'no_change');assert.equal(unchanged.candidate,null);assert.equal(unchanged.executionAuthorized,false);
 const mismatchedNoop=await preflightRun({adult:'10',expectedPlanFingerprint:'a'.repeat(64)});assert.equal(mismatchedNoop.status,'stale_review');
});
test('preflight rejects missing exact targets/fingerprint, injected approvals and unauthorized calendar before reads',async()=>{
 let calls=0;const a=base();a.core.getTour=async()=>{calls++;return [root()]};
 for(const t of [{adult:'12'},{expectedPlanFingerprint:'a'.repeat(64)},{adult:'12',expectedPlanFingerprint:'x'.repeat(64)}, {adult:'12',expectedPlanFingerprint:'a'.repeat(64),approved:true},{adult:'12',expectedPlanFingerprint:'a'.repeat(64),manifest:{}},{adult:'12',expectedPlanFingerprint:'a'.repeat(64),requestId:'request'}]){
  assert.equal(validReadArguments(preflightTool,{...args,...t}),false);await assert.rejects(preflightRun(t,a));
 }
 await assert.rejects(preflightRun({adult:'12',expectedPlanFingerprint:'a'.repeat(64)},a,{...args,calendar:'43'}));assert.equal(calls,0);
 const b=base();b.ledger.findInvoicesV2=async()=>[invoice({planId:[{todoId:id}]})];
 await assert.rejects(preflightRun({adult:'12',expectedPlanFingerprint:'a'.repeat(64)},b));
});
test('preflight private remote-only, read-only, no workflow execution tool discovered',async()=>{
 for(const [pub,remote] of [[true,true],[false,false],[false,true]]){
  let calls=0;const reader=Object.assign(async()=>{calls++;return {executionAuthorized:false}},remote?{remoteReadOnly:true}:{});
  const server=createMcpServer(pub,reader),client=new Client({name:'preflight-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);const tools=(await client.listTools()).tools,listed=tools.find(t=>t.name===preflightTool);
   assert.equal(!!listed,!pub&&remote);if(listed){assert.equal(listed.annotations.readOnlyHint,true);assert.ok(listed.inputSchema.required.includes('expectedPlanFingerprint'));}
   assert.ok(!tools.some(t=>/^icevent_private_(execute|approve|claim)_tour_transaction/.test(t.name)));
   assert.equal(!!(await client.callTool({name:preflightTool,arguments:{...args,adult:'12',expectedPlanFingerprint:'a'.repeat(64)}})).isError,pub||!remote);
   assert.equal(calls,!pub&&remote?1:0);}
  finally{await client.close();await server.close();}
 }
});
