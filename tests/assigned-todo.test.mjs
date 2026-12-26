import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {readDispatcher,validReadArguments} from '../dist/readDispatcher.js';
import {assignedTodoProgressTool} from '../dist/assignedTodoWriteTool.js';
const calendar='682',subject='operator';
const row=(id=0n,extra={})=>({id,calendar:682n,parent:0n,todo:'Confirm booking',description:'Original',status:{new:null},ttype:{task:null},duedate:123n,donetime:0n,assignee:subject,ispublic:false,priority:{high:null},...extra});
const name='icevent_private_my_assigned_todos',detail='icevent_private_my_assigned_todo';
test('assignee tools use server-provided identity and exact Calendar; reject override, cap and foreign data',async()=>{
 const core={getCalendarTodos:async(c,t,s,p)=>{assert.equal(c,682n);assert.deepEqual(s,{new:null});assert.equal(p,1n);return [row(),row(1n,{assignee:'other'})]},getTodo:async id=>({ok:row(id)})};
 const read=readDispatcher([calendar],core,{},undefined,undefined,undefined,undefined,subject);
 const r=await read(name,{calendar,status:'0'});assert.equal(r.items.length,1);assert.equal(r.items[0].id,'0');assert.equal(r.nextPage,'1');
 assert.equal((await read(detail,{calendar,todoId:'0'})).revision,r.items[0].revision);
 for(const input of [{calendar,status:'0',assignee:'other'},{calendar:'999',status:'0'},{calendar,status:'0',page:'100'}])await assert.rejects(read(name,input));
 assert.equal(validReadArguments(detail,{calendar,todoId:'0'}),true);
 await assert.rejects(readDispatcher([calendar],core,{})(name,{calendar,status:'0'}));
 await assert.rejects(readDispatcher([calendar],{getCalendarTodos:async()=>[row(1n,{calendar:999n,assignee:'other'})]}, {},undefined,undefined,undefined,undefined,subject)(name,{calendar,status:'0'}));
});
test('MCP writer is hidden by default, only an explicitly isolated Todo-only adapter may receive validated commands',async()=>{
 const writes=[],read=async()=>({items:[]});
 const input={calendar,todoId:'0',expectedRevision:'a'.repeat(64),status:'done',note:'Confirmed booking'};
 for(const mode of ['public','legacy','normal','isolated']){
  const reader=mode==='legacy'?read:Object.assign(async()=>({items:[]}),{remoteReadOnly:true,...(mode==='isolated'?{remoteAssigneeTodoWrite:true,assigneeTodoWrite:async q=>{writes.push(q);return {status:'updated'}}}:{})});
  const server=createMcpServer(mode==='public',reader),client=new Client({name:'todo-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{
   await server.connect(a);await client.connect(b);
   const tools=(await client.listTools()).tools;
   assert.equal(tools.some(t=>t.name===name),['normal','isolated'].includes(mode));
   assert.equal(tools.some(t=>t.name===assignedTodoProgressTool.name),mode==='isolated');
   const r=await client.callTool({name:assignedTodoProgressTool.name,arguments:input});
   assert.equal(!!r.isError,mode!=='isolated');
   if(mode==='isolated'){
    assert.equal((await client.callTool({name:assignedTodoProgressTool.name,arguments:{...input,note:''}})).isError,true);
    assert.equal((await client.callTool({name:assignedTodoProgressTool.name,arguments:{...input,assignee:'other'}})).isError,true);
   }
  }finally{await client.close();await server.close()}
 }
 assert.deepEqual(writes,[input]);
});
