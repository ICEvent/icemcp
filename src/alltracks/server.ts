import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";
import { z } from "zod";
import { createToolServer, toText } from "../core/index.js";

type Trail = {
  id: bigint; name: string; description: string;
  distance: number; elevationGain: number; duration: number;
  ttype: Record<string, null>; difficulty: Record<string, null>; tags: string[];
};
type TrailFilter = { difficulty: Record<string, null> } | { ttype: Record<string, null> };
export interface TrailQueries {
  getTrails(filter: TrailFilter, page: bigint, size: bigint): Promise<Trail[]>;
  searchTrails(term: string, page: bigint, size: bigint): Promise<Trail[]>;
  getTrail(id: bigint): Promise<[] | [Trail]>;
}

// Candid record projection deliberately omits principals, files, coordinates and photos.
export const trailIDL: IDL.InterfaceFactory = ({ IDL }) => {
  const ttype = IDL.Variant({ tloop: IDL.Null, outandback: IDL.Null, pointto: IDL.Null });
  const difficulty = IDL.Variant({ easy: IDL.Null, moderate: IDL.Null, hard: IDL.Null, expert: IDL.Null });
  const trail = IDL.Record({
    id: IDL.Nat, name: IDL.Text, description: IDL.Text, distance: IDL.Float64,
    elevationGain: IDL.Float64, duration: IDL.Float64, tags: IDL.Vec(IDL.Text),
    ttype, difficulty,
  });
  return IDL.Service({
    getTrails: IDL.Func([IDL.Variant({ difficulty, ttype }), IDL.Nat, IDL.Nat], [IDL.Vec(trail)], ["query"]),
    searchTrails: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [IDL.Vec(trail)], ["query"]),
    getTrail: IDL.Func([IDL.Nat], [IDL.Opt(trail)], ["query"]),
  });
};

export function publicTrails(id?: string): TrailQueries {
  if (!id) throw Error("ALLTRACKS_CANISTER_ID is required");
  const canisterId = Principal.fromText(id);
  if (canisterId.isAnonymous() || !canisterId.toUint8Array().length) throw Error("Invalid backend ID");
  return Actor.createActor<TrailQueries>(trailIDL, { canisterId, agent: new HttpAgent({ host: "https://ic0.app" }) });
}

const search = z.strictObject({
  term: z.string().trim().min(1).max(120),
  page: z.int().min(0).max(10000).default(0),
  pageSize: z.int().min(1).max(25).default(10),
});
const filter = search.omit({ term: true }).extend({
  by: z.enum(["difficulty", "type"]),
  value: z.enum(["easy", "moderate", "hard", "expert", "loop", "outandback", "pointto"]),
});
const detail = z.strictObject({ id: z.string().regex(/^(0|[1-9][0-9]{0,38})$/) });
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const tools = [
  { name: "alltracks_search_trails", description: "Search public trail names, descriptions and tags by case-sensitive substring. Pages start at zero.", inputSchema: z.toJSONSchema(search, { io: "input" }), annotations },
  { name: "alltracks_filter_trails", description: "Filter by difficulty (easy, moderate, hard, expert) or type (loop, outandback, pointto). Pages start at zero.", inputSchema: z.toJSONSchema(filter, { io: "input" }), annotations },
  { name: "alltracks_get_trail", description: "Read a public trail by its decimal ID. Does not retrieve personal GPS tracks.", inputSchema: z.toJSONSchema(detail), annotations },
];
function project(t: Trail) {
  return { id: t.id, name: t.name, description: t.description, distance: t.distance,
    elevationGain: t.elevationGain, duration: t.duration, tags: t.tags,
    type: "tloop" in t.ttype ? "loop" : Object.keys(t.ttype)[0], difficulty: Object.keys(t.difficulty)[0] };
}
const error = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const result = (data: unknown) => ({ content: [{ type: "text" as const, text: toText(data) }] });

export function createAllTracksServer(api: TrailQueries) {
  return createToolServer({ name: "alltracks", version: "0.1.0" }, async () => ({ tools }), async ({ params }) => {
    try {
      if (params.name === "alltracks_search_trails") {
        const input = search.safeParse(params.arguments);
        if (!input.success) return error("Invalid search parameters");
        const { term, page, pageSize } = input.data;
        const rows = await api.searchTrails(term, BigInt(page), BigInt(pageSize));
        return result({ page, pageSize, trails: rows.slice(0, pageSize).map(project) });
      }
      if (params.name === "alltracks_filter_trails") {
        const input = filter.safeParse(params.arguments);
        if (!input.success) return error("Invalid trail filter");
        const { by, value, page, pageSize } = input.data;
        const isType = ["loop", "outandback", "pointto"].includes(value);
        if (isType !== (by === "type")) return error("Filter value does not match category");
        const selection: TrailFilter = isType
          ? { ttype: { [value === "loop" ? "tloop" : value]: null } }
          : { difficulty: { [value]: null } };
        const rows = await api.getTrails(selection, BigInt(page), BigInt(pageSize));
        return result({ page, pageSize, trails: rows.slice(0, pageSize).map(project) });
      }
      if (params.name === "alltracks_get_trail") {
        const input = detail.safeParse(params.arguments);
        if (!input.success) return error("Invalid trail ID");
        const id = BigInt(input.data.id);
        const [row] = await api.getTrail(id);
        if (!row) return error("Trail not found");
        if (row.id !== id) return error("Unexpected trail ID");
        return result(project(row));
      }
      return error("Tool not available");
    } catch { return error("Trail service unavailable"); }
  });
}
