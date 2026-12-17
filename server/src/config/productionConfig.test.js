import test from 'node:test';
import assert from 'node:assert/strict';
import {productionConfigurationErrors} from './productionConfig.js';

const good = {
  DEMO_MODE: 'false',
  JWT_SECRET: 'a'.repeat(48),
  CORS_ORIGINS: 'https://app.example.org,https://www.example.org',
  MONGODB_URI: 'mongodb+srv://lifelink:secret@cluster.example.org/lifelink?retryWrites=true&w=majority'
};

test('production configuration accepts authenticated TLS MongoDB and exact HTTPS origins', () => {
  assert.deepEqual(productionConfigurationErrors(good), []);
});

test('production configuration rejects default secrets, insecure origins and unauthenticated local MongoDB', () => {
  const errors = productionConfigurationErrors({
    ...good,
    JWT_SECRET: 'demo-secret-change-me',
    CORS_ORIGINS: '*',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/lifelink'
  });
  assert.equal(errors.length, 5);
  assert.ok(errors.some(error => error.includes('JWT_SECRET')));
  assert.ok(errors.some(error => error.includes('CORS_ORIGINS')));
  assert.ok(errors.some(error => error.includes('TLS')));
  assert.ok(errors.some(error => error.includes('authentication')));
  assert.ok(errors.some(error => error.includes('loopback')));
});

test('demo mode keeps its local development defaults', () => {
  assert.deepEqual(productionConfigurationErrors({DEMO_MODE: 'true'}), []);
});
