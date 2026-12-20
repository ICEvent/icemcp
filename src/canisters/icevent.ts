import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";

export const ICEVENT_CANISTER_ID = "ukvuy-5aaaa-aaaaj-qabva-cai";

// Candid record width subtyping deliberately excludes owner, attachments,
// and Solution payloads from the external agent's response.
export const idlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const Event = IDL.Record({
    id: IDL.Nat, title: IDL.Text, start: IDL.Nat, end: IDL.Nat,
    tz: IDL.Text, allday: IDL.Bool, ispublic: IDL.Bool,
    location: IDL.Variant({ url: IDL.Text, geo: IDL.Text, address: IDL.Text }),
    status: IDL.Variant({ new: IDL.Null, confirmed: IDL.Null, finished: IDL.Null, canceled: IDL.Null }),
  });
  return IDL.Service({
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

export function formatPublicEvent<T extends { start: bigint; end: bigint }>(row: T) {
  return { ...row, startUtc: new Date(Number(row.start) * 1000).toISOString(),
    endUtc: new Date(Number(row.end) * 1000).toISOString() };
}

export async function listPublicEvents(a: Record<string, unknown>) {
  const args = parsePublicEventQuery(a);
  const agent = new HttpAgent({ host: "https://ic0.app" });
  const actor = Actor.createActor(idlFactory, { agent, canisterId: ICEVENT_CANISTER_ID });
  const rows = await actor.getEvents(...args) as Array<{ ispublic: boolean; start: bigint; end: bigint }>;
  return rows.filter(row => row.ispublic === true).map(formatPublicEvent);
}

export function parsePublicEventId(value: unknown): bigint {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,29}$/.test(value))
    throw new Error("Event ID must be a positive decimal string (up to 30 digits)");
  return BigInt(value);
}

export function publicEventDetail<T extends { ispublic: boolean; start: bigint; end: bigint }>(rows: T[]) {
  const row = rows[0];
  return row?.ispublic === true ? formatPublicEvent(row) : null;
}

export async function getPublicEvent(a: Record<string, unknown>) {
  const id = parsePublicEventId(a.id);
  const agent = new HttpAgent({ host: "https://ic0.app" });
  const actor = Actor.createActor(idlFactory, { agent, canisterId: ICEVENT_CANISTER_ID });
  const rows = await actor.getEvent(id) as Array<{ ispublic: boolean; start: bigint; end: bigint }>;
  return publicEventDetail(rows);
}
