import test from "node:test";
import assert from "node:assert/strict";
import { parsePublicEventQuery, formatPublicEvent, parsePublicEventId, publicEventDetail } from "../dist/canisters/icevent.js";
import { createMcpServer } from "../dist/createServer.js";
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

test("public MCP exposes only public event tool and denies other calls", async () => {
  const server = createMcpServer(true);
  const client = new Client({name:"test",version:"1.0.0"});
  const [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["icevent_list_public_events", "icevent_get_public_event"]);
    for (const name of ["oneblock_get_profile", "defunds_get_all_grants"]) {
      const result = await client.callTool({name,arguments:{}});
      assert.equal(result.isError,true);
      assert.equal(result.content[0].text,"Tool not available");
    }
  } finally { await client.close(); await server.close(); }
});

test("ISO timestamps preserve original seconds", () => {
  const row = formatPublicEvent({start:1797724800n,end:1798329600n});
  assert.equal(row.startUtc,"2026-12-20T00:00:00.000Z");
  assert.equal(row.endUtc,"2026-12-27T00:00:00.000Z");
  assert.equal(row.start,1797724800n);
});

test("public event detail validates ID and hides non-public records", () => {
  assert.equal(parsePublicEventId("10024"),10024n);
  for (const id of [0,"0","-1","1.5","abc",10024]) assert.throws(() => parsePublicEventId(id));
  const row = {ispublic:false,start:1797724800n,end:1798329600n};
  assert.equal(publicEventDetail([row]),null);
  assert.equal(publicEventDetail([]),null);
  assert.equal(publicEventDetail([{...row,ispublic:true}]).startUtc,"2026-12-20T00:00:00.000Z");
});
