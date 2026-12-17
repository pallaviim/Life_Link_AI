import test from 'node:test';
import assert from 'node:assert/strict';
import { createConversationManager } from './conversationManager.js';

test('collects missing request fields across turns and requires explicit confirmation', async () => {
  let id=0; const manager=createConversationManager({makeId:()=>`action-${++id}`});
  assert.equal((await manager.beginRequest('u1','I need blood urgently')).awaiting,'bloodGroup');
  assert.equal((await manager.advance('u1','O+')).awaiting,'city');
  assert.equal((await manager.advance('u1','Bengaluru')).awaiting,'units');
  assert.equal((await manager.advance('u1','2 units')).awaiting,'hospital');
  const summary=await manager.advance('u1','City Care Hospital');
  assert.equal(summary.awaitingConfirmation,true);
  assert.match(summary.reply,/O\+.*2 unit\(s\).*City Care Hospital.*Bengaluru/);
  const action=await manager.advance('u1','yes submit');
  assert.equal(action.kind,'confirm');
  assert.equal(action.action,'create');
  await manager.complete('u1',action.id,{action:'create',requestId:'LL-2026-1001',status:'Pending verification'});
  assert.equal((await manager.advance('u1','yes')).kind,'repeat-result');
});

test('rejects pending creation and confirms cancellation before returning an action', async () => {
  const manager=createConversationManager({makeId:()=> 'action'});
  await manager.beginRequest('u1','Create a request for O+ in Bengaluru, 2 units at City Care Hospital');
  assert.equal((await manager.advance('u1','no')).kind,'reply');
  assert.equal(await manager.advance('u1','yes'),null);
  await manager.beginCancel('u1',{id:'LL-2026-1002',status:'Pending verification'});
  assert.equal((await manager.advance('u1','maybe')).kind,'reply');
  const action=await manager.advance('u1','yes');
  assert.equal(action.action,'cancel');
  assert.equal(action.draft.requestId,'LL-2026-1002');
});

test('expires stale conversations and does not guess invalid values', async () => {
  let time=10;const manager=createConversationManager({now:()=>time,makeId:()=> 'action'});
  await manager.beginRequest('u1','Create a blood request');
  assert.equal((await manager.advance('u1','C+')).awaiting,'bloodGroup');
  time+=16*60*1000;
  assert.equal(await manager.advance('u1','yes'),null);
});

test('reset clears only the selected user’s server-side draft',async()=>{const manager=createConversationManager({makeId:()=> 'action'});await manager.beginRequest('u1','I need blood urgently');await manager.beginRequest('u2','I need blood urgently');await manager.clear('u1');assert.equal(await manager.advance('u1','O+'),null);assert.equal((await manager.advance('u2','O+')).awaiting,'city')});
