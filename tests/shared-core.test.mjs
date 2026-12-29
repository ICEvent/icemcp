import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Principal } from '@icp-sdk/core/principal';
import { createToolServer } from '../dist/core/server.js';
import { createMcpServer, serialize, toText } from '../dist/createServer.js';

async function connect(t, server) {
  const [left,right] = InMemoryTransport.createLinkedPair();
  const client = new Client({name:'test',version:'1'});
  t.after(async()=>{ await client.close(); await server.close(); });
  await server.connect(right);
  await client.connect(left);
  return client;
}

test('concurrent adapters keep their identity, tools and callbacks',async t=>{
  await Promise.all(['one','two'].map(async name=>{
    const server=createToolServer({name,version:'1'},
      async()=>({tools:[{name,inputSchema:{type:'object'}}]}),
      async req=>({content:[{type:'text',text:name+req.params.arguments.value}]}));
    const client=await connect(t,server);
    assert.equal(client.getServerVersion().name,name);
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),[name]);
    assert.equal((await client.callTool({name,arguments:{value:7}})).content[0].text,name+'7');
  }));
});
test('calendar public server rejects private calls even when the name is known',async t=>{
  const client=await connect(t,createMcpServer(true));
  const names=(await client.listTools()).tools.map(t=>t.name).sort();
  assert.deepEqual(names,['icevent_get_public_event','icevent_get_registration_status','icevent_list_public_events']);
  assert.equal((await client.callTool({name:'icevent_private_get_todo',arguments:{}})).isError,true);
});
test('legacy IC serialization exports retain values and own keys',()=>{
  const value=JSON.parse('{"__proto__":{"x":1}}');
  assert.deepEqual(serialize(value),value);
  assert.deepEqual(JSON.parse(toText([1n,Principal.anonymous(),new Uint8Array([2]),undefined])),['1','2vxsx-fae',[2],null]);
});

test('bearer policy separates authentication from scope denial across applications',async()=>{
  const {generateKeyPair,exportJWK,SignJWT,createLocalJWKSet}=await import('jose');
  const {verifyBearer}=await import('../dist/core/oauth.js');
  const {privateKey,publicKey}=await generateKeyPair('ES256');
  const policy={issuer:'https://issuer.example',resource:'https://one.example/mcp',
    verify:createLocalJWKSet({keys:[await exportJWK(publicKey)]})};
  const token=await new SignJWT({scope:'one.read'}).setProtectedHeader({alg:'ES256',typ:'at+jwt'})
    .setSubject('user').setIssuer(policy.issuer).setAudience(policy.resource).setExpirationTime('5m').sign(privateKey);
  const bearer='Bearer '+token;
  assert.equal((await verifyBearer(bearer,policy,'one.read')).status,200);
  assert.equal((await verifyBearer(undefined,policy,'one.read')).status,401);
  assert.equal((await verifyBearer(bearer,{...policy,resource:'https://two.example/mcp'},'one.read')).status,401);
  assert.equal((await verifyBearer(bearer,policy,'two.read')).status,403);
});

test('post-only transport rejects unsupported methods before allocating a server',async t=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const {serveStateless}=await import('../dist/core/index.js');
  let created=0;
  const http=createServer((req,res)=>{
    req.body={jsonrpc:'2.0',id:1,method:'tools/list',params:{}};
    return serveStateless(req,res,()=>{
      const name='instance'+(++created);
      return createToolServer({name,version:'1'},
        async()=>({tools:[{name,inputSchema:{type:'object'}}]}),
        async()=>({content:[]}));
    },'post-only');
  });
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  t.after(()=>http.close());
  const url='http://127.0.0.1:'+http.address().port;
  for(const method of ['GET','DELETE']){
    const res=await fetch(url,{method});
    assert.equal(res.status,405);
    assert.equal(res.headers.get('allow'),'POST');
    await res.text();
  }
  assert.equal(created,0);
  const names=await Promise.all([1,2].map(async()=>{
    const res=await fetch(url,{method:'POST',headers:{
      'content-type':'application/json',accept:'application/json, text/event-stream'
    }});
    assert.equal(res.status,200);
    assert.equal(res.headers.get('mcp-session-id'),null);
    return (await res.json()).result.tools[0].name;
  }));
  assert.deepEqual(names.sort(),['instance1','instance2']);
});

test('failed server initialization closes the instance once',async()=>{
  const {EventEmitter}=await import('node:events');
  const {serveStateless}=await import('../dist/core/index.js');
  const res=new EventEmitter();
  let closed=0;
  await assert.rejects(serveStateless({method:'POST'},res,()=>({
    async connect(){throw Error('connect failed')},
    async close(){closed++}
  }),'post-only'),/connect failed/);
  res.emit('close');
  assert.equal(closed,1);
});

test('bearer policy rejects wrong issuer, expired tokens and unsupported proof binding',async()=>{
  const {generateKeyPair,exportJWK,SignJWT,createLocalJWKSet}=await import('jose');
  const {verifyBearer}=await import('../dist/core/index.js');
  const {privateKey,publicKey}=await generateKeyPair('ES256');
  const policy={issuer:'https://issuer.example',resource:'https://example.org/mcp',
    verify:createLocalJWKSet({keys:[await exportJWK(publicKey)]})};
  for(const [override,status] of [[{iss:'https://other.example'},401],[{exp:1},401],[{cnf:{}},403],[{scope:'app.read.extra'},403]]){
    const token=await new SignJWT({iss:policy.issuer,aud:policy.resource,sub:'user',
      exp:Math.floor(Date.now()/1000)+60,scope:'app.read',...override})
      .setProtectedHeader({alg:'ES256',typ:'at+jwt'}).sign(privateKey);
    assert.equal((await verifyBearer('Bearer '+token,policy,'app.read')).status,status);
  }
});
