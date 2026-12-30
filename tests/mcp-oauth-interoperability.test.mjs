import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {privateHandler} from '../dist/http/api/private-mcp.js';
import metadata from '../dist/http/api/private-metadata.js';

test('simulated Gemini/Grok/CIMD/DCR clients: real HTTP MCP initialize, list and scoped calendar read; no writes',async t=>{
 const origin='https://mcp.example',issuer='https://auth.example',audience=origin+'/mcp/private';
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 Object.assign(process.env,{ICEVENT_MCP_ORIGIN:origin,ICEVENT_OAUTH_ISSUER:issuer,
  ICEVENT_OAUTH_JWKS:JSON.stringify({keys:[await exportJWK(publicKey)]}),
  ICEVENT_BINDING_MODE:'iceauth',ICEAUTH_READ_SERVICE_KEY:'A'.repeat(43),ICEVENT_CALENDAR_POLICY:'selected',
  ICEVENT_EVENT_WRITE_ENABLED:'true',ICEVENT_TASK_WRITE_ENABLED:'true',ICEVENT_EVENT_WRITE_CLIENT_ID:'icevent-grok-build',
  ICEVENT_TASK_WRITE_CLIENT_ID:'icevent-gemini',ICEVENT_MCP_ALLOWED_ORIGINS:'https://grok.com,https://console.x.ai',ICEVENT_MCP_READ_ONLY_CLIENT_IDS:'https://client.example/oauth.json'});
 const nativeFetch=globalThis.fetch,reads=[];
 globalThis.fetch=async(url,options)=>{
  assert.equal(String(url),issuer+'/internal/read','Unexpected service/network request');
  const request=JSON.parse(options.body);
  assert.equal(request.operation,'calendars');
  reads.push(request);
  return Response.json({result:{items:[{id:'682',name:'Test calendar',role:'viewer'}],nextCursor:null}});
 };
 t.after(()=>{globalThis.fetch=nativeFetch});
 const handler=privateHandler(),server=createServer((req,res)=>req.url.startsWith('/.well-known')?metadata(req,res):handler(req,res));
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const root='http://127.0.0.1:'+server.address().port;
 const sign=(client_id,scope='icevent.read',aud=audience)=>new SignJWT({client_id,scope,grant_id:'A'.repeat(43),resources:['calendar:682']})
  .setIssuer(issuer).setSubject('simulated-principal').setAudience(aud).setExpirationTime('5m').setProtectedHeader({alg:'RS256',typ:'at+jwt'}).sign(privateKey);
 const invoke=(token,method,params={},origin)=>nativeFetch(root+'/mcp/private',{method:'POST',headers:{accept:'application/json, text/event-stream','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...(origin?{origin}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
 const missing=await invoke(null,'tools/list');assert.equal(missing.status,401);
 assert.match(missing.headers.get('www-authenticate'),/scope="icevent.read"/);
 const meta=await (await nativeFetch(root+'/.well-known/oauth-protected-resource/mcp/private')).json();
 assert.equal(meta.resource,audience);assert.deepEqual(meta.authorization_servers,[issuer]);
 for(const id of ['icevent-gemini','icevent-gemini-cli','icevent-grok-build','ice-dcr.example.signature','https://client.example/oauth.json']){
  const token=await sign(id);
  const init=await invoke(token,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:id,version:'test'}});
  assert.equal(init.status,200);assert.ok((await init.json()).result?.protocolVersion);
  const list=await invoke(token,'tools/list');assert.equal(list.status,200);
  const tools=(await list.json()).result.tools;
  assert.ok(tools.some(x=>x.name==='icevent_private_calendars'));
  assert.ok(!tools.some(x=>x.annotations?.readOnlyHint===false));
  const call=await invoke(token,'tools/call',{name:'icevent_private_calendars',arguments:{}});
  assert.equal(call.status,200);assert.match(JSON.stringify(await call.json()),/Test calendar/);
  const rejected=await invoke(await sign(id,'icevent.read icevent.event.write'),'tools/list');
  assert.equal(rejected.status,403);
  assert.equal((await invoke(await sign(id,'icevent.read',origin),'tools/list')).status,401);
 }
 assert.equal(reads.length,5);
 const preflight=await nativeFetch(root+'/mcp/private',{method:'OPTIONS',headers:{origin:'https://grok.com','access-control-request-method':'POST'}});
 assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://grok.com');
 assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
 const metaWeb=await nativeFetch(root+'/.well-known/oauth-protected-resource',{headers:{origin:'https://grok.com'}});
 assert.equal(metaWeb.status,200);assert.deepEqual((await metaWeb.json()).scopes_supported,['icevent.read','offline_access']);
 const webInit=await invoke(null,'initialize',{},'https://grok.com');assert.equal(webInit.status,401);assert.match(webInit.headers.get('www-authenticate'),/scope="icevent.read"$/);
 assert.equal((await invoke(null,'initialize',{},'https://grok.com.evil.example')).status,403);
 assert.equal((await invoke(await sign('chatgpt'),'tools/list',{},'https://grok.com')).status,403);
 assert.equal((await invoke(await sign('https://client.example/oauth.json'),'tools/list',{},'https://grok.com')).status,200);
 assert.equal((await nativeFetch(root+'/mcp/private',{headers:{origin:'https://grok.com',cookie:'test=1'}})).status,403);

});
