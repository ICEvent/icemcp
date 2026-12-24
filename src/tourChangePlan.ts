// Advisory, read-only impact analysis for explicitly supplied V1 summary targets.
// Never infer relative passenger changes, shift dates, recalculate prices, or
// authorize a mutation. All existing data comes from the delegated context read.
import {createHash} from "node:crypto";
import type {tourBusinessContext} from "./tourBusinessContext.js";
import {analyzeTourBusinessContext} from "./tourBusinessAudit.js";

export const tourChangeOperation="tour_change_plan";
export const tourChangeDefinition=[tourChangeOperation,
 "Preview explicit absolute adult/child/infant counts and/or arrival/departure Unix seconds for one authorized Calendar Tour V1. Unspecified fields stay unchanged. Returns before/after, visible related records, discrepancies and review tasks, not a write or approval. Optionally compare an earlier expectedPlanFingerprint with a fresh read of the same request.","id","adult child infant arrive departure expectedPlanFingerprint"];
const countFields=["adult","child","infant"] as const;
const dateFields=["arrive","departure"] as const;
const fields=[...countFields,...dateFields] as const;
const MAX_DATE=253402300799n, MAX_COUNT=100000n, DAY=86400000;
const nat=(v:unknown):v is bigint=>typeof v==="bigint"&&v>=0n;
const seconds=(v:unknown):v is bigint=>nat(v)&&v<=MAX_DATE;
const changeName="icevent_private_"+tourChangeOperation;
export function tourChangeFieldPattern(operation:string,field:string):string|undefined{
 if(operation!==tourChangeOperation&&operation!=="tour_transaction_preflight")return undefined;
 if(field==="expectedPlanFingerprint")return "^[a-f0-9]{64}$";
 if(countFields.includes(field as typeof countFields[number]))return "^(0|[1-9][0-9]{0,4}|100000)$";
 if(dateFields.includes(field as typeof dateFields[number]))return "^[1-9][0-9]{0,11}$";
 return undefined;
}
// General dispatcher first enforces strict properties and decimal-string types.
export function validateTourChangeInput(name:string,a:Record<string,unknown>):boolean{
 if(name!==changeName&&name!=="icevent_private_tour_transaction_preflight")return true;
 if(name==="icevent_private_tour_transaction_preflight"&&!Object.hasOwn(a,"expectedPlanFingerprint"))return false;
 if(!fields.some(k=>Object.hasOwn(a,k)))return false;
 for(const k of countFields)if(Object.hasOwn(a,k)&&BigInt(a[k] as string)>MAX_COUNT)return false;
 for(const k of dateFields)if(Object.hasOwn(a,k)&&(BigInt(a[k] as string)===0n||BigInt(a[k] as string)>MAX_DATE))return false;
 if(Object.hasOwn(a,"arrive")&&Object.hasOwn(a,"departure")&&BigInt(a.departure as string)<=BigInt(a.arrive as string))return false;
 return true;
}
type Context=Awaited<ReturnType<typeof tourBusinessContext>>;
type Evidence={section:string;field:string;recordId?:string;parentId?:string;nativeDay?:string;localDate?:string;observed?:string;proposed?:string};
type Level="conflict"|"review"|"unknown";
type Impact={rule:string;domain:string;level:Level;message:string;reviewAction:string;occurrences:number;evidence:Evidence[];evidenceTruncated:boolean};
function idText(x:unknown){return typeof x==="bigint"&&x>0n?String(x):typeof x==="string"&&x.length>0&&x.length<=128&&!/[\u0000-\u001f\u007f]/u.test(x)?x:undefined;}
function ref(section:string,field:string,row?:any):Evidence{
 const recordId=idText(row?.id);return {section,field,...(recordId?{recordId}:{})};
}
function localDate(v:bigint,tz:unknown):string|null{
 if(!seconds(v)||typeof tz!=="string"||!tz.trim())return null;
 try{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(Number(v)*1000);
 const get=(k:string)=>parts.find(p=>p.type===k)?.value;const y=get("year"),m=get("month"),d=get("day");
 if(!y||!m||!d)return null;const value=[y.padStart(4,"0"),m,d].join("-");return dateMs(value)!==null?value:null;
 }catch{return null;}
}
function dateMs(v:unknown):number|null{
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(v))return null;
 const ms=Date.parse(v+"T00:00:00Z");
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===v?ms:null;
}
function dayRef(row:any,field:string):Evidence{
 return {section:"itinerary",field,...(nat(row.day)?{nativeDay:String(row.day)}:{}),...(row.dateStatus==="within_tour_dates"&&dateMs(row.localDate)!==null?{localDate:row.localDate}:{})};
}
const items=(s:any):any[]=>Array.isArray(s?.items)?s.items:[];
// Order object keys to avoid spurious changes from key insertion order. Preserve
// array order (a conservative difference) and hash server-side observed data only.
// The digest is NOT a capability, signature, revision token or execution permit.
function canonical(v:unknown):string{
 return JSON.stringify(v,(_,x)=>typeof x==="bigint"?x.toString():x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
}
function optionalTime(v:unknown):bigint|null{
 return Array.isArray(v)&&v.length===1&&seconds(v[0])?v[0]:null;
}
export function planTourChange(ctx:Context,calendar:bigint,id:bigint,args:Record<string,string>){
 // Reuse audit's fail-closed scope, shape and relationship assertions. No
 // caller-supplied context, IDs of dependent records, policy or actor.
 const audit=analyzeTourBusinessContext(ctx,calendar,id);
 const t:typeof ctx.tour&Record<string,any>=ctx.tour,s=ctx.sections;
 const supplied=Object.fromEntries(fields.filter(k=>Object.hasOwn(args,k)).map(k=>[k,args[k]]));
 const fingerprint=createHash("sha256").update(canonical({version:"tour-change-plan/1",calendar,id,context:ctx,requested:supplied})).digest("hex");
 const comparison=args.expectedPlanFingerprint===undefined?"not_requested":args.expectedPlanFingerprint===fingerprint?"matches_observed_fields_only":"baseline_or_request_changed";
 const before=Object.fromEntries(fields.map(k=>[k,nat(t[k])?String(t[k]):null]));
 const after={...before,...supplied};
 const changes=fields.filter(k=>Object.hasOwn(supplied,k)&&before[k]!==after[k]).map(field=>({field,before:before[field],after:after[field],
  ...(countFields.includes(field as typeof countFields[number])&&before[field]!==null?{delta:(BigInt(after[field]!)-BigInt(before[field]!)).toString()}:{})}));
 const countChanged=changes.some(x=>countFields.includes(x.field as typeof countFields[number]));
 const datesChanged=changes.some(x=>dateFields.includes(x.field as typeof dateFields[number]));
 const count=(o:Record<string,string|null>)=>countFields.every(k=>o[k]!==null)?countFields.reduce((sum,k)=>sum+BigInt(o[k]!),0n):null;
 const beforeCount=count(before),afterCount=count(after);
 const adultChild=after.adult!==null&&after.child!==null?BigInt(after.adult)+BigInt(after.child):null;
 const start=after.arrive===null?null:BigInt(after.arrive),end=after.departure===null?null:BigInt(after.departure);
 const newArrival=start===null?null:localDate(start,t.tz),newDeparture=end===null?null:localDate(end,t.tz);
 const a=dateMs(newArrival),d=dateMs(newDeparture);
 const newDays=a!==null&&d!==null&&d>=a?(d-a)/DAY+1:null;
 const validCurrentDates=seconds(t.arrive)&&seconds(t.departure)&&t.departure>=t.arrive&&dateMs(t.arrivalDate)!==null&&dateMs(t.departureDate)!==null;
 const validProposedDates=start!==null&&end!==null&&seconds(start)&&seconds(end)&&end>=start&&(!datesChanged||end>start)&&newDays!==null;
 const dateRangeChanged=newArrival!==t.arrivalDate||newDeparture!==t.departureDate;
 const blockedReasons:string[]=[];
 if(t.status==="canceled"||t.status==="finished")blockedReasons.push("terminal_tour_requires_separate_reconciliation");
 if(!validCurrentDates||beforeCount===null)blockedReasons.push("current_summary_not_validated");
 if(!validProposedDates)blockedReasons.push("proposed_dates_invalid");
 if(datesChanged&&newDays!==null&&newDays>366)blockedReasons.push("proposed_date_span_exceeds_366_days");
 const results=new Map<string,Impact>();
 function add(rule:string,domain:string,level:Level,message:string,reviewAction:string,e:Evidence){
  let f=results.get(rule);if(!f){f={rule,domain,level,message,reviewAction,occurrences:0,evidence:[],evidenceTruncated:false};results.set(rule,f);}
  f.occurrences++;
  if(f.evidence.length<16)f.evidence.push(e);else f.evidenceTruncated=true;
 }
 if(changes.length&&blockedReasons.length===0){
  if(afterCount===0n)add("zero_proposed_travellers","tour","review","The proposed tour has zero travellers.","Confirm the tour is a placeholder or clarify the intended operation; this is not a cancellation.",ref("tour","adult/child/infant",{id}));
  if(countChanged){
   add("staff_and_transport_recheck","staff_transport","review","Traveller changes may affect staffing, vehicle capacity, luggage and accessibility; no asset/vehicle schedule or staff availability is verified.","Review the rooming/passenger list, transport capacity and guide/driver commitments.",ref("tour","adult/child/infant",{id}));
  }
  if(datesChanged){
   add("staff_and_transport_dates_recheck","staff_transport","review","Timing changes may affect guide, driver, vehicle and transfer commitments.","Verify all schedules and availability with the responsible staff or suppliers.",ref("tour","arrive/departure",{id}));
   if(newDays!==null&&(!nat(t.days)||t.days!==BigInt(newDays)))add("declared_days_recheck","tour","review","The current declared day count differs from the proposed inclusive local date span.","Confirm the day-count convention; no stored days field is changed.",{...ref("tour","days",{id}),observed:nat(t.days)?String(t.days):"invalid",proposed:String(newDays)});
  }
  const itinerary=items(s.itinerary);
  const visibleDates=new Set<string>();let unverified=false;
  for(const row of itinerary){
   const verified=row.dateStatus==="within_tour_dates"&&dateMs(row.localDate)!==null;
   if(verified)visibleDates.add(row.localDate);else unverified=true;
   if(datesChanged){
    if(!verified)add("itinerary_day_mapping_unknown","itinerary","unknown","A native itinerary day is not verified to a current local date.","Verify original itinerary dates before changing or moving any row.",dayRef(row,"day/localDate"));
    else if(dateRangeChanged&&(row.localDate<newArrival!||row.localDate>newDeparture!))
     add("visible_day_outside_proposed_range","itinerary","conflict","A verified existing itinerary date falls outside the proposed local date range.","Review the exact day and all dependent services. Do not delete, shift or recreate the row automatically.",dayRef(row,"localDate"));
    else add("itinerary_timing_review","itinerary","review","A visible itinerary day may be affected by the proposed tour timing.","Review routes, service dates and exact pickup/drop-off times; preserve existing rows.",dayRef(row,"day/localDate"));
   }
   for(const key of ["hotel","breakfast","lunch","dinner","admissions"] as const){
    const services=key==="admissions"?(Array.isArray(row.admissions)?row.admissions.map((v:any,i:number)=>({v,field:"admissions."+i})):[]):[{v:row[key],field:key}];
    for(const {v,field} of services){
     if(v?.configuration!=="configured")continue;
     const domain=key==="hotel"?"hotel":key==="admissions"?"admissions":"meals";
     if(datesChanged)add("configured_service_timing_review_"+domain,domain,"review","A configured service may be affected by the proposed timing; configuration is not a booking.","Check the supplier's confirmed dates, changes and cancellation terms before any action.",dayRef(row,field));
     if(!countChanged)continue;
     add("configured_service_quantity_review_"+domain,domain,"review","A configured service may be affected by the changed passenger list.","Compare required quantities and actual supplier confirmation. No new quantity or price has been calculated.",dayRef(row,field));
     if(key==="hotel"){
      const q=v.quantity??{},qs=[q.csingle,q.cdouble,q.ctriple,q.cquadruple];
      if(adultChild!==null&&qs.every(nat)){
       const nominal=qs.reduce((sum:bigint,n:bigint,i:number)=>sum+BigInt(i+1)*n,0n);
       if(nominal<adultChild)add("proposed_nominal_room_capacity_review","hotel","review","Stored nominal room capacity is below the proposed adult-plus-child count; actual room sharing and requirements may differ.","Verify the rooming list and confirmed room types, including any infants or exclusions.",{...dayRef(row,field+".quantity"),observed:String(nominal),proposed:String(adultChild)});
      }else add("proposed_hotel_quantity_unknown","hotel","unknown","Room capacity cannot be evaluated from the observed quantities.","Check the rooming list and supplier record.",dayRef(row,field+".quantity"));
     }else if(key!=="admissions"){
      const q=v.quantity?.count;
      if(adultChild!==null&&nat(q)){
       if(q<adultChild)add("proposed_meal_coverage_review","meals","review","Stored meal count is below the proposed adult-plus-child count; pricing categories and opt-outs may differ.","Confirm meal coverage by passenger and price category, rather than changing each category automatically.",{...dayRef(row,field+".quantity.count"),observed:String(q),proposed:String(adultChild)});
      }else add("proposed_meal_quantity_unknown","meals","unknown","Meal quantity cannot be evaluated from observed fields.","Verify included meals with the supplier.",dayRef(row,field+".quantity"));
     }
    }
   }
  }
  if(datesChanged&&dateRangeChanged&&newDays!==null&&newDays<=366){
   if(s.itinerary.status==="read"&&!unverified&&a!==null){
    for(let i=0;i<newDays;i++){
     const date=new Date(a+i*DAY).toISOString().slice(0,10);
     if(!visibleDates.has(date))add("proposed_date_without_visible_row","itinerary","review","A proposed local date has no matching row in the caller-visible itinerary scan.","Review the customer's new itinerary. No row is added or cloned automatically.",{section:"itinerary",field:"localDate",localDate:date});
    }
   }else add("proposed_date_coverage_unknown","itinerary","unknown","Missing-date review is inconclusive because the itinerary scan is incomplete or has unverified native dates.","Resolve the missing coverage and original dates before making schedule changes.",{section:"itinerary",field:"coverage"});
  }
  function timeImpact(section:string,domain:string,e:Evidence,from:bigint|null,to:bigint|null){
   if(!datesChanged)return;
   if(from===null||to===null||to<from){
    add("linked_time_unassessed_"+domain,domain,"unknown","The linked record has no validated complete time interval in this projection.","Check its actual schedule and timezone before planning any timing changes.",{...e,section,field:"start/end"});return;
   }
   if(start!==null&&end!==null&&(from<start||to>end))
    add("linked_interval_outside_proposed_"+domain,domain,"review","A visible linked interval extends outside the proposed tour timestamps. Pre/post-tour commitments may be intentional.","Check its actual booking or contract terms; do not reschedule automatically.",{...e,section,field:"start/end",observed:String(from)+"/"+String(to),proposed:String(start)+"/"+String(end)});
  }
  for(const r of items(s.childEvents)){
   if(r.status==="canceled"||r.status==="finished")continue;
   const domain=r.kind==="contract"?"contracts":"child_events";
   add("linked_record_review_"+domain,domain,"review","An explicitly linked nonterminal record could depend on the tour change.","Review the record's scope and existing commitments. No change to terms or status is implied.",ref("childEvents","id",r));
   timeImpact("childEvents",domain,ref("childEvents","id",r),seconds(r.start)?r.start:null,seconds(r.end)?r.end:null);
  }
  for(const r of items(s.requirements)){
   const terminalRequirement=r.status==="cancelled"||r.status==="fulfilled";
   if(!terminalRequirement){
    add("linked_requirement_review","requirements","review","A source-linked nonterminal requirement may be affected.","Confirm quantities, required dates, budget and existing provider commitments; do not recreate the requirement.",ref("requirements","id",r));
    timeImpact("requirements","requirements",ref("requirements","id",r),optionalTime(r.start),optionalTime(r.end));
   }
   // A closed parent does not prove its observed active children are closed.
   // Review them, without suggesting re-opening or making another booking.
   for(const child of items(r.reservations)){
    if(child.status==="cancelled"||child.status==="completed")continue;
    const e={...ref("reservations","status",child),parentId:String(r.id),observed:child.status};
    add("linked_reservation_review","reservations","review","A linked active reservation may be affected; its recorded status is not re-confirmed by this plan.","Reconcile the existing supplier confirmation, quantities and change terms; avoid duplicate bookings.",e);
    timeImpact("reservations","reservations",e,optionalTime(child.start),optionalTime(child.end));
   }
   for(const child of items(r.assignments)){
    if(child.status==="cancelled"||child.status==="completed"||child.status==="acceptedCompletion")continue;
    add("linked_assignment_review","assignments","review","A linked active assignment may need review.","Coordinate changes with the assigned provider or staff. Do not alter assignment status.",{...ref("assignments","status",child),parentId:String(r.id),observed:child.status});
   }
   for(const k of ["reservations","assignments"] as const)if(r[k].status!=="read")
    add("linked_child_coverage_"+k,k,"unknown","The related child scan is incomplete under the current grant.","Retrieve current authorized details; missing evidence is not absence.",{...ref("requirements",k+".coverage",r),observed:r[k].status});
  }
  for(const key of ["invoices","expenses"] as const){
   for(const r of items(s[key]))if(r.lifecycle!=="voided")
    add("linked_financial_review_"+key,"finance","review","A non-void linked financial record may need reconciliation after the tour change.","Review contractual pricing, taxes and authorized payment history. Do not change issued/posted records, compute a new amount, or issue a credit/refund automatically.",{...ref(key,"lifecycle",r),observed:r.lifecycle});
  }
  add("financial_impact_amount_unknown","finance","unknown","A price, tax, refund, balance or margin change cannot be derived from the supplied targets and visible summaries.","Obtain updated customer/supplier terms and authorized financial details before proposing any financial adjustment.",ref("tour","pricing",{id}));
  for(const key of ["eventRefs","linkedNotes","childEvents"] as const)for(const r of items(s[key]))if(Array.isArray(r.attachmentRefs)&&r.attachmentRefs.length>0)
   add("linked_document_review","documents","review","An existing attachment reference may point to a document affected by the proposed change.","Identify and verify the original document, then prepare a separate revised version if required; no document content was read or altered.",ref(key,"attachmentRefs",r));
  add("customer_and_supplier_communication_review","documents","review","Passenger or timing changes may require revised customer itineraries and supplier communications.","Prepare a separate reviewed communication after validating the business terms; nothing has been sent.",ref("tour","change",{id}));
  for(const c of audit.coverage.sections)if(c.status!=="read")
   add("coverage_"+c.section,"coverage","unknown","This source was not fully assessed under the current authorization and bounded scan.","Resolve the missing coverage before considering any subsequent action.",{section:c.section,field:"coverage",observed:c.status});
 }
 const impacts=Array.from(results.values()).sort((x,y)=>["conflict","review","unknown"].indexOf(x.level)-["conflict","review","unknown"].indexOf(y.level)||x.rule.localeCompare(y.rule));
 const status=blockedReasons.length?"blocked":comparison==="baseline_or_request_changed"?"stale_review":changes.length?"review_required":"no_change";
 return {schemaVersion:1,planKind:"calendar_tour_v1_change_plan",calendarId:calendar,tourId:id,tourStatus:t.status,status,readOnly:true,requiresHumanReview:true,executionAuthorized:false,
  requestedTargets:supplied,before,proposed:after,changes,blockedReasons,
  travellers:{before:beforeCount?.toString()??null,proposed:afterCount?.toString()??null,delta:beforeCount!==null&&afterCount!==null?(afterCount-beforeCount).toString():null},
  dates:{timezone:typeof t.tz==="string"?t.tz:null,before:{arrival:t.arrivalDate,departure:t.departureDate,declaredDays:nat(t.days)?String(t.days):null},
   proposed:{arrival:newArrival,departure:newDeparture,inclusiveDays:newDays},localDateRangeChanged:datesChanged&&dateRangeChanged},
  planFingerprint:fingerprint,fingerprintComparison:comparison,
  impacts,summary:{conflictRules:impacts.filter(x=>x.level==="conflict").length,reviewRules:impacts.filter(x=>x.level==="review").length,unknownRules:impacts.filter(x=>x.level==="unknown").length},
  existingAudit:{status:audit.status,summary:audit.summary,readiness:audit.readiness},
  coverage:{nativeVisibility:"caller_visible_only",atomic:false,rootRechecked:true,sections:audit.coverage.sections},
  limitations:["Only explicit absolute target counts and Unix timestamps are supported. Unspecified fields are preserved; no timezone, status, route, supplier, quantity or financial field is changed.",
   "Visible impacts are review indicators, not a complete dependency graph, conflict-free certification, availability or supplier confirmation. Partial and unsupported coverage never means empty.",
   "The fingerprint is a comparison of this request and observed context only, not an atomic version, approval or execution token. Re-read and compare the same targets; even a match cannot establish unchanged hidden records or future freshness.",
   "Review against the original customer source, bookings, contracts, asset schedules and payment records. No data, task, proposal, booking, document or communication was created or changed."]};
}
