// Source: ICEvent/icevent_service master 339c369 (Tour V2 canonical store,
// Occurrence, Itinerary, BookingBinding, ResourceReservation, TourAssignment,
// ItineraryCommerce). Only native reads; never interpret a V1/Event ID as V2.
import {createHash} from "node:crypto";
import type {IDL} from "@icp-sdk/core/candid";
import {financeIdls} from "./financeReads.js";

export const tourV2CountPreviewOperation="tour_count_change_preview_v2";
export const tourV2WorkflowOperation="tour_workflow_preview_v2";
export const tourV2Definitions=[
 ["tour_business_context_v2","Read canonical V2 tour, revision, departures, itinerary, bookings, staff, resource reservations and declared commerce references. Bounded non-atomic context; explicit coverage; no V1 fallback.","id",""],
 ["tour_revision_v2","Read canonical Tour V2 and its native revision; owner or explicit native read grant required. Not an approval.","id",""],
 ["tour_occurrences_v2","Read Tour V2 departures, native scheduling status, timezone and revision. Exclusive occurrence ID cursor.","id","cursor limit"],
 ["tour_bookings_v2","Read staff-authorized booking bindings and seat statuses for one checked V2 occurrence. Exclusive reservation ID cursor.","id occurrenceId","cursor limit"],
 ["tour_assignments_v2","Read native administrator-authorized Tour V2 staff assignments. Exclusive assignment ID cursor.","id","cursor limit"],
 ["tour_resource_reservations_v2","Read native-authorized V2 resource reservations; not resource availability. Exclusive reservation ID cursor.","id","cursor limit"],
 ["tour_commerce_links_v2","Read declared commerce references for a checked canonical itinerary item. Not verified supplier, document or settlement details.","id itemId",""],
 ["tour_mutation_receipt_v2","Look up the caller's accepted native V2 count mutation receipt by exact operation ID. No execution; missing receipt is not proof of failure.","id operationId",""],
 [tourV2CountPreviewOperation,"Read-only canonical V2 passenger count preview. Supply one or more absolute adult/child/infant targets; omitted counts unchanged and zero is explicit. Returns native revision, bounded booking, supplier, resource and financial impact evidence and advisory preview fingerprint; never approves, prepares a transaction, or writes.","id","adult child infant expectedPreviewFingerprint"],
 [tourV2WorkflowOperation,"Read-only Tour V2 workflow draft for one existing departure window (occurrenceId, newStart, newEnd in UTC Unix seconds) OR one existing itinerary item move (itemId, targetDayId, targetPosition). Never changes data, creates tasks, or approves execution. Returns bounded evidence, manual task dependencies and advisory fingerprint.","id changeKind","occurrenceId newStart newEnd itemId targetDayId targetPosition expectedPreviewFingerprint"],
];
export const tourV2Operations=tourV2Definitions.map(d=>d[0]);
export function tourV2FieldPattern(operation:string,key:string){
 if(operation===tourV2WorkflowOperation){
  if(key==="changeKind")return "^(departure_window|itinerary_move)$";
  if(key==="expectedPreviewFingerprint")return "^[a-f0-9]{64}$";
 }
 if(operation===tourV2CountPreviewOperation){
  if(["adult","child","infant"].includes(key))return "^(0|[1-9][0-9]{0,5})$";
  if(key==="expectedPreviewFingerprint")return "^[a-f0-9]{64}$";
 }
 return tourV2Operations.includes(operation)&&key==="operationId"?"^[a-f0-9]{64}$":undefined;
}
export function validateTourV2Input(operation:string,a:Record<string,unknown>){
 if(operation===tourV2WorkflowOperation){
  const date=["occurrenceId","newStart","newEnd"],move=["itemId","targetDayId","targetPosition"];
  const required=a.changeKind==="departure_window"?date:a.changeKind==="itinerary_move"?move:[];
  const forbidden=a.changeKind==="departure_window"?move:date;
  if(!required.length||required.some(k=>!Object.hasOwn(a,k))||forbidden.some(k=>Object.hasOwn(a,k)))return false;
  if(required.some(k=>typeof a[k]!=="string"||!/^(0|[1-9][0-9]{0,19})$/.test(a[k] as string)))return false;
  if(a.changeKind==="departure_window"){
   const start=BigInt(a.newStart as string),end=BigInt(a.newEnd as string);
   return a.occurrenceId!=="0"&&start>0n&&end>start&&end<=253402300799n&&end-start<=366n*86400n;
  }
  return a.itemId!=="0"&&a.targetDayId!=="0";
 }
 if(operation===tourV2CountPreviewOperation){
  const supplied=["adult","child","infant"].filter(k=>Object.hasOwn(a,k));
  return supplied.length>0&&supplied.every(k=>typeof a[k]==="string"&&/^(0|[1-9][0-9]{0,5})$/.test(a[k] as string)&&Number(a[k])<=100000);
 }
 return !tourV2Operations.includes(operation)||(a.occurrenceId!=="0"&&a.itemId!=="0");
}
export function tourV2Idls(I:typeof IDL){
 const n=I.Nat,t=I.Text,x=I.Int,opt=I.Opt(n),ref=I.Record({resourceType:t,id:t}),refs=I.Vec(ref),or=I.Opt(ref);
 const v=(...names:string[])=>I.Variant(Object.fromEntries(names.map(k=>[k,I.Null])));
 const count=I.Record({adult:n,child:n,infant:n});
 const patch=I.Record({adult:opt,child:opt,infant:opt});
 const tour=I.Record({id:n,calendar:n,code:t,title:t,description:t,travellers:count,status:v("draft","confirmed","operating","completed","cancelled","archived"),createdAt:x,updatedAt:x});
 const request=I.Record({calendar:n,tourId:n,operationId:t,expectedRevision:n,patch});
 const receipt=I.Record({subject:t,input:request,resultingRevision:n,before:count,after:count,committedAt:x});
 const errors=I.Variant({unavailable:I.Null,invalidRequest:I.Null,operationConflict:I.Null,staleRevision:I.Record({currentRevision:n}),immutable:I.Null,dependenciesRequireReview:I.Null,noChange:I.Null,journalLimit:I.Null});
 const result=(ok:IDL.Type,err:IDL.Type=t)=>I.Variant({ok,err});
 const read=(args:[IDL.Type,...IDL.Type[]],out:IDL.Type)=>I.Func(args,[result(out)],[]);
 const query=(args:[IDL.Type,...IDL.Type[]],out:IDL.Type)=>I.Func(args,[result(out,errors)],["query"]);
 const page=(item:IDL.Type)=>I.Record({items:I.Vec(item),nextCursor:opt});
 const pageRequest=I.Record({cursor:opt,limit:n});
 // Only address is projected from LocationSnapshot (no arbitrary geolocation).
 const occurrence=I.Record({id:n,source:ref,start:x,end:I.Opt(x),timezone:t,location:I.Opt(I.Record({address:I.Opt(t)})),status:v("scheduled","cancelled","superseded"),revision:n,updatedAt:x});
 const day=I.Record({id:n,tourId:n,dayIndex:n,title:t,routeFrom:I.Opt(t),routeVia:I.Opt(t),routeTo:I.Opt(t),notes:I.Vec(t),updatedAt:x});
 const item=I.Record({id:n,tourId:n,dayId:n,position:n,title:t,description:t,kind:I.Variant({transport:I.Null,accommodation:I.Null,meal:I.Null,admission:I.Null,activity:I.Null,meeting:I.Null,freeTime:I.Null,note:I.Null,custom:t}),occurrenceRef:or,updatedAt:x});
 const reservation=I.Record({id:n,resource:ref,occurrenceRef:or,sourceRef:or,start:x,end:x,quantity:n,status:v("held","confirmed","inUse","completed","cancelled","expired"),holdExpiresAt:I.Opt(x),revision:n,updatedAt:x});
 const binding=I.Record({reservationId:n,calendarId:n,occurrenceId:n,resourceReservationIds:I.Vec(n),quantity:n});
 const booking=I.Record({binding,reservationStatus:v("pending","confirmed","modified","cancelled","completed"),seats:I.Vec(reservation),observedAt:x});
 const assignment=I.Record({id:n,calendar:n,tourId:n,subject:t,role:I.Variant({guide:I.Null,assistantGuide:I.Null,driver:I.Null,tourManager:I.Null,operator:I.Null,custom:t}),validFrom:I.Opt(x),validUntil:I.Opt(x),status:v("active","completed","revoked"),updatedAt:x});
 const commerce=I.Record({itemId:n,supplierRef:or,providerRef:or,serviceRef:or,requirementRef:or,serviceAgreementRef:or,reservationRef:or,resourceReservationRefs:refs,voucherRefs:refs,invoiceRefs:refs,paymentRefs:refs,updatedAt:x});
 const supplier=I.Record({id:n,calendar:n,displayName:t,categories:I.Vec(t),preferred:I.Bool,status:v("active","archived"),updatedAt:x});
 const ledger=financeIdls(I);
 return {tourV2LedgerIDL:()=>I.Service({getInvoiceV2:ledger.getInvoiceV2,getPayment:ledger.getPayment}),tourV2SolutionsIDL:()=>I.Service({
   getTourV2:read([n],tour),
   getTourRevisionV2:query([n,n],I.Record({tour,revision:n})),
   getTourMutationReceiptV2:query([n,n,t],I.Opt(receipt)),
   getTourOccurrencesV2:read([n],I.Vec(occurrence)),
   getTourItineraryV2:read([n],I.Record({days:I.Vec(day),items:I.Vec(item)})),
   listTourOccurrenceBookingsV2:read([n,n,pageRequest],page(booking)),
   getTourStaffAssignmentsV2:read([n],I.Vec(assignment)),
   listTourResourceReservationsV2:read([n,pageRequest],page(reservation)),
   getItineraryCommerceLinksV2:read([n],I.Opt(commerce)),
   listCalendarSuppliersV2:read([n,opt,n],I.Record({items:I.Vec(I.Variant({canonical:supplier,savedProvider:I.Reserved})),next:opt})),
 })};
}
type Actor=Record<string,(...args:any[])=>Promise<any>>;
export type TourV2Actors={solutions:Actor;subject:string;ledger?:Actor};
class ScopeMismatch extends Error{constructor(){super("Unavailable")}}
const bad=():never=>{throw Error("Unavailable")};
const mismatch=():never=>{throw new ScopeMismatch()};
const ok=(v:any)=>v&&typeof v==="object"&&Object.hasOwn(v,"ok")&&!Object.hasOwn(v,"err")?v.ok:bad();
const opt=(v:any)=>Array.isArray(v)&&v.length<=1?(v[0]??null):bad();
const nat=(v:any)=>typeof v==="bigint"&&v>=0n;
const pos=(v:any)=>typeof v==="bigint"&&v>0n;
const rows=(v:any):any[]=>Array.isArray(v)&&v.length<=2000?v:bad();
const json=(v:unknown)=>JSON.stringify(v,(_,x)=>typeof x==="bigint"?x.toString():x);
const bounded=(v:any,max=160000)=>{if(Buffer.byteLength(json(v),"utf8")>max)bad();return v};
const select=(r:any,keys:string[])=>Object.fromEntries(keys.map(k=>[k,r[k]]));
const uniq=(rs:any[],key:(r:any)=>bigint|string)=>{const seen=new Set();for(const r of rs){const k=key(r);if(seen.has(k))mismatch();seen.add(k)}return rs};
const sort=(rs:any[],key:(r:any)=>bigint)=>[...rs].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
const reference=(r:any,kind:string,id?:string)=>{if(!r||r.resourceType!==kind||typeof r.id!=="string"||!r.id||r.id.length>256||/[\u0000-\u001f\u007f]/u.test(r.id)||(id!==undefined&&r.id!==id))mismatch();return {resourceType:r.resourceType,id:r.id}};
const counts=(r:any)=>{if(!r||!nat(r.adult)||!nat(r.child)||!nat(r.infant))bad();return {adult:r.adult,child:r.child,infant:r.infant}};
const tagged=(v:any,names:string[])=>{if(!v||typeof v!=="object"||Object.keys(v).length!==1||!names.includes(Object.keys(v)[0]))bad();return v};
const nativeStatus=(v:any,names:string[])=>{tagged(v,names);if(Object.values(v)[0]!==null)bad();return Object.keys(v)[0]};
const localPage=(items:any[],cursor:bigint,limit:number,key:(x:any)=>bigint)=>{
 const after=sort(items,key).filter(x=>key(x)>cursor),page=after.slice(0,limit);
 return {items:page,nextCursor:after.length>limit?key(page[page.length-1]):null};
};
function nativePage(value:any,cursor:bigint,limit:number,key:(r:any)=>bigint){
 const items=rows(value?.items);let prev=cursor;
 if(items.length>limit)bad();
 for(const row of items){const id=key(row);if(!pos(id)||id<=prev)mismatch();prev=id}
 const next=opt(value.nextCursor);
 if(next!==null&&(!items.length||next!==prev))mismatch();
 return {items,nextCursor:next};
}
const section=(items:any[],nextCursor:bigint|null=null)=>({status:nextCursor===null?"read":"partial",items,nextCursor});
const unavailable=()=>({status:"unavailable",reason:"native_read_unavailable_or_invalid"});
async function safe(fn:()=>Promise<any>){try{return bounded(await fn(),45000)}catch(e){if(e instanceof ScopeMismatch)throw e;return unavailable()}}
export async function readTourV2(actors:TourV2Actors,operation:string,args:Record<string,string>){
 const {solutions:s,subject,ledger}=actors,calendar=BigInt(args.calendar),id=BigInt(args.id),sourceId="v2:"+id;
 const cursor=BigInt(args.cursor??"0"),limit=Number(args.limit??"20"),deadline=Date.now()+32000;
 async function call(fn:()=>Promise<any>,final=false){
   const ms=final?6000:Math.min(8000,deadline-Date.now());if(ms<=0)bad();
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Unavailable")),ms)})])}finally{if(timer)clearTimeout(timer)}
 }
 function tour(r:any){
   if(!r||r.id!==id||r.calendar!==calendar)mismatch();
   const out=select(r,["id","calendar","code","title","description","createdAt","updatedAt"]);
   return {...out,travellers:counts(r.travellers),status:nativeStatus(r.status,["draft","confirmed","operating","completed","cancelled","archived"])};
 }
 const root=async(final=false)=>tour(ok(await call(()=>s.getTourV2(id),final)));
 const revision=async(final=false)=>{
   const r=ok(await call(()=>s.getTourRevisionV2(calendar,id),final));
   if(!r||!nat(r.revision))bad();return {tour:tour(r.tour),revision:r.revision};
 };
 const original=await root();
 const scope={calendar,tourId:id,resourceId:"tour:"+sourceId,readOnly:true};
 const occurrences=async()=>{
   const out=rows(ok(await call(()=>s.getTourOccurrencesV2(id)))).map(r=>{
     if(!pos(r?.id))mismatch();reference(r.source,"tour",sourceId);
     if(!nat(r.revision))bad();
     return {...select(r,["id","start","end","timezone","location","revision","updatedAt"]),source:reference(r.source,"tour",sourceId),status:nativeStatus(r.status,["scheduled","cancelled","superseded"])};
   });return uniq(out,r=>r.id);
 };
 const itinerary=async()=>{
   const r=ok(await call(()=>s.getTourItineraryV2(id)));
   const days=uniq(rows(r?.days).map(d=>{if(!pos(d?.id)||d.tourId!==id||!nat(d.dayIndex))mismatch();return select(d,["id","tourId","dayIndex","title","routeFrom","routeVia","routeTo","notes","updatedAt"])}),d=>d.id);
   uniq(days,d=>d.dayIndex);
   const ids=new Set(days.map(d=>d.id));
   const items=uniq(rows(r?.items).map(i=>{
     if(!pos(i?.id)||i.tourId!==id||!ids.has(i.dayId)||!nat(i.position))mismatch();
     const occurrenceRef=opt(i.occurrenceRef);if(occurrenceRef!==null){reference(occurrenceRef,"occurrence");if(!/^[1-9][0-9]*$/.test(occurrenceRef.id))mismatch()}
     return {...select(i,["id","tourId","dayId","position","title","description","updatedAt"]),kind:tagged(i.kind,["transport","accommodation","meal","admission","activity","meeting","freeTime","note","custom"]),occurrenceRef};
   }),i=>i.id);
   uniq(items,i=>String(i.dayId)+":"+i.position);
   return {days:sort(days,d=>d.dayIndex),items:sort(items,i=>i.id)};
 };
 function verifyOccurrenceRefs(items:any[],os:any[]){
   const ids=new Set(os.map(o=>String(o.id)));
   for(const item of items)if(item.occurrenceRef&&!ids.has(item.occurrenceRef.id))mismatch();
 }
 const reservation=(r:any,occurrenceId?:bigint,os?:any[])=>{
   if(!pos(r?.id)||!nat(r.quantity)||!nat(r.revision))bad();
   const source=opt(r.sourceRef),occ=opt(r.occurrenceRef);
   reference(source,"tour",sourceId);
   if(occ!==null){reference(occ,"occurrence",occurrenceId===undefined?undefined:String(occurrenceId));if(os&&!os.some(o=>String(o.id)===occ.id))mismatch()}
   else if(occurrenceId!==undefined)mismatch();
   if(!r.resource||typeof r.resource.resourceType!=="string")mismatch();
   const resource=reference(r.resource,r.resource.resourceType);
   if(occurrenceId!==undefined)reference(resource,"tour",sourceId);
   return {...select(r,["id","start","end","quantity","holdExpiresAt","revision","updatedAt"]),resource,sourceRef:source,occurrenceRef:occ,status:nativeStatus(r.status,["held","confirmed","inUse","completed","cancelled","expired"])};
 };
 const bookings=async(occurrenceId:bigint,after=0n,size=20)=>{
   const r=ok(await call(()=>s.listTourOccurrenceBookingsV2(id,occurrenceId,{cursor:after===0n?[]:[after],limit:BigInt(size)})));
   const p=nativePage(r,after,size,x=>x?.binding?.reservationId);
   const items=p.items.map(b=>{
     const v=b.binding;if(v.calendarId!==calendar||v.occurrenceId!==occurrenceId||!pos(v.quantity))mismatch();
     const seats=uniq(rows(b.seats).map(x=>reservation(x,occurrenceId)),x=>x.id);
     const bindings=uniq(rows(v.resourceReservationIds),x=>x);
     if(bindings.length!==seats.length||bindings.some(x=>!seats.some(y=>y.id===x)))mismatch();
     return {reservationId:v.reservationId,calendarId:calendar,occurrenceId,quantity:v.quantity,reservationStatus:nativeStatus(b.reservationStatus,["pending","confirmed","modified","cancelled","completed"]),seats,observedAt:b.observedAt};
   });
   return {...section(items,p.nextCursor),occurrenceId};
 };
 const assignments=async(after=0n,size=20)=>{
   const all=uniq(rows(ok(await call(()=>s.getTourStaffAssignmentsV2(id)))).map(r=>{
     if(!pos(r?.id)||r.calendar!==calendar||r.tourId!==id)mismatch();
     return {...select(r,["id","calendar","tourId","subject","validFrom","validUntil","updatedAt"]),role:tagged(r.role,["guide","assistantGuide","driver","tourManager","operator","custom"]),status:nativeStatus(r.status,["active","completed","revoked"])};
   }),r=>r.id);const p=localPage(all,after,size,r=>r.id);return section(p.items,p.nextCursor);
 };
 const reservations=async(os:any[]|undefined,after=0n,size=20)=>{
   const r=ok(await call(()=>s.listTourResourceReservationsV2(id,{cursor:after===0n?[]:[after],limit:BigInt(size)})));
   const p=nativePage(r,after,size,x=>x?.id);return section(p.items.map(x=>reservation(x,undefined,os)),p.nextCursor);
 };
 const commerce=async(itemId:bigint)=>{
   const r=opt(ok(await call(()=>s.getItineraryCommerceLinksV2(itemId))));
   if(r===null)return {itemId,status:"read",links:null,evidence:"no_link_record_returned"};
   if(r.itemId!==itemId)mismatch();
   const links:Record<string,unknown>={};
   for(const kind of ["supplier","provider","service","requirement","serviceAgreement","reservation"]){
     const value=opt(r[kind+"Ref"]);links[kind+"Ref"]=value===null?null:reference(value,kind==="supplier"?"calendarSupplier":kind);
   }
   for(const kind of ["resourceReservation","voucher","invoice","payment"])links[kind+"Refs"]=uniq(rows(r[kind+"Refs"]).map(x=>reference(x,kind)),x=>x.id);
   return {itemId,status:"read",links,updatedAt:r.updatedAt,evidence:"declared_references_only_not_dereferenced"};
 };
 // Enrich only exact references returned by canonical itinerary links.
 // Ledger has no canonical Tour link: verify the referenced record and Calendar,
 // not the correctness of the declared business association.
 const referenceIds=(links:any[],key:string)=>[...new Set<string>(links.flatMap(x=>{
   const value=x.links?.[key];return Array.isArray(value)?value.map(r=>r.id):value?[value.id]:[];
 }))];
 const supplierDetails=async(ids:string[],linksComplete:boolean)=>{
   if(!ids.length)return {status:linksComplete?"read":"partial",items:[],declaredIds:ids};
   const wanted=new Set(ids),found:any[]=[],seen=new Set<string>();let after:bigint|null=null,exhausted=false;
   for(let i=0;i<3;i++){
     const p=ok(await call(()=>s.listCalendarSuppliersV2(calendar,after===null?[]:[after],50n)));
     const rs=rows(p.items);if(rs.length>50)bad();
     for(const entry of rs){
       if(!entry||Object.keys(entry).length!==1)mismatch();
       if(Object.hasOwn(entry,"savedProvider"))continue;
       const r=entry.canonical;if(!r||!pos(r.id)||r.calendar!==calendar)mismatch();
       const key=String(r.id);if(seen.has(key))mismatch();seen.add(key);
       if(wanted.has(key))found.push({...select(r,["id","calendar","displayName","categories","preferred","updatedAt"]),status:nativeStatus(r.status,["active","archived"])});
     }
     const next=opt(p.next);if(next===null){exhausted=true;break}
     if(!nat(next)||next<=(after??0n))mismatch();after=next;
     if(found.length===wanted.size)break;
   }
   return {status:linksComplete&&found.length===wanted.size?"read":"partial",items:found,declaredIds:ids,unresolvedIds:ids.filter(x=>!found.some(r=>String(r.id)===x)),scanExhausted:exhausted,evidence:"exact_same_calendar_supplier_records_only"};
 };
 const financeDetails=async(links:any[],linksComplete:boolean)=>{
   const ids={invoice:referenceIds(links,"invoiceRefs"),payment:referenceIds(links,"paymentRefs")};
   const kinds=["invoice","payment"] as const;
   const outcomes=await Promise.all(kinds.map(async kind=>{
     const items=await Promise.all(ids[kind].slice(0,4).map(async refId=>{
       const result=await safe(async()=>{
         if(!ledger)bad();
         if(kind==="payment"&&!/^[1-9][0-9]{0,19}$/.test(refId))bad();
         const r=ok(await call(()=>kind==="invoice"?ledger!.getInvoiceV2(refId):ledger!.getPayment(BigInt(refId))));
         if(!r||r.calendarId!==calendar||r.id!==(kind==="invoice"?refId:BigInt(refId)))mismatch();
         return {status:"read",record:select(r,kind==="invoice"?["id","calendarId","invoiceDate","dueAt","subtotal","tax","total","lifecycle","paymentStatus"]:["id","calendarId","amount","source","state","effectiveAt","settledAt"])};
       });return {referenceId:refId,...result};
     }));
     return {kind,status:linksComplete&&items.length===ids[kind].length&&items.every(x=>x.status==="read")?"read":"partial",items,declaredCount:ids[kind].length};
   }));
   return {status:outcomes.every(x=>x.status==="read")?"read":"partial",invoices:outcomes[0],payments:outcomes[1],expenses:{status:"unsupported",reason:"no_verified_canonical_tour_expense_link"},evidence:"exact_same_calendar_records_for_declared_references_only; not settlement or tour profitability"};
 };
 let data:any;
 switch(operation){
 case "tour_revision_v2": {const r=await revision();if(json(r.tour)!==json(original))mismatch();data={...r};break}
 case "tour_occurrences_v2": {const p=localPage(await occurrences(),cursor,limit,r=>r.id);data=section(p.items,p.nextCursor);break}
 case "tour_bookings_v2": {const occurrenceId=BigInt(args.occurrenceId);if(!(await occurrences()).some(o=>o.id===occurrenceId))mismatch();data=await bookings(occurrenceId,cursor,limit);break}
 case "tour_assignments_v2": data=await assignments(cursor,limit);break;
 case "tour_resource_reservations_v2": data=await reservations(await occurrences(),cursor,limit);break;
 case "tour_commerce_links_v2": {const itemId=BigInt(args.itemId),it=await itinerary();if(!it.items.some(i=>i.id===itemId))mismatch();verifyOccurrenceRefs(it.items,await occurrences());data=await commerce(itemId);break}
 case "tour_mutation_receipt_v2": {
   const r=opt(ok(await call(()=>s.getTourMutationReceiptV2(calendar,id,args.operationId))));
   if(r===null){data={status:"not_found",receipt:null,meaning:"no_receipt_returned_not_proof_of_failure"};break}
   if(r.subject!==subject||r.input?.calendar!==calendar||r.input?.tourId!==id||r.input?.operationId!==args.operationId||!nat(r.input.expectedRevision)||r.resultingRevision!==r.input.expectedRevision+1n)mismatch();
   const before=counts(r.before),after=counts(r.after),patch:Record<string,unknown>={};
   for(const k of ["adult","child","infant"] as const){const v=opt(r.input.patch[k]);if(v!==null&&!nat(v))bad();if(after[k]!==(v??before[k]))mismatch();patch[k]=v}
   data={status:"read",receipt:{operationId:args.operationId,expectedRevision:r.input.expectedRevision,resultingRevision:r.resultingRevision,patch,before,after,committedAt:r.committedAt}};break
 }
 case tourV2WorkflowOperation:
 case tourV2CountPreviewOperation: {
   const isWorkflow=operation===tourV2WorkflowOperation;
   const fields=["adult","child","infant"] as const;
   const before=Object.fromEntries(fields.map(k=>[k,String(original.travellers[k])]));
   const target=Object.fromEntries(fields.map(k=>[k,args[k]??null]));
   const after=Object.fromEntries(fields.map(k=>[k,target[k]??before[k]]));
   const delta=Object.fromEntries(fields.map(k=>[k,String(BigInt(after[k])-BigInt(before[k]))]));
   const total=(x:Record<string,string>)=>fields.reduce((sum,k)=>sum+BigInt(x[k]),0n);
   const countBase={before,target,after,delta,totalBefore:String(total(before)),totalAfter:String(total(after)),totalDelta:String(total(after)-total(before)),
     tourStatus:original.status,executionAllowed:false,approvalRequired:true,approvalRecorded:false,journalPersisted:false,
     fingerprintIsApproval:false,dependenciesAtomic:false,requiresOutOfBandReview:true};
   const requested=isWorkflow?args.changeKind==="departure_window"?{kind:args.changeKind,occurrenceId:args.occurrenceId,newStart:args.newStart,newEnd:args.newEnd}:{kind:args.changeKind,itemId:args.itemId,targetDayId:args.targetDayId,targetPosition:args.targetPosition}:null;
   const base=isWorkflow?{tourStatus:original.status,requested,executionAllowed:false,approvalRequired:true,approvalRecorded:false,journalPersisted:false,fingerprintIsApproval:false,dependenciesAtomic:false,requiresOutOfBandReview:true,tasksPersisted:false}:countBase;
   const rev=await safe(async()=>({status:"read",...(await revision())}));
   if(rev.status!=="read"){
     data={...base,status:"unavailable",reason:"native_revision_unavailable",revision:null,previewFingerprint:null,dependencies:{status:"not_examined"},nextAction:"obtain_native_read_authority"};break;
   }
   if(json(rev.tour)!==json(original))mismatch();
   const [oc,it,staff]=await Promise.all([safe(async()=>({status:"read",items:await occurrences()})),safe(async()=>({status:"read",...(await itinerary())})),safe(()=>assignments(0n,50))]);
   if(oc.status==="read"&&it.status==="read")verifyOccurrenceRefs(it.items,oc.items);
   let proposal:any=null;
   if(isWorkflow){
     if(oc.status!=="read"||it.status!=="read"){
       const latest=await revision(true);if(latest.revision!==rev.revision||json(latest.tour)!==json(original))mismatch();
       data={...base,status:"unavailable",reason:"canonical_parent_evidence_unavailable",revision:String(rev.revision),previewFingerprint:null,workflow:null,nextAction:"obtain_native_read_authority"};break;
     }
     if(args.changeKind==="departure_window"){
       const o=oc.items.find((r:any)=>String(r.id)===args.occurrenceId);
       if(!o)mismatch();
       const oldEnd=opt(o.end),start=BigInt(args.newStart),end=BigInt(args.newEnd);
       if(typeof o.start!=="bigint"||(oldEnd!==null&&(typeof oldEnd!=="bigint"||oldEnd<=o.start))||typeof o.timezone!=="string"||!o.timezone)bad();
       const others=oc.items.filter((r:any)=>r.id!==o.id&&r.status==="scheduled");
       const overlaps=others.filter((r:any)=>typeof r.start==="bigint"&&r.start<end&&typeof opt(r.end)==="bigint"&&opt(r.end)>r.start&&opt(r.end)>start);
       const unknownWindows=others.filter((r:any)=>typeof r.start!=="bigint"||typeof opt(r.end)!=="bigint"||opt(r.end)<=r.start).length;
       proposal={kind:args.changeKind,occurrenceId:String(o.id),occurrenceStatus:o.status,occurrenceRevision:String(o.revision),timezone:o.timezone,timeUnit:"utc_unix_seconds",before:{start:String(o.start),end:oldEnd===null?null:String(oldEnd)},after:{start:args.newStart,end:args.newEnd},
         startDeltaSeconds:String(start-o.start),durationDeltaSeconds:oldEnd===null?null:String((end-start)-(BigInt(oldEnd)-BigInt(o.start))),changed:start!==o.start||end!==oldEnd,observedOverlappingScheduledOccurrences:overlaps.map((r:any)=>String(r.id)),unknownOtherWindows:unknownWindows,
         overlapMeaning:"observed_overlap_not_proven_conflict_or_availability",automaticItineraryDateShift:false};
     }else{
       const item=it.items.find((r:any)=>String(r.id)===args.itemId);
       const day=it.days.find((r:any)=>String(r.id)===args.targetDayId);
       if(!item||!day)mismatch();
       const from=it.days.find((r:any)=>r.id===item.dayId);
       const occupied=it.items.filter((r:any)=>r.id!==item.id&&r.dayId===day.id&&String(r.position)===args.targetPosition);
       proposal={kind:args.changeKind,itemId:String(item.id),itemKind:Object.keys(item.kind)[0],before:{dayId:String(from.id),dayIndex:String(from.dayIndex),position:String(item.position)},after:{dayId:String(day.id),dayIndex:String(day.dayIndex),position:args.targetPosition},changed:item.dayId!==day.id||String(item.position)!==args.targetPosition,
         existingOccurrenceRef:item.occurrenceRef?.id??null,occupiedPositionItemIds:occupied.map((r:any)=>String(r.id)),automaticReordering:false,automaticOccurrenceRelink:false};
     }
   }
   // Same native read ACLs and bounded exact-reference enrichment as the
   // existing V5 business context. No broad calendar finance scan or writes.
   const prioritize=(items:any[],key:string|undefined)=>key?[...items.filter(r=>String(r.id)===key),...items.filter(r=>String(r.id)!==key)]:items;
   const selected=it.status==="read"?prioritize(it.items,isWorkflow?args.itemId:undefined).slice(0,10):[];
   const selectedOccurrences=oc.status==="read"?prioritize(sort(oc.items,o=>o.id),isWorkflow?args.occurrenceId:undefined).slice(0,6):[];
   const [resources,links,bookingPages]=await Promise.all([
     oc.status==="read"?safe(()=>reservations(oc.items,0n,50)):Promise.resolve(unavailable()),
     Promise.all(selected.map(async(i:any)=>({itemId:i.id,...await safe(()=>commerce(i.id))}))),
     Promise.all(selectedOccurrences.map(async(o:any)=>({occurrenceId:o.id,...await safe(()=>bookings(o.id))})))
   ]);
   if(isWorkflow&&proposal.kind==="departure_window"){
     const linked=resources.items?.filter((r:any)=>r.occurrenceRef?.id===proposal.occurrenceId);
     const start=BigInt(args.newStart),end=BigInt(args.newEnd);
     const valid=(r:any)=>typeof r.start==="bigint"&&typeof r.end==="bigint"&&r.end>r.start;
     proposal.observedLinkedResourceWindows={status:resources.status,observedCount:linked?.length??null,
       outsideOrExtendingBeyondProposedWindow:linked?linked.filter((r:any)=>valid(r)&&(r.start<start||r.end>end)).length:null,
       invalidWindowCount:linked?linked.filter((r:any)=>!valid(r)).length:null,meaning:"observed_native_reservations_only_not_availability_or_proven_conflict"};
   }
   const commerceStatus=it.status!=="read"?"unavailable":selected.length===it.items.length&&links.every(x=>x.status==="read")?"read":"partial";
   const [suppliers,financialRecords]=it.status==="read"?await Promise.all([
     safe(()=>supplierDetails(referenceIds(links,"supplierRef"),commerceStatus==="read")),
     safe(()=>financeDetails(links,commerceStatus==="read"))
   ]):[unavailable(),unavailable()];
   const observed=(s:any,key="items")=>({status:s.status,observedCount:Array.isArray(s[key])?s[key].length:null});
   const byState=(items:any[],key:string,states:string[])=>Object.fromEntries(states.map(state=>[state,items.filter(r=>r[key]===state).length]));
   const bookingStatus=oc.status!=="read"?"unavailable":selectedOccurrences.length===oc.items.length&&bookingPages.every(x=>x.status==="read")?"read":"partial";
   const bookingEvidence=bookingPages.map(({occurrenceId,status,items,nextCursor}:any)=>({occurrenceId,status,nextCursor,
     items:items?.map(({observedAt,...record}:any)=>record)}));
   const bookingObserved=bookingPages.flatMap(x=>x.items??[]);
   const bookingStates=["pending","confirmed","modified","cancelled","completed"];
   const resourceStates=["held","confirmed","inUse","completed","cancelled","expired"];
   const staffStates=["active","completed","revoked"];
   const itineraryKinds=["transport","accommodation","meal","admission","activity","meeting","freeTime","note","custom"];
   // Totals below are counts of visible records, not distinct travelers or
   // capacity. No quantities are added across departures or service units.
   const bookingSummary={status:bookingStatus,observedOccurrences:oc.status==="read"?bookingPages.length:null,
     totalOccurrences:oc.status==="read"?oc.items.length:null,
     observedRecords:oc.status==="read"&&bookingPages.every(p=>p.status==="unavailable")&&bookingPages.length?null:oc.status==="read"?bookingObserved.length:null,
     byOccurrence:bookingPages.map(p=>({occurrenceId:String(p.occurrenceId),status:p.status,
       observedRecords:p.items?.length??null,byState:p.items?byState(p.items,"reservationStatus",bookingStates):null,
       observedBookingQuantity:p.items?String(p.items.reduce((sum:bigint,r:any)=>sum+r.quantity,0n)):null,
       quantityMeaning:"sum_of_observed_binding_quantities_all_states_not_distinct_or_confirmed_travelers"}))};
   const financeSummary=(group:any,kind:"invoice"|"payment")=>{
     if(!group)return {status:"unavailable",declaredCount:null,observedRecords:null};
     const items=group.items.filter((x:any)=>x.status==="read");
     const states=kind==="invoice"?["draft","issued","voided"]:["pending","secured","settled","failed","reversed","refunded"];
     const paymentStates=["unpaid","partial","paid","overpaid","refunded"];
     // Only recorded amounts. Never infer refunds, balances, new charges,
     // per-passenger prices or a cost delta. Preserve currency AND decimals.
     const buckets=new Map<string,{state:string,currency:string,decimals:number,amountMinor:bigint,records:number}>();
     let invalidRecords=0,missingAmounts=0;
     const stateCounts=Object.fromEntries(states.map(state=>[state,0]));
     const paymentCounts=Object.fromEntries(paymentStates.map(state=>[state,0]));
     for(const {record:r} of items){
       try{
         const state=nativeStatus(kind==="invoice"?r.lifecycle:r.state,states);
         const pay=kind==="invoice"?nativeStatus(r.paymentStatus,paymentStates):null;
         const m=kind==="invoice"?opt(r.total):r.amount;
         if(m!==null&&(!m||!nat(m.amount)||!Number.isInteger(m.decimals)||m.decimals<0||m.decimals>255||typeof m.currency!=="string"||!m.currency||m.currency.length>16||/[\u0000-\u0020\u007f]/u.test(m.currency)))bad();
         stateCounts[state]++;if(pay!==null)paymentCounts[pay]++;
         if(m===null){missingAmounts++;continue}
         const key=json([state,m.currency,m.decimals]);const b=buckets.get(key)??{state,currency:m.currency,decimals:m.decimals,amountMinor:0n,records:0};
         b.amountMinor+=m.amount;b.records++;buckets.set(key,b);
       }catch{invalidRecords++}
     }
     return {status:invalidRecords?"partial":group.status,declaredCount:group.declaredCount,observedRecords:items.length,
       unavailableRecords:group.items.length-items.length,invalidRecords,missingAmounts,byState:stateCounts,
       ...(kind==="invoice"?{byPaymentStatus:paymentCounts}:{}),
       recordedAmounts:[...buckets.values()].sort((a,b)=>json([a.state,a.currency,a.decimals]).localeCompare(json([b.state,b.currency,b.decimals]))).map(b=>({...b,amountMinor:String(b.amountMinor)}))};
   };
   const invoices=financeSummary(financialRecords.invoices,"invoice"),payments=financeSummary(financialRecords.payments,"payment");
   const financeStatus=financialRecords.status==="unavailable"?"unavailable":invoices.status==="read"&&payments.status==="read"?"read":"partial";
   const dependencies={occurrences:observed(oc),itinerary:{status:it.status,observedDays:it.days?.length??null,observedItems:it.items?.length??null,
       byKind:it.status==="read"?Object.fromEntries(itineraryKinds.map(k=>[k,it.items.filter((i:any)=>Object.hasOwn(i.kind,k)).length])):null},
     staffAssignments:{...observed(staff),byState:staff.items?byState(staff.items,"status",staffStates):null},
     resourceReservations:{...observed(resources),byState:resources.items?byState(resources.items,"status",resourceStates):null},commerce:{status:commerceStatus,observedItems:it.status==="read"?links.length:null,
       itemsWithDeclaredLinks:it.status!=="read"||links.length>0&&links.every(x=>x.status!=="read")?null:links.filter(x=>x.status==="read"&&x.links&&Object.values(x.links).some(v=>Array.isArray(v)?v.length>0:v!==null)).length,
       observedReferenceCounts:it.status==="read"&&(links.length===0||links.some(x=>x.status==="read"))?Object.fromEntries(["supplierRef","providerRef","serviceRef","requirementRef","serviceAgreementRef","reservationRef","resourceReservationRefs","voucherRefs","invoiceRefs","paymentRefs"].map(k=>[k,referenceIds(links,k).length])):null},
     bookings:bookingSummary,suppliers:{...observed(suppliers),declaredCount:suppliers.declaredIds?.length??null,byState:suppliers.items?byState(suppliers.items,"status",["active","archived"]):null},
     finance:{status:financeStatus,invoices,payments,expenses:{status:"unsupported"},projectedCostDelta:null,projectedRefund:null,
       meaning:"recorded_amounts_for_unique_declared_same_calendar_references_only_not_profit_or_balance"},
     externalCommitments:{status:"unknown"}};
   const changed=isWorkflow?proposal.changed:fields.some(k=>before[k]!==after[k]);
   const itineraryImpact=(area:string,kinds:string[],check:string)=>{
     const matching=it.status==="read"?it.items.filter((i:any)=>kinds.some(k=>Object.hasOwn(i.kind,k))):[];
     const matchingLinks=links.filter(l=>matching.some((i:any)=>i.id===l.itemId));
     const readLinks=matchingLinks.filter(l=>l.status==="read");
     return {area,check,coverage:it.status!=="read"?"unavailable":matching.length===readLinks.length?"read":"partial",
       observedItineraryItems:it.status==="read"?matching.length:null,
       examinedLinkRecords:it.status==="read"?readLinks.length:null,
       itemsWithDeclaredCommitmentRefs:it.status==="read"&&(matching.length===0||readLinks.length>0)?readLinks.filter(l=>l.links&&["reservationRef","resourceReservationRefs","serviceAgreementRef","voucherRefs"].some(k=>referenceIds([l],k).length>0)).length:null,
       meaning:"declared_links_only_not_confirmed_capacity_or_commitment"};
   };
   const impact={status:changed?"manual_review_required":isWorkflow?"no_change":"no_count_change",totalDelta:isWorkflow?null:countBase.totalDelta,
     reviewChecklist:changed?[
       itineraryImpact("accommodation",["accommodation"],"Confirm room allocation, room sharing and supplier amendment terms."),
       itineraryImpact("meal",["meal"],"Confirm meal counts, dietary needs and restaurant commitments."),
       itineraryImpact("transport",["transport"],"Confirm seat and luggage capacity, vehicle and driver allocation."),
       itineraryImpact("admission_activity",["admission","activity"],"Confirm ticket categories, capacity and cancellation terms."),
       {area:"staff",coverage:staff.status,observedAssignments:staff.items?.length??null,check:"Confirm guide/driver staffing and coverage."},
       {area:"bookings",coverage:bookingStatus,observedRecords:bookingSummary.observedRecords,check:"Review existing booking bindings, seat status and any external bookings."},
       {area:"finance",coverage:financeStatus,check:"Reconcile issued invoices, recorded payments, expenses and supplier terms before quoting any adjustment."}
     ]:[],automaticAdjustments:[],capacityVerified:false,financialAdjustmentCalculated:false};
   // Tasks are an unsaved, deterministic DAG. Dependencies describe review
   // order only; no task owner, due date, completion or approval is fabricated.
   const workflow=isWorkflow?(()=>{
     const tasks:any[]=[];
     const task=(key:string,dependsOn:string[],check:string,coverage:string)=>tasks.push({key,dependsOn,check,coverage,status:"pending_manual_review",persisted:false});
     if(changed){
       task("verify_target",[],"Confirm exact proposed window or item position, timezone and native IDs.", "read");
       task("review_schedule",["verify_target"],"Review observed overlaps or occupied positions, route timing, itinerary/occurrence consistency and unknown external availability.",proposal.unknownOtherWindows?"partial":dependencies.itinerary.status);
       task("review_bookings",["review_schedule"],"Reconfirm affected bookings, seat bindings and external commitments.",dependencies.bookings.status);
       task("review_suppliers",["review_schedule"],"Reconfirm accommodation, meals, transport, attractions and supplier terms.",dependencies.suppliers.status);
       task("review_resources",["review_schedule"],"Reconfirm resources, drivers and guide allocation; availability is not established.",dependencies.resourceReservations.status);
       task("review_finance",["review_bookings","review_suppliers","review_resources"],"Reconcile recorded invoices/payments and obtain actual quotes or cancellation/refund terms.",dependencies.finance.status);
       task("review_approval",["review_finance"],"Obtain explicit human review and re-read original evidence; this is not an approval endpoint.","not_assessed");
     }
     const evidence=Object.entries(dependencies).map(([area,value]:any)=>({area,status:value.status})).filter(x=>x.status!=="read");
     evidence.push({area:"expenses",status:"unsupported"},{area:"external_availability",status:"unknown"});
     if(proposal.unknownOtherWindows)evidence.push({area:"other_departure_windows",status:"partial"});
     return {kind:"unsaved_manual_review_draft",tasks,coverageGaps:evidence,integrityCertified:false,approvable:false,executionAuthorized:false,taskCreationAllowed:false};
   })():null;
   const latest=await revision(true);if(latest.revision!==rev.revision||json(latest.tour)!==json(original))mismatch();
   // Version 2 invalidates earlier narrow previews. The fingerprint covers
   // bounded observed evidence, excludes volatile booking observation time,
   // and is not an executable manifest.
   const fingerprint=createHash("sha256").update(json({version:2,calendar,id,subject,revision:rev.revision,original,target,
     occurrenceEvidence:oc,itineraryEvidence:it,staffEvidence:staff,resourceEvidence:resources,commerceEvidence:links,
     bookingEvidence,suppliers,financialRecords,dependencies,impact,...(isWorkflow?{operation,requested,proposal,workflow}:{})})).digest("hex");
   let status="review_required",reason="pilot_read_checks_observed";
   if(isWorkflow){
     if(["completed","cancelled","archived"].includes(original.status)){status="blocked";reason="terminal_tour_status";}
     else if(proposal.kind==="departure_window"&&proposal.occurrenceStatus!=="scheduled"){status="blocked";reason="departure_not_scheduled";}
     else if(proposal.kind==="itinerary_move"&&proposal.occupiedPositionItemIds.length){status="blocked";reason="target_position_occupied";}
     else if(!changed){status="no_change";reason="absolute_target_equals_current";}
     else {status="review_required";reason="manual_workflow_only";}
   }
   else if(original.status!=="draft"){status="blocked";reason="native_draft_only";}
   else if(oc.status!=="read"){status="unavailable";reason="canonical_occurrences_unavailable";}
   else if(oc.items.length){status="blocked";reason="canonical_occurrences_require_separate_review";}
   else if(fields.every(k=>before[k]===after[k])){status="no_change";reason="absolute_targets_equal_current_counts";}
   const eligibility={status,reason};
   if(args.expectedPreviewFingerprint!==undefined&&args.expectedPreviewFingerprint!==fingerprint){status="stale_review";reason="observed_preview_changed";}
   data={...base,status,reason,eligibility,revision:String(rev.revision),previewFingerprint:fingerprint,previewEvidenceVersion:2,dependencies,impact,...(isWorkflow?{proposal,workflow}:{}),
     nextAction:"human_review_only_no_execution",limitations:["Native update authority not established by this read.","Observed dependencies are bounded and non-atomic; missing, partial and denied sections are unknown.","No occurrence does not prove no supplier, booking, financial or out-of-band commitment.","No write, approval, journal, operation ID or transaction was created."]};
   break;
 }
 case "tour_business_context_v2": {
   const rev=await safe(async()=>({status:"read",...(await revision())}));
   if(rev.status==="read"&&json(rev.tour)!==json(original))mismatch();
   const [oc,it,staff]=await Promise.all([safe(async()=>({status:"read",items:await occurrences()})),safe(async()=>({status:"read",...(await itinerary())})),safe(()=>assignments(0n,50))]);
   if(oc.status==="read"&&it.status==="read")verifyOccurrenceRefs(it.items,oc.items);
   const bookSections:any[]=[],linkSections:any[]=[];
   // Limits and per-section outcomes remain explicit. A section error is not an empty list.
   const selectedOccurrences=oc.status==="read"?oc.items.slice(0,6):[];
   const selectedItems=it.status==="read"?it.items.slice(0,10):[];
   const [resources]=await Promise.all([
     oc.status==="read"?safe(()=>reservations(oc.items,0n,50)):Promise.resolve(unavailable()),
     Promise.all(selectedOccurrences.map(async(o:any)=>({...await safe(()=>bookings(o.id)),occurrenceId:o.id}))).then(x=>bookSections.push(...x)),
     Promise.all(selectedItems.map(async(i:any)=>({...await safe(()=>commerce(i.id)),itemId:i.id}))).then(x=>linkSections.push(...x))
   ]);
   const aggregate=(parent:any,all:any[],selected:any[],total:number)=>({
     status:parent.status!=="read"?"unavailable":selected.length===total&&all.every(x=>x.status==="read")?"read":"partial",
     items:all,observedParents:selected.length,totalParents:parent.status==="read"?total:null
   });
   const commerceCoverage=aggregate(it,linkSections,selectedItems,it.items?.length??0);
   const [suppliers,financialRecords]=await Promise.all([
     safe(()=>supplierDetails(referenceIds(linkSections,"supplierRef"),commerceCoverage.status==="read")),
     safe(()=>financeDetails(linkSections,commerceCoverage.status==="read"))
   ]);
   if(rev.status==="read"){
     const latest=await revision(true);if(latest.revision!==rev.revision||json(latest.tour)!==json(original))mismatch();
   }
   data={tour:original,revision:rev.status==="read"?{status:"read",value:rev.revision}:rev,
    occurrences:oc,itinerary:it,staffAssignments:staff,resourceReservations:resources,
    bookings:aggregate(oc,bookSections,selectedOccurrences,oc.items?.length??0),
    commerceLinks:commerceCoverage,suppliers,financialRecords,
    documents:{status:"unsupported",reason:"no_verified_canonical_tour_document_lookup"},
    consistency:"non_atomic; tour rechecked, child records may change independently",
    timeUnits:{occurrenceAndResourceWindows:"unix_seconds",staffValidityAndUpdatedAt:"unix_nanoseconds",bookingObservedAt:"unix_seconds"},
    executionAllowed:false};
   break;
 }
 default: return bad();
 }
 const latest=await root(true);if(json(latest)!==json(original))mismatch();
 return bounded({...scope,...data});
}
