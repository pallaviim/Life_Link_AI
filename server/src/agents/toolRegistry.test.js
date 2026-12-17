import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOL_SCHEMAS, validateToolCall } from './toolRegistry.js';

test('registry defines schemas for the actual tools exposed to agents', () => {
  assert.ok(TOOL_SCHEMAS.findNearbyDonors);
  assert.ok(TOOL_SCHEMAS.getOwnRequestProgress);
  assert.ok(TOOL_SCHEMAS.readAuthorizedDocument);
  assert.equal(validateToolCall('findNearbyDonors', [{ location: [77.6, 12.9], bloodGroup: 'O+', radiusKm: 10 }]), true);
});

test('registry rejects malformed coordinates, unsupported tools and unsafe document calls', () => {
  assert.throws(() => validateToolCall('findNearbyDonors', [{ location: [999, 12], bloodGroup: 'O+', radiusKm: 10 }]));
  assert.throws(() => validateToolCall('readAuthorizedDocument', [null]));
  assert.throws(() => validateToolCall('arbitraryCode', []));
});
