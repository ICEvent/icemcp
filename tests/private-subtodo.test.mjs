import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {privateSubTodoTool} from '../dist/privateSubTodoTool.js';
import {Ed25519KeyIdentity} from '@icp-sdk/core/identity';
const name=privateSubTodoTool.name;
const input={calendar:'682',parentTodoId:'1',requestId:'12345678-1234-4123-8123-123456789abc',expectedParentTitle:'Tour',expectedParentStatus:'new',title:'Confirm hotel',description:'Call hotel',assignee:Ed25519KeyIdentity.generate().getPrincipal().toText(),dueDate:'123',priority:'high'};
test('subtask tool isolated by OAuth scope, validated fields, calendar and private native route',async()=>{
 const calls=[],base={issuer:'https://auth.example',key:Buffer.alloc(32).toString('base64url'),token:'a.b.c',resources:['calendar:682'],fetcher:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return Response.json({result:{status:'saved'}})}};
 for(const mode of ['disabled','challenge','authorized','public']){
  const reader=iceauthReader({...base,...(mode!=='disabled'?{subTodoCalendar:'682',subTodoChallenge:'Bearer scope="icevent.read icevent.todo.subtask.write"'}:{}),allowSubTodoWrite:mode==='authorized'});
  const server=createMcpServer(mode==='public',reader),client=new Client({name:'subtodo-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);
   const tools=(await client.listTools()).tools;
   assert.equal(tools.some(t=>t.name===name),['challenge','authorized'].includes(mode));
   const result=await client.callTool({name,arguments:input});assert.equal(!!result.isError,mode!=='authorized');
   if(mode==='challenge')assert.match(result._meta['mcp/www_authenticate'][0],/icevent.todo.subtask.write/);
   if(mode==='authorized'){
    for(const bad of [{...input,parentTodoId:'0'},{...input,calendar:'683'},{...input,assignee:'2vxsx-fae'},{...input,ispublic:true},{...input,expectedParentStatus:'done'}])assert.equal((await client.callTool({name,arguments:bad})).isError,true);
    assert.equal(tools.some(t=>t.name==='icevent_private_change_assigned_todo_progress'),false);
   }
  }finally{await client.close();await server.close()}
 }
 assert.equal(calls.length,1);assert.equal(calls[0].url,'https://auth.example/internal/subtodo-write');
 const {calendar,...rest}=input;assert.deepEqual(calls[0].body,{calendar,operation:'create_private_sub_todo',input:rest});
 const multi=iceauthReader({...base,resources:['calendar:682','calendar:683'],subTodoCalendar:'682',allowSubTodoWrite:true});await assert.rejects(multi.privateSubTodo(input));
 let attempts=0;const lost=iceauthReader({...base,subTodoCalendar:'682',allowSubTodoWrite:true,fetcher:async()=>{attempts++;throw Error('lost')}});
 await assert.rejects(lost.privateSubTodo(input));assert.equal(attempts,1);
});

import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {randomBytes} from 'node:crypto';
import {privateHandler} from '../dist/http/api/private-mcp.js';
import metadata from '../dist/http/api/private-metadata.js';
test('private HTTP ingress advertises subtask scope only in configured rollout, rejects mixed and cross-resource tokens',async t=>{
 const origin='https://mcp.example',issuer='https://auth.example';
 const {publicKey,privateKey}=await generateKeyPair('RS256');
 const env={ICEVENT_BINDING_MODE:'iceauth',ICEVENT_MCP_ORIGIN:origin,ICEVENT_OAUTH_ISSUER:issuer,ICEVENT_OAUTH_JWKS:JSON.stringify({keys:[await exportJWK(publicKey)]}),ICEAUTH_READ_SERVICE_KEY:randomBytes(32).toString('base64url')};
 const keys=[...Object.keys(env),'ICEVENT_SUBTODO_WRITE_ENABLED','ICEVENT_SUBTODO_WRITE_CALENDAR','ICEVENT_SUBTODO_WRITE_CLIENT_ID'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));Object.assign(process.env,env);delete process.env.ICEVENT_SUBTODO_WRITE_ENABLED;
 const handler=privateHandler(),server=createServer((req,res)=>req.url.startsWith('/.well-known')?metadata(req,res):handler(req,res));
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();for(const [k,v] of Object.entries(saved))v===undefined?delete process.env[k]:process.env[k]=v});
 const root='http://127.0.0.1:'+server.address().port,path='/.well-known/oauth-protected-resource/mcp/private';
 const sign=(scope,overrides={})=>new SignJWT({iss:issuer,aud:origin+'/mcp/private',sub:'user',scope,grant_id:'a'.repeat(43),client_id:'agent',resources:['calendar:682'],exp:Math.floor(Date.now()/1000)+300,...overrides}).setProtectedHeader({alg:'RS256',typ:'at+jwt'}).sign(privateKey);
 const get=async(scope,overrides)=>fetch(root+'/mcp/private',{method:'POST',headers:{authorization:'Bearer '+await sign(scope,overrides),accept:'application/json, text/event-stream','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});
 const scope='icevent.read icevent.todo.subtask.write';
 assert.equal((await get(scope)).status,403);
 assert.ok(!(await (await fetch(root+path)).json()).scopes_supported.includes('icevent.todo.subtask.write'));
 Object.assign(process.env,{ICEVENT_SUBTODO_WRITE_ENABLED:'true',ICEVENT_SUBTODO_WRITE_CALENDAR:'682',ICEVENT_SUBTODO_WRITE_CLIENT_ID:'agent'});
 assert.ok((await (await fetch(root+path)).json()).scopes_supported.includes('icevent.todo.subtask.write'));
 for(const tokenScope of ['icevent.read',scope]){
  const r=await get(tokenScope);assert.equal(r.status,200);
  const names=(await r.json()).result.tools.map(t=>t.name);assert.ok(names.includes(name));assert.ok(!names.includes('icevent_private_change_assigned_todo_progress'));
 }
 for(const override of [{client_id:'other'},{resources:['calendar:999']},{resources:['calendar:682','calendar:999']}])assert.equal((await get(scope,override)).status,403);
 for(const mixed of [scope+' icevent.event.write',scope+' icevent.todo.comment.write','icevent.todo.subtask.write'])assert.equal((await get(mixed)).status,403);
});
