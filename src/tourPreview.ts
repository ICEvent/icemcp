import { z } from "zod";

const nat = z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const label = z.string().trim().min(1).max(256);
const seconds = z.string().regex(/^[1-9][0-9]{0,10}$/).describe("Unix seconds");
const fields = z.strictObject({
  code:label, arrive:seconds, departure:seconds, tz:label,
  days:z.string().regex(/^[1-9][0-9]{0,2}$/), adult:nat, child:nat, infant:nat
});
const route = z.strictObject({day:z.int().min(1).max(999),from:label,
  via:z.string().max(256).optional(),to:label});
const routes = z.array(route).min(1).max(366);
export const input = z.strictObject({calendar:nat, draft:z.discriminatedUnion("operation",[
  z.strictObject({operation:z.literal("create"),values:fields,routes:routes.optional()}),
  z.strictObject({operation:z.literal("edit"),id:nat,values:fields.partial()}),
  z.strictObject({operation:z.literal("import"),id:nat,routes})
])});
export const previewTool = {
  name:"icevent_private_preview_tour_v1",
  description:"Preview a V1 tour summary or structured daily routes. No save, proposal or execution. Edit only supplied fields. Day numbers start at 1.",
  inputSchema:{...z.toJSONSchema(input,{target:"draft-7"}),type:"object" as const}
};

export async function preview(args:unknown, allowed:string[], core:{
  getTour(id:bigint):Promise<{calendar:bigint;id:bigint}[]>;
  getItineries(id:bigint):Promise<unknown[]>;
}) {
  const {calendar,draft}=input.parse(args);
  if (!allowed.includes(calendar)) throw Error("Calendar unavailable");
  const before:Record<string,string> = {};
  let current:unknown[]=[];
  if (draft.operation!=="create") {
    const id=BigInt(draft.id);
    const [row]=await core.getTour(id);
    if (!row || row.id!==id || row.calendar!==BigInt(calendar)) throw Error("Unavailable");
    for (const [k,v] of Object.entries(row)) {
      if (Object.hasOwn(fields.shape,k)) before[k]=String(v);
    }
    fields.parse(before);
    if (draft.operation==="import") current=await core.getItineries(id);
  }
  const values=fields.parse({...before,...("values" in draft ? draft.values : {})});
  if (BigInt(values.departure)<=BigInt(values.arrive)) throw Error("Invalid dates");
  const format=new Intl.DateTimeFormat("en-CA",{timeZone:values.tz,dateStyle:"medium",timeStyle:"short"});
  const changes=Object.entries(values).filter(([k,v])=>before[k]!==v)
    .map(([field,after])=>({field,before:before[field]??null,after}));
  if (draft.operation==="edit" && !changes.length) throw Error("No changes");
  const proposed=("routes" in draft ? draft.routes??[] : []).sort((a,b)=>a.day-b.day);
  const existing=z.array(z.object({day:z.bigint(),from:z.string(),via:z.string(),to:z.string()})).parse(current);
  const daily=proposed.map((r,i)=>{
    if (r.day>Number(values.days) || proposed[i-1]?.day===r.day) throw Error("Invalid day");
    const matches=existing.filter(x=>x.day===BigInt(r.day));
    return {day:r.day,conflict:matches.length>0,existing:matches,proposed:r};
  });
  return {status:"preview_only",calendar,operation:draft.operation,id:"id" in draft?draft.id:null,
    values,changes,daily,localArrival:format.format(Number(values.arrive)*1000),
    localDeparture:format.format(Number(values.departure)*1000),
    passengers:BigInt(values.adult)+BigInt(values.child)+BigInt(values.infant)};
}
