import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {assignedTodoProgressTool} from '../dist/assignedTodoWriteTool.js';
const input={calendar:'682',todoId:'0',expectedRevision:'a'.repeat(64),status:'done',note:'Confirmed booking'};
const name=assignedTodoProgressTool.name;
test('separate consent challenge and explicit remote Todo-only POST; no generic write or retry',async()=>{
 const calls=[],base={issuer:'https://auth.example',key:Buffer.alloc(32).toString('base64url'),token:'a.b.c',resources:['calendar:682'],fetcher:async(url,options)=>{calls.push({url,options});return Response.json({result:{status:'updated'}})}};
 for(const mode of ['disabled','challenge','authorized']){
  const reader=iceauthReader({...base,...(mode!=='disabled'?{todoWriteCalendar:'682',todoWriteChallenge:'Bearer scope="icevent.read icevent.todo.assignee.write"'}:{}),allowTodoWrite:mode==='authorized'});
  const server=createMcpServer(false,reader),client=new Client({name:'todo-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{
   await server.connect(a);await client.connect(b);
   const tool=(await client.listTools()).tools.find(t=>t.name===name);
   assert.equal(!!tool,mode!=='disabled');
   const result=await client.callTool({name,arguments:input});
   assert.equal(!!result.isError,mode!=='authorized');
   if(mode==='challenge')assert.match(result._meta['mcp/www_authenticate'][0],/icevent.todo.assignee.write/);
   if(mode==='authorized'){
    assert.equal((await client.callTool({name,arguments:{...input,calendar:'683'}})).isError,true);
    assert.equal((await client.callTool({name,arguments:{...input,note:''}})).isError,true);
    assert.equal((await client.listTools()).tools.some(t=>t.name==='icevent_private_create_event'),false);
   }
  }finally{await client.close();await server.close()}
 }
 assert.equal(calls.length,1);assert.equal(calls[0].url,'https://auth.example/internal/todo-write');
 assert.equal(calls[0].options.headers.authorization,'Bearer a.b.c');
 const {calendar,...rest}=input;assert.deepEqual(JSON.parse(calls[0].options.body),{calendar,operation:'change_assigned_todo_progress',input:rest});
 const reader=iceauthReader({...base,allowTodoWrite:true,todoWriteCalendar:'682',resources:['calendar:682','calendar:683']});
 await assert.rejects(reader.assigneeTodoWrite(input));assert.equal(calls.length,1);
 let attempts=0;const lost=iceauthReader({...base,allowTodoWrite:true,todoWriteCalendar:'682',fetcher:async()=>{attempts++;throw Error('lost')}});
 await assert.rejects(lost.assigneeTodoWrite(input));assert.equal(attempts,1);
});
