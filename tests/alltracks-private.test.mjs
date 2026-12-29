import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {generateKeyPair,exportJWK,SignJWT,createLocalJWKSet} from 'jose';
import {privateAllTracks} from '../dist/alltracks/private.js';

const {publicKey,privateKey}=await generateKeyPair('RS256');
const policy={issuer:'https://auth.example',resource:'https://tracks.example/mcp/private',clientId:'tracks',
  verify:createLocalJWKSet({keys:[await exportJWK(publicKey)]})};
const owner='rrkah-fqaaa-aaaaa-aaaaq-cai',other='ryjl3-tyaaa-aaaaa-aaaba-cai';
const sign=overrides=>new SignJWT({iss:policy.issuer,aud:policy.resource,sub:owner,client_id:'tracks',
  grant_id:'a'.repeat(43),resources:['alltracks:my-tracks'],scope:'alltracks.read',...overrides})
 .setProtectedHeader({alg:'RS256',typ:'at+jwt'}).setIssuedAt().setJti('test').setExpirationTime('5m').sign(privateKey);
async function setup(t){
 const ctx={calls:[],row:{id:'t',name:'walk',length:1,elevation:2,duration:3,isPublic:false,createdBy:owner,trackfile:'SECRET'}};
 const server=createServer(privateAllTracks({...policy,read:async(token,input)=>{
  ctx.calls.push([token,input]);return [ctx.row];
 }}));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>server.close());
 ctx.url='http://127.0.0.1:'+server.address().port;
 ctx.call=(token,args={},name='alltracks_my_tracks')=>fetch(ctx.url+'/mcp/private',{
  method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',
    ...(token?{authorization:'Bearer '+token}:{})},
  body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}})});
 return ctx;
}
test('private discovery only advertises AllTracks read access',async t=>{
 const c=await setup(t);
 const r=await c.call();
 assert.equal(r.status,401);
 assert.match(r.headers.get('www-authenticate'),/alltracks.read/);
 const metadata=await (await fetch(c.url+'/.well-known/oauth-protected-resource/mcp/private')).json();
 assert.deepEqual(metadata.scopes_supported,['alltracks.read']);
 assert.equal((await fetch(c.url+'/mcp/public')).status,404);
});
test('reject foreign grants before dispatch',async t=>{
 const c=await setup(t);
 for(const invalid of [{sub:'2vxsx-fae'},{aud:'https://wrong.example'},{client_id:'calendar'},
  {scope:'icevent.read'},{scope:'alltracks.read icevent.read'},{grant_id:''},{resources:['calendar:29']}]){
  assert.ok([401,403].includes((await c.call(await sign(invalid))).status));
 }
 assert.equal(c.calls.length,0);
});
test('client cannot provide identity, resource, or grant arguments',async t=>{
 const c=await setup(t),token=await sign({});
 for(const args of [{owner:other},{subject:other},{pageSize:26},{grant_id:'a'}]){
  assert.ok((await (await c.call(token,args)).json()).result.isError);
 }
 assert.equal(c.calls.length,0);
 const data=await (await c.call(token)).json();
 assert.deepEqual(c.calls,[[token,{page:0,pageSize:10}]]);
 assert.doesNotMatch(JSON.stringify(data),/SECRET|createdBy/);
 assert.equal(JSON.parse(data.result.content[0].text)[0].name,'walk');
});
test('mismatched owner or returned ID never discloses a track',async t=>{
 const c=await setup(t),token=await sign({});
 for(const args of [{id:'wrong'},{id:'t'}]){
  if(args.id==='t')c.row.createdBy=other;
  const r=await (await c.call(token,args,'alltracks_my_track')).json();
  assert.ok(r.result.isError);assert.doesNotMatch(JSON.stringify(r),/walk|SECRET/);
 }
});

test('gateway pins issuer, refuses redirects and keeps service credentials server-side',async t=>{
 const {privateAllTracksGateway}=await import('../dist/alltracks/private.js');
 const secret='s'.repeat(43),token=await sign({});
 let captured;
 const app=privateAllTracksGateway(policy,secret,async(url,options)=>{
  captured={url,options};
  return Response.json({detail:secret},{status:403});
 });
 const server=createServer(app);
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/mcp/private',{
  method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream'},
  body:JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'alltracks_my_tracks',arguments:{}}})});
 const body=await res.text();
 assert.equal(JSON.parse(body).result.isError,true);
 assert.ok(!body.includes(secret)&&!body.includes(token));
 assert.equal(captured.url,policy.issuer+'/alltracks/read');
 assert.equal(captured.options.redirect,'error');
 assert.equal(captured.options.headers['x-alltracks-service'],secret);
 assert.equal(captured.options.headers.authorization,'Bearer '+token);
});
