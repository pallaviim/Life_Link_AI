import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicIntent, validateIntent, isCreateRequestIntent } from './intentRouter.js';

test('routes natural donor and radius requests with validated parameters', () => {
  assert.deepEqual(deterministicIntent('Find O+ blood donors near me within 10 kilometres'), {
    agentId: 'donor-matching', task: 'match-donors', params: { bloodGroup: 'O+', radiusKm: 10 }
  });
  assert.equal(deterministicIntent('Find blood donors near me').agentId, 'lifebot');
});

test('routes request status, prediction, document and contextual questions', () => {
  assert.equal(deterministicIntent('Show my emergency request status').task, 'read-request-status');
  assert.deepEqual(deterministicIntent('Cancel my request LL-2026-1001'),{agentId:'emergency-coordination',task:'cancel-blood-request',params:{requestId:'LL-2026-1001'}});
  assert.equal(isCreateRequestIntent('I need O+ blood urgently'),true);
  assert.equal(isCreateRequestIntent('Find O+ donors near me'),false);
  assert.deepEqual(deterministicIntent('Predict blood demand in Bengaluru').params, { periodDays: 30, region: 'Bengaluru' });
  assert.deepEqual(deterministicIntent('Check document doc-123abc').params, { documentId: 'doc-123abc' });
  assert.equal(deterministicIntent('Explain my donation history').agentId, 'lifebot');
});

test('rejects unsupported pairs and unsafe or invalid parameters', () => {
  assert.equal(validateIntent({ agentId: 'shell', task: 'execute', params: {} }), null);
  assert.equal(validateIntent({ agentId: 'donor-matching', task: 'match-donors', params: { bloodGroup: 'X+', radiusKm: 10 } }), null);
  assert.equal(validateIntent({ agentId: 'blood-prediction', task: 'predict-demand', params: { periodDays: 999 } }), null);
});
