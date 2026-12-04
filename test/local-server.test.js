import assert from 'node:assert/strict';
import test from 'node:test';
import { localHealth, localRequestUrl } from '../scripts/local-server.mjs';

test('the loopback launcher can identify its own server before reopening a browser', async () => {
  const base = 'http://127.0.0.1:4176';
  const response = localHealth(new Request(`${base}/__jeopardy/health`), 'test-build');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-jeopardy-studio'), '1');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { app: 'Jeopardy Studio', build: 'test-build', pid: process.pid });
  assert.equal(localHealth(new Request(`${base}/`), 'test-build'), null);
  assert.equal(localHealth(new Request(`${base}/__jeopardy/health`, { method: 'POST' }), 'test-build').status, 405);
});

test('the local workspace accepts only the configured loopback host', () => {
  assert.equal(localRequestUrl('/api/workspace', '127.0.0.1:4176', 4176)?.href, 'http://127.0.0.1:4176/api/workspace');
  assert.equal(localRequestUrl('/api/workspace', 'localhost:4176', 4176)?.origin, 'http://localhost:4176');
  assert.equal(localRequestUrl('/api/workspace', 'example.test:4176', 4176), null);
  assert.equal(localRequestUrl('//example.test/api/workspace', '127.0.0.1:4176', 4176), null);
});
