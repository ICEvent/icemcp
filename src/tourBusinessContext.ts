// Read-only V1 Tour business context using source-verified native projections.
// Source contracts: bytesun/icevent_assets service.did (38098f1),
// orchestration.did (e3fbd89), ledger/v2.js (df0bda4), TourOperationsDetail.tsx,
// RequirementPanelContainer.tsx and ContractForm.jsx (contract.plan is schedule count, not Tour ID).
import type {IDL} from "@icp-sdk/core/candid";
import {financeIdls} from "./financeReads.js";
export const tourContextOperation="tour_business_context";
export const tourContextDefinition=[tourContextOperation,
  "Read one authorized Calendar Tour V1 business context by event ID: operational days, configured suppliers, linked requirements/reservations/assignments, child events/contracts, linked note and attachment references, and event-linked invoice/expense summaries. Bounded, non-atomic, read-only; coverage is explicit. Not a V2 ID, not proof of booking or settlement.","id",""];
export function tourContextIdls(I:typeof IDL){
  const n=I.Nat,t=I.Text,x=I.Int,opt=I.Opt(n),v=(...keys:string[])=>I.Variant(Object.fromEntries(keys.map(k=>[k,I.Null])));
  const eventStatus=v("new","canceled","finished","confirmed");
  const base={id:n,calendar:n};
  const location=I.Variant({geo:t,url:t,address:t});
  const staff=I.Record({name:t,phone:I.Opt(t)});
  const supplier=I.Record({code:t,name:t,phone:t,address:t,city:t,province:t,country:t,postcode:t});
  // No payment account, confirmation number, owner principal, or wallet details.
  const common={contact:supplier,amount:I.Float64,paytype:n};
  const hotel=I.Record({...common,psingle:I.Float64,pdouble:I.Float64,ptriple:I.Float64,pquadruple:I.Float64,csingle:n,cdouble:n,ctriple:n,cquadruple:n});
  const meal=I.Record({...common,padult:I.Float64,pchild:I.Float64,cadult:n,cchild:n,count:n});
  const day=I.Record({id:n,day:n,from:t,via:t,to:t,memos:I.Vec(t),hotel,breakfast:meal,lunch:meal,dinner:meal,admissions:I.Vec(meal)});
  const overview=I.Record({...base,code:t,description:t,arrive:n,departure:n,days:n,tz:t,adult:n,child:n,infant:n,guide:staff,driver:staff,op:t,status:eventStatus,location});
  const kind=v("common","activity","appointment","schedule","itinerary","contract");
  const eventFields={...base,title:t,start:n,end:n,tz:t,parent:n,status:eventStatus,etype:kind,attachments:I.Vec(t)};
  const contract=I.Record({jon:I.Record({name:t}),sam:I.Record({name:t}),cost:I.Record({currency:t,amount:I.Float64}),plan:n,paymenterm:t});
  const event=I.Record({...eventFields,solution:I.Variant({contract,common:I.Null,activity:I.Reserved,appointment:I.Reserved,schedule:I.Reserved,itinerary:I.Reserved})});
  const note=I.Record({...base,title:t,eventids:I.Vec(n),attachments:I.Vec(t)});
  const query=(args:[IDL.Type,...IDL.Type[]],out:IDL.Type)=>I.Func(args,[out],["query"]);
  const updateRead=(args:[IDL.Type,...IDL.Type[]],out:IDL.Type)=>I.Func(args,[out],[]);
  const contextCoreIDL=()=>I.Service({
    getTour:query([n],I.Opt(overview)), getItineries:query([n],I.Vec(day)),
    getEvent:I.Func([n],[I.Opt(I.Record(eventFields))],["composite_query"]),
    getSubEvents:I.Func([n],[I.Vec(event)],["composite_query"]),
    getCalendarNotes:query([n],I.Vec(note))
  });
  const source=I.Variant({event:n,todo:n,plan:n});
  const category=I.Variant({transportation:I.Null,ticket:I.Null,venue:I.Null,other:t,equipment:I.Null,food:I.Null,accommodation:I.Null,professional:I.Null,activity:I.Null});
  const requirement=I.Record({...base,source:I.Opt(source),title:t,status:v("cancelled","fulfilled","open","reserved","sourcing","selected","quoted","draft"),category,start:opt,end:opt,quantity:opt,updatedAt:x,attributes:I.Vec(I.Record({key:t,value:t})),budget:I.Opt(I.Record({amount:n,decimals:I.Nat8,currency:t}))});
  const reservation=I.Record({...base,requirementId:n,providerId:n,status:v("modified","cancelled","pending","completed","confirmed"),start:opt,end:opt,updatedAt:x});
  // Assignments have no calendar field; parent requirement scope + exact requirementId is mandatory.
  const assignment=I.Record({id:n,requirementId:n,providerId:n,status:v("reopened","cancelled","completed","acceptedCompletion","accepted","inProgress","waitingRequester"),updatedAt:x});
  const page=(item:IDL.Type)=>I.Record({items:I.Vec(item),nextCursor:opt});
  const req=I.Record({cursor:opt,limit:n});
  const contextSolutionsIDL=()=>I.Service({
    getRequirementsBySourceDetail:updateRead([source,req],page(requirement)),
    getRequirementDetail:updateRead([n],I.Opt(requirement)),
    getRequirementReservationsDetail:updateRead([n,req],page(reservation)),
    getRequirementAssignments:updateRead([n,req],I.Variant({ok:page(assignment),err:t}))
  });
  const contextLedgerIDL=()=>I.Service(financeIdls(I,true));
  return {contextCoreIDL,contextSolutionsIDL,contextLedgerIDL};
}
type Actor=Record<string,(...args:any[])=>Promise<any>>;
export type TourContextActors={core:Actor;solutions?:Actor;ledger?:Actor};
type Section<T=any>={status:"read"|"partial"|"unavailable"|"unsupported";items?:T[];reason?:string;nextCursor?:string;scanned?:number};
class ScopeMismatch extends Error{constructor(){super("Unavailable");}}
const mismatch=():never=>{throw new ScopeMismatch();};
const bad=():never=>{throw Error("Unavailable");};
const MAX_DATE=253402300799n,MAX_CONTEXT_BYTES=150_000,MAX_SECTION_BYTES=42_000,MAX_SCAN=1000,MAX_ROWS=100,MAX_REQ_DETAILS=8;
const json=(v:unknown)=>JSON.stringify(v,(_,x)=>typeof x==="bigint"?x.toString():x);
const bytes=(v:unknown)=>Buffer.byteLength(json(v),"utf8");
const nat=(v:any)=>typeof v==="bigint"&&v>=0n;
const idValid=(v:any)=>typeof v==="bigint"&&v>0n;
const one=(v:any)=>Array.isArray(v)&&v.length===1?v[0]:bad();
const opt=(v:any)=>Array.isArray(v)&&v.length<=1?(v[0]??null):bad();
const tag=(v:any,allowed:string[])=>v&&typeof v==="object"&&Object.keys(v).length===1&&allowed.includes(Object.keys(v)[0])&&v[Object.keys(v)[0]]===null?Object.keys(v)[0]:bad();
const own=(row:any,calendar:bigint,id?:bigint)=>{if(!row||row.calendar!==calendar||!idValid(row.id)||(id!==undefined&&row.id!==id))mismatch();return row;};
const linked=(value:any,key:string,id:bigint)=>{const v=opt(value);if(!v||Object.keys(v).length!==1||v[key]!==id)mismatch();};
const unique=(rs:any[],key:(r:any)=>string)=>{const seen=new Set<string>();for(const r of rs){const k=key(r);if(seen.has(k))mismatch();seen.add(k);}return rs;};
const rows=(v:any):any[]=>Array.isArray(v)?v:bad();
const statusOf=(v:any)=>tag(v,["new","confirmed","finished","canceled"]);
const scalarFields=(r:any,keys:string[])=>Object.fromEntries(keys.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));
const boundedText=(v:any)=>typeof v==="string"?v:bad();
const float=(v:any)=>typeof v==="number"&&Number.isFinite(v)?v:bad();
function dateLocal(v:any,tz:string){
  if(!nat(v)||v>MAX_DATE)return null;
  try {const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(Number(v)*1000));const get=(type:string)=>parts.find(p=>p.type===type)?.value;return get("year")&&get("month")&&get("day")?[get("year"),get("month"),get("day")].join("-"):null;}catch{return null;}
}
function money(v:any){
  const m=opt(v);if(m===null)return null;
  if(!nat(m.amount)||typeof m.currency!=="string"||!m.currency||m.currency.length>16||!Number.isInteger(m.decimals)||m.decimals<0||m.decimals>30)bad();
  return {amount:m.amount,decimals:m.decimals,currency:m.currency};
}
function section(items:any[],scanned?:number,partial=false,reason?:string):Section {
  const result:Section={status:partial?"partial":"read",items,...(scanned===undefined?{}:{scanned}),...(reason?{reason}:{})};
  return bytes(result)>MAX_SECTION_BYTES?{status:"partial",reason:"section_output_limit"}:result;
}
async function safe<T extends Section>(fn:()=>Promise<T>):Promise<T|Section>{
  try{return await fn();}catch(e){if(e instanceof ScopeMismatch)throw e;return {status:"unavailable",reason:"native_read_unavailable_or_invalid"};}
}
function references(v:any){return rows(v).map(x=>boundedText(x));}
function operationalService(s:any,kind:"hotel"|"meal"|"admission"){
  if(!s||!s.contact)bad();
  const contact=scalarFields(s.contact,["code","name","phone","address","city","province","country","postcode"]);
  const configured=Boolean(String(contact.name??"").trim()||String(contact.code??"").trim());
  const prices=kind==="hotel"?["psingle","pdouble","ptriple","pquadruple"]:["padult","pchild"];
  const counts=kind==="hotel"?["csingle","cdouble","ctriple","cquadruple"]:["cadult","cchild","count"];
  const quantity=Object.fromEntries(counts.map(k=>{if(!nat(s[k]))bad();return [k,s[k]];}));
  if(!nat(s.paytype))bad();
  return {configuration:configured?"configured":"not_configured",supplier:contact,quantity,legacyRecordedPricing:{amount:float(s.amount),rates:Object.fromEntries(prices.map(k=>[k,float(s[k])])),paytype:s.paytype,currency:null},bookingEvidence:"not_established_by_legacy_fields",settlementEvidence:"not_established_by_legacy_fields"};
}
export async function tourBusinessContext(actors:TourContextActors,calendar:bigint,id:bigint){
  const {core,solutions,ledger}=actors,deadline=Date.now()+32_000;
  async function call(fn:()=>Promise<any>,finalParent=false){
    const ms=finalParent?6000:Math.min(10_000,deadline-Date.now());if(ms<=0)bad();
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Unavailable")),ms);})]);}
    finally{if(timer)clearTimeout(timer);}
  }
  async function root(finalParent=false){const r=own(one(await call(()=>core.getTour(id),finalParent)),calendar,id);statusOf(r.status);return r;}
  // No child, ledger, or orchestration reads until native parent scope is established.
  const tour=await root();
  const arrivalDate=dateLocal(tour.arrive,tour.tz),departureDate=dateLocal(tour.departure,tour.tz);
  const event=async()=>{const r=own(one(await call(()=>core.getEvent(id))),calendar,id);if(tag(r.etype,["common","activity","appointment","schedule","itinerary","contract"])!=="itinerary")mismatch();return section([{id:r.id,title:r.title,attachmentRefs:references(r.attachments)}]);};
  const itinerary=async()=>{
    const all=rows(await call(()=>core.getItineries(id)));
    for(const r of all){if(!r||r.id!==id||!nat(r.day))mismatch();}
    unique(all,r=>String(r.day));
    if(all.length>MAX_ROWS)return {status:"partial",reason:"itinerary_limit"} as Section;
    const items=[...all].sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:0).map(r=>{
      const d=dateLocal(r.day,tour.tz),inRange=!!(d&&arrivalDate&&departureDate&&d>=arrivalDate&&d<=departureDate);
      if(rows(r.admissions).length>MAX_ROWS)bad();
      return {tourId:id,day:r.day,localDate:inRange?d:null,dateStatus:inRange?"within_tour_dates":"unverified_date",from:r.from,via:r.via,to:r.to,memos:references(r.memos),hotel:operationalService(r.hotel,"hotel"),breakfast:operationalService(r.breakfast,"meal"),lunch:operationalService(r.lunch,"meal"),dinner:operationalService(r.dinner,"meal"),admissions:r.admissions.map((x:any)=>operationalService(x,"admission"))};
    });
    return section(items,all.length);
  };
  const children=async()=>{
    const all=rows(await call(()=>core.getSubEvents(id)));
    for(const r of all){own(r,calendar);if(r.parent!==id||r.id===id)mismatch();}
    unique(all,r=>String(r.id));
    const selected=all.slice(0,MAX_ROWS).map(r=>{
      const kind=tag(r.etype,["common","activity","appointment","schedule","itinerary","contract"]);
      const item={...scalarFields(r,["id","parent","title","start","end","tz"]),kind,status:statusOf(r.status),attachmentRefs:references(r.attachments)};
      if(kind!=="contract")return item;
      const c=r.solution?.contract;if(!c||!nat(c.plan))bad();
      return {...item,contract:{partyNames:[c.jon.name,c.sam.name],cost:{currency:c.cost.currency,amount:float(c.cost.amount)},scheduleCount:c.plan,paymentTerms:c.paymenterm}};
    });
    return section(selected,all.length,all.length>MAX_ROWS,all.length>MAX_ROWS?"child_event_limit":undefined);
  };
  const notes=async()=>{
    const all=rows(await call(()=>core.getCalendarNotes(calendar)));
    for(const r of all){own(r,calendar);if(!Array.isArray(r.eventids)||r.eventids.some((x:any)=>!nat(x)))bad();}
    unique(all,r=>String(r.id));
    if(all.length>MAX_SCAN)return {status:"partial",reason:"calendar_note_scan_limit"} as Section;
    const matched=all.filter(r=>r.eventids.includes(id));
    return section(matched.slice(0,MAX_ROWS).map(r=>({id:r.id,title:r.title,linkedEventId:id,attachmentRefs:references(r.attachments)})),all.length,matched.length>MAX_ROWS,matched.length>MAX_ROWS?"linked_note_limit":undefined);
  };
  function checkPage(v:any,validate:(r:any)=>void):{items:any[];next:bigint|null}{
    const all=rows(v?.items);for(const r of all)validate(r);unique(all,r=>String(r.id));
    const next=opt(v.nextCursor);if(next!==null&&!idValid(next))bad();return {items:all,next};
  }
  const reqs=async():Promise<Section>=>{
    if(!solutions)return {status:"unavailable",reason:"orchestration_actor_unavailable"};
    const request={cursor:[],limit:50n};
    const {items,next}=checkPage(await call(()=>solutions.getRequirementsBySourceDetail({event:id},request)),r=>{own(r,calendar);linked(r.source,"event",id);});
    const selected=items.slice(0,50);
    // Bound expensive per-requirement reads. All retained requirements remain source-linked,
    // but child coverage must be reported independently.
    const mapped:any[]=[];
    for(let i=0;i<selected.length;i+=4){
      const batch=await Promise.all(selected.slice(i,i+4).map(async (r,j)=>{
        const index=i+j;
        const status=tag(r.status,["cancelled","fulfilled","open","reserved","sourcing","selected","quoted","draft"]);
        const attributes=rows(r.attributes).filter(a=>["itinerary.day","itinerary.dependency"].includes(a.key)).map(a=>({key:a.key,value:a.value}));
        const item={...scalarFields(r,["id","title","category","start","end","quantity","updatedAt"]),status,source:{event:id},attributes,budget:money(r.budget)};
        if(index>=MAX_REQ_DETAILS)return {...item,reservations:{status:"partial",reason:"requirement_detail_limit"},assignments:{status:"partial",reason:"requirement_detail_limit"}};
        const pageRequest={cursor:[],limit:20n};
        const [reservations,assignments]=await Promise.all([
          safe(async()=>{const p=checkPage(await call(()=>solutions.getRequirementReservationsDetail(r.id,pageRequest)),v=>{own(v,calendar);if(v.requirementId!==r.id)mismatch();});return section(p.items.slice(0,20).map(v=>({...scalarFields(v,["id","requirementId","providerId","start","end","updatedAt"]),status:tag(v.status,["modified","cancelled","pending","completed","confirmed"])})),p.items.length,p.next!==null||p.items.length>20,p.next!==null||p.items.length>20?"reservation_page_limit":undefined);}),
          safe(async()=>{const response=await call(()=>solutions.getRequirementAssignments(r.id,pageRequest));if(!response||!Object.hasOwn(response,"ok")||Object.hasOwn(response,"err"))bad();const p=checkPage(response.ok,v=>{if(!v||!idValid(v.id)||v.requirementId!==r.id)mismatch();});return section(p.items.slice(0,20).map(v=>({...scalarFields(v,["id","requirementId","providerId","updatedAt"]),status:tag(v.status,["reopened","cancelled","completed","acceptedCompletion","accepted","inProgress","waitingRequester"])})),p.items.length,p.next!==null||p.items.length>20,p.next!==null||p.items.length>20?"assignment_page_limit":undefined);})
        ]);
        // Child reads have no cross-canister snapshot. Recheck the native requirement's
        // scope, source and revision before returning any child; never retain child data
        // if the parent was edited, disappeared or became inaccessible during the call.
        const checked=await safe(async()=>{
          const current=own(one(await call(()=>solutions.getRequirementDetail(r.id))),calendar,r.id);
          linked(current.source,"event",id);
          if(typeof r.updatedAt!=="bigint"||current.updatedAt!==r.updatedAt)return {status:"partial",reason:"requirement_changed_during_read"};
          return {status:"read"};
        });
        if(checked.status!=="read")return {...item,reservations:checked,assignments:checked};
        return {...item,reservations,assignments};
      }));
      mapped.push(...batch);
    }
    const partial=next!==null||items.length>50||mapped.some(x=>x.reservations.status!=="read"||x.assignments.status!=="read");
    const result=section(mapped,items.length,partial,partial?"requirement_or_child_coverage_incomplete":undefined);
    if(next!==null)result.nextCursor=String(next);
    return result;
  };
  async function financial(kind:"invoice"|"expense"):Promise<Section>{
    if(!ledger)return {status:"unavailable",reason:"ledger_actor_unavailable"};
    const filter={planId:[{eventId:id}],currency:[],start:0n,end:MAX_DATE,lifecycle:[],paymentStatus:[],...(kind==="invoice"?{search:[]}:{code:[],payeeCode:[]})};
    const seen=new Set<string>(),found:any[]=[];
    for(let p=1;p<=3;p++){
      const all=rows(await call(()=>kind==="invoice"?ledger.findInvoicesV2([calendar],filter,BigInt(p)):ledger.findExpensesV2([calendar],filter,BigInt(p))));
      for(const r of all){
        if(!r||r.calendarId!==calendar||(kind==="invoice"?(typeof r.id!=="string"||!r.id):!idValid(r.id)))mismatch();
        linked(r.planId,"eventId",id);
        const d=kind==="invoice"?r.invoiceDate:r.effectiveAt;if(!nat(d)||d>MAX_DATE)mismatch();
        if(seen.has(String(r.id)))mismatch();seen.add(String(r.id));
        if(kind==="invoice"){const legacy=opt(r.legacyInvoice);if(legacy&&(legacy.id!==r.id||legacy.calendar!==calendar))mismatch();}
      }
      if(!all.length)return section(found,seen.size);
      if(seen.size>MAX_ROWS)return {status:"partial",reason:"linked_finance_row_limit"};
      for(const r of all){
        const life=tag(r.lifecycle,kind==="invoice"?["draft","issued","voided"]:["draft","posted","voided"]);
        const pay=tag(r.paymentStatus,kind==="invoice"?["unpaid","partial","paid","overpaid","refunded"]:["unpaid","secured","paid","refunded"]);
        found.push({...scalarFields(r,kind==="invoice"?["id","invoiceDate","dueAt"]:["id","effectiveAt","code"]),linkedEventId:id,lifecycle:life,paymentStatus:pay,subtotal:money(r.subtotal),tax:money(r.tax),total:money(r.total),legacySnapshotPresent:opt(kind==="invoice"?r.legacyInvoice:r.legacyAccounting)!==null});
      }
    }
    return section(found,seen.size,true,"linked_finance_page_limit");
  }
  const [eventRefs,days,childEvents,linkedNotes,requirements,invoices,expenses]=await Promise.all([safe(event),safe(itinerary),safe(children),safe(notes),safe(reqs),safe(()=>financial("invoice")),safe(()=>financial("expense"))]);
  // No native V1 revision field exists. Re-read the projected parent and fail
  // on any observed change; this is NOT an atomic or cross-canister snapshot.
  if(json(await root(true))!==json(tour))bad();
  const unsupported=(reason:string):Section=>({status:"unsupported",reason});
  const sections={eventRefs,itinerary:days,childEvents,linkedNotes,requirements,invoices,expenses,
    todos:unsupported("legacy_todo_parent_is_todo_not_verified_tour_link"),
    assets:unsupported("no_verified_v1_asset_schedule_relationship"),
    paymentHistory:unsupported("use_invoice_payments_for_each_verified_invoice_id"),
    originalFiles:unsupported("attachment_references_only_no_storage_bytes_or_version_validation"),
    otherContracts:unsupported("only_explicit_child_contracts;legacy_contract_plan_is_schedule_count")};
  const result={schemaVersion:1,tourKind:"calendar_tour_v1",calendarId:calendar,tourId:id,status:"read_only_context",
    tour:{...scalarFields(tour,["id","calendar","code","description","arrive","departure","days","tz","adult","child","infant","guide","driver","op","location"]),status:statusOf(tour.status),arrivalDate,departureDate},
    sections,coverage:{nativeVisibility:"caller_visible_only",atomic:false,rootRechecked:true,allSectionsCovered:false,financeDateRange:{start:0n,endInclusive:MAX_DATE},limits:{maxRequirementDetails:MAX_REQ_DETAILS,maxLinkedFinancePages:3,maxRows:MAX_ROWS}},
    interpretation:["Only explicit native parent/event/source links are used. No name, code or numeric-ID coincidence joins.","Read means the bounded caller-visible scan ended; it never proves business completeness. Partial, unavailable and unsupported are not empty.","Configured legacy services, prices and paytype do not prove reservation, payment, or currency. Reservation status comes only from linked orchestration records.","Invoice/expense summaries are not actual cash flow, receivables, profit, or payment settlement. Original files are not opened; attachment references are unverified data."]};
  if(bytes(result)>MAX_CONTEXT_BYTES)bad();
  return result;
}
