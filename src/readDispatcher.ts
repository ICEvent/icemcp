import {assignedTodoDefinitions,assignedTodoOperations,readAssignedTodo} from "./assignedTodo.js";
export {assignedTodoOperations,projectAssignedTodo} from "./assignedTodo.js";
import {tourV2Definitions,tourV2Operations,tourV2FieldPattern,validateTourV2Input,tourV2Idls,readTourV2,type TourV2Actors} from "./tourV2Reads.js";
export {tourV2Operations} from "./tourV2Reads.js";
import type { IDL } from "@icp-sdk/core/candid";
import {extraFinanceDefinitions,financeOperations,financeIdls,financeRead,financeFieldPattern,financeTextFields,validateFinanceInput} from "./financeReads.js";
export {financeOperations} from "./financeReads.js";
import {tourContextOperation,tourContextDefinition,tourContextIdls,tourBusinessContext,type TourContextActors} from "./tourBusinessContext.js";
export {tourContextOperation} from "./tourBusinessContext.js";
import {tourAuditOperation,tourAuditDefinition,analyzeTourBusinessContext} from "./tourBusinessAudit.js";
export {tourAuditOperation} from "./tourBusinessAudit.js";
import {tourChangeOperation,tourChangeDefinition,tourChangeFieldPattern,validateTourChangeInput,planTourChange} from "./tourChangePlan.js";
export {tourChangeOperation} from "./tourChangePlan.js";
import {tourTransactionOperation,tourTransactionDefinition,tourTransactionPreflight} from "./tourTransactionPreflight.js";
export {tourTransactionOperation} from "./tourTransactionPreflight.js";
export function createReadIdls(I: typeof IDL) {
const n = I.Nat, t = I.Text, opt = I.Opt(n);
const variant = (...keys: string[]) => I.Variant(Object.fromEntries(keys.map(k => [k, I.Null])));
const base = { id: n, calendar: n };
const counts = { adult: n, child: n, infant: n };
const event = I.Record({ ...base, title: t, start: n, end: n, tz: t, ispublic: I.Bool,
  etype: variant("common","activity","appointment","schedule","itinerary","contract") });
const staff = I.Record({name:t,phone:I.Opt(t)});
const legacy = I.Record({ ...base, ...counts, code: t, arrive: n, departure: n, days: n, tz: t,description:t,guide:staff,driver:staff,op:t });
const supplier = I.Record({code:t,name:t,phone:t,address:t,city:t,province:t,country:t});
const service = I.Record({contact:supplier,amount:I.Float64,count:n});
const hotel = I.Record({contact:supplier,amount:I.Float64,csingle:n,cdouble:n,ctriple:n,cquadruple:n});
const day = I.Record({ id: n, day: n, from: t, via: t, to: t,memos:I.Vec(t),hotel,breakfast:service,lunch:service,dinner:service,admissions:I.Vec(service) });
const tour = I.Record({ ...base, code: t, title: t, travellers: I.Record(counts),
  status: variant("draft","confirmed","operating","completed","cancelled","archived") });
const result = (ok: IDL.Type) => I.Variant({ ok, err: t });
function listing(key: string, status: IDL.VariantClass) {
  const item = I.Record({ [key]: I.Record({ ...base, title: t, status }) });
  return I.Func([opt, I.Opt(status), opt, n], [I.Record({ items: I.Vec(item), nextCursor: opt })], ["composite_query"]);
}
const status = variant("new","progress","done");
const todoKind = variant("task","issue","idea","ticket","proposal","bounty");
const todo = I.Record({...base,todo:t,description:t,parent:n,duedate:n,status,ttype:todoKind,assignee:t,priority:variant("low","medium","high"),ispublic:I.Bool,tags:I.Vec(t),donetime:I.Int});
const note = I.Record({...base,title:t,content:t,category:n,createtime:I.Int,tags:I.Vec(t),ispublic:I.Bool,eventids:I.Vec(n)});
const contact = I.Record({...base,name:t,ctype:n,code:t,contact:t,email:t,phone:t,disable:I.Bool,address:I.Record({address:t,city:t,province:t,country:t,postcode:t}),note:t,tags:I.Vec(t)});
const checklist = I.Record({...base,name:t,description:t,list:I.Vec(t),ispublic:I.Bool});
const role = variant("viewer","editor","admin");
const bookingSettings = I.Record({tz:t,bookstart:t,bookend:t,slotlength:I.Variant({hours:I.Nat8,minutes:I.Nat8})});
const calendarSolution = I.Variant({appointment:bookingSettings,common:I.Null,schedule:I.Reserved,activity:I.Reserved,itinerary:I.Reserved});
const calendar = I.Record({solution:I.Opt(calendarSolution),id:n,name:t,description:t,owner:t,status:variant("live","offline"),ispublic:I.Bool,isverified:I.Bool,ctype:variant("common","activity","appointment","schedule","itinerary")});
const participant = I.Record({calendar:n,pid:t,name:t,role});
const contractSummary = I.Record({jon:I.Record({name:t}),sam:I.Record({name:t}),cost:I.Record({currency:t,amount:I.Float64}),plan:n,paymenterm:t,chargetype:I.Variant({one:I.Null,mult:t})});
const eventSolution = I.Variant({contract:contractSummary,common:I.Null,appointment:I.Reserved,schedule:I.Reserved,activity:I.Reserved,itinerary:I.Reserved});
const noteMetadata = I.Record({noteId:n,kind:I.Variant({general:I.Null,expenseLog:I.Null,activityLog:I.Null,custom:t}),occurredAt:I.Opt(I.Int),fields:I.Vec(I.Record({key:t,value:I.Variant({text:t,number:I.Int,flag:I.Bool,date:I.Int})}))});
const eventDetailFields = {...base,title:t,description:t,parent:n,start:n,end:n,tz:t,status:variant("new","confirmed","finished","canceled"),etype:variant("common","activity","appointment","schedule","itinerary","contract"),ispublic:I.Bool};
const eventDetail = I.Record(eventDetailFields);
const query = (args: [IDL.Type, ...IDL.Type[]], res: IDL.Type) => I.Func(args,[res],["query"]);
const composite = (args: [IDL.Type, ...IDL.Type[]], res: IDL.Type) => I.Func(args,[res],["composite_query"]);
const updateRead = (args: [IDL.Type, ...IDL.Type[]], res: IDL.Type) => I.Func(args,[res],[]);
const activity = I.Record({...base,title:t,description:t,capacity:opt,status:variant("draft","active","completed","cancelled","archived")});
const appointment = I.Record({...base,title:t,description:t,status:variant("proposed","confirmed","completed","cancelled")});
const tourDay = I.Record({id:n,tourId:n,dayIndex:n,title:t,routeFrom:I.Opt(t),routeVia:I.Opt(t),routeTo:I.Opt(t),notes:I.Vec(t)});
const itineraryItem = I.Record({id:n,tourId:n,dayId:n,position:n,title:t,description:t,kind:I.Variant({transport:I.Null,accommodation:I.Null,meal:I.Null,admission:I.Null,activity:I.Null,meeting:I.Null,freeTime:I.Null,note:I.Null,custom:t})});
const coreIDL = () => I.Service({
  getCalendar: query([n],result(calendar)),
  getParticipants: query([n],I.Vec(participant)),
  getCalendarTodos: composite([n,I.Opt(todoKind),status,n],I.Vec(todo)),
  getTodo: composite([n],result(todo)),
  getSubTodos: query([n],I.Vec(todo)),
  getCalendarNotes: query([n],I.Vec(note)),
  getNote: query([n],I.Opt(note)),
  getNoteMetadata: query([n],I.Opt(noteMetadata)),
  getNoteEvents: query([n],I.Vec(eventDetail)),
  getCalendarContacts: query([n,opt,n],I.Vec(contact)),
  getContact: query([n],result(contact)),
  searchContacts: query([t,I.Variant({my:I.Null,calendar:n}),opt,n],I.Vec(contact)),
  getCalendarChecklists: query([n,n],I.Vec(checklist)),
  getContracts: query([n,I.Bool],I.Vec(eventDetail)),
  getEvent: composite([n],I.Opt(I.Record({...eventDetailFields,solution:I.Opt(eventSolution)}))),
  getSubEvents: composite([n],I.Vec(eventDetail)),
  getAppointmentSlots: composite([n,n,n],I.Vec(I.Record({id:n,start:n,end:n}))),
  getCalendarEvents: I.Func([n,n,n,n], [I.Vec(event)], ["composite_query"]),
  getTour: I.Func([n], [I.Opt(legacy)], ["query"]),
  getItineries: I.Func([n], [I.Vec(day)], ["query"]),
});
const solutionsIDL = () => I.Service({
  getActivity: updateRead([n],result(activity)),
  listActivityRegistrations: composite([n],result(I.Vec(I.Record({activityId:n,name:t,status:variant("request","approved","paid","confirmed","rejected"),registeredAt:I.Int})))) ,
  getAppointment: updateRead([n],result(appointment)),
  getTourItineraryV2: updateRead([n],result(I.Record({days:I.Vec(tourDay),items:I.Vec(itineraryItem)}))),
  listToursV2: I.Func([n,opt,n], [result(I.Vec(tour))], []),
  getTourV2: I.Func([n], [result(tour)], []),
  listActivities: listing("activity", variant("draft","active","completed","cancelled","archived")),
  listAppointments: listing("appointment", variant("proposed","confirmed","completed","cancelled")),
});

const owner = I.Variant({principal:I.Principal,calendar:n});
const schedule = I.Record({id:n,assetId:n,itineraryId:n,startTime:I.Int,endTime:I.Int,role:I.Opt(t),location:I.Opt(t),status:variant("reserved","inUse","completed","cancelled"),owner});
const asset = I.Record({id:n,name:t,description:I.Opt(t),capacity:opt,status:variant("active","maintenance","inactive"),assetType:I.Variant({vehicle:I.Null,person:I.Null,equipment:I.Null,venue:I.Null,custom:t}),owner});
const ledgerIDL = () => I.Service({
  ...financeIdls(I),
  listSchedules:updateRead([n],I.Vec(schedule)),getSchedule:updateRead([n],I.Opt(schedule)),
  listAssets:updateRead([n],I.Vec(asset)),getAsset:updateRead([n],I.Opt(asset)),
});
const comto = I.Variant({calendar:n,event:n,todo:n,note:n,other:t,user:t});
const comment = I.Record({timestamp:I.Int,user:t,comto,comment:t});
const ramIDL = () => I.Service({getComments:query([comto,n],I.Vec(comment))});
return {coreIDL,solutionsIDL,ledgerIDL,ramIDL,...tourContextIdls(I),...tourV2Idls(I)};
}

const definitions = [
  ["calendar_events", "Visible calendar events including public rows. Unix seconds, page 0–100. Itinerary IDs are V1 candidates. Contracts excluded.", "start end", "page"],
  ["tour_v1", "Calendar Tour V1 overview and daily routes by event ID.", "id", ""],
  ["tours_v2", "List Tour V2. Use last returned ID as exclusive cursor.", "", "cursor limit"],
  ["tour_v2", "Tour V2 summary by V2 ID.", "id", ""],
  ["activities", "List authorized activities. Use returned nextCursor.", "", "cursor limit"],
  ["appointments", "List authorized appointments. Use returned nextCursor.", "", "cursor limit"],
  ["calendar", "Read calendar summary for the authorized calendar.", "", ""],
  ["calendar_members", "List calendar participants; requires native member-read authority. Local page 0–100 (50 rows).", "", "page"],
  ["todos", "List calendar Todos. status 0=new, 1=progress, 2=done; optional type 0=task,1=issue,2=idea,3=ticket,4=proposal,5=bounty.", "status", "type page"],
  ["todo", "Read a Todo or Ticket by ID, including status and assignee.", "id", ""],
  ["notes", "List calendar note contents. Local page 0–100 (50 rows).", "", "page"],
  ["note", "Get calendar note by ID.", "id", ""],
  ["contacts", "List calendar contacts; optional type is native contact category.", "", "type page"],
  ["contact", "Read calendar contact by ID.", "id", ""],
  ["checklists", "List calendar checklists.", "", "page"],
  ["contracts", "List legacy contracts; finished 0=active, 1=finished. Local page (50 rows).", "finished", "page"],
  ["sub_events", "List child events after checking parent and each child belong to the authorized calendar. Local page (50 rows).", "id", "page"],
  ["appointment_slots", "List occupied intervals (not available slots) within UTC Unix seconds start/end.", "start end", ""],
  ["activity", "Read canonical Activity detail by ID.", "id", ""],
  ["appointment", "Read canonical Appointment detail by ID.", "id", ""],
  ["tour_itinerary_v2", "Read V2 tour daily itinerary and items (not V1 ID).", "id", ""],
  ["invoices", "Read Ledger V2 invoice summaries; half-open UTC Unix seconds, MCP page 0 maps to native page 1. Optional filters: currency, lifecycle, paymentStatus, query, planKind + planId.", "start end", "page currency lifecycle paymentStatus query planKind planId"],
  ["invoice", "Read Ledger V2 invoice summary by opaque text invoiceId.", "invoiceId", ""],
  ["expenses", "Read Ledger V2 expense summaries; half-open UTC Unix seconds, MCP page 0 maps to native page 1. Optional filters: currency, lifecycle, paymentStatus, code, payeeCode, planKind + planId.", "start end", "page currency lifecycle paymentStatus code payeeCode planKind planId"],
  ["expense", "Read Ledger V2 expense summary by ID.", "id", ""],
  ["schedules", "List calendar asset schedules; native Int time values, local page (50 rows).", "", "page"],
  ["schedule", "Read calendar asset schedule by ID.", "id", ""],
  ["assets", "List calendar assets; local page (50 rows).", "", "page"],
  ["asset", "Read calendar asset by ID.", "id", ""],
  ["activity_registrations", "List canonical activity registrations (names and status only), native registration management permission required. Local page (50 rows).", "id", "page"],
  ["calendar_comments", "Read comments attached directly to this calendar only.", "", "page"],
  ["note_categories", "List category IDs and note counts derived only from visible notes in the authorized calendar. Does not read personal category names or hierarchy. Local page (50 rows).", "", "page"],
  ["sub_todos", "Read direct legacy Todo children after checking parent and every child belong to this calendar. Local page (50 rows).", "id", "page"],
  ["note_metadata", "Read metadata attached to a checked calendar note; null means no metadata returned.", "id", ""],
  ["note_events", "Read checked note's linked events in this calendar; rejects foreign or unlinked events. Local page (50 rows).", "id", "page"],
  ["search_contacts", "Search contacts in this calendar only by nonblank text; optional native contact type. Page 0 is the first page.", "query", "type page"],
  ["contract", "Read legacy contract detail, cost, currency, party names and payment terms; excludes signatures and party contact details.", "id", ""],
  ["appointment_booking_settings", "Read legacy appointment calendar booking configuration (timezone, hours, slot length). Combine with occupied intervals for preliminary review only; not proof of availability.", "", ""],
  ...extraFinanceDefinitions,
  ...assignedTodoDefinitions,
  tourContextDefinition,
  tourAuditDefinition,
  tourChangeDefinition,
  tourTransactionDefinition,
  ...tourV2Definitions,
];
  // New operations append to the existing array to retain legacy tool ordering.
const pattern = "^(0|[1-9][0-9]{0,19})$";
export const privateTools = definitions.map(([key, description, fields, optional]) => ({
  name: "icevent_private_" + key, description,
  annotations: {readOnlyHint:true,destructiveHint:false,openWorldHint:true},
  inputSchema: {
    type: "object" as const, additionalProperties: false,
    required: ["calendar", ...fields.split(" ").filter(Boolean)],
    properties: Object.fromEntries(("calendar " + fields + " " + optional).split(" ").filter(Boolean)
      .map(k => [k, { type: "string", pattern: tourV2FieldPattern(key,k) ?? tourChangeFieldPattern(key,k) ?? financeFieldPattern(key,k) ?? (k === "query" ? "^[^\\u0000-\\u001f\\u007f]{1,200}$" : k === "invoiceId" ? "^[^\\u0000-\\u001f\\u007f]{1,128}$" : pattern), ...(k === "limit" ? {description:"1–50, default 20"} : {}) }])),
  },
}));

type Row = { id: bigint; calendar: bigint };
type Page<K extends string> = { items: Record<K, Row>[]; nextCursor: bigint[] };
type List<K extends string> = (calendar: bigint[], status: [], cursor: bigint[], limit: bigint) => Promise<Page<K>>;
type Result<T> = {ok:T} | {err:string};
export interface Core {
  getCalendarEvents(c: bigint, start: bigint, end: bigint, page: bigint): Promise<Row[]>;
  getTour(id: bigint): Promise<Row[]>;
  getItineries(id: bigint): Promise<unknown[]>;
}
export interface Solutions {
  listToursV2(c: bigint, after: bigint[], limit: bigint): Promise<Result<Row[]>>;
  getTourV2(id: bigint): Promise<Result<Row>>;
  listActivities: List<"activity">;
  listAppointments: List<"appointment">;
}

export function validReadArguments(name: string, args: unknown): args is Record<string, string> {
  const schema = privateTools.find(tool => tool.name === name)?.inputSchema;
  if (!schema || !args || typeof args !== "object" || Array.isArray(args)) return false;
  const a = args as Record<string, unknown>;
  if (schema.required.some(k => !Object.hasOwn(a,k)) ||
      Object.entries(a).some(([k,v]) => !Object.hasOwn(schema.properties,k) || typeof v !== "string" ||
      !new RegExp(schema.properties[k].pattern,"u").test(v))) return false;
  if (a.calendar === "0" || a.id === "0" || (typeof a.query === "string" && !a.query.trim())) return false;
  const n = (k: string, fallback: string) => BigInt((a[k] ?? fallback) as string);
  if (name==="icevent_private_my_assigned_todos"&&n("page","0")>99n) return false;
  if (n("page","0") > 100n || n("limit","20") < 1n || n("limit","20") > 50n ||
      n("status","0") > 2n || n("finished","0") > 1n || (name.endsWith("_todos") && n("type","0") > 5n)) return false;
  if ("start" in a && "end" in a && (n("end","0") <= n("start","0") || n("end","0")-n("start","0") > 366n*86400n)) return false;
  return validateFinanceInput(name.slice("icevent_private_".length),a)&&validateTourChangeInput(name,a)&&validateTourV2Input(name.slice("icevent_private_".length),a);
}

// Only fixed, source-verified methods below are called. Never dispatch an arbitrary method supplied by a client.
type ComponentActor = Record<string, (...args: any[]) => Promise<any>>;
export function readDispatcher(allowed: string[], core: Core, solutions: Solutions, ledger?: ComponentActor, ram?: ComponentActor, contextActors?:TourContextActors,v2Actors?:TourV2Actors,subject?:string) {
  return async (name: string, args: Record<string, unknown>) => {
    if (!validReadArguments(name,args) || !allowed.includes(args.calendar)) throw Error("Invalid request");
    const operation=name.slice("icevent_private_".length);
    if(assignedTodoOperations.includes(operation as any))return readAssignedTodo(core as unknown as ComponentActor,operation,args.calendar,subject,args);
    if(tourV2Operations.includes(operation)){if(!v2Actors)throw Error("Unavailable");return readTourV2(v2Actors,operation,args);}
    if(operation===tourContextOperation||operation===tourAuditOperation||operation===tourChangeOperation||operation===tourTransactionOperation){
      if(!contextActors)throw Error("Unavailable");
      const calendar=BigInt(args.calendar),id=BigInt(args.id);
      const context=await tourBusinessContext(contextActors,calendar,id);
      return operation===tourTransactionOperation?tourTransactionPreflight(context,calendar,id,args):operation===tourChangeOperation?planTourChange(context,calendar,id,args):operation===tourAuditOperation?analyzeTourBusinessContext(context,calendar,id):context;
    }
    if(financeOperations.includes(operation as any)){if(!ledger)throw Error("Unavailable");return financeRead(ledger,operation,args as Record<string,string>);}
    const a = Object.fromEntries(Object.entries(args).filter(([k])=>!financeTextFields.has(k)).map(([k,v]) => [k, BigInt(v)]));
    const { calendar, id, start, end, page = 0n, limit = 20n } = a;
    const cursor = a.cursor === undefined ? [] : [a.cursor];
    if (limit < 1n || limit > 50n || page > 100n) throw Error("Out of range");
    function check(row?: Row) {
      if (!row || row.calendar !== calendar || (id !== undefined && row.id !== id)) throw Error("Unavailable");
      return row;
    }
    const c = core as unknown as ComponentActor, sol = solutions as unknown as ComponentActor;
    const ok = (r: any) => { if (!r || !Object.hasOwn(r,"ok")) throw Error("Unavailable"); return r.ok; };
    const one = (r: any) => { if (!Array.isArray(r) || r.length!==1) throw Error("Unavailable"); return r[0]; };
    const localPage = (rows: any[]) => rows.slice(Number(page)*50,Number(page)*50+50);
    const checkedRows = (rows: Row[]) => rows.map(row => { if (!row || row.calendar!==calendar) throw Error("Unavailable"); return row; });
    const ownerCheck = (r: any, expected?: bigint) => { if (!r || r.owner?.calendar!==calendar || (expected!==undefined && r.id!==expected)) throw Error("Unavailable"); return r; };
    const todoStatus = [{new:null},{progress:null},{done:null}][Number(a.status??0n)];
    const todoType = a.type===undefined?[]:[{[["task","issue","idea","ticket","proposal","bounty"][Number(a.type)]]:null}];
    switch (name) {
      case "icevent_private_calendar": {const r=ok(await c.getCalendar(calendar)); if(r.id!==calendar)throw Error("Unavailable");const {solution,...summary}=r;return summary;}
      case "icevent_private_appointment_booking_settings": {
        const r=ok(await c.getCalendar(calendar));
        if(r.id!==calendar||!r.ctype||!Object.hasOwn(r.ctype,"appointment"))throw Error("Unavailable");
        const settings=one(r.solution)?.appointment;
        if(!settings)throw Error("Unavailable");
        return {calendar,settings,availabilityConfirmed:false};
      }
      case "icevent_private_calendar_members": return localPage(checkedRows(await c.getParticipants(calendar)));
      case "icevent_private_todos": return checkedRows(await c.getCalendarTodos(calendar,todoType,todoStatus,page));
      case "icevent_private_todo": return check(ok(await c.getTodo(id)));
      case "icevent_private_sub_todos": {
        check(ok(await c.getTodo(id)));
        const rows=checkedRows(await c.getSubTodos(id));
        if(rows.some(row=>(row as Row & {parent:bigint}).parent!==id||row.id===id))throw Error("Unavailable");
        return localPage(rows);
      }
      case "icevent_private_notes": return localPage(checkedRows(await c.getCalendarNotes(calendar)));
      case "icevent_private_note": return check(one(await c.getNote(id)));
      case "icevent_private_note_categories": {
        const rows=checkedRows(await c.getCalendarNotes(calendar)) as (Row & {category:bigint})[];
        const counts=new Map<bigint,number>();
        for(const row of rows){if(typeof row.category!=="bigint"||row.category<0n)throw Error("Unavailable");counts.set(row.category,(counts.get(row.category)??0)+1);}
        return localPage([...counts].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([category,count])=>({category,noteCount:count})));
      }
      case "icevent_private_note_metadata": {
        check(one(await c.getNote(id)));
        const metadata=await c.getNoteMetadata(id);
        if(Array.isArray(metadata)&&metadata.length===0)return null;
        const value=one(metadata);
        if(value.noteId!==id)throw Error("Unavailable");
        return value;
      }
      case "icevent_private_note_events": {
        const note=check(one(await c.getNote(id))) as Row & {eventids:bigint[]};
        if(!Array.isArray(note.eventids))throw Error("Unavailable");
        const rows=checkedRows(await c.getNoteEvents(id));
        const linked=new Set(note.eventids);
        if(rows.some(row=>!linked.has(row.id)))throw Error("Unavailable");
        return localPage(rows);
      }
      case "icevent_private_contacts": return checkedRows(await c.getCalendarContacts(calendar,a.type===undefined?[]:[a.type],page));
      case "icevent_private_contact": return check(ok(await c.getContact(id)));
      case "icevent_private_search_contacts": return checkedRows(await c.searchContacts((args.query as string).trim(),{calendar},a.type===undefined?[]:[a.type],page+1n));
      case "icevent_private_checklists": return checkedRows(await c.getCalendarChecklists(calendar,page));
      case "icevent_private_contracts": return localPage(checkedRows(await c.getContracts(calendar,a.finished===1n)));
      case "icevent_private_contract": {
        const event=check(one(await c.getEvent(id))) as Row & {etype:Record<string,unknown>,solution:Record<string,any>[]};
        if(!event.etype||!Object.hasOwn(event.etype,"contract"))throw Error("Unavailable");
        const contract=one(event.solution)?.contract;
        if(!contract)throw Error("Unavailable");
        const {solution,...summary}=event;
        // Explicitly project; do not include signatures or arbitrary party records.
        return {...summary,contract:{jon:{name:contract.jon.name},sam:{name:contract.sam.name},cost:{amount:contract.cost.amount,currency:contract.cost.currency},plan:contract.plan,paymenterm:contract.paymenterm,chargetype:contract.chargetype}};
      }
      case "icevent_private_sub_events": {
        check(one(await c.getEvent(id)));
        const rows=checkedRows(await c.getSubEvents(id));
        if(rows.some(row=>(row as Row & {parent:bigint}).parent!==id))throw Error("Unavailable");
        return localPage(rows);
      }
      case "icevent_private_appointment_slots": return await c.getAppointmentSlots(calendar,start,end);
      case "icevent_private_activity": return check(ok(await sol.getActivity(id)));
      case "icevent_private_activity_registrations": {
        check(ok(await sol.getActivity(id)));
        const rows=ok(await sol.listActivityRegistrations(id));
        if(!Array.isArray(rows)||rows.some(row=>row.activityId!==id))throw Error("Unavailable");
        return localPage(rows);
      }
      case "icevent_private_appointment": return check(ok(await sol.getAppointment(id)));
      case "icevent_private_tour_itinerary_v2": {
        check(ok(await solutions.getTourV2(id)));
        const r=ok(await sol.getTourItineraryV2(id));
        if(!Array.isArray(r.days)||!Array.isArray(r.items)||[...r.days,...r.items].some(row=>row.tourId!==id))throw Error("Unavailable");
        return r;
      }
      case "icevent_private_schedules": return localPage((await ledger!.listSchedules(calendar)).map((r:any)=>ownerCheck(r)));
      case "icevent_private_schedule": return ownerCheck(one(await ledger!.getSchedule(id)),id);
      case "icevent_private_assets": return localPage((await ledger!.listAssets(calendar)).map((r:any)=>ownerCheck(r)));
      case "icevent_private_asset": return ownerCheck(one(await ledger!.getAsset(id)),id);
      case "icevent_private_calendar_comments": {
        const rows=await ram!.getComments({calendar},page);
        if(!Array.isArray(rows)||rows.some(row=>row.comto?.calendar!==calendar))throw Error("Unavailable");
        return rows;
      }
      case "icevent_private_calendar_events":
        if (end <= start || end - start > 366n * 86400n) throw Error("Invalid interval");
        return (await core.getCalendarEvents(calendar,start,end,page)).map(check);
      case "icevent_private_tour_v1": {
        const overview = check((await core.getTour(id))[0]);
        const itinerary=await core.getItineries(id) as {id:bigint}[];
        if(!Array.isArray(itinerary)||itinerary.some(row=>!row||row.id!==id))throw Error("Unavailable");
        return { overview, itinerary };
      }
      case "icevent_private_tours_v2": {
        const r = await solutions.listToursV2(calendar,cursor,limit);
        if ("ok" in r) return r.ok.map(check);
        break;
      }
      case "icevent_private_tour_v2": {
        const r = await solutions.getTourV2(id);
        if ("ok" in r) return check(r.ok);
        break;
      }
      case "icevent_private_activities": {
        const r = await solutions.listActivities([calendar],[],cursor,limit);
        return { items: r.items.map(x => check(x.activity)), nextCursor: r.nextCursor[0] ?? null };
      }
      case "icevent_private_appointments": {
        const r = await solutions.listAppointments([calendar],[],cursor,limit);
        return { items: r.items.map(x => check(x.appointment)), nextCursor: r.nextCursor[0] ?? null };
      }
    }
    throw Error("Unavailable");
  };
}
