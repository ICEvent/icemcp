import { previewTool, preview } from "./tourPreview.js";
export { previewTool };
import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL as I } from "@icp-sdk/core/candid";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { readFileSync } from "node:fs";
import { ICEVENT_CANISTER_ID } from "./canisters/icevent.js";

const n = I.Nat, t = I.Text, opt = I.Opt(n);
const variant = (...keys: string[]) => I.Variant(Object.fromEntries(keys.map(k => [k, I.Null])));
const base = { id: n, calendar: n };
const counts = { adult: n, child: n, infant: n };
const event = I.Record({ ...base, title: t, start: n, end: n, tz: t, ispublic: I.Bool,
  etype: variant("common","activity","appointment","schedule","itinerary","contract") });
const legacy = I.Record({ ...base, ...counts, code: t, arrive: n, departure: n, days: n, tz: t });
const day = I.Record({ id: n, day: n, from: t, via: t, to: t });
const tour = I.Record({ ...base, code: t, title: t, travellers: I.Record(counts),
  status: variant("draft","confirmed","operating","completed","cancelled","archived") });
const result = (ok: I.Type) => I.Variant({ ok, err: t });
function listing(key: string, status: I.VariantClass) {
  const item = I.Record({ [key]: I.Record({ ...base, title: t, status }) });
  return I.Func([opt, I.Opt(status), opt, n], [I.Record({ items: I.Vec(item), nextCursor: opt })], ["composite_query"]);
}
export const coreIDL = () => I.Service({
  getCalendarEvents: I.Func([n,n,n,n], [I.Vec(event)], ["composite_query"]),
  getTour: I.Func([n], [I.Opt(legacy)], ["query"]),
  getItineries: I.Func([n], [I.Vec(day)], ["query"]),
});
export const solutionsIDL = () => I.Service({
  listToursV2: I.Func([n,opt,n], [result(I.Vec(tour))], []),
  getTourV2: I.Func([n], [result(tour)], []),
  listActivities: listing("activity", variant("draft","active","completed","cancelled","archived")),
  listAppointments: listing("appointment", variant("proposed","confirmed","completed","cancelled")),
});

const definitions = [
  ["calendar_events", "Visible calendar events including public rows. Unix seconds, page 0–100. Itinerary IDs are V1 candidates. Contracts excluded.", "start end", "page"],
  ["tour_v1", "Calendar Tour V1 overview and daily routes by event ID.", "id", ""],
  ["tours_v2", "List Tour V2. Use last returned ID as exclusive cursor.", "", "cursor limit"],
  ["tour_v2", "Tour V2 summary by V2 ID.", "id", ""],
  ["activities", "List authorized activities. Use returned nextCursor.", "", "cursor limit"],
  ["appointments", "List authorized appointments. Use returned nextCursor.", "", "cursor limit"],
];
const pattern = "^(0|[1-9][0-9]{0,19})$";
export const privateTools = definitions.map(([key, description, fields, optional]) => ({
  name: "icevent_private_" + key, description,
  inputSchema: {
    type: "object" as const, additionalProperties: false,
    required: ["calendar", ...fields.split(" ").filter(Boolean)],
    properties: Object.fromEntries(("calendar " + fields + " " + optional).split(" ").filter(Boolean)
      .map(k => [k, { type: "string", pattern, ...(k === "limit" ? {description:"1–50, default 20"} : {}) }])),
  },
}));

type Row = { id: bigint; calendar: bigint };
type Page<K extends string> = { items: Record<K, Row>[]; nextCursor: bigint[] };
type List<K extends string> = (calendar: bigint[], status: [], cursor: bigint[], limit: bigint) => Promise<Page<K>>;
type Result<T> = {ok:T} | {err:string};
interface Core {
  getCalendarEvents(c: bigint, start: bigint, end: bigint, page: bigint): Promise<Row[]>;
  getTour(id: bigint): Promise<Row[]>;
  getItineries(id: bigint): Promise<unknown[]>;
}
interface Solutions {
  listToursV2(c: bigint, after: bigint[], limit: bigint): Promise<Result<Row[]>>;
  getTourV2(id: bigint): Promise<Result<Row>>;
  listActivities: List<"activity">;
  listAppointments: List<"appointment">;
}

export function configurePrivate() {
  const path = process.env.ICEVENT_IDENTITY_FILE;
  if (!path || process.env.MCP_PUBLIC_ONLY === "true" || process.env.VERCEL_PROJECT_NAME === "icemcp-public") return;
  const allowed = (process.env.ICEVENT_CALENDARS ?? "").split(",");
  if (!allowed.every(x => new RegExp(pattern).test(x) && x !== "0")) throw Error("Invalid ICEVENT_CALENDARS");
  let identity: Ed25519KeyIdentity;
  try {
    identity = Ed25519KeyIdentity.fromJSON(readFileSync(path, "utf8"));
  } catch {
    throw Error("Cannot load ICEvent identity");
  }
  return signedReader(allowed, identity);
}

export function signedReader(allowed: string[], identity: import("@icp-sdk/core/agent").Identity) {
  const agent = new HttpAgent({ host: "https://ic0.app", identity });
  return privateReader(allowed, Actor.createActor<Core>(coreIDL, {agent, canisterId: ICEVENT_CANISTER_ID}),
    Actor.createActor<Solutions>(solutionsIDL, {agent, canisterId: "fkyth-qaaaa-aaaaj-qsnma-cai"}));
}

export function privateReader(allowed: string[], core: Core, solutions: Solutions) {
  return async (name: string, args: Record<string, unknown>) => {
    if (name === previewTool.name) return preview(args,allowed,core);
    const schema = privateTools.find(tool => tool.name === name)?.inputSchema;
    if (!schema || schema.required.some(k => !Object.hasOwn(args,k)) ||
        Object.entries(args).some(([k,v]) => !Object.hasOwn(schema.properties,k) ||
          typeof v !== "string" || !new RegExp(pattern).test(v)) ||
        !allowed.includes(args.calendar as string)) throw Error("Invalid request");
    const a = Object.fromEntries(Object.entries(args).map(([k,v]) => [k, BigInt(v as string)]));
    const { calendar, id, start, end, page = 0n, limit = 20n } = a;
    const cursor = a.cursor === undefined ? [] : [a.cursor];
    if (limit < 1n || limit > 50n || page > 100n) throw Error("Out of range");
    function check(row?: Row) {
      if (!row || row.calendar !== calendar || (id !== undefined && row.id !== id)) throw Error("Unavailable");
      return row;
    }
    switch (name) {
      case "icevent_private_calendar_events":
        if (end <= start || end - start > 366n * 86400n) throw Error("Invalid interval");
        return (await core.getCalendarEvents(calendar,start,end,page)).map(check);
      case "icevent_private_tour_v1": {
        const overview = check((await core.getTour(id))[0]);
        return { overview, itinerary: await core.getItineries(id) };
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
