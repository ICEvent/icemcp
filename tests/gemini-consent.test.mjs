import test from 'node:test';
import assert from 'node:assert/strict';
import {canLookupGeminiConsent as lookup} from '../dist/http/src/geminiConsent.js';

test('Gemini requires verified lookup hint, read scope and server channel',()=>{
 const payload={client_id:'ice-dcr.example.signature',scope:'icevent.read',gemini_consent_lookup:true};
 assert.equal(lookup(payload,false),true);
 assert.equal(lookup(payload,true),false);
 for(const change of [{client_id:'icevent-grok'},{gemini_consent_lookup:undefined},{scope:'icevent.event.write'}])
  assert.equal(lookup({...payload,...change},false),false);
});
