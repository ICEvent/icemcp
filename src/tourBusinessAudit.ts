// Deterministic, read-only V1 Tour business audit over the *server-fetched*
// Tour Business Context. No client-supplied snapshot, policy, actor, or write.
// Source: TourBusinessContext and legacy UI ItineraryMealForm/ItineraryHotelForm.
// In particular, a configured supplier is not a reservation or settlement;
// legacy "child" service fields may mean senior, so do not compare age classes.
import type {tourBusinessContext} from "./tourBusinessContext.js";
export const tourAuditOperation="tour_business_audit";
export const tourAuditDefinition=[tourAuditOperation,
 "Audit one authorized Calendar Tour V1 business context by event ID: dates, travel counts, service arrangements, reservation/assignment status, linked ledger records and attachment references. Deterministic observed findings, evidence and unassessed coverage; cannot certify readiness or make changes.","id",""];
type Context=Awaited<ReturnType<typeof tourBusinessContext>>;
type Severity="error"|"review"|"unknown";
type Domain="tour"|"itinerary"|"staff"|"services"|"requirements"|"finance"|"documents"|"coverage";
type Evidence={section:string;recordId?:string;parentId?:string;day?:string;localDate?:string;field:string;observed?:string;expected?:string};
type Finding={rule:string;domain:Domain;severity:Severity;message:string;nextAction:string;occurrences:number;evidence:Evidence[];evidenceTruncated:boolean};
const nat=(v:unknown):v is bigint=>typeof v==="bigint"&&v>=0n;
// Invoice IDs are opaque (not all numeric); do not echo arbitrary/unbounded strings.
const idText=(v:unknown)=>typeof v==="bigint"&&v>0n?String(v):typeof v==="string"&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/u.test(v)?v:undefined;
const filled=(v:unknown)=>typeof v==="string"&&v.trim().length>0;
const fail=():never=>{throw Error("Unavailable");};
const DATE_MS=86400000;
function localDay(s:unknown):number|null {
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(s))return null;
 const ms=Date.parse(s+"T00:00:00Z");
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===s?ms:null;
}
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
function coverage(section:any){
 if(!section||!["read","partial","unavailable","unsupported"].includes(section.status))fail();
 if(section.status==="read"&&!Array.isArray(section.items))fail();
 if(section.items!==undefined&&!Array.isArray(section.items))fail();
 if((section.status==="unavailable"||section.status==="unsupported")&&section.items!==undefined)fail();
 return {status:section.status as "read"|"partial"|"unavailable"|"unsupported",observed:Array.isArray(section.items),items:(section.items??[]) as any[]};
}
function related(section:any,key:string,tourId:bigint){
 for(const row of coverage(section).items){if(!row||row[key]!==tourId)fail();}
}
function ref(section:string,field:string,r?:any):Evidence{
 const recordId=idText(r?.id);
 return {section,field,...(recordId?{recordId}:{})};
}
function dayRef(row:any,field:string):Evidence{
 return {...ref("itinerary",field),...(nat(row.day)?{day:String(row.day)}:{}),...(localDay(row.localDate)!==null?{localDate:row.localDate}:{})};
}
export function analyzeTourBusinessContext(ctx:Context,calendar:bigint,tourId:bigint){
 // The dispatcher obtains the context itself through delegated actors. These
 // defensive assertions prevent resource substitution even in a future caller.
 if(!ctx||ctx.schemaVersion!==1||ctx.tourKind!=="calendar_tour_v1"||ctx.status!=="read_only_context"||
    ctx.calendarId!==calendar||ctx.tourId!==tourId||!ctx.tour||
    ctx.coverage?.nativeVisibility!=="caller_visible_only"||ctx.coverage?.atomic!==false||ctx.coverage?.rootRechecked!==true)fail();
 const t:typeof ctx.tour&Record<string,any>=ctx.tour,s=ctx.sections;
 if(t.id!==tourId||t.calendar!==calendar)fail();
 if(!["new","confirmed","finished","canceled"].includes(t.status))fail();
 related(s.itinerary,"tourId",tourId);related(s.eventRefs,"id",tourId);related(s.childEvents,"parent",tourId);
 related(s.linkedNotes,"linkedEventId",tourId);related(s.invoices,"linkedEventId",tourId);related(s.expenses,"linkedEventId",tourId);
 for(const r of coverage(s.requirements).items){
  if(!r||!nat(r.id)||r.id===0n||r.source?.event!==tourId)fail();
  related(r.reservations,"requirementId",r.id);related(r.assignments,"requirementId",r.id);
 }
 const domains:Domain[]=["tour","itinerary","staff","services","requirements","finance","documents","coverage"];
 const findings=new Map<string,Finding>();
 const MAX_EVIDENCE=16;
 function add(rule:string,domain:Domain,severity:Severity,message:string,nextAction:string,e:Evidence){
  let f=findings.get(rule);
  if(!f){f={rule,domain,severity,message,nextAction,occurrences:0,evidence:[],evidenceTruncated:false};findings.set(rule,f);}
  f.occurrences++;
  if(f.evidence.length<MAX_EVIDENCE)f.evidence.push(e);else f.evidenceTruncated=true;
 }
 const rootRef=(field:string)=>ref("tour",field,{id:tourId});
 const active=t.status==="new"||t.status==="confirmed";
 const terminal=t.status==="canceled"||t.status==="finished";
 const tripDates={arrival:t.arrivalDate,departure:t.departureDate};
 const arrival=localDay(t.arrivalDate),departure=localDay(t.departureDate);
 if(!filled(t.code))add("tour_code_blank","tour","error","Tour code is blank in the stored record.","Verify the original booking and assign the correct unique code through an approved workflow.",rootRef("code"));
 const validTimes=nat(t.arrive)&&nat(t.departure)&&t.departure>=t.arrive;
 if(arrival===null||departure===null||!validTimes||departure<arrival)
  add("tour_dates_invalid","tour","error","Tour timestamps, timezone or local date order cannot be validated.","Check the saved arrival/departure timestamps and timezone against the original itinerary.",rootRef("arrive/departure/tz"));
 let expectedDays:number|null=null;
 if(arrival!==null&&departure!==null&&validTimes&&departure>=arrival){
  const inclusive=(departure-arrival)/DATE_MS+1;
  if(inclusive<=366)expectedDays=inclusive;
  else add("tour_date_span_limit","itinerary","unknown","The local date span exceeds the bounded 366-day audit window.","Review this unusually long tour in smaller date spans.",rootRef("arrive/departure"));
  if(!nat(t.days)||t.days!==BigInt(inclusive))add("declared_day_count_differs","tour","review","The saved day count differs from inclusive local arrival-to-departure dates; date-count conventions may differ.","Check the customer itinerary and intended day-count convention.",{...rootRef("days"),observed:nat(t.days)?String(t.days):"invalid",expected:String(inclusive)});
 }
 const counts=[t.adult,t.child,t.infant];
 const validCounts=counts.every(nat);
 const guests=validCounts?counts.reduce((sum:bigint,n:bigint)=>sum+n,0n):null;
 // Use combined adult+child only as a review baseline. Infants, seniors,
 // guides and opt-outs can affect service quantities.
 const adultChild=validCounts?t.adult+t.child:null;
 if(!validCounts)add("traveller_count_invalid","tour","error","A traveller count is not a nonnegative integer.","Verify adult, child and infant counts from customer records.",rootRef("adult/child/infant"));
 else if(guests===0n&&active)add("traveller_count_zero","tour","review","The active tour has zero recorded travellers.","Verify whether this is a placeholder or the passenger count needs updating.",rootRef("adult/child/infant"));
 if(active){
  for(const role of ["guide","driver"] as const){
   if(!filled(t[role]?.name))add(role+"_name_blank","staff","review","A guide or driver name is not recorded on the active Tour V1 summary; an actual assignment may exist elsewhere.","Check whether this role is needed and review linked assignments before assigning staff.",rootRef(role+".name"));
  }
 }
 const itinerary=coverage(s.itinerary);
 const seenDates=new Set<string>();let hasUnverifiedDate=false;
 for(const row of itinerary.items){
  const date=localDay(row.localDate);
  if(date===null||row.dateStatus!=="within_tour_dates"||arrival===null||departure===null||date<arrival||date>departure){
   hasUnverifiedDate=true;
   add("itinerary_day_unverified","itinerary","review","A stored day could not be verified within the tour's local dates.","Check the original itinerary and native day timestamp; do not infer the intended day.",dayRef(row,"day/localDate"));
  }else{
   if(seenDates.has(row.localDate))add("duplicate_local_day","itinerary","review","Multiple native itinerary rows map to the same local date.","Review whether the duplicated local date is intentional or a date-conversion issue.",dayRef(row,"localDate"));
   seenDates.add(row.localDate);
  }
  if(active&&!filled(row.from)&&!filled(row.to))add("route_locations_blank","itinerary","review","A visible itinerary row has neither a starting nor an ending location.","Check whether this is a stationary/free day or a missing route.",dayRef(row,"from/to"));
  const services:Array<{key:string;item:any;kind:"hotel"|"meal"|"admission"}>=[
   {key:"hotel",item:row.hotel,kind:"hotel"},...["breakfast","lunch","dinner"].map(key=>({key,item:row[key],kind:"meal" as const})),
   ...(Array.isArray(row.admissions)?row.admissions.map((item:any,i:number)=>({key:"admissions."+i,item,kind:"admission" as const})):[])
  ];
  for(const {key,item,kind} of services){
   if(!item||!["configured","not_configured"].includes(item.configuration)){
    add("service_fields_unavailable","services","unknown","A returned service does not contain a recognized configuration state.","Review the stored itinerary service fields.",dayRef(row,key));continue;
   }
   if(item.configuration==="not_configured"){
    // Do not treat every blank hotel, meal or admission as mandatory, nor
    // suggest a new reservation for a cancelled or completed tour.
    // The departure-day hotel is intentionally excluded from the review heuristic.
    if(active&&(kind!=="hotel"||(date!==null&&departure!==null&&date<departure)))
     add("service_configuration_review","services","review","A visible itinerary service is not configured; it may be optional or arranged outside the stored fields.","Check the customer's required services and existing reservations before deciding whether any booking is needed.",dayRef(row,key));
    continue;
   }
   const q=item.quantity??{};
   if(kind==="hotel"){
    const qs=[q.csingle,q.cdouble,q.ctriple,q.cquadruple];
    if(qs.every(nat)){
     const rooms=qs.reduce((a:bigint,b:bigint)=>a+b,0n);
     const nominal=qs.reduce((a:bigint,b:bigint,i:number)=>a+BigInt(i+1)*b,0n);
     if(rooms===0n)add("configured_hotel_zero_rooms","services","review","A configured hotel has zero stored rooms.","Verify the rooming list, hotel arrangement and booking evidence.",dayRef(row,key+".quantity"));
     else if(adultChild!==null&&nominal<adultChild)add("hotel_nominal_capacity_review","services","review","Nominal room occupancy is below recorded adult-plus-child travellers; actual room sharing/coverage may differ.","Confirm who needs accommodation and compare the actual rooming list.",{...dayRef(row,key+".quantity"),observed:String(nominal),expected:String(adultChild)});
    }else add("service_quantity_unavailable","services","unknown","Stored service quantities are invalid or not assessable.","Check the service quantities in the source records.",dayRef(row,key+".quantity"));
   }else{
    const qs=[q.cadult,q.cchild,q.count];
    if(qs.every(nat)){
     const categoryCount=q.cadult+q.cchild;
     // UI meal form writes count = cadult+cchild. This is an internal field
     // identity, not a claim that cchild equals the Tour's child category.
     if(kind==="meal"&&q.count!==categoryCount)add("meal_count_inconsistent","services","error","Stored meal count does not equal the two recorded pricing-category quantities.","Verify the recorded meal quantities and their intended calculation.",{...dayRef(row,key+".quantity.count"),observed:String(q.count),expected:String(categoryCount)});
     if(active&&kind==="meal"&&adultChild!==null&&q.count<adultChild)
      add("meal_guest_coverage_review","services","review","A configured meal count is below adult-plus-child travellers; opt-outs and different service categories may be intentional.","Confirm included guests with the customer and supplier.",{...dayRef(row,key+".quantity.count"),observed:String(q.count),expected:String(adultChild)});
    }else add("service_quantity_unavailable","services","unknown","Stored service quantities are invalid or not assessable.","Check the service quantities in the source records.",dayRef(row,key+".quantity"));
   }
  }
 }
 if(expectedDays!==null&&arrival!==null){
  if(itinerary.status==="read"&&!hasUnverifiedDate){
   // Read only means the caller-visible scan ended. Never claim the missing
   // business date has no record outside this view.
   for(let i=0;i<expectedDays;i++){
    const date=iso(arrival+i*DATE_MS);
    if(!seenDates.has(date))add("visible_itinerary_date_gap","itinerary","review","An expected local date has no row in the caller-visible itinerary scan.","Check the source itinerary and whether this date needs a stored row.",{section:"itinerary",field:"localDate",localDate:date});
   }
  }else add("itinerary_date_coverage_unknown","itinerary","unknown","Date-gap assessment is inconclusive because itinerary coverage is partial or includes unverified dates.","Resolve missing/unverified itinerary reads before claiming dates are complete.",{section:"itinerary",field:"coverage"});
 }
 const requirements=coverage(s.requirements);
 for(const r of requirements.items){
  const requirementRef=(field:string)=>ref("requirements",field,r);
  const reservations=coverage(r.reservations),assignments=coverage(r.assignments);
  const lifecycle=r.status;
  if(!["cancelled","fulfilled","open","reserved","sourcing","selected","quoted","draft"].includes(lifecycle))fail();
  const live=lifecycle!=="cancelled"&&lifecycle!=="fulfilled";
  if(active&&["open","sourcing","selected","quoted","draft"].includes(lifecycle))
   add("requirement_not_terminal_or_reserved","requirements","review","An active source-linked requirement is still in a non-reserved workflow state.","Review its required service and workflow state; use the authorized approval process for changes.",{...requirementRef("status"),observed:lifecycle});
  if(lifecycle==="reserved"){
   const evidence=reservations.items.some(x=>x.status==="confirmed"||x.status==="completed");
   if(!evidence&&reservations.status==="read")
    add("reserved_confirmation_not_visible","requirements","review","A reserved requirement has no confirmed or completed reservation in the visible child scan.","Verify the actual confirmation with the supplier; do not create a replacement booking automatically.",requirementRef("reservations"));
   else if(!evidence&&reservations.status!=="read")
    add("reservation_confirmation_unassessed","requirements","unknown","Reservation coverage is incomplete for a reserved requirement; confirmation cannot be assessed.","Retrieve current reservation details through the authorized source.",requirementRef("reservations.coverage"));
  }
  if(live){
   for(const child of reservations.items){
    if(["pending","modified"].includes(child.status))add("reservation_pending_or_modified","requirements","review","A linked reservation is pending or modified; final confirmation is not established by this state.","Check the most recent supplier response and reservation lifecycle.",{...ref("reservations","status",child),parentId:String(r.id),observed:child.status});
   }
   for(const child of assignments.items){
    if(child.status==="waitingRequester"||child.status==="reopened")add("assignment_attention","requirements","review","A linked assignment is waiting for the requester or has reopened.","Review what is required to progress or resolve this assignment.",{...ref("assignments","status",child),parentId:String(r.id),observed:child.status});
   }
  }
  for(const [name,child] of [["reservations",reservations],["assignments",assignments]] as const){
   if(child.status!=="read")add("requirement_child_coverage","requirements","unknown","At least one requirement's reservation or assignment scan is incomplete.","Inspect the unmet child coverage via authorized detail reads; do not infer absence.",{...requirementRef(name+".coverage"),observed:child.status});
  }
  if(terminal&&live)add("terminal_tour_open_requirement","requirements","review","A cancelled or finished tour still has a nonterminal visible requirement.","Reconcile outstanding commitments and confirm whether closure actions are needed; never book again automatically.",{...requirementRef("status"),observed:lifecycle});
 }
 const financeObservations:Record<string,unknown>={};
 for(const key of ["invoices","expenses"] as const){
  const sc=coverage(s[key]);
  const activeState=key==="invoices"?"issued":"posted";
  let formal=0,missingTotal=0;
  const states:Record<string,number>={};
  const groups=new Map<string,{currency:string;decimals:number;amount:bigint;records:number}>();
  for(const record of sc.items){
   if(!["draft",activeState,"voided"].includes(record.lifecycle))fail();
   if(record.lifecycle!=="voided"&&record.lifecycle!==activeState){
    if(terminal)add("terminal_tour_draft_finance","finance","review","A cancelled or finished tour has a visible financial draft.","Verify whether the draft should be retained, corrected or closed through the appropriate approval process.",ref(key,"lifecycle",record));
    continue;
   }
   if(record.lifecycle==="voided")continue;
   formal++;
   const st=record.paymentStatus;
   const valid=key==="invoices"?["unpaid","partial","paid","overpaid","refunded"]:["unpaid","secured","paid","refunded"];
   if(!valid.includes(st))fail();
   states[st]=(states[st]??0)+1;
   if((key==="invoices"&&["unpaid","partial","overpaid"].includes(st))||(key==="expenses"&&["unpaid","secured"].includes(st))){
    add(key==="invoices"?"invoice_payment_status_review":"expense_payment_status_review","finance","review",key==="invoices"?"A linked issued invoice has unpaid, partial or overpaid recorded status; this is not a verified outstanding balance.":"A linked posted expense has unpaid or secured recorded status; settlement is not certified.","Check the corresponding authorized payment records and reconcile the recorded status before taking any financial action.",{...ref(key,"paymentStatus",record),observed:st});
   }
   if(key==="invoices"&&Array.isArray(record.dueAt)&&record.dueAt.length===1&&nat(record.dueAt[0])&&nat(record.invoiceDate)&&record.dueAt[0]<record.invoiceDate)
    add("invoice_due_date_precedes_issue_date","finance","review","A recorded invoice due date precedes its invoice date.","Verify the intended payment terms and native dates before treating this invoice as overdue.",ref(key,"dueAt",record));
   for(const field of ["subtotal","tax"] as const)if(record[field]===null||record[field]===undefined)
    add("formal_record_component_unavailable","finance","unknown","A formal linked financial record has an unrecorded canonical subtotal or tax component. Missing does not mean zero.","Review the record and detailed tax lines; do not infer zero tax or calculate a tax return.",ref(key,field,record));
   const total=record.total;
   if(total===null||total===undefined){
    missingTotal++;
    add("formal_record_total_unavailable","finance","unknown","A formal linked financial record has no canonical minor-unit total; it may only have legacy data.","Read the authorized record details and reconcile the canonical amount without inventing missing currency or totals.",{...ref(key,"total",record),observed:record.legacySnapshotPresent?"legacy_snapshot_present":"not_recorded"});
    continue;
   }
   if(!nat(total.amount)||!filled(total.currency)||!Number.isInteger(total.decimals)||total.decimals<0||total.decimals>30)fail();
   const groupKey=JSON.stringify([total.currency,total.decimals]);
   const old=groups.get(groupKey)??{currency:total.currency,decimals:total.decimals,amount:0n,records:0};
   old.amount+=total.amount;old.records++;groups.set(groupKey,old);
  }
  // No totals for a capped scan OR one in which formal records lack canonical
  // totals. Avoid an attractive but misleading partial financial total.
  financeObservations[key]={coverage:sc.status,visibleRows:sc.observed?sc.items.length:null,formalRecords:sc.observed?formal:null,paymentStatusCounts:sc.observed?states:null,missingCanonicalTotals:sc.observed?missingTotal:null,
   totals:sc.status==="read"&&missingTotal===0?Array.from(groups.values()).sort((a,b)=>a.currency.localeCompare(b.currency)||a.decimals-b.decimals).map(g=>({...g,amount:g.amount.toString()})):null,
   basis:"caller-visible canonical issued invoice or posted expense totals only; not receivables, actual paid amounts, cash flow or profit"};
  if(sc.status==="read"&&formal===0&&t.status==="finished")add("finished_tour_no_formal_finance_visible","finance","review","No formal linked invoice or expense of this type was visible for a finished tour; records may be unlinked or outside the granted view.","Reconcile the tour's actual financial records and explicit event links.",{section:key,field:"lifecycle"});
 }
 const eventRefs=coverage(s.eventRefs),notes=coverage(s.linkedNotes),children=coverage(s.childEvents);
 const sources=[...eventRefs.items,...notes.items,...children.items];
 const attachmentRefCount=sources.reduce((n:number,r:any)=>n+(Array.isArray(r.attachmentRefs)?r.attachmentRefs.filter(filled).length:0),0);
 if(active&&eventRefs.status==="read"&&notes.status==="read"&&children.status==="read"&&attachmentRefCount===0)
  add("no_visible_attachment_references","documents","review","No attachment reference was visible on the tour, direct children or linked notes. This does not establish that original files do not exist.","Ask for the original customer documents or locate them through authorized storage access.",{section:"eventRefs/childEvents/linkedNotes",field:"attachmentRefs"});
 const coverageRows=Object.entries(s).map(([key,value])=>{
  const sc=coverage(value);
  if(sc.status!=="read")add("context_coverage_"+key,"coverage","unknown","This section is not fully assessed under the present read capabilities and visibility.","Review coverage or retrieve the relevant records through authorized tools; never treat an unavailable section as empty.",{section:key,field:"coverage",observed:sc.status});
  return {section:key,status:sc.status,visibleRows:sc.observed?sc.items.length:null,...(value.reason?{reason:value.reason}:{})};
 });
 const list=Array.from(findings.values());
 const ranking:Record<Severity,number>={error:0,review:1,unknown:2};
 list.sort((a,b)=>ranking[a.severity]-ranking[b.severity]||domains.indexOf(a.domain)-domains.indexOf(b.domain)||a.rule.localeCompare(b.rule));
 const domainSections:Partial<Record<Domain,string[]>>={itinerary:["itinerary"],staff:["requirements","assets"],services:["itinerary","requirements"],requirements:["requirements"],finance:["invoices","expenses","paymentHistory"],documents:["eventRefs","linkedNotes","childEvents","originalFiles"],coverage:coverageRows.map(x=>x.section)};
 const checks=domains.map(domain=>{
  const fs=list.filter(f=>f.domain===domain);
  const gaps=coverageRows.filter(x=>domainSections[domain]?.includes(x.section)&&x.status!=="read").map(x=>x.section);
  const unknown=fs.some(x=>x.severity==="unknown")||gaps.length>0;
  return {domain,outcome:fs.some(x=>x.severity==="error")?"observed_inconsistency":fs.some(x=>x.severity==="review")?"review_needed":unknown?"not_assessed":"no_issue_observed_in_checked_fields",
   rules:fs.map(f=>f.rule),hasUnassessedCoverage:unknown,unassessedSections:gaps};
 });
 const summary={errorRules:list.filter(x=>x.severity==="error").length,reviewRules:list.filter(x=>x.severity==="review").length,unknownRules:list.filter(x=>x.severity==="unknown").length,
  issueOccurrences:list.filter(x=>x.severity!=="unknown").reduce((n,x)=>n+x.occurrences,0),unknownOccurrences:list.filter(x=>x.severity==="unknown").reduce((n,x)=>n+x.occurrences,0)};
 return {schemaVersion:1,auditKind:"calendar_tour_v1_business_audit",rulesVersion:"1.0",calendarId:calendar,tourId,tourStatus:t.status,tripDates,
  status:summary.errorRules||summary.reviewRules?"review_needed":"inconclusive",readiness:"not_certified",readOnly:true,
  observations:{travellers:guests,expectedInclusiveLocalDays:expectedDays,visibleNativeItineraryRows:itinerary.observed?itinerary.items.length:null,verifiedDistinctLocalDates:itinerary.observed?seenDates.size:null,
   linkedRequirementsVisible:requirements.observed?requirements.items.length:null,attachmentReferencesVisible:[eventRefs,notes,children].some(x=>x.observed)?attachmentRefCount:null,finance:financeObservations},
  summary,checks,findings:list,coverage:{nativeVisibility:"caller_visible_only",atomic:false,rootRechecked:true,sections:coverageRows},
  limitations:["Rules inspect observed persisted fields, not all business obligations. Unknown/partial/unavailable/unsupported never means empty.","No policy infers that a hotel, meal, admission, guide or driver is required. Configured fields are not operational confirmations.","Reservation and assignment status is only recorded status. Settlement, original file contents, unlinked records, direct Todo and standalone asset scheduling are unverified.","No changes, communications, approvals or bookings were made. Re-read and obtain appropriate authorization before any action."]};
}
