import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { privateHandler } from "../dist/http/api/private-mcp.js";
import metadata from "../dist/http/api/private-metadata.js";
import { privateReader } from "../dist/http/src/private.js";

test("OAuth resource discovery, rejection and concurrent principal isolation", async t => {
  const origin = "https://example.org", issuer = "https://issuer.example.org";
  const audience = origin + "/mcp/private";
  const keys = await generateKeyPair("ES256");
  const ids = [Ed25519KeyIdentity.generate(),Ed25519KeyIdentity.generate()];
  Object.assign(process.env,{
    ICEVENT_MCP_ORIGIN:origin, ICEVENT_OAUTH_ISSUER:issuer,
    ICEVENT_OAUTH_JWKS:JSON.stringify({keys:[await exportJWK(keys.publicKey)]}),
    ICEVENT_OAUTH_BINDINGS:JSON.stringify(ids.map((id,i)=>({
      sub:String(i),calendars:[String(i+1)],identity:JSON.stringify(id)
    })))
  });
  const sign = (sub, overrides={}, key=keys.privateKey) =>
    new SignJWT({iss:issuer,sub,aud:audience,scope:"icevent.read",exp:Math.floor(Date.now()/1000)+300,...overrides})
      .setProtectedHeader({alg:"ES256",typ:"at+jwt"}).sign(key);
  const handler = privateHandler((allowed, identity) => privateReader(allowed,{
    getTour:async id=>[{id,calendar:BigInt(allowed[0]),principal:identity.getPrincipal().toText()}],
    getItineries:async()=>[]
  },{}));
  const server = createServer((req,res)=>req.url.startsWith("/.well-known")?metadata(req,res):handler(req,res));
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const root = "http://127.0.0.1:"+server.address().port;
  const call = (token,calendar="1")=>fetch(root+"/mcp/private",{method:"POST",headers:{
    Accept:"application/json, text/event-stream","Content-Type":"application/json",
    ...(token?{Authorization:"Bearer "+token}:{})
  },body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{
    name:"icevent_private_tour_v1",arguments:{calendar,id:"7"}
  }})});
  const missing = await call();
  assert.equal(missing.status,401);
  assert.match(missing.headers.get("www-authenticate"),/resource_metadata/);
  const meta = await fetch(root+"/.well-known/oauth-protected-resource/mcp/private");
  assert.equal((await meta.json()).resource,audience);
  for (const override of [{exp:1},{aud:origin},{iss:origin}])
    assert.equal((await call(await sign("0",override))).status,401);
  assert.equal((await call(await sign("0",{},(await generateKeyPair("ES256")).privateKey))).status,401);
  assert.equal((await call(await sign("0",{scope:"other"}))).status,403);
  assert.equal((await call(await sign("unknown"))).status,403);
  await Promise.all(ids.map(async (id,i)=>{
    const token = await sign(String(i));
    const response = await call(token,String(i+1));
    assert.equal(response.status,200);
    assert.ok((await response.text()).includes(id.getPrincipal().toText()));
    assert.match(await (await call(token,String(2-i))).text(),/"isError":true/);
  }));
  Object.assign(process.env,{ICEVENT_BINDING_MODE:"ii",ICEVENT_BINDING_CLIENT:"browser",
    ICEVENT_BINDING_KEY:Buffer.alloc(32,1).toString("base64url")});
  const manage = privateHandler(undefined,false,true);
  async function status(claims,from=origin) {
    let code = 200;
    const authorization = "Bearer "+await sign("0",claims);
    await manage({method:"POST",headers:{authorization,origin:from},body:{action:"invalid"}},
      {setHeader(){},writeHead(n){code=n;},end(){}});
    return code;
  }
  assert.equal(await status({client_id:"browser"}),403);
  assert.equal(await status({scope:"icevent.bind",client_id:"agent"}),403);
  const browser = {scope:"icevent.bind",client_id:"browser"};
  assert.equal(await status(browser,"https://other.example"),403);
  assert.equal(await status(browser),403);
  assert.equal(await status({...browser,resources:["calendar:*"]}),403);
  assert.equal(await status({...browser,resources:["calendar:682"]}),400);
  assert.equal((await call(await sign("0",browser))).status,403);
  process.env.MCP_PUBLIC_ONLY="true";
  assert.equal((await call(await sign("0"))).status,404);
});
