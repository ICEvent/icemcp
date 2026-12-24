import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import assert from 'node:assert/strict';
import {checkAgentTools,parseAgentSmokeArgs} from './check-agent-tools.mjs';
const issuer='https://iceauth-test.vercel.app';
const resource='https://icemcp-private.vercel.app/mcp/private';
const redirect='http://127.0.0.1:8765/callback';
const client_id='icemcp-cli-test';
const calendar=process.argv[2];
const expiryTest=process.argv.includes('--expiry');
const revokeTest=process.argv.includes('--revoke');
if(expiryTest&&revokeTest){console.error('Run expiry and revocation separately');process.exit(1)}
const nat=v=>typeof v==='string'&&/^(0|[1-9][0-9]*)$/.test(v);
const row=(v,id)=>{assert(v&&nat(v.id)&&v.calendar===calendar);if(id!==undefined)assert.equal(v.id,id);};
if(!/^[1-9][0-9]{0,19}$/.test(calendar??'')){console.error('Usage: node scripts/test-private-e2e.mjs CALENDAR_ID [--tour-id=EVENT_ID] [--draft-file=PATH] [--expiry|--revoke]');process.exit(1)}
let agentOptions;
try{agentOptions=parseAgentSmokeArgs(process.argv.slice(3))}
catch{console.error('Invalid agent smoke options or draft file');process.exit(1)}
const state=randomBytes(32).toString('base64url'), verifier=randomBytes(32).toString('base64url');
const params=new URLSearchParams({client_id,redirect_uri:redirect,resource,response_type:'code',scope:'icevent.read',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
let server,client, timer,stage='OAuth callback';
try{
 const code=await new Promise((resolve,reject)=>{
  server=createServer((req,res)=>{
   let u;try{u=new URL(req.url,redirect)}catch{res.writeHead(400);res.end('Invalid callback');return}
   res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
   if(req.method!=='GET'||req.headers.host!=='127.0.0.1:8765'||u.pathname!=='/callback'||u.searchParams.getAll('state').length!==1||u.searchParams.get('state')!==state){res.writeHead(400);res.end('Invalid callback');return}
   const codes=u.searchParams.getAll('code');
   if(codes.length!==1||!codes[0]||u.searchParams.has('error')){res.end('Authorization failed');reject(Error());return}
   res.end('Authorization received. Return to terminal.');resolve(codes[0]);
  });
  server.on('error',reject);
  server.listen(8765,'127.0.0.1',()=>console.log('Open this authorization URL in your browser:\n'+issuer+'/authorize?'+params));
  timer=setTimeout(()=>reject(Error()),300000);
 });
 clearTimeout(timer);server.close();
 stage='Token exchange';
 const response=await fetch(issuer+'/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),body:new URLSearchParams({grant_type:'authorization_code',client_id,redirect_uri:redirect,resource,code,code_verifier:verifier})});
 assert(response.ok);
 const {access_token,token_type}=await response.json();
 assert.equal(token_type.toLowerCase(),'bearer');
 stage='JWT verification';
 const {payload}=await jwtVerify(access_token,createRemoteJWKSet(new URL(issuer+'/.well-known/jwks.json')),{issuer,audience:resource,algorithms:['RS256'],typ:'at+jwt',requiredClaims:['exp','iat','sub','grant_id','resources','client_id']});
 assert.equal(payload.client_id,client_id);assert.equal(payload.scope,'icevent.read');assert.deepEqual(payload.resources,['calendar:'+calendar]);
 console.log('PASS OAuth and JWT');
 stage='MCP initialize';
 client=new Client({name:'icemcp-cli-test',version:'1.0.0'});
 await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+access_token}}}));
 console.log('PASS MCP initialize');
 stage='Agent tool smoke checks';
 await checkAgentTools(client,{calendar,...agentOptions});
 const read=async(name,args)=>{
  stage=name;
  const r=await client.callTool({name:'icevent_private_'+name,arguments:name==='calendars'?args:{calendar,...args}});
  assert(!r.isError);assert.equal(r.content.length,1);assert.equal(r.content[0].type,'text');return JSON.parse(r.content[0].text);
 };
 const discovered=await read('calendars',{});
 assert(Array.isArray(discovered.items)&&discovered.items.length===1);
 assert.equal(discovered.items[0].id,calendar);
 assert(typeof discovered.items[0].name==='string'&&['viewer','editor','admin'].includes(discovered.items[0].role));
 assert.equal(discovered.nextCursor,null);
 console.log('PASS authorized calendar discovery');
 const now=Math.floor(Date.now()/1000);
 const events=await read('calendar_events',{start:String(now-30*86400),end:String(now+30*86400)});
 assert(Array.isArray(events));for(const e of events){row(e);assert(nat(e.start)&&nat(e.end)&&typeof e.title==='string'&&typeof e.tz==='string'&&typeof e.ispublic==='boolean');assert(e.etype&&Object.keys(e.etype).length===1&&['common','activity','appointment','schedule','itinerary'].includes(Object.keys(e.etype)[0]));}
 console.log('PASS calendar_events ('+events.length+' rows)');
 const tours=await read('tours_v2',{limit:'5'});
 assert(Array.isArray(tours)&&tours.length<=5);for(const t of tours){row(t);assert(typeof t.title==='string'&&typeof t.code==='string');}
 console.log('PASS tours_v2 ('+tours.length+' rows)');
 for(const name of ['activities','appointments']){
  const page=await read(name,{limit:'5'});assert(Array.isArray(page.items)&&page.items.length<=5);assert(page.nextCursor===null||nat(page.nextCursor));for(const item of page.items){row(item);assert(typeof item.title==='string');}
  console.log('PASS '+name+' ('+page.items.length+' rows)');
 }
 const legacy=events.find(e=>Object.hasOwn(e.etype,'itinerary'));
 if(legacy){const detail=await read('tour_v1',{id:legacy.id});row(detail.overview,legacy.id);assert(Array.isArray(detail.itinerary));for(const day of detail.itinerary){assert(nat(day.id)&&nat(day.day)&&['from','via','to'].every(k=>typeof day[k]==='string'));}console.log('PASS tour_v1 detail');}else console.log('SKIP tour_v1 detail: no itinerary candidate');
 if(tours.length){const detail=await read('tour_v2',{id:tours[0].id});row(detail,tours[0].id);assert(typeof detail.title==='string');console.log('PASS tour_v2 detail');}else console.log('SKIP tour_v2 detail: no fixture');
 stage='Unauthorized calendar';
 const denied=await client.callTool({name:'icevent_private_activities',arguments:{calendar:calendar==='1'?'2':'1',limit:'1'}});
 assert.equal(denied.isError,true);console.log('PASS unauthorized calendar rejected');
 stage='Hidden tool';
 const hidden=await client.callTool({name:'icevent_private_nonexistent',arguments:{calendar}});
 assert.equal(hidden.isError,true);console.log('PASS hidden tool rejected');
 if(expiryTest){
  stage='Token expiry';
  const wait=Math.max(0,payload.exp*1000-Date.now()+2000);
  assert(wait<=302000);console.log('Waiting for token expiry (seconds): '+Math.ceil(wait/1000));
  await new Promise(resolve=>setTimeout(resolve,wait));
  const expired=await fetch(resource,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{authorization:'Bearer '+access_token,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'icevent_private_activities',arguments:{calendar,limit:'1'}}})});
  assert.equal(expired.status,401);console.log('PASS expired token rejected');
 }else console.log('SKIP expiry: use --expiry');
 if(revokeTest){
  stage='Revocation baseline';
  const args={calendar,limit:'1'};
  const baseline=await client.callTool({name:'icevent_private_activities',arguments:args});
  assert(!baseline.isError);assert(payload.exp*1000-Date.now()>60000);
  stage='Grant revocation';
  const revoked=await fetch(issuer+'/revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{authorization:'Bearer '+access_token}});
  assert.equal(revoked.status,204);console.log('PASS grant revoked');
  stage='Revoked token read';
  const after=await client.callTool({name:'icevent_private_activities',arguments:args});
  assert.equal(after.isError,true);
  assert.equal((await client.callTool({name:'icevent_private_calendars',arguments:{}})).isError,true);
  await jwtVerify(access_token,createRemoteJWKSet(new URL(issuer+'/.well-known/jwks.json')),{issuer,audience:resource,algorithms:['RS256'],typ:'at+jwt'});
  assert(Date.now()<payload.exp*1000);
  console.log('PASS revoked grant rejects still-valid JWT');
 }else console.log('SKIP revocation: use --revoke');
}catch{console.error('FAIL '+stage);process.exitCode=1}
finally{clearTimeout(timer);server?.close();await client?.close()}
