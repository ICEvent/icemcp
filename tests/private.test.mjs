import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../dist/createServer.js";
import {extraFinanceDefinitions} from "../dist/financeReads.js";
import { privateReader, privateTools } from "../dist/private.js";

const row = { calendar: 682n, id: 7n };
const args = { calendar: "682", id: "7" };
const read = privateReader(["682"], {
  getTour: async () => [row], getItineries: async () => [{id:7n,day:1n}],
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
  assert.deepEqual(await run("tour_v1",args),{overview:row,itinerary:[{id:7n,day:1n}]});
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
  for (const [pub,reader,count] of [[true,fail,0],[false,undefined,0],[false,fail,privateTools.length-extraFinanceDefinitions.length-4-10-2+2]]) {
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

test("V1 previews isolate calendars, diff edits and identify route conflicts",async()=>{
  const values={code:"ABC",arrive:"1797800000",departure:"1797900000",days:"2",
    tz:"America/Vancouver",adult:"4",child:"1",infant:"0"};
  const route={day:1,from:"Vancouver",to:"Whistler"};
  let reads=0;
  const reader=privateReader(["682"],{
    getTour:async()=>{reads++;return [{...row,...values}]},
    getItineries:async()=>[{...route,via:"",day:1n}]
  },{});
  const run=(draft,calendar="682")=>reader("icevent_private_preview_tour_v1",{calendar,draft});
  const imp={operation:"import",id:"7",routes:[route]};
  await assert.rejects(run(imp,"1"));
  const created=await run({operation:"create",values});
  assert.equal(created.passengers,5n);
  assert.equal(created.status,"preview_only");
  assert.equal(reads,0);
  assert.deepEqual((await run({operation:"edit",id:"7",values:{child:"2"}})).changes,
    [{field:"child",before:"1",after:"2"}]);
  assert.equal((await run(imp)).daily[0].conflict,true);
  await assert.rejects(run({...imp,id:"8"}));
  await assert.rejects(run({...imp,routes:[route,route]}));
  await assert.rejects(run({...imp,routes:[{...route,day:3}]}));
  await assert.rejects(run({...imp,execute:true}));
  await assert.rejects(run({operation:"create",values:{...values,departure:"1"}}));
});
