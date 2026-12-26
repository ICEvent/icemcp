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
