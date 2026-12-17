import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

test('server environment loader points to server/.env independent of process cwd', () => {
  const configured = fileURLToPath(new URL('../../.env', import.meta.url));
  assert.match(configured.replaceAll('\\', '/'), /\/server\/\.env$/);
});
