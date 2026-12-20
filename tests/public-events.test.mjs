import test from "node:test";
import assert from "node:assert/strict";
import { IDL } from "@icp-sdk/core/candid";
import { formatRegistrationStatus, idlFactory, parsePublicEventQuery, formatPublicEvent, parsePublicEventId, publicEventDetail } from "../dist/canisters/icevent.js";
import { toText, createMcpServer } from "../dist/createServer.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

test("UTC date conversion and keyword", () => {
  assert.deepEqual(parsePublicEventQuery({startDate:"2026-12-20",endDate:"2026-12-27",keyword:" ski "}), [1797724800n,1798329600n,["ski"],0n]);
});
test("reject invalid input", () => {
  for (const patch of [{startDate:"2026-02-30"},{endDate:"2026-12-19"},{page:-1},{page:101},{page:1.5},{keyword:123}])
    assert.throws(() => parsePublicEventQuery({startDate:"2026-12-20",endDate:"2026-12-27",...patch}));
});
test("MCP discovers public event tool and rejects invalid calls", async () => {
  const server = createMcpServer();
  const client = new Client({name:"test",version:"1.0.0"});
  const [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    const {tools} = await client.listTools();
    assert.ok(tools.some(t => t.name === "icevent_list_public_events"));
    const result = await client.callTool({name:"icevent_list_public_events",arguments:{startDate:"bad",endDate:"2026-12-27"}});
    assert.equal(result.isError,true);
  } finally { await client.close(); await server.close(); }
});

test("public MCP exposes only public event tools and denies other calls", async () => {
  const server = createMcpServer(true);
  const client = new Client({name:"test",version:"1.0.0"});
  const [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["icevent_list_public_events", "icevent_get_public_event", "icevent_get_registration_status"]);
    const invalid = await client.callTool({name:"icevent_get_registration_status", arguments:{id:"0"}});
    assert.equal(invalid.isError, true);
    for (const name of ["oneblock_get_profile", "defunds_get_all_grants"]) {
      const result = await client.callTool({name,arguments:{}});
      assert.equal(result.isError,true);
      assert.equal(result.content[0].text,"Tool not available");
    }
  } finally { await client.close(); await server.close(); }
});

const event = {
  id: 42n, title: "Walk", start: 1797724800n, end: 1798329600n,
  ispublic: true, tz: "UTC", allday: false, location: { address: "Park" },
  status: { new: null }, etype: { common: null }, solution: { common: null },
};

test("ISO timestamps preserve original seconds", () => {
  const row = formatPublicEvent(event);
  assert.equal(row.startUtc,"2026-12-20T00:00:00.000Z");
  assert.equal(row.endUtc,"2026-12-27T00:00:00.000Z");
  assert.equal(row.start,1797724800n);
});

test("public event detail validates ID and hides non-public records", () => {
  assert.equal(parsePublicEventId("10024"),10024n);
  for (const id of [0,"0","-1","1.5","abc",10024]) assert.throws(() => parsePublicEventId(id));
  const row = {...event,ispublic:false};
  assert.equal(publicEventDetail([row]),null);
  assert.equal(publicEventDetail([]),null);
  assert.equal(publicEventDetail([{...row,ispublic:true}]).startUtc,"2026-12-20T00:00:00.000Z");
});

const activity = {
  price: { amount: 12.5, currency: "CAD" }, attendeelimit: 20n,
  formfields: ["private"], registerat: { starton: null },
};
const row = {
  ...event, owner: "private", etype: { activity: null }, solution: { activity },
};

test("public activity uses a field allowlist and preserves total capacity", () => {
  const result = JSON.parse(toText(publicEventDetail([row])));
  assert.equal(result.kind, "activity");
  assert.deepEqual(result.activity, { price: activity.price, attendeeLimit: "20" });
  assert.ok(!("solution" in result || "owner" in result));
  assert.equal(publicEventDetail([{ ...row, ispublic: false }]), null);
});

test("omit conflicting or unknown activity data and preserve a stated zero price", () => {
  for (const mismatch of [{ ...row, etype: event.etype }, { ...row, solution: event.solution }])
    assert.ok(!("activity" in formatPublicEvent(mismatch)));
  for (const amount of [NaN, Infinity, -1, 0, 5]) {
    const price = { amount, currency: amount === 5 ? " " : "CAD" };
    const solution = { activity: { price, attendeelimit: 0n } };
    const result = formatPublicEvent({ ...row, solution });
    assert.deepEqual(result.activity, amount === 0 ? { price } : undefined);
  }
});

test("both Candid methods accept wider events and discard private solution fields", () => {
  const methods = Object.fromEntries(idlFactory({ IDL })._fields);
  for (const kind of ["activity", "common", "contract", "appointment", "itinerary", "schedule"]) {
    const payload = kind === "activity" ? IDL.Record({
      price: IDL.Record({ amount: IDL.Float64, currency: IDL.Text }),
      attendeelimit: IDL.Nat, formfields: IDL.Vec(IDL.Text),
    }) : kind === "common" ? IDL.Null : IDL.Record({ customer: IDL.Text });
    const wide = IDL.Record({
      id: IDL.Nat, title: IDL.Text, start: IDL.Nat, end: IDL.Nat, owner: IDL.Text,
      ispublic: IDL.Bool, tz: IDL.Text, allday: IDL.Bool,
      location: IDL.Variant({ address: IDL.Text }), status: IDL.Variant({ new: IDL.Null }),
      etype: IDL.Variant({ [kind]: IDL.Null }), solution: IDL.Variant({ [kind]: payload }),
    });
    const value = kind === "activity" ? activity : kind === "common" ? null : { customer: "private" };
    const input = { ...row, etype: { [kind]: null }, solution: { [kind]: value } };
    for (const [name, type] of [["getEvent", IDL.Opt(wide)], ["getEvents", IDL.Vec(wide)]]) {
      const [rows] = IDL.decode(methods[name].retTypes, IDL.encode([type], [[input]]));
      assert.doesNotMatch(toText(rows), /private/);
      assert.deepEqual(publicEventDetail(rows), formatPublicEvent(input));
      assert.equal(rows.length, 1);
      assert.equal(publicEventDetail(rows).kind, kind);
    }
  }
});

test("registration wire format distinguishes unknown, inactive, full, finite and unlimited", () => {
  const method = Object.fromEntries(idlFactory({ IDL })._fields).getPublicActivityCapacity;
  const wire = IDL.Opt(IDL.Variant({
    full: IDL.Null, inactive: IDL.Null, acceptingRequests: IDL.Opt(IDL.Nat),
  }));
  for (const [input, expected] of [
    [[], { status: "unknown" }],
    [[{ inactive: null }], { status: "inactive" }],
    [[{ full: null }], { status: "full", remainingSeats: "0" }],
    [[{ acceptingRequests: [0n] }], { status: "full", remainingSeats: "0" }],
    [[{ acceptingRequests: [] }], { status: "acceptingRequests", unlimited: true }],
    [[{ acceptingRequests: [9007199254740993n] }],
      { status: "acceptingRequests", remainingSeats: "9007199254740993" }],
  ]) {
    const [decoded] = IDL.decode(method.retTypes, IDL.encode([wire], [input]));
    assert.deepEqual(formatRegistrationStatus(decoded), expected);
  }
});
