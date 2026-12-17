import test from 'node:test';
import assert from 'node:assert/strict';
import {rematchDonorForOpenRequests} from './donorRematch.js';

const donor = {id: 'donor-private-id', role: 'donor', bloodGroup: 'O+', active: true, available: true, optIn: true, lastDonation: null, location: {coordinates: [77.595, 12.972], source: 'consented'}};
const request = {id: 'request-1', bloodGroup: 'O+', status: 'Donors notified', verified: true, location: {coordinates: [77.595, 12.972]}, escalation: {stage: 4, stopReason: null}};

test('consented eligible donor is re-evaluated within the request current radius', async () => {
  let input, claimed = 0, notified = 0;
  const summary = await rematchDonorForOpenRequests({donor, requests: [request], radiiKm: [5, 10, 25, 50], execute: async x => { input = x; return {matches: [{donorId: donor.id, distanceKm: 0.2}]}; }, claimMatch: async () => { claimed++; return true; }, notify: async () => { notified++; }});
  assert.equal(input.radiusKm, 50);
  assert.equal(input.requestId, request.id);
  assert.deepEqual(summary, {evaluated: 1, matched: 1, failures: []});
  assert.equal(claimed, 1);
  assert.equal(notified, 1);
});

test('ineligible, closed, incompatible, expired, or unconsented records are skipped', async () => {
  let executions = 0;
  const base = {donor, requests: [request], radiiKm: [5, 10, 25, 50], execute: async () => { executions++; return {matches: []}; }, claimMatch: async () => true, notify: async () => {}};
  await rematchDonorForOpenRequests({...base, donor: {...donor, optIn: false}});
  await rematchDonorForOpenRequests({...base, donor: {...donor, location: {...donor.location, source: 'demo'}}});
  await rematchDonorForOpenRequests({...base, requests: [{...request, status: 'Fulfilled'}]});
  await rematchDonorForOpenRequests({...base, requests: [{...request, bloodGroup: 'AB-'}]});
  assert.equal(executions, 0);
});

test('repeated and concurrent runs rely on atomic claim to prevent duplicate notification', async () => {
  const claimed = new Set();
  let notifications = 0;
  const run = () => rematchDonorForOpenRequests({donor, requests: [request], radiiKm: [5, 10, 25, 50], execute: async () => ({matches: [{donorId: donor.id, distanceKm: 0.2}]}), claimMatch: async r => {
    const key = `${r.id}:${donor.id}`;
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  }, notify: async () => { notifications++; }});
  const results = await Promise.all([run(), run(), run()]);
  assert.equal(results.reduce((sum, result) => sum + result.matched, 0), 1);
  assert.equal(notifications, 1);
});

test('failed matching is reported and does not claim a donor match', async () => {
  let claims = 0;
  const summary = await rematchDonorForOpenRequests({donor, requests: [request], radiiKm: [5, 10, 25, 50], execute: async () => { throw new Error('agent unavailable'); }, claimMatch: async () => { claims++; return true; }, notify: async () => {}});
  assert.equal(summary.matched, 0);
  assert.equal(claims, 0);
  assert.equal(summary.failures[0].error, 'agent unavailable');
});
