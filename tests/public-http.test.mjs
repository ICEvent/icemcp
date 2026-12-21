import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Actor } from "@icp-sdk/core/agent";
import handler from "../dist/http/api/public-mcp.js";
import { checkPublicHttp } from "../scripts/check-public-http.mjs";

test("public HTTP endpoint supports discovery, lookup and honest capacity fallback", async t => {
  const row = {
    id: 42n, title: "Walk", start: 1797724800n, end: 1797728400n,
    ispublic: true, tz: "UTC", allday: false, location: { address: "Park" },
    status: { new: null }, etype: { activity: null },
    solution: { activity: { price: { amount: 5, currency: "CAD" }, attendeelimit: 10n } },
  };
  let snapshot;
  t.mock.method(Actor, "createActor", () => ({
    getEvents: async () => [row, { ...row, ispublic: false }],
    getEvent: async id => id === row.id ? [row] : [],
    getPublicActivityCapacity: async id => {
      if (!snapshot || id !== row.id) throw new Error("Query unavailable");
      return [snapshot];
    },
  }));
  const server = createServer(async (req, res) => {
    if (req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      req.body = JSON.parse(Buffer.concat(chunks).toString());
    }
    await handler(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); server.closeAllConnections(); });
  const check = requireCapacity => checkPublicHttp("http://127.0.0.1:" + server.address().port + "/mcp/public", {
    id: "42", startDate: "2026-12-20", endDate: "2026-12-21", requireCapacity,
  });
  assert.equal(await check(false), "unknown");
  await assert.rejects(check(true), /capacity could not be verified/);
  for (snapshot of [{ acceptingRequests: [3n] }, { acceptingRequests: [] }, { full: null }, { inactive: null }])
    assert.equal(await check(true), Object.keys(snapshot)[0]);
});
