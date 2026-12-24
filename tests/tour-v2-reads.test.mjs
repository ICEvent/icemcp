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
