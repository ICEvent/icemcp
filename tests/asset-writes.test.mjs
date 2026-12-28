import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {lookupBusiness} from '../dist/businessAccess.js';
import {assetPermission,schedulePermission} from '../dist/componentWrites.js';
const permissions=[assetPermission,schedulePermission,'icevent.todo.manage','icevent.todo.comment.write','icevent.event.write','icevent.finance.manage','icevent.note.manage','icevent.contact.manage'];
const approval=permissions.map((permission,i)=>({permission,approvalId:String(i).repeat(43)}));
test('resolve eight independent permissions together',async()=>{
 assert.deepEqual(await lookupBusiness('https://example.org','key','token',async()=>Response.json({approval})),approval);
});
for(const selected of [approval.slice(0,1),approval.slice(1,2),approval.slice(2),approval])test('asset scope isolation '+selected.map(x=>x.permission),async()=>{
 const calls=[];
 const reader=iceauthReader({issuer:'https://example.org',key:randomBytes(32).toString('base64url'),token:'test',resources:['calendar:42'],taskCalendar:'selected',
  businessApproval:selected,fetcher:async(url,opts)=>{
   const {operation}=JSON.parse(opts.body);
   calls.push(operation);
   assert.equal(opts.headers['x-iceauth-business-approval'],approval[operation.endsWith('asset')?0:1].approvalId);
   return Response.json({result:{status:'saved'}});
  }});
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  const names=(await client.listTools()).tools.map(t=>t.name);
  for(const [op,data] of [
   ['create_asset',{fields:{name:'Van',assetType:'vehicle',capacity:8}}],
   ['update_asset',{id:'7',fields:{status:'maintenance'},expected:{name:'Van',status:'active'}}],
   ['create_schedule',{fields:{assetId:'7',itineraryId:'0',start:'2027-01-01T10:00:00-08:00',end:'2027-01-01T22:00:00Z'}}],
   ['update_schedule',{id:'9',fields:{status:'cancelled'},expected:{assetId:'7',status:'reserved',startTime:'1798826400000000000',endTime:'1798840800000000000'}}]
  ]){
   const name='icevent_private_'+op;
   const allowed=selected.includes(approval[op.endsWith('asset')?0:1]);
   assert.equal(names.includes(name),allowed);
   const args={calendar:'42',confirmed:true,requestId:crypto.randomUUID(),...data};
   const before=calls.length;
   assert.ok((await client.callTool({name,arguments:{...args,calendar:'682'}})).isError);
   assert.equal(calls.length,before);
   assert.equal(!!(await client.callTool({name,arguments:args})).isError,!allowed);
   assert.equal(calls.length,before+Number(allowed));
  }
 }finally{await client.close();await server.close()}
});
