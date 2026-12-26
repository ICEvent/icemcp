// Read-only page composition over existing authorized V2 tools. The pure
// context classifier is also vendored by ICEAuth's isolated Todo pilot.
const fail=():never=>{throw Error("Follow-up review unavailable")};
const ID=/^[1-9][0-9]{0,19}$/;
const integer=(x:unknown)=>typeof x==="bigint"?String(x):typeof x==="string"?x:"";
const active=["draft","confirmed","operating"],terminal=["completed","cancelled","archived"];
const positive=(x:unknown)=>ID.test(integer(x));
const coverage=(x:any)=>["read","partial"].includes(x?.status)?x.status:"unavailable";
const titles={departure_unknown:"Verify departure details",itinerary_incomplete:"Review incomplete itinerary"} as const;
export function validateFollowupWindow(start:unknown,end:unknown){
 if(typeof start!=="string"||typeof end!=="string"||!ID.test(start)||!ID.test(end))fail();
 const a=BigInt(start as string),b=BigInt(end as string);
 if(a>=b||b>253402300799n||b-a>366n*86400n)fail();
 return {start:a,end:b};
}
export function classifyFollowupContext(calendar:string,tourId:string,context:any,start:string,end:string){
 const window=validateFollowupWindow(start,end);
 if(!ID.test(calendar)||!ID.test(tourId)||integer(context?.calendar)!==calendar||integer(context?.tourId)!==tourId||
    context.resourceId!=="tour:v2:"+tourId||context.readOnly!==true||context.executionAllowed!==false||
    integer(context.tour?.id)!==tourId||integer(context.tour?.calendar)!==calendar||
    ![...active,...terminal].includes(context.tour?.status))fail();
 const oc=context.occurrences,it=context.itinerary;
 const out={tourId,title:typeof context.tour.title==="string"?context.tour.title.slice(0,300):"",code:typeof context.tour.code==="string"?context.tour.code.slice(0,100):"",
  lifecycle:context.tour.status,coverage:{occurrences:coverage(oc),itinerary:coverage(it),revision:coverage(context.revision)},departures:[] as {id:string,start:string,timezone:string}[],
  findings:[] as {code:keyof typeof titles,title:string}[]};
 if(terminal.includes(context.tour.status))return {...out,selection:"terminal"};
 const rev=integer(context.revision?.value);
 if(out.coverage.revision!=="read"||!/^(0|[1-9][0-9]{0,79})$/.test(rev))return {...out,selection:"unknown_schedule"};
 if(out.coverage.occurrences!=="read"||!Array.isArray(oc.items))return {...out,selection:"unknown_schedule"};
 const ids=new Set<string>(),scheduled:any[]=[];
 for(const o of oc.items){
  const id=integer(o?.id);
  if(!positive(id)||ids.has(id)||!["scheduled","cancelled","superseded"].includes(o.status))fail();
  ids.add(id);
  if(o.status==="scheduled"){
   const stamp=integer(o.start);
   if(!/^-?(0|[1-9][0-9]{0,11})$/.test(stamp)||BigInt(stamp)>253402300799n||typeof o.timezone!=="string"||!o.timezone||o.timezone.length>100)
    return {...out,selection:"unknown_schedule"};
   scheduled.push({id,start:stamp,timezone:o.timezone});
  }
 }
 const selection=scheduled.length===0?"undated":scheduled.some(o=>BigInt(o.start)>=window.start&&BigInt(o.start)<window.end)?"in_window":"outside_window";
 out.departures=scheduled.filter(o=>BigInt(o.start)>=window.start&&BigInt(o.start)<window.end);
 if(selection==="undated")out.findings.push({code:"departure_unknown",title:titles.departure_unknown});
 if((selection==="in_window"||selection==="undated")&&out.coverage.itinerary==="read"&&Array.isArray(it.items)&&Array.isArray(it.days)&&it.items.length===0)
  out.findings.push({code:"itinerary_incomplete",title:titles.itinerary_incomplete});
 return {...out,selection};
}
export const followupReviewTool={
 name:"icevent_private_tour_followup_review_v2",
 description:"Review one page of canonical V2 Tours in an authorized Calendar. Select scheduled departures by UTC Unix-second start in [start,end); report undated and inaccessible Tours separately. Produces unsaved Todo suggestions only. Use nextCursor until it is null. No Todo creation.",
 annotations:{readOnlyHint:true,destructiveHint:false},
 inputSchema:{type:"object" as const,additionalProperties:false,required:["calendar","start","end"],
  properties:{calendar:{type:"string",pattern:"^[1-9][0-9]{0,19}$"},start:{type:"string",pattern:"^[1-9][0-9]{0,19}$"},end:{type:"string",pattern:"^[1-9][0-9]{0,19}$"},cursor:{type:"string",pattern:"^(0|[1-9][0-9]{0,19})$"},limit:{type:"string",enum:["1","2","3"]}}}
};
export function validateFollowupPage(args:Record<string,unknown>){
 if(!args||Object.keys(args).some(k=>!["calendar","start","end","cursor","limit"].includes(k))||
    typeof args.calendar!=="string"||!ID.test(args.calendar)||typeof(args.cursor??"0")!=="string"||!/^(0|[1-9][0-9]{0,19})$/.test(String(args.cursor??"0"))||
    !["1","2","3"].includes(String(args.limit??"3"))||(args.limit!==undefined&&typeof args.limit!=="string"))fail();
 validateFollowupWindow(args.start,args.end);
 return {calendar:args.calendar as string,start:args.start as string,end:args.end as string,cursor:(args.cursor??"0") as string,limit:(args.limit??"3") as string};
}
export function checkedFollowupPage(raw:any,q:{calendar:string,cursor:string,limit:string}){
 if(!Array.isArray(raw)||raw.length>Number(q.limit))fail();
 let after=BigInt(q.cursor);
 const ids:string[]=[];
 for(const t of raw){const id=integer(t?.id);if(!positive(id)||BigInt(id)<=after||integer(t?.calendar)!==q.calendar)fail();after=BigInt(id);ids.push(id)}
 return {ids,nextCursor:ids.length===Number(q.limit)?ids.at(-1)!:null};
}
type Reader=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
export async function reviewTourFollowupPage(args:Record<string,unknown>,reader:Reader){
 const q=validateFollowupPage(args);
 const {ids,nextCursor}=checkedFollowupPage(await reader("icevent_private_tours_v2",{calendar:q.calendar,cursor:q.cursor,limit:q.limit}),q);
 const tours=await Promise.all(ids.map(async id=>{
  try{return classifyFollowupContext(q.calendar,id,await reader("icevent_private_tour_business_context_v2",{calendar:q.calendar,id}),q.start,q.end)}
  catch{return {tourId:id,selection:"unavailable",findings:[]}}
 }));
 return {calendar:q.calendar,start:q.start,end:q.end,cursor:q.cursor,nextCursor,pageExhausted:nextCursor===null,tours,
  readOnly:true,tasksPersisted:false,executionAllowed:false,coverage:"bounded per-tour observations; unexamined business areas and unavailable dates are unknown"};
}
