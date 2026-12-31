import test from 'node:test';
import assert from 'node:assert/strict';
import {canLookupGrokConsent as lookup} from '../dist/http/src/grokConsent.js';
test('Grok lookup is limited to signed read tokens and approved channels',()=>{
 const p={client_id:'ice-dcr.example.signature',scope:'icevent.read',grok_consent_lookup:true};
 for(const origin of [undefined,'https://grok.com','https://console.x.ai'])assert.equal(lookup(p,origin),true);
 assert.equal(lookup(p,'https://grok.com.example'),false);
 for(const change of [{grok_consent_lookup:undefined},{scope:'icevent.todo.manage'},{client_id:'icevent-gemini'}])
  assert.equal(lookup({...p,...change}),false);
});
