import test from 'node:test';
import assert from 'node:assert/strict';
import {privateHandler} from '../dist/http/api/private-mcp.js';
test('initial challenge offers scoped choices without requiring a static calendar',async()=>{
 Object.assign(process.env,{ICEVENT_MCP_ORIGIN:'https://example.org',ICEVENT_OAUTH_ISSUER:'https://auth.example.org',ICEVENT_OAUTH_JWKS:'{"keys":[]}',ICEVENT_BINDING_MODE:'iceauth',ICEAUTH_READ_SERVICE_KEY:'A'.repeat(43),ICEVENT_CALENDAR_POLICY:'selected',ICEVENT_EVENT_WRITE_ENABLED:'true',ICEVENT_TASK_WRITE_ENABLED:'true',ICEVENT_EVENT_WRITE_CLIENT_ID:'mcp',ICEVENT_TASK_WRITE_CLIENT_ID:'mcp'});
 const headers={};
 const res={writeHead(code){this.statusCode=code;return this},setHeader:(k,v)=>headers[k]=v,end:()=>{}};
 await privateHandler()({method:'POST',headers:{}},res);
 assert.equal(res.statusCode,401);
 assert.match(headers['WWW-Authenticate'],/scope="icevent.read icevent.todo.manage icevent.event.write"/);
});

test('optional read-only discovery preserves old default and excludes configured third-party writes',async()=>{
 const old=process.env.ICEVENT_MCP_READ_ONLY_CHALLENGE;
 const auth=process.env.ICEVENT_EVENT_WRITE_CLIENT_ID;
 const task=process.env.ICEVENT_TASK_WRITE_CLIENT_ID;
 try{
  process.env.ICEVENT_MCP_READ_ONLY_CHALLENGE='true';
  const request=async(handler,req)=>{
   const headers={};let code,data;
   await handler(req,{setHeader:(k,v)=>headers[k]=v,writeHead:n=>code=n,end:v=>data=v});
   return {headers,code,data};
  };
  let r=await request(privateHandler(),{method:'POST',headers:{}});
  assert.equal(r.code,401);
  assert.match(r.headers['WWW-Authenticate'],/scope="icevent.read"$/);
  process.env.ICEVENT_EVENT_WRITE_CLIENT_ID='icevent-grok-build';
  process.env.ICEVENT_TASK_WRITE_CLIENT_ID='icevent-gemini-cli';
  r=await request(privateHandler(undefined,true),{method:'GET',headers:{}});
  assert.deepEqual(JSON.parse(r.data).scopes_supported,['icevent.read','offline_access']);
  r=await request(privateHandler(),{method:'POST',headers:{authorization:'Bearer invalid'}});
  assert.equal(r.code,401);assert.match(r.headers['WWW-Authenticate'],/error="invalid_token"/);
 }finally{
  if(old===undefined)delete process.env.ICEVENT_MCP_READ_ONLY_CHALLENGE;else process.env.ICEVENT_MCP_READ_ONLY_CHALLENGE=old;
  process.env.ICEVENT_EVENT_WRITE_CLIENT_ID=auth;process.env.ICEVENT_TASK_WRITE_CLIENT_ID=task;
 }
});
