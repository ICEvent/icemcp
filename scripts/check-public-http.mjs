import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export async function checkPublicHttp(url, { startDate, endDate, id, requireCapacity }) {
  const client = new Client({ name: "icevent-public-check", version: "1" });
  const call = async (name, args) => {
    const reply = await client.callTool({ name, arguments: args });
    assert.ok(!reply.isError && reply.content[0]?.type === "text", name + " failed");
    return JSON.parse(reply.content[0].text);
  };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    const { tools, nextCursor } = await client.listTools();
    assert.equal(nextCursor, undefined);
    assert.deepEqual(tools.map(t => t.name).sort(), [
      "icevent_get_public_event", "icevent_get_registration_status", "icevent_list_public_events",
    ]);
    const rows = await call("icevent_list_public_events", { startDate, endDate });
    assert.ok(rows.every(row => row.ispublic === true), "Unexpected private result");
    const sample = rows.find(row => row.id === id);
    assert.ok(sample?.kind === "activity", "Expected a public activity on page one");
    const detail = await call("icevent_get_public_event", { id });
    assert.ok(isDeepStrictEqual(sample, detail), "Activity list/detail mismatch");
    const result = await call("icevent_get_registration_status", { id });
    assert.equal(result.id, id);
    switch (result.status) {
      case "acceptingRequests":
        if (result.unlimited === true) assert.equal(result.remainingSeats, undefined);
        else assert.match(result.remainingSeats, /^[1-9][0-9]*$/);
        break;
      case "full":
        assert.equal(result.remainingSeats, "0");
        break;
      case "unknown":
        assert.ok(!requireCapacity, "Registration capacity could not be verified");
        // fall through
      case "inactive":
        assert.equal(result.remainingSeats, undefined);
        assert.equal(result.unlimited, undefined);
        break;
      default: assert.fail("Unexpected registration status");
    }
    return result.status;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url, startDate = "2026-12-20", endDate = "2027-01-20", id = "10024"] = process.argv.slice(2);
  assert.ok(url, "Provide the public MCP URL");
  const status = await checkPublicHttp(url, {
    startDate, endDate, id, requireCapacity: process.env.REQUIRE_CAPACITY === "1",
  });
  console.log("MCP discovery and activity lookup passed. Registration status:", status);
}
