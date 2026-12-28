import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {eventDetailTool,eventWriteTools} from '../dist/eventTools.js';
const calendar='682',id='19';
const create=()=>({calendar,requestId:randomUUID(),values:{title:'Test',start:'1798000000',end:'1798003600',tz:'America/Vancouver'}});
const request=(operation)=>operation==='create_event'?create():operation==='update_event'?{calendar,id,expectedRevision:'a'.repeat(64),requestId:randomUUID(),values:{title:'Changed'}}:{calendar,id,expectedRevision:'a'.repeat(64),requestId:randomUUID(),confirmDelete:true};
async function use({allowEventWrite=false,publicOnly=false,eventWriteCalendar,eventWriteChallenge}={},fn){
 const requests=[];
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'test.token',resources:['calendar:'+calendar],allowEventWrite,eventWriteCalendar,eventWriteChallenge,fetcher:async(url,opts)=>{requests.push({url,body:JSON.parse(opts.body)});return Response.json({result:{status:'accepted'}})}});
 const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);await fn(client,requests)}finally{await client.close();await server.close()}
}
test('read-only grant gets Event detail but cannot discover or call create/update/delete',async()=>{
 await use({},async(client,calls)=>{
  const tools=(await client.listTools()).tools;
  assert.ok(tools.some(t=>t.name===eventDetailTool.name));
  const detail=await client.callTool({name:eventDetailTool.name,arguments:{calendar,id}});assert.notEqual(detail.isError,true);
  assert.deepEqual(calls,[{url:'https://auth.example/internal/read',body:{calendar,operation:'get_event',input:{id}}}]);
  for(const tool of eventWriteTools){assert.ok(!tools.some(t=>t.name===tool.name));assert.equal((await client.callTool({name:tool.name,arguments:request(tool.name.slice('icevent_private_'.length))})).isError,true);}
  assert.equal(calls.length,1);
 });
});
test('eligible read token discovers write schemas and prompts consent without any mutation',async()=>{
 const challenge='Bearer resource_metadata="https://mcp.example/.well-known/oauth-protected-resource/mcp/private", scope="icevent.read icevent.event.write", error="insufficient_scope", error_description="Event write consent required"';
 await use({eventWriteCalendar:calendar,eventWriteChallenge:challenge},async(client,calls)=>{
  const tools=(await client.listTools()).tools;
  for(const tool of eventWriteTools){
   const visible=tools.find(t=>t.name===tool.name);assert.ok(visible);
   assert.deepEqual(visible._meta.securitySchemes,[{type:'oauth2',scopes:['icevent.read','icevent.event.write']}]);
   const args=request(tool.name.slice('icevent_private_'.length));
   const r=await client.callTool({name:tool.name,arguments:args});
   assert.equal(r.isError,true);assert.deepEqual(r._meta['mcp/www_authenticate'],[challenge]);
   const other=await client.callTool({name:tool.name,arguments:{...args,calendar:'999'}});
   assert.equal(other.isError,true);assert.equal(other._meta?.['mcp/www_authenticate'],undefined);
  }
  assert.equal(calls.length,0);
 });
});
test('explicit write marker exposes only scoped event writes to separate fixed ICEAuth endpoint',async()=>{
 await use({allowEventWrite:true},async(client,calls)=>{
  const tools=(await client.listTools()).tools;
  for(const tool of eventWriteTools){
   assert.ok(tools.some(t=>t.name===tool.name));assert.equal(tool.annotations.readOnlyHint,false);
   const operation=tool.name.slice('icevent_private_'.length),args=request(operation);
   const r=await client.callTool({name:tool.name,arguments:args});assert.notEqual(r.isError,true);
   const {calendar,...input}=args;assert.deepEqual(calls.at(-1),{url:'https://auth.example/internal/event-write',body:{calendar,operation,input}});
   assert.equal((await client.callTool({name:tool.name,arguments:{...args,calendar:'999'}})).isError,true);
  }
  assert.equal(calls.length,3);
  for(const args of [{...create(),values:{...create().values,ispublic:true}},{...create(),identity:'x'}])
   assert.equal((await client.callTool({name:'icevent_private_create_event',arguments:args})).isError,true);
  const d=request('delete_event');assert.equal((await client.callTool({name:'icevent_private_delete_event',arguments:{...d,confirmDelete:false}})).isError,true);
  assert.equal(calls.length,3);
  assert.equal((await client.callTool({name:'icevent_private_propose_tour_v1',arguments:{}})).isError,true);
 });
});
test('public MCP cannot expose any private Event tools even with write marker',async()=>{
 await use({allowEventWrite:true,publicOnly:true},async(client,calls)=>{
  const tools=(await client.listTools()).tools;
  for(const tool of [eventDetailTool,...eventWriteTools])assert.ok(!tools.some(t=>t.name===tool.name));
  assert.equal((await client.callTool({name:'icevent_private_create_event',arguments:create()})).isError,true);assert.equal(calls.length,0);
 });
});

import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {privateHandler} from '../dist/http/api/private-mcp.js';
import metadata from '../dist/http/api/private-metadata.js';
test('private HTTP ingress requires opt-in and exactly signed combined event-write scope',async t=>{
 const origin='https://mcp.example',issuer='https://auth.example';
 const {publicKey,privateKey}=await generateKeyPair('RS256');
 const env={ICEVENT_BINDING_MODE:'iceauth',ICEVENT_MCP_ORIGIN:origin,ICEVENT_OAUTH_ISSUER:issuer,ICEVENT_OAUTH_JWKS:JSON.stringify({keys:[await exportJWK(publicKey)]}),ICEAUTH_READ_SERVICE_KEY:randomBytes(32).toString('base64url')};
 const save=Object.fromEntries([...Object.keys(env),'ICEVENT_EVENT_WRITE_ENABLED','ICEVENT_EVENT_WRITE_CALENDAR','ICEVENT_EVENT_WRITE_CLIENT_ID'].map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);delete process.env.ICEVENT_EVENT_WRITE_ENABLED;
 const handler=privateHandler(),server=createServer((req,res)=>req.url.startsWith('/.well-known')?metadata(req,res):handler(req,res));
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();for(const [k,v] of Object.entries(save))v===undefined?delete process.env[k]:process.env[k]=v});
 const root='http://127.0.0.1:'+server.address().port;
 const sign=(scope,overrides={})=>new SignJWT({iss:issuer,aud:origin+'/mcp/private',sub:'user',scope,grant_id:'a'.repeat(43),client_id:'agent',resources:['calendar:'+calendar],exp:Math.floor(Date.now()/1000)+300,...overrides}).setProtectedHeader({alg:'RS256',typ:'at+jwt'}).sign(privateKey);
 async function list(scope,overrides){return fetch(root+'/mcp/private',{method:'POST',headers:{authorization:'Bearer '+await sign(scope,overrides),accept:'application/json, text/event-stream','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})})}
 const write='icevent.read icevent.event.write';
 assert.equal((await list(write)).status,403);
 const path='/.well-known/oauth-protected-resource/mcp/private';
 assert.deepEqual((await (await fetch(root+path)).json()).scopes_supported,['icevent.read','offline_access']);
 process.env.ICEVENT_EVENT_WRITE_ENABLED='true';
 assert.deepEqual((await (await fetch(root+path)).json()).scopes_supported,['icevent.read','offline_access']);
 process.env.ICEVENT_EVENT_WRITE_CALENDAR=calendar;process.env.ICEVENT_EVENT_WRITE_CLIENT_ID='agent';
 assert.deepEqual((await (await fetch(root+path)).json()).scopes_supported,['icevent.read','offline_access','icevent.event.write']);
 const r=await list('icevent.read');assert.equal(r.status,200);
 const readNames=(await r.json()).result.tools.map(t=>t.name);
 assert.ok(readNames.includes(eventDetailTool.name));assert.ok(readNames.includes('icevent_private_create_event'));
 const otherClient=await list('icevent.read',{client_id:'other'});assert.ok(!(await otherClient.json()).result.tools.some(t=>t.name==='icevent_private_create_event'));
 const otherCalendar=await list('icevent.read',{resources:['calendar:999']});assert.ok(!(await otherCalendar.json()).result.tools.some(t=>t.name==='icevent_private_create_event'));
 assert.equal((await list(write,{client_id:'other'})).status,403);
 assert.equal((await list(write,{resources:['calendar:'+calendar,'calendar:999']})).status,403);
 const w=await list(write);assert.equal(w.status,200);
 const writeNames=(await w.json()).result.tools.map(t=>t.name);
 for(const tool of eventWriteTools)assert.ok(writeNames.includes(tool.name));
 for(const scope of ['icevent.event.write',write+' icevent.approve','icevent.read icevent.read'])assert.equal((await list(scope)).status,403);
});
