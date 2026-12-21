import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../dist/createServer.js";
import { privateReader, privateTools } from "../dist/private.js";

const row = { calendar: 682n, id: 7n };
const args = { calendar: "682", id: "7" };
const read = privateReader(["682"], {
  getTour: async () => [row], getItineries: async () => [{day:1n}],
  getCalendarEvents: async () => [row],
}, {
  getTourV2: async () => ({ok:row}), listToursV2: async () => ({ok:[row]}),
  listActivities: async (...params) => {
    assert.deepEqual(params, [[682n],[],[0n],20n]);
    return {items:[{activity:row}],nextCursor:[8n]};
  },
  listAppointments: async () => ({items:[{appointment:row}],nextCursor:[]}),
});
test("read each private projection with explicit calendar", async () => {
  const list = {calendar:"682"};
  const run = (key,a) => read("icevent_private_"+key,a);
  assert.deepEqual(await run("calendar_events",{...list,start:"0",end:"100"}),[row]);
  assert.deepEqual(await run("tour_v1",args),{overview:row,itinerary:[{day:1n}]});
  assert.deepEqual(await run("tour_v2",args),row);
  assert.deepEqual(await run("tours_v2",list),[row]);
  assert.deepEqual(await run("activities",{...list,cursor:"0"}),{items:[row],nextCursor:8n});
  assert.deepEqual(await run("appointments",list),{items:[row],nextCursor:null});
});
test("reject unscoped inputs and mismatched backend records before itinerary lookup", async () => {
  let calls = 0;
  const reader = privateReader(["682"],{
    getTour: async () => { calls++; return [{...row,calendar:1n}]; },
    getItineries: async () => { calls++; },
  },{});
  for (const input of [{...args,calendar:"1"},{...args,id:7},{...args,caller:"fake"},{},args])
    await assert.rejects(reader("icevent_private_tour_v1",input));
  assert.equal(calls,1);
});
test("MCP isolation and sanitized errors", async () => {
  let calls = 0;
  const fail = async () => { calls++; throw Error("secret"); };
  for (const [pub,reader,count] of [[true,fail,0],[false,undefined,0],[false,fail,6]]) {
    const [clientTransport,serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({name:"test",version:"1"});
    await createMcpServer(pub,reader).connect(serverTransport);
    await client.connect(clientTransport);
    const {tools} = await client.listTools();
    assert.equal(tools.filter(t=>t.name.startsWith("icevent_private_")).length,count);
    const res = await client.callTool({name:privateTools[1].name,arguments:args});
    assert.equal(res.isError,true);
    assert.doesNotMatch(JSON.stringify(res),/secret/);
    await client.close();
  }
  assert.equal(calls,1);
});
