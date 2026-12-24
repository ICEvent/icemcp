import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {validateDraftTool} from '../dist/tourDraftTool.js';
const fixture=()=>({version:1,status:'unsaved',source:{name:'synthetic.docx',kind:'word'},tour:{code:'TEST',arrival:'2027-05-10',departure:'2027-05-11',timezone:'America/Vancouver',adult:2,child:0,infant:0},days:[],issues:[]});
async function use(publicOnly,reader,fn){
 const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);await fn(client)}finally{await client.close();await server.close()}
}
test('remote draft validation is pure, discoverable, and reports warnings without persistence',async()=>{
 const reader=Object.assign(async()=>assert.fail('must not contact ICEAuth or canister'),{remoteReadOnly:true});
 await use(false,reader,async c=>{
  const tool=(await c.listTools()).tools.find(t=>t.name===validateDraftTool.name);
  assert.equal(tool.annotations.readOnlyHint,true);
  const draft=fixture(),before=structuredClone(draft);
  const call=async args=>c.callTool({name:tool.name,arguments:args});
  const result=JSON.parse((await call({draft})).content[0].text);
  assert.equal(result.valid,true);assert.equal(result.status,'unsaved_validation');assert.equal(result.requiresConfirmation,true);
  assert.ok(result.warnings.some(w=>w.field==='days'));assert.deepEqual(draft,before);
  for(const invalid of [{...draft,status:'saved'},{...draft,tour:{...draft.tour,adult:-1}},{...draft,calendar:'11'}]){
   const r=JSON.parse((await call({draft:invalid})).content[0].text);
   assert.equal(r.valid,false);assert.equal(r.readyForReview,false);
  }
  assert.equal((await call({draft,calendar:'11'})).isError,true);
  assert.equal((await call({draft:{...draft,extra:'x'.repeat(2*1024*1024)}})).isError,true);
  assert.equal((await c.callTool({name:'icevent_private_propose_tour_v1',arguments:{}})).isError,true);
 });
});
test('public and anonymous MCP cannot discover or call draft validation',async()=>{
 for(const [publicOnly,reader] of [[true,async()=>assert.fail('unexpected')],[false,undefined]]){
  await use(publicOnly,reader,async c=>{
   assert.ok(!(await c.listTools()).tools.some(t=>t.name===validateDraftTool.name));
   assert.equal((await c.callTool({name:validateDraftTool.name,arguments:{draft:fixture()}})).isError,true);
  });
 }
});
