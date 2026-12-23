import {z} from "zod";
const text=z.string().max(4000).nullable();
const date=z.iso.date().nullable();
const count=z.number().int().min(0).max(100000).nullable();
export const tourDraftSchema=z.strictObject({
 version:z.literal(1),status:z.literal("unsaved"),
 source:z.strictObject({name:z.string().min(1).max(512),kind:z.enum(["excel","word","pdf","message","other"])}),
 tour:z.strictObject({code:text,arrival:date,departure:date,timezone:text,adult:count,child:count,infant:count}),
 days:z.array(z.strictObject({day:z.number().int().min(1).max(366),date,from:text,via:text,to:text,hotel:text,restaurant:text,vehicle:text,guide:text,driver:text,bookingNotes:text,sourceReference:text})).max(366),
 issues:z.array(z.strictObject({field:z.string().min(1).max(512),message:z.string().min(1).max(4000),sourceReference:text})).max(1000)
});
export function validateTourDraft(input:unknown){
 const parsed=tourDraftSchema.safeParse(input);
 if(!parsed.success)return {valid:false,readyForReview:false,errors:parsed.error.issues.map(i=>({field:i.path.join("."),message:i.message})),warnings:[]};
 const {tour,days,issues}=parsed.data;
 const errors:{field:string;message:string}[]=[];
 const warnings:{field:string;message:string}[]=[];
 const missing=(v:unknown)=>v===null||(typeof v==="string"&&!v.trim());
 for(const [field,value] of Object.entries(tour))if(missing(value))warnings.push({field:"tour."+field,message:"Missing; verify source"});
 if(tour.timezone!==null){try{new Intl.DateTimeFormat("en",{timeZone:tour.timezone})}catch{errors.push({field:"tour.timezone",message:"Invalid timezone"})}}
 const epoch=(s:string)=>Date.parse(s+"T00:00:00Z")/86400000;
 const span=tour.arrival&&tour.departure?epoch(tour.departure)-epoch(tour.arrival)+1:null;
 if(span!==null&&(span<1||span>366))errors.push({field:"tour.departure",message:"Invalid tour date range"});
 const seen=new Set<number>();
 for(const [i,d] of days.entries()){
  const field="days."+i;
  if(seen.has(d.day))errors.push({field:field+".day",message:"Duplicate day"});
  seen.add(d.day);
  if(span!==null&&d.day>span)errors.push({field:field+".day",message:"Day outside tour range"});
  if(tour.arrival&&d.date&&epoch(d.date)!==epoch(tour.arrival)+d.day-1)errors.push({field:field+".date",message:"Date does not match day number"});
  for(const k of ["date","from","to","hotel","vehicle"] as const)if(missing(d[k]))warnings.push({field:field+"."+k,message:"Missing; verify applicability"});
 }
 if(!days.length||(span!==null&&span>0&&seen.size!==span))warnings.push({field:"days",message:"Incomplete daily itinerary"});
 for(const issue of issues)warnings.push({field:issue.field,message:issue.message});
 return {valid:errors.length===0,readyForReview:errors.length===0,errors,warnings};
}
