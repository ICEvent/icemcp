import test from "node:test";
import assert from "node:assert/strict";
import {sendTask} from "../dist/taskReceipt.js";
const expected={calendar:"711",id:"2595",status:"progress",expectedTitle:"A"};
const row={calendar:"711",id:"2595",status:{progress:null},todo:"A"};
const timeout=async()=>{throw new DOMException("timeout","TimeoutError")};
const end=()=>Date.now()+10000;
test("one write and one observation, never a receipt",async()=>{
 let writes=0,reads=0;
 const result=await sendTask(()=>{writes++;return timeout()},async()=>{reads++;return row},expected,end());
 assert.deepEqual([writes,reads,result.writeReceipt,result.observedStatus],[1,1,"unknown","progress"]);
});
for(const patch of [{calendar:"712"},{id:"3"},{todo:"B"},{status:{new:null}},{status:{new:null,progress:null}}])
 test("reject mismatch "+JSON.stringify(patch),async()=>{
  await assert.rejects(sendTask(timeout,async()=>({...row,...patch}),expected,end()));
 });
test("no reads on denial, success, expired budget or missing verifier",async()=>{
 let reads=0;
 const verify=async()=>{reads++;return row};
 for(const status of [401,403])await assert.rejects(sendTask(async()=>new Response(null,{status}),verify,expected,end()));
 assert.equal(await sendTask(async()=>Response.json({result:"ok"}),verify,expected,end()),"ok");
 await assert.rejects(sendTask(timeout,verify,expected,Date.now()));
 await assert.rejects(sendTask(timeout,undefined,expected,end()));
 assert.equal(reads,0);
});

import {iceauthReader} from "../dist/iceauthReader.js";
import {randomUUID} from "node:crypto";

test("real reader uses one scoped get_todo after a gateway timeout",async()=>{
 const calls=[];
 const reader=iceauthReader({
  issuer:"https://example.org",key:"A".repeat(43),token:"test",
  resources:["calendar:711"],allowTaskWrite:true,taskCalendar:"selected",
  deadline:Date.now()+55000,
  fetcher:async(url,init)=>{
   const request=JSON.parse(init.body);
   calls.push([new URL(url).pathname,request.operation,request.calendar,request.input.id]);
   return calls.length===1?new Response(null,{status:504}):Response.json({result:row});
  }
 });
 const result=await reader.privateTask("icevent_private_change_todo_status",{
  ...expected,expectedStatus:"new",confirmed:true,requestId:randomUUID()
 });
 assert.equal(result.writeReceipt,"unknown");
 assert.equal(result.observedStatus,"progress");
 assert.deepEqual(calls,[["/internal/task-write","change_todo_status","711","2595"],
  ["/internal/read","get_todo","711","2595"]]);
});


test("null receipt requires verification, never a successful null write",async()=>{
 const result=await sendTask(async()=>Response.json({result:null}),async()=>row,expected,end());
 assert.equal(result.writeReceipt,"unknown");
 await assert.rejects(sendTask(async()=>Response.json({result:null}),undefined,expected,end()));
});

