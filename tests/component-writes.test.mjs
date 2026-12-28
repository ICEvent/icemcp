import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {lookupBusiness} from '../dist/businessAccess.js';
import {notePermission,contactPermission} from '../dist/componentWrites.js';
const permissions=[notePermission,contactPermission,'icevent.todo.manage','icevent.todo.comment.write','icevent.event.write','icevent.finance.manage'];
const approval=permissions.map((permission,i)=>({permission,approvalId:String(i).repeat(43)}));
test('resolve all six independent permissions',async()=>{
 assert.deepEqual(await lookupBusiness('https://example.org','key','token',async()=>Response.json({approval})),approval);
});
for(const selected of [approval.slice(0,1),approval.slice(1,2),approval.slice(2),approval])test('component scope isolation '+selected.map(x=>x.permission),async()=>{
 const calls=[];
 const reader=iceauthReader({issuer:'https://example.org',key:randomBytes(32).toString('base64url'),token:'test',resources:['calendar:42'],taskCalendar:'selected',
  businessApproval:selected,fetcher:async(url,opts)=>{
   const {operation}=JSON.parse(opts.body);
   calls.push(operation);
   assert.equal(opts.headers['x-iceauth-business-approval'],approval[operation.endsWith('note')?0:1].approvalId);
   return Response.json({result:{status:'saved'}});
  }});
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  const names=(await client.listTools()).tools.map(t=>t.name);
  for(const kind of ['note','contact'])for(const action of ['create','update']){
   const name='icevent_private_'+action+'_'+kind;
   const allowed=selected.includes(approval[kind==='note'?0:1]);
   assert.equal(names.includes(name),allowed);
   const fields=kind==='note'?{title:'Work',content:'Details'}:{name:'Example'};
   const args={calendar:'42',confirmed:true,requestId:crypto.randomUUID(),fields,...(action==='update'?{id:'7',expected:fields}:{})};
   const before=calls.length;
   assert.ok((await client.callTool({name,arguments:{...args,calendar:'682'}})).isError);
   assert.equal(calls.length,before);
   assert.equal(!!(await client.callTool({name,arguments:args})).isError,!allowed);
   assert.equal(calls.length,before+Number(allowed));
  }
 }finally{await client.close();await server.close()}
});
