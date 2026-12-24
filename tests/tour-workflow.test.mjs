import test from "node:test";
import assert from "node:assert/strict";
import {workflow,agentIDL,coreIDL} from "../dist/tourWorkflow.js";
import {IDL} from "@icp-sdk/core/candid";
const values={code:"BC",days:"2",arrive:"1797800000",departure:"1797900000",
  adult:"2",child:"0",infant:"0",tz:"America/Vancouver"};
function setup(onClaim=()=>{}){
  let p;
  const calls=[];
  function encode(service,name,args){
    IDL.encode(service()._fields.find(([k])=>k===name)[1].argTypes,args);
  }
  const agent={
    proposeTourV1:async(calendar,action)=>{
      encode(agentIDL,"proposeTourV1",[calendar,action]);
      p={calendar,action,id:1n,status:{pending:null},expires:BigInt(Date.now()+60000)*1000000n};
      return {ok:p};
    },
    getMyTourProposalsV1:async()=>[p],
    transitionTourV1:async(id,c,s)=>{
      encode(agentIDL,"transitionTourV1",[id,c,s]);
      if ("confirmAndClaim" in s && !("pending" in p.status)) return {err:"claimed"};
      if ("confirmAndClaim" in s) onClaim();
      p={...p,status:{claimed:null}};
      return {ok:p};
    }
  };
  const row={...values,days:2n,calendar:682n,id:3n,adult:2n,child:0n,infant:0n,
    arrive:1797800000n,departure:1797900000n,description:"keep",location:{address:"BC"},
    guide:{name:"guide",phone:[]},driver:{name:"",phone:[]},op:"op"};
  const write=name=>async(...args)=>{encode(coreIDL,name,args);calls.push(args);return {ok:3n}};
  const core={getTour:async()=>[row],getItineries:async()=>[],createTour:write("createTour"),
    editTour:write("editTour"),addMutiItineraries:write("addMutiItineraries")};
  return {flow:workflow("682",agent,core),calls,row,core};
}
for(const draft of [{operation:"create",values},{operation:"edit",id:"3",values:{adult:"4"}},
  {operation:"import",id:"3",routes:[{day:1,from:"Vancouver",to:"Whistler"}]}]){
  test("Candid and single browser approval for "+draft.operation,async()=>{
    const {flow,calls}=setup();
    await flow.propose({calendar:"682",draft});
    const {digest}=JSON.parse(await flow.manage("review","1"));
    await assert.rejects(flow.manage("approve","1","wrong"));
    assert.equal(calls.length,0);
    const result=JSON.parse(await flow.manage("approve","1",digest));
    assert.equal(result.status,"accepted");
    await assert.rejects(flow.manage("approve","1",digest));
    assert.equal(calls.length,1);
    if(draft.operation==="edit")assert.equal(calls[0][0].guide.name,"guide");
  });
}
test("reject stale review and wrong calendar",async()=>{
  const {flow,row,calls}=setup();
  const draft={operation:"edit",id:"3",values:{adult:"4"}};
  await assert.rejects(flow.propose({calendar:"1",draft}));
  await flow.propose({calendar:"682",draft});
  const {digest}=JSON.parse(await flow.manage("review","1"));
  row.description="new";
  await assert.rejects(flow.manage("approve","1",digest));
  assert.equal(calls.length,0);
});
test("staff changes before first review cannot be overwritten",async()=>{
  const {flow,row}=setup();
  await flow.propose({calendar:"682",draft:{operation:"edit",id:"3",values:{adult:"4"}}});
  row.driver={name:"New driver",phone:[]};
  await assert.rejects(flow.manage("review","1"));
});

test("summary change during claim blocks edit write",async()=>{
 const {flow,row,calls}=setup(()=>{row.adult=9n});
 await flow.propose({calendar:"682",draft:{operation:"edit",id:"3",values:{adult:"4"}}});
 const {digest}=JSON.parse(await flow.manage("review","1"));
 const result=JSON.parse(await flow.manage("approve","1",digest));
 assert.equal(result.status,"stale_review");assert.equal(calls.length,0);
});
test("new route during claim blocks import write",async()=>{
 const {flow,core,calls}=setup(()=>{core.getItineries=async()=>[{id:3n,day:1n,from:"A",to:"B",via:""}]});
 await flow.propose({calendar:"682",draft:{operation:"import",id:"3",routes:[{day:1,from:"Vancouver",to:"Whistler"}]}});
 const {digest}=JSON.parse(await flow.manage("review","1"));
 const result=JSON.parse(await flow.manage("approve","1",digest));
 assert.equal(result.status,"stale_review");assert.equal(calls.length,0);
});

test("accepted edit with matching read-back verifies",async()=>{
 const {flow,row,core}=setup();
 const write=core.editTour;
 core.editTour=async(...args)=>{const result=await write(...args);row.adult=args[0].adult;return result;};
 await flow.propose({calendar:"682",draft:{operation:"edit",id:"3",values:{adult:"4"}}});
 const {digest}=JSON.parse(await flow.manage("review","1"));
 const result=JSON.parse(await flow.manage("approve","1",digest));
 assert.equal(result.status,"accepted");assert.equal(result.verification.status,"verified");
});
test("accepted edit without matching read-back reports mismatch",async()=>{
 const {flow}=setup();
 await flow.propose({calendar:"682",draft:{operation:"edit",id:"3",values:{adult:"4"}}});
 const {digest}=JSON.parse(await flow.manage("review","1"));
 const result=JSON.parse(await flow.manage("approve","1",digest));
 assert.equal(result.status,"accepted");assert.equal(result.verification.status,"mismatch");assert.equal(result.retryAutomatically,false);
});
test("accepted import with unavailable read-back is unknown",async()=>{
 const {flow,core}=setup();
 const write=core.addMutiItineraries;
 core.addMutiItineraries=async(...args)=>{const result=await write(...args);core.getItineries=async()=>{throw Error("Unavailable")};return result;};
 await flow.propose({calendar:"682",draft:{operation:"import",id:"3",routes:[{day:1,from:"A",to:"B"}]}});
 const {digest}=JSON.parse(await flow.manage("review","1"));
 const result=JSON.parse(await flow.manage("approve","1",digest));
 assert.equal(result.status,"accepted");assert.equal(result.verification.status,"unknown");assert.equal(result.retryAutomatically,false);
});
