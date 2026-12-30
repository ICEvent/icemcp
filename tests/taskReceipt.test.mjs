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
