import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";

export const ICEVENT_CANISTER_ID = "ukvuy-5aaaa-aaaaj-qabva-cai";

// Decode only public display fields. Discard unrelated solution payloads.
export const idlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const Activity = IDL.Record({
    price: IDL.Record({ amount: IDL.Float64, currency: IDL.Text }),
    attendeelimit: IDL.Nat,
  });
  const Event = IDL.Record({
    id: IDL.Nat, title: IDL.Text, start: IDL.Nat, end: IDL.Nat,
    tz: IDL.Text, allday: IDL.Bool, ispublic: IDL.Bool,
    etype: IDL.Variant({
      common: IDL.Null, activity: IDL.Null, appointment: IDL.Null,
      schedule: IDL.Null, itinerary: IDL.Null, contract: IDL.Null,
    }),
    solution: IDL.Variant({
      common: IDL.Null, activity: Activity, appointment: IDL.Reserved,
      schedule: IDL.Reserved, itinerary: IDL.Reserved, contract: IDL.Reserved,
    }),
    location: IDL.Variant({ url: IDL.Text, geo: IDL.Text, address: IDL.Text }),
    status: IDL.Variant({ new: IDL.Null, confirmed: IDL.Null, finished: IDL.Null, canceled: IDL.Null }),
  });
  return IDL.Service({
    getPublicActivityCapacity: IDL.Func([IDL.Nat], [IDL.Opt(IDL.Variant({
      acceptingRequests: IDL.Opt(IDL.Nat), full: IDL.Null, inactive: IDL.Null,
    }))], ["query"]),
    getEvent: IDL.Func([IDL.Nat], [IDL.Opt(Event)], ["composite_query"]),
    getEvents: IDL.Func([IDL.Nat, IDL.Nat, IDL.Opt(IDL.Text), IDL.Nat], [IDL.Vec(Event)], ["composite_query"]),
  });
};

export function parsePublicEventQuery(a: Record<string, unknown>) {
  const date = (value: unknown) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new Error("Dates must use YYYY-MM-DD (UTC)");
    const ms = Date.parse(value + "T00:00:00Z");
    if (!Number.isFinite(ms) || ms < 0 || new Date(ms).toISOString().slice(0, 10) !== value)
      throw new Error("Invalid date");
    return ms;
  };
  const start = date(a.startDate), end = date(a.endDate);
  if (end <= start || end - start > 366 * 86400000)
    throw new Error("Date range must be positive and at most 366 days");
  const page = a.page ?? 0;
  if (typeof page !== "number" || !Number.isInteger(page) || page < 0 || page > 100)
    throw new Error("Page must be an integer from 0 to 100");
  const keyword = a.keyword ?? "";
  if (typeof keyword !== "string" || keyword.length > 200)
    throw new Error("Keyword must be a string of at most 200 characters");
  return [BigInt(start / 1000), BigInt(end / 1000), keyword.trim() ? [keyword.trim()] : [], BigInt(page)] as const;
}

type EventRow = {
  id: bigint; title: string; start: bigint; end: bigint;
  tz: string; allday: boolean; ispublic: boolean;
  location: Record<string, string>; status: Record<string, null>;
  etype: Record<string, null>;
  solution: { activity?: {
    price: { amount: number; currency: string };
    attendeelimit: bigint;
  } };
};

export function formatPublicEvent(row: EventRow) {
  const { id, title, start, end, tz, allday, ispublic, location, status } = row;
  const kind = Object.keys(row.etype)[0];
  const base = {
    id, title, start, end, tz, allday, ispublic, location, status, kind,
    startUtc: new Date(Number(start) * 1000).toISOString(),
    endUtc: new Date(Number(end) * 1000).toISOString(),
  };
  const activity = row.solution.activity;
  if (kind !== "activity" || !activity) return base;

  const { amount, currency } = activity.price;
  const details: { price?: { amount: number; currency: string }; attendeeLimit?: bigint } = {};
  if (Number.isFinite(amount) && amount >= 0 && currency.trim())
    details.price = { amount, currency: currency.trim() };
  if (activity.attendeelimit > 0n) details.attendeeLimit = activity.attendeelimit;
  return Object.keys(details).length ? { ...base, activity: details } : base;
}

export async function listPublicEvents(a: Record<string, unknown>) {
  const args = parsePublicEventQuery(a);
  const agent = new HttpAgent({ host: "https://ic0.app" });
  const actor = Actor.createActor(idlFactory, { agent, canisterId: ICEVENT_CANISTER_ID });
  const rows = await actor.getEvents(...args).catch(() => {
    // A Candid decoding error can include the original response.
    throw new Error("ICEvent query failed");
  }) as EventRow[];
  return rows.filter(row => row.ispublic === true).map(formatPublicEvent);
}

export function parsePublicEventId(value: unknown): bigint {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,29}$/.test(value))
    throw new Error("Event ID must be a positive decimal string (up to 30 digits)");
  return BigInt(value);
}

export function publicEventDetail(rows: EventRow[]) {
  const row = rows[0];
  return row?.ispublic === true ? formatPublicEvent(row) : null;
}

export async function getPublicEvent(a: Record<string, unknown>) {
  const id = parsePublicEventId(a.id);
  const agent = new HttpAgent({ host: "https://ic0.app" });
  const actor = Actor.createActor(idlFactory, { agent, canisterId: ICEVENT_CANISTER_ID });
  const rows = await actor.getEvent(id).catch(() => {
    // A Candid decoding error can include the original response.
    throw new Error("ICEvent query failed");
  }) as EventRow[];
  return publicEventDetail(rows);
}

type Capacity = { acceptingRequests: [] | [bigint] } | { full: null } | { inactive: null };

export function formatRegistrationStatus(rows: Capacity[]) {
  const snapshot = rows[0];
  if (!snapshot) return { status: "unknown" };
  if ("inactive" in snapshot) return { status: "inactive" };
  if ("full" in snapshot) return { status: "full", remainingSeats: "0" };
  const left = snapshot.acceptingRequests[0];
  if (left === 0n) return { status: "full", remainingSeats: "0" };
  return left === undefined
    ? { status: "acceptingRequests", unlimited: true }
    : { status: "acceptingRequests", remainingSeats: left.toString() };
}

export async function getRegistrationStatus(a: Record<string, unknown>) {
  const id = parsePublicEventId(a.id);
  const agent = new HttpAgent({ host: "https://ic0.app" });
  const actor = Actor.createActor(idlFactory, { agent, canisterId: ICEVENT_CANISTER_ID });
  try {
    const rows = await actor.getPublicActivityCapacity(id) as Capacity[];
    return { id, ...formatRegistrationStatus(rows) };
  } catch {
    // Older deployments and transient failures cannot confirm available seats.
    return { id, status: "unknown", reason: "queryUnavailable" };
  }
}
