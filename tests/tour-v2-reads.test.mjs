import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDL} from '@icp-sdk/core/candid';
import {readDispatcher,createReadIdls,privateTools,validReadArguments,tourV2Operations} from '../dist/readDispatcher.js';
const c=42n,id=7n,oid=91n,op='a'.repeat(64),principal='caller';
const ref=(resourceType,id)=>({resourceType,id:String(id)});
const source=ref('tour','v2:7'),occ=ref('occurrence',oid);
const original={id,calendar:c,code:'C-7',title:'Tour',description:'draft',travellers:{adult:4n,child:1n,infant:0n},status:{draft:null},createdAt:0n,updatedAt:10n};
const occurrence={id:oid,source,start:1790000000n,end:[],timezone:'America/Vancouver',location:[],status:{scheduled:null},revision:1n,updatedAt:1n};
const seat={id:2n,resource:source,sourceRef:[source],occurrenceRef:[occ],start:1n,end:2n,quantity:1n,status:{confirmed:null},holdExpiresAt:[],revision:1n,updatedAt:0n};
const booking={binding:{reservationId:10n,calendarId:c,occurrenceId:oid,quantity:1n,resourceReservationIds:[2n]},reservationStatus:{confirmed:null},seats:[seat],observedAt:2n};
const day={id:1n,tourId:id,dayIndex:1n,title:'Day',routeFrom:[],routeVia:[],routeTo:[],notes:[],updatedAt:1n};
const item={id:3n,tourId:id,dayId:1n,position:1n,title:'Hotel',description:'',kind:{accommodation:null},occurrenceRef:[occ],updatedAt:1n};
const assignment={id:4n,calendar:c,tourId:id,subject:'staff',role:{guide:null},status:{active:null},validFrom:[],validUntil:[],updatedAt:1n};
const links={itemId:3n,supplierRef:[ref('calendarSupplier',8)],providerRef:[],serviceRef:[],requirementRef:[],serviceAgreementRef:[],reservationRef:[],resourceReservationRefs:[],voucherRefs:[],invoiceRefs:[ref('invoice','INV-3')],paymentRefs:[],updatedAt:1n};
const receipt={subject:principal,input:{calendar:c,tourId:id,operationId:op,expectedRevision:1n,patch:{adult:[5n],child:[],infant:[]}},resultingRevision:2n,before:original.travellers,after:{adult:5n,child:1n,infant:0n},committedAt:1n};
const ok=v=>({ok:v}),page=items=>ok({items,nextCursor:[]});
function fixture(overrides={},ledgerOverride){
 const calls=[];
 const methods={getTourV2:async()=>ok(original),getTourRevisionV2:async()=>ok({tour:original,revision:2n}),getTourOccurrencesV2:async()=>ok([occurrence]),getTourItineraryV2:async()=>ok({days:[day],items:[item]}),listTourOccurrenceBookingsV2:async(t,o,p)=>{assert.equal(t,id);assert.equal(o,oid);assert.equal(p.limit,20n);return page([booking])},getTourStaffAssignmentsV2:async()=>ok([assignment]),listTourResourceReservationsV2:async()=>page([seat]),getItineraryCommerceLinksV2:async i=>{assert.equal(i,3n);return ok([links])},listCalendarSuppliersV2:async()=>ok({items:[{canonical:{id:8n,calendar:c,displayName:"Hotel",categories:["accommodation"],preferred:true,status:{active:null},updatedAt:1n}}],next:[]}),getTourMutationReceiptV2:async(...a)=>{assert.deepEqual(a,[c,id,op]);return ok([receipt])},...overrides};
 const solutions=Object.fromEntries(Object.entries(methods).map(([k,v])=>[k,async(...args)=>{calls.push(k);return v(...args)}]));
 const dispatcher=readDispatcher(['42'],{}, {},undefined,undefined,undefined,{solutions,subject:principal,ledger:ledgerOverride??{getInvoiceV2:async()=>ok({id:"INV-3",calendarId:c,invoiceDate:1n,subtotal:[],tax:[],total:[],dueAt:[],lifecycle:{draft:null},paymentStatus:{unpaid:null}})}});
 return {calls,read:(name,args={})=>dispatcher('icevent_private_'+name,{calendar:'42',id:'7',...args})};
}
test('all new operations read only via explicit V2 schema and dispatch',async()=>{
 const {read,calls}=fixture();
 const context=await read('tour_business_context_v2');
 assert.equal(context.resourceId,'tour:v2:7');assert.equal(context.revision.value,2n);
 assert.equal(context.bookings.status,'read');assert.equal(context.bookings.items[0].items[0].reservationId,10n);
 assert.equal(context.commerceLinks.items[0].links.invoiceRefs[0].id,'INV-3');
 assert.equal(context.financialRecords.invoices.status,'read');assert.equal(context.financialRecords.invoices.items[0].record.id,'INV-3');assert.equal(context.financialRecords.expenses.status,'unsupported');assert.equal(context.suppliers.items[0].displayName,'Hotel');assert.equal(context.documents.status,'unsupported');assert.equal(context.executionAllowed,false);
 assert.equal((await read('tour_revision_v2')).revision,2n);
 assert.equal((await read('tour_occurrences_v2')).items[0].id,oid);
 assert.equal((await read('tour_bookings_v2',{occurrenceId:'91'})).items[0].seats[0].status,'confirmed');
 assert.equal((await read('tour_assignments_v2')).items[0].subject,'staff');
 assert.equal((await read('tour_resource_reservations_v2')).items[0].id,2n);
 assert.equal((await read('tour_commerce_links_v2',{itemId:'3'})).evidence,'declared_references_only_not_dereferenced');
 assert.equal((await read('tour_mutation_receipt_v2',{operationId:op})).receipt.resultingRevision,2n);
 assert.ok(calls.every(k=>/^(get|list)/.test(k)));
 for(const name of tourV2Operations){const tool=privateTools.find(x=>x.name==='icevent_private_'+name);assert.equal(tool.annotations.readOnlyHint,true)}
 const service=createReadIdls(IDL).tourV2SolutionsIDL();
 assert.equal(service._fields.find(([n])=>n==='getTourRevisionV2')[1].annotations[0],'query');
 assert.equal(service._fields.find(([n])=>n==='getTourMutationReceiptV2')[1].annotations[0],'query');
 assert.ok(service._fields.every(([n])=>/^(get|list)/.test(n)));
});
test('scope mismatch fails closed; no downstream before parent, no foreign child disclosure',async()=>{
 const f=fixture({getTourV2:async()=>ok({...original,calendar:43n})});
 await assert.rejects(f.read('tour_business_context_v2'));assert.deepEqual(f.calls,['getTourV2']);
 for(const override of [
  {getTourOccurrencesV2:async()=>ok([{...occurrence,source:ref('tour','7')}])},
  {getTourItineraryV2:async()=>ok({days:[day],items:[{...item,dayId:9n}]})},
  {getTourItineraryV2:async()=>ok({days:[day],items:[{...item,occurrenceRef:[ref('occurrence',999)]}]})},
  {listTourOccurrenceBookingsV2:async()=>page([{...booking,binding:{...booking.binding,calendarId:43n}}])},
  {listTourOccurrenceBookingsV2:async()=>page([{...booking,seats:[{...seat,sourceRef:[ref('tour','v2:99')]}]}])},
  {getTourStaffAssignmentsV2:async()=>ok([{...assignment,tourId:8n}])},
  {getItineraryCommerceLinksV2:async()=>ok([{...links,itemId:99n}])},
  {listCalendarSuppliersV2:async()=>ok({items:[{canonical:{id:8n,calendar:43n}}],next:[]})}
 ])await assert.rejects(fixture(override).read('tour_business_context_v2'));
 const t=fixture();await assert.rejects(t.read('tour_bookings_v2',{occurrenceId:'92'}));assert.ok(!t.calls.includes('listTourOccurrenceBookingsV2'));
 await assert.rejects(t.read('tour_commerce_links_v2',{itemId:'4'}));assert.ok(!t.calls.includes('getItineraryCommerceLinksV2'));
});
test('native denial and rolling deployment remain explicit, partial pagination is not absence',async()=>{
 const f=fixture({getTourRevisionV2:async()=>{throw Error('missing method')},getTourStaffAssignmentsV2:async()=>({err:'denied'}),listTourOccurrenceBookingsV2:async()=>({err:'denied'})});
 const context=await f.read('tour_business_context_v2');assert.equal(context.revision.status,'unavailable');assert.equal(context.staffAssignments.status,'unavailable');assert.equal(context.bookings.status,'partial');assert.equal(context.bookings.items[0].status,'unavailable');
 const g=fixture({getTourOccurrencesV2:async()=>ok([occurrence,{...occurrence,id:92n}])});
 const first=await g.read('tour_occurrences_v2',{limit:'1'});assert.equal(first.status,'partial');assert.equal(first.nextCursor,91n);
 assert.equal((await g.read('tour_occurrences_v2',{cursor:'91',limit:'1'})).items[0].id,92n);
 let n=0;await assert.rejects(fixture({getTourRevisionV2:async()=>ok({tour:original,revision:BigInt(++n)})}).read('tour_business_context_v2'));
});
test('receipts are caller-scoped, exact operation; invalid fields rejected before read',async()=>{
 for(const changed of [{subject:'someone'},{input:{...receipt.input,operationId:'b'.repeat(64)}},{input:{...receipt.input,calendar:43n}}])
  await assert.rejects(fixture({getTourMutationReceiptV2:async()=>ok([{...receipt,...changed}])}).read('tour_mutation_receipt_v2',{operationId:op}));
 assert.equal((await fixture({getTourMutationReceiptV2:async()=>ok([])}).read('tour_mutation_receipt_v2',{operationId:op})).status,'not_found');
 for(const args of [{operationId:'A'.repeat(64)},{operationId:op,snapshot:'x'},{operationId:op,calendar:'43'}]){const f=fixture();await assert.rejects(f.read('tour_mutation_receipt_v2',args));assert.equal(f.calls.length,0)}
 assert.equal(validReadArguments('icevent_private_tour_bookings_v2',{calendar:'42',id:'7',occurrenceId:'0'}),false);
 assert.equal(validReadArguments('icevent_private_updateTourCountsIfRevisionV2',{calendar:'42',id:'7'}),false);
});

test('referenced ledger records must match exact opaque ID and Calendar',async()=>{
 for(const row of [{id:'INV-3',calendarId:43n},{id:'OTHER',calendarId:c}])await assert.rejects(fixture({}, {getInvoiceV2:async()=>ok(row)}).read('tour_business_context_v2'));
 const denied=await fixture({}, {getInvoiceV2:async()=>({err:'denied'})}).read('tour_business_context_v2');
 assert.equal(denied.financialRecords.invoices.status,'partial');assert.equal(denied.financialRecords.invoices.items[0].status,'unavailable');
});

const previewOp='tour_count_change_preview_v2';
const noDeparture={getTourOccurrencesV2:async()=>ok([]),getTourItineraryV2:async()=>ok({days:[],items:[]}),getTourStaffAssignmentsV2:async()=>ok([]),listTourResourceReservationsV2:async()=>page([])};
test('V2 count preview uses absolute targets, explicit zero, omission and exact arithmetic; creates no approval or operation',async()=>{
 const f=fixture(noDeparture),p=await f.read(previewOp,{adult:'6',child:'0'});
 assert.equal(p.status,'review_required');assert.equal(p.resourceId,'tour:v2:7');assert.equal(p.revision,'2');
 assert.deepEqual(p.before,{adult:'4',child:'1',infant:'0'});assert.deepEqual(p.target,{adult:'6',child:'0',infant:null});
 assert.deepEqual(p.after,{adult:'6',child:'0',infant:'0'});assert.deepEqual(p.delta,{adult:'2',child:'-1',infant:'0'});
 assert.equal(p.totalBefore,'5');assert.equal(p.totalAfter,'6');assert.equal(p.totalDelta,'1');
 assert.equal(p.dependencies.occurrences.observedCount,0);assert.equal(p.dependencies.externalCommitments.status,'unknown');
 assert.match(p.previewFingerprint,/^[a-f0-9]{64}$/);assert.equal(p.approvalRecorded,false);assert.equal(p.journalPersisted,false);assert.equal(p.executionAllowed,false);
 assert.equal(Object.hasOwn(p,'operationId'),false);assert.ok(f.calls.every(k=>/^(get|list)/.test(k)));
 assert.equal((await f.read(previewOp,{adult:'4'})).status,'no_change');
});
test('preview input rejects missing, over-limit, noncanonical, relative and arbitrary action fields before native reads',async()=>{
 for(const args of [{},{adult:'100001'},{adult:'01'},{adult:'-1'},{adult:'1.0'},{adult:1},{adult:' 1'},{adult:'2',delta:'1'},{adult:'2',operationId:op},{adult:'2',expectedPreviewFingerprint:'A'.repeat(64)},{adult:'2',calendar:'43'},{adult:'2',id:'0'}]){
   const f=fixture();await assert.rejects(f.read(previewOp,args));assert.equal(f.calls.length,0);
 }
 assert.equal((await fixture(noDeparture).read(previewOp,{adult:'100000'})).after.adult,'100000');
});
test('all lifecycle and occurrence gates fail closed, even cancelled occurrence',async()=>{
 const scheduled=await fixture().read(previewOp,{adult:'6'});assert.equal(scheduled.status,'blocked');assert.equal(scheduled.reason,'canonical_occurrences_require_separate_review');
 const cancelled=await fixture({getTourOccurrencesV2:async()=>ok([{...occurrence,status:{cancelled:null}}])}).read(previewOp,{adult:'6'});assert.equal(cancelled.status,'blocked');
 for(const status of ['confirmed','operating','completed','cancelled','archived']){
   const t={...original,status:{[status]:null}};
   const p=await fixture({...noDeparture,getTourV2:async()=>ok(t),getTourRevisionV2:async()=>ok({tour:t,revision:2n})}).read(previewOp,{adult:'6'});
   assert.equal(p.reason,'native_draft_only');assert.equal(p.executionAllowed,false);
 }
});
test('denied native revision or occurrence is unavailable, and partial dependency evidence is not absence',async()=>{
 const f=fixture({getTourRevisionV2:async()=>({err:{unavailable:null}})});
 const p=await f.read(previewOp,{adult:'6'});assert.equal(p.status,'unavailable');assert.equal(p.previewFingerprint,null);assert.deepEqual(f.calls,['getTourV2','getTourRevisionV2','getTourV2']);
 const q=await fixture({...noDeparture,getTourOccurrencesV2:async()=>({err:'denied'}),getTourItineraryV2:async()=>({err:'denied'})}).read(previewOp,{adult:'6'});
 assert.equal(q.status,'unavailable');assert.equal(q.dependencies.occurrences.observedCount,null);assert.equal(q.dependencies.commerce.observedItems,null);
 const r=await fixture({...noDeparture,getTourStaffAssignmentsV2:async()=>({err:'denied'})}).read(previewOp,{adult:'6'});assert.equal(r.status,'review_required');assert.equal(r.dependencies.staffAssignments.observedCount,null);
});
test('advisory fingerprint stable for identical observed evidence, changed targets or dependency status stale, never approval',async()=>{
 const f=fixture(noDeparture),p=await f.read(previewOp,{adult:'6'});
 const same=await f.read(previewOp,{adult:'6',expectedPreviewFingerprint:p.previewFingerprint});assert.equal(same.previewFingerprint,p.previewFingerprint);assert.equal(same.status,'review_required');
 const changed=await f.read(previewOp,{adult:'7',expectedPreviewFingerprint:p.previewFingerprint});assert.equal(changed.status,'stale_review');assert.equal(changed.eligibility.status,'review_required');
 const scheduled=await fixture().read(previewOp,{adult:'6',expectedPreviewFingerprint:p.previewFingerprint});assert.equal(scheduled.status,'stale_review');assert.equal(scheduled.eligibility.status,'blocked');
 assert.equal(changed.fingerprintIsApproval,false);
});
test('preview detects native revision race, wrong calendar and foreign child references; returns only dependency summaries',async()=>{
 let n=1;await assert.rejects(fixture({...noDeparture,getTourRevisionV2:async()=>ok({tour:original,revision:BigInt(n++)})}).read(previewOp,{adult:'6'}));
 await assert.rejects(fixture({getTourV2:async()=>ok({...original,calendar:99n})}).read(previewOp,{adult:'6'}));
 await assert.rejects(fixture({getTourOccurrencesV2:async()=>ok([{...occurrence,source:ref('tour','v2:99')}])}).read(previewOp,{adult:'6'}));
 const p=await fixture().read(previewOp,{adult:'6'});const serialized=JSON.stringify(p,(_,v)=>typeof v==='bigint'?String(v):v);
 assert.equal(p.dependencies.commerce.itemsWithDeclaredLinks,1);
 for(const privateField of ['"subject":"staff"','INV-3','"title":"Hotel"','"reservationId"'])assert.ok(!serialized.includes(privateField));
 assert.equal(p.dependencies.finance.status,'read');assert.equal(p.dependencies.finance.invoices.missingAmounts,1);
});

const money=(amount,currency='CAD',decimals=2)=>({amount:BigInt(amount),currency,decimals});
const invoiceRecord=(invoiceId='INV-3',total=money(12000))=>({id:invoiceId,calendarId:c,invoiceDate:1n,dueAt:[],subtotal:[],tax:[],total:[total],lifecycle:{issued:null},paymentStatus:{partial:null}});
const paymentRecord=(paymentId=12n,amount=money(5000))=>({id:paymentId,calendarId:c,amount,source:{invoice:'INV-3'},state:{settled:null},effectiveAt:1n,settledAt:[2n]});
test('impact evidence summarizes booking states by departure, itinerary types, supplier and exact financial references',async()=>{
 const multi={...links,paymentRefs:[ref('payment',12)]};
 const f=fixture({getItineraryCommerceLinksV2:async()=>ok([multi])},{getInvoiceV2:async()=>ok(invoiceRecord()),getPayment:async()=>ok(paymentRecord())});
 const p=await f.read(previewOp,{adult:'9'});
 const d=p.dependencies;
 assert.equal(p.status,'blocked');assert.equal(p.previewEvidenceVersion,2);assert.equal(p.impact.status,'manual_review_required');
 assert.equal(d.itinerary.byKind.accommodation,1);assert.equal(d.staffAssignments.byState.active,1);assert.equal(d.resourceReservations.byState.confirmed,1);
 assert.equal(d.bookings.status,'read');assert.equal(d.bookings.byOccurrence[0].observedBookingQuantity,'1');assert.equal(d.bookings.byOccurrence[0].byState.confirmed,1);
 assert.equal(d.suppliers.byState.active,1);assert.equal(d.finance.invoices.byState.issued,1);assert.equal(d.finance.invoices.byPaymentStatus.partial,1);
 assert.deepEqual(d.finance.invoices.recordedAmounts,[{state:'issued',currency:'CAD',decimals:2,amountMinor:'12000',records:1}]);
 assert.deepEqual(d.finance.payments.recordedAmounts,[{state:'settled',currency:'CAD',decimals:2,amountMinor:'5000',records:1}]);
 assert.equal(d.finance.projectedCostDelta,null);assert.equal(d.finance.projectedRefund,null);assert.equal(p.impact.capacityVerified,false);
 assert.ok(p.impact.reviewChecklist.some(x=>x.area==='accommodation'));assert.equal(p.executionAllowed,false);
 const serialized=JSON.stringify(p,(_,v)=>typeof v==='bigint'?String(v):v);
 assert.ok(!serialized.includes('INV-3'));assert.ok(!serialized.includes('"subject":"staff"'));assert.ok(!serialized.includes('"displayName"'));
});
test('financial references deduplicate across items, preserve currency/scale, never net invoices against payments',async()=>{
 const invoices=[ref('invoice','A'),ref('invoice','B'),ref('invoice','C')],calls=[];
 const f=fixture({getTourItineraryV2:async()=>ok({days:[day],items:[item,{...item,id:4n,position:2n}]}),getItineraryCommerceLinksV2:async itemId=>ok([{...links,itemId,invoiceRefs:invoices}])},
 {getInvoiceV2:async invoiceId=>{calls.push(invoiceId);return ok(invoiceRecord(invoiceId,invoiceId==='A'?money(100,'CAD',2):invoiceId==='B'?money(200,'USD',2):money(300,'CAD',3)))}});
 const p=await f.read(previewOp,{child:'4'});
 assert.deepEqual(calls.sort(),['A','B','C']);assert.equal(p.dependencies.finance.invoices.declaredCount,3);
 assert.deepEqual(p.dependencies.finance.invoices.recordedAmounts.map(x=>[x.currency,x.decimals,x.amountMinor]),[['CAD',2,'100'],['CAD',3,'300'],['USD',2,'200']]);
});
test('partial booking pages and denied or malformed finance stay explicitly incomplete',async()=>{
 const f=fixture({listTourOccurrenceBookingsV2:async()=>ok({items:[booking],nextCursor:[10n]}),listCalendarSuppliersV2:async()=>({err:'denied'}),getItineraryCommerceLinksV2:async()=>ok([{...links,invoiceRefs:[ref('invoice','A'),ref('invoice','B')]}])},
 {getInvoiceV2:async invoiceId=>invoiceId==='A'?({err:'denied'}):ok(invoiceRecord(invoiceId,money(5,'bad currency')))});
 const p=await f.read(previewOp,{adult:'9'}),d=p.dependencies;
 assert.equal(d.bookings.status,'partial');assert.equal(d.bookings.byOccurrence[0].status,'partial');
 assert.equal(d.suppliers.status,'unavailable');assert.equal(d.finance.status,'partial');assert.equal(d.finance.invoices.unavailableRecords,1);assert.equal(d.finance.invoices.invalidRecords,1);assert.deepEqual(d.finance.invoices.recordedAmounts,[]);
 assert.equal(d.externalCommitments.status,'unknown');
 const denied=await fixture({listTourOccurrenceBookingsV2:async()=>({err:'denied'}),getTourItineraryV2:async()=>({err:'denied'})}).read(previewOp,{adult:'9'});
 assert.equal(denied.dependencies.bookings.observedRecords,null);assert.equal(denied.dependencies.finance.status,'unavailable');assert.equal(denied.dependencies.suppliers.observedCount,null);
});
test('fingerprint ignores volatile booking observation timestamps but detects changed booking or financial evidence',async()=>{
 let time=0n,quantity=1n,amount=100n;
 const f=fixture({listTourOccurrenceBookingsV2:async()=>page([{...booking,binding:{...booking.binding,quantity},observedAt:++time}])},{getInvoiceV2:async()=>ok(invoiceRecord('INV-3',money(amount)))});
 const args={adult:'9'},first=await f.read(previewOp,args);
 const check=()=>f.read(previewOp,{...args,expectedPreviewFingerprint:first.previewFingerprint});
 assert.equal((await check()).previewFingerprint,first.previewFingerprint);
 quantity=2n;assert.equal((await check()).status,'stale_review');
 quantity=1n;amount=110n;assert.equal((await check()).status,'stale_review');
});
test('expanded preview fails closed on cross-calendar booking, supplier or ledger records',async()=>{
 for(const [override,ledger] of [[{listTourOccurrenceBookingsV2:async()=>page([{...booking,binding:{...booking.binding,calendarId:43n}}])},undefined],
 [{listCalendarSuppliersV2:async()=>ok({items:[{canonical:{id:8n,calendar:43n}}],next:[]})},undefined],
 [{},{getInvoiceV2:async()=>ok({...invoiceRecord(),calendarId:43n})}]])
  await assert.rejects(fixture(override,ledger).read(previewOp,{adult:'9'}));
});

test('impact coverage caps departures, item links and exact invoices without treating unexamined items as absent',async()=>{
 const occurrences=Array.from({length:7},(_,i)=>({...occurrence,id:91n+BigInt(i)}));
 const items=Array.from({length:11},(_,i)=>({...item,id:3n+BigInt(i),position:1n+BigInt(i),occurrenceRef:[],kind:i===10?{meal:null}:{accommodation:null}}));
 const inv=Array.from({length:5},(_,i)=>ref('invoice','R'+i)),called=[];
 const f=fixture({getTourOccurrencesV2:async()=>ok(occurrences),getTourItineraryV2:async()=>ok({days:[day],items}),
   listTourOccurrenceBookingsV2:async()=>page([]),getItineraryCommerceLinksV2:async itemId=>ok([{...links,itemId,reservationRef:[ref('reservation','R')],invoiceRefs:inv}])},
   {getInvoiceV2:async invoiceId=>{called.push(invoiceId);return ok(invoiceRecord(invoiceId))}});
 const p=await f.read(previewOp,{adult:'9'}),d=p.dependencies;
 assert.equal(d.bookings.status,'partial');assert.equal(d.bookings.observedOccurrences,6);assert.equal(d.bookings.totalOccurrences,7);
 assert.equal(d.commerce.status,'partial');assert.equal(d.commerce.observedItems,10);assert.equal(d.finance.invoices.status,'partial');
 assert.equal(d.finance.invoices.declaredCount,5);assert.equal(called.length,4);
 const hotel=p.impact.reviewChecklist.find(x=>x.area==='accommodation'),meal=p.impact.reviewChecklist.find(x=>x.area==='meal');
 assert.equal(hotel.itemsWithDeclaredCommitmentRefs,10);assert.equal(hotel.coverage,'read');assert.equal(meal.observedItineraryItems,1);assert.equal(meal.coverage,'partial');assert.equal(meal.itemsWithDeclaredCommitmentRefs,null);
 assert.equal(f.calls.filter(k=>k==='listTourOccurrenceBookingsV2').length,6);assert.equal(f.calls.filter(k=>k==='getItineraryCommerceLinksV2').length,10);
});

const workflowOp='tour_workflow_preview_v2';
const windowInput={changeKind:'departure_window',occurrenceId:'91',newStart:'1790010000',newEnd:'1790096400'};
const moveInput={changeKind:'itinerary_move',itemId:'3',targetDayId:'1',targetPosition:'2'};
test('workflow inputs are exclusive absolute native targets; reject mixed, malformed or action requests before reads',async()=>{
 for(const input of [{},{...windowInput,newEnd:'1790000000'},{...windowInput,newEnd:'99999999999999999999'},{...windowInput,newStart:'01'}, {...windowInput,itemId:'3'},{...windowInput,occurrenceId:'0'},{...moveInput,targetDayId:'0'}, {...moveInput,targetPosition:'-1'}, {...moveInput,newStart:'1790000000'},{...moveInput,approved:'true'},{...moveInput,changeKind:'cancel'},{...moveInput,expectedPreviewFingerprint:'x'}]){
  const f=fixture();await assert.rejects(f.read(workflowOp,input));assert.equal(f.calls.length,0);
 }
});
test('departure workflow uses exact UTC window and native timezone, reports overlap and builds unsaved acyclic manual review DAG',async()=>{
 const earlier={...occurrence,end:[1790003600n]},other={...occurrence,id:92n,start:1790011000n,end:[1790012000n]};
 const f=fixture({getTourOccurrencesV2:async()=>ok([earlier,other]),listTourOccurrenceBookingsV2:async()=>page([])});
 const p=await f.read(workflowOp,windowInput);
 assert.equal(p.status,'review_required');assert.equal(p.proposal.timezone,'America/Vancouver');assert.equal(p.proposal.durationDeltaSeconds,'82800');
 assert.deepEqual(p.proposal.observedOverlappingScheduledOccurrences,['92']);assert.equal(p.proposal.automaticItineraryDateShift,false);
 const seen=new Set();for(const task of p.workflow.tasks){assert.ok(task.dependsOn.every(k=>seen.has(k)));assert.equal(task.persisted,false);assert.equal(task.status,'pending_manual_review');seen.add(task.key)}
 assert.equal(seen.size,7);assert.equal(p.tasksPersisted,false);assert.equal(p.workflow.approvable,false);assert.equal(p.workflow.integrityCertified,false);assert.equal(p.executionAllowed,false);
 assert.ok(p.workflow.coverageGaps.some(x=>x.area==='expenses'));assert.ok(f.calls.every(k=>/^(get|list)/.test(k)));
});
test('itinerary move checks canonical day and item, flags occupied position and preserves occurrence link',async()=>{
 const nextDay={...day,id:2n,dayIndex:2n},other={...item,id:4n,dayId:2n,position:2n};
 const f=fixture({getTourItineraryV2:async()=>ok({days:[day,nextDay],items:[item,other]}),getItineraryCommerceLinksV2:async itemId=>ok([{...links,itemId}])});
 const blocked=await f.read(workflowOp,{...moveInput,targetDayId:'2'});
 assert.equal(blocked.status,'blocked');assert.equal(blocked.reason,'target_position_occupied');assert.deepEqual(blocked.proposal.occupiedPositionItemIds,['4']);
 const p=await f.read(workflowOp,{...moveInput,targetDayId:'2',targetPosition:'0'});
 assert.equal(p.status,'review_required');assert.equal(p.proposal.existingOccurrenceRef,'91');assert.equal(p.proposal.automaticReordering,false);assert.equal(p.proposal.automaticOccurrenceRelink,false);
 assert.deepEqual(p.proposal.after,{dayId:'2',dayIndex:'2',position:'0'});
 assert.equal((await f.read(workflowOp,{...moveInput,targetPosition:'1'})).status,'no_change');
 for(const input of [{...moveInput,itemId:'99'},{...moveInput,targetDayId:'99'},{...windowInput,occurrenceId:'99'}])await assert.rejects(f.read(workflowOp,input));
});
test('workflow handles unavailable parents, terminal states, cancelled departures and stale evidence',async()=>{
 const p=await fixture({getTourItineraryV2:async()=>({err:'denied'})}).read(workflowOp,windowInput);
 assert.equal(p.status,'unavailable');assert.equal(p.previewFingerprint,null);assert.equal(p.workflow,null);
 const cancelled=await fixture({getTourOccurrencesV2:async()=>ok([{...occurrence,status:{cancelled:null}}])}).read(workflowOp,windowInput);
 assert.equal(cancelled.reason,'departure_not_scheduled');
 const terminal={...original,status:{completed:null}};
 assert.equal((await fixture({getTourV2:async()=>ok(terminal),getTourRevisionV2:async()=>ok({tour:terminal,revision:2n})}).read(workflowOp,moveInput)).reason,'terminal_tour_status');
 const f=fixture(),first=await f.read(workflowOp,windowInput);
 assert.equal((await f.read(workflowOp,{...windowInput,expectedPreviewFingerprint:first.previewFingerprint})).previewFingerprint,first.previewFingerprint);
 assert.equal((await f.read(workflowOp,{...windowInput,newEnd:'1790100000',expectedPreviewFingerprint:first.previewFingerprint})).status,'stale_review');
 assert.equal((await f.read(workflowOp,{...moveInput,expectedPreviewFingerprint:first.previewFingerprint})).status,'stale_review');
 let n=0;await assert.rejects(fixture({getTourRevisionV2:async()=>ok({tour:original,revision:BigInt(++n)})}).read(workflowOp,moveInput));
});
