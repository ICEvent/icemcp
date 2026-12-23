import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import assert from 'node:assert/strict';
const issuer='https://iceauth-test.vercel.app';
const resource='https://icemcp-private.vercel.app/mcp/private';
const redirect='http://127.0.0.1:8765/callback';
const client_id='icemcp-cli-test';
const calendar=process.argv[2];
if(!/^[1-9][0-9]{0,19}$/.test(calendar??'')){console.error('Usage: node scripts/test-private-e2e.mjs CALENDAR_ID');process.exit(1)}
const state=randomBytes(32).toString('base64url'), verifier=randomBytes(32).toString('base64url');
const params=new URLSearchParams({client_id,redirect_uri:redirect,resource,response_type:'code',scope:'icevent.read',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
let server,client, timer,stage='OAuth callback';
try{
 const code=await new Promise((resolve,reject)=>{
  server=createServer((req,res)=>{
   const u=new URL(req.url,redirect);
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
 stage='Tool discovery';
 const expected=['calendar_events','tour_v1','tours_v2','tour_v2','activities','appointments'].map(n=>'icevent_private_'+n).sort();
 assert.deepEqual((await client.listTools()).tools.map(t=>t.name).sort(),expected);
 console.log('PASS exactly six tools');
 const read=async(name,args)=>{
  stage=name;
  const r=await client.callTool({name:'icevent_private_'+name,arguments:{calendar,...args}});
  assert(!r.isError);console.log('PASS '+name);return r;
 };
 const now=Math.floor(Date.now()/1000);
 await read('calendar_events',{start:String(now-30*86400),end:String(now+30*86400)});
 await read('tours_v2',{limit:'5'});
 await read('activities',{limit:'5'});
 await read('appointments',{limit:'5'});
 stage='Unauthorized calendar';
 const denied=await client.callTool({name:'icevent_private_activities',arguments:{calendar:calendar==='1'?'2':'1',limit:'1'}});
 assert.equal(denied.isError,true);console.log('PASS unauthorized calendar rejected');
 console.log('SKIP tour detail, revocation and expiry: separate fixtures required');
}catch{console.error('FAIL '+stage);process.exitCode=1}
finally{clearTimeout(timer);server?.close();await client?.close()}
