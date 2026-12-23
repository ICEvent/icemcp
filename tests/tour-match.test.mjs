import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchTourDraft} from '../dist/tourMatch.js';
const input={calendar:'1',code:' BC-01 ',arrival:'2027-05-10',departure:'2027-05-12'};
const candidate={id:'7',calendar:'1',code:'bc-01',arrival:input.arrival,departure:input.departure};
test('match normalized code and dates without selecting a record automatically',()=>{
 const r=matchTourDraft(input,[candidate],true);
 assert.equal(r.status,'review_candidates');
 assert.equal(r.matches[0].reason,'code_and_dates');
 assert.equal(r.requiresConfirmation,true);
});
test('same code with changed dates remains a candidate',()=>{
 assert.equal(matchTourDraft(input,[{...candidate,departure:'2027-05-14'}],true).matches[0].reason,'code');
});
test('same dates with different code require review',()=>{
 assert.equal(matchTourDraft(input,[{...candidate,code:'OTHER'}],true).matches[0].reason,'dates_only');
});
test('ignore other calendars',()=>{
 assert.deepEqual(matchTourDraft(input,[{...candidate,calendar:'2'}],true).matches,[]);
});
test('incomplete scans and missing code cannot establish no match',()=>{
 assert.equal(matchTourDraft(input,[],false).status,'inconclusive');
 assert.equal(matchTourDraft({...input,code:null},[],true).status,'inconclusive');
 assert.equal(matchTourDraft(input,[],true).status,'no_match_in_scan');
});
test('preserve multiple candidates and input data',()=>{
 const rows=[candidate,{...candidate,id:'8'}],before=structuredClone(rows);
 assert.equal(matchTourDraft(input,rows,false).matches.length,2);
 assert.deepEqual(rows,before);
});
