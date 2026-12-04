import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createGame } from '../web/model.js';
import { createHandler } from '../worker/index.js';

const origin = 'https://studio.example';
const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=', 'base64');

function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0000_workspace.sql', import.meta.url), 'utf8'));
  const files = new Map();
  const env = {
    DB: { prepare: query => ({ bind: (...args) => ({ first: async () => sqlite.prepare(query).get(...args) }) }) },
    BUCKET: {
      put: async (key, body, { httpMetadata }) => files.set(key, { body, httpMetadata, size: body.byteLength }),
      head: async key => files.get(key),
      get: async (key, options) => {
        const object = files.get(key);
        if (!object || !options?.range) return object;
        const { offset, length } = options.range;
        return { ...object, body: object.body.subarray(offset, offset + length) };
      },
    },
  };
  const worker = createHandler({});
  const request = (path, { owner = 'host', type, body, method = 'GET', from = origin, range } = {}) => {
    const headers = { origin: from };
    if (owner) headers['oai-authenticated-user-id'] = owner;
    if (type) headers['content-type'] = type;
    if (range) headers.range = range;
    return worker.fetch(new Request(origin + path, { headers, method, body }), env);
  };
  return { request, close: () => sqlite.close() };
}

test('workspace loads and saves per owner and a stale tab cannot overwrite it', async () => {
  const { request, close } = fixture();
  const game = createGame();
  const workspace = { activeId: game.id, games: [game], runs: {} };
  const write = revision => request('/api/workspace', { method: 'PUT', type: 'application/json', body: JSON.stringify({ revision, workspace }) });
  try {
    assert.equal((await request('/api/workspace', { owner: '' })).status, 401);
    assert.deepEqual(await (await write(0)).json(), { revision: 1 });
    assert.deepEqual(await (await request('/api/workspace')).json(), { revision: 1, workspace });
    assert.deepEqual(await (await write(1)).json(), { revision: 2 });
    assert.equal((await write(1)).status, 409);
    assert.equal((await write(0)).status, 409);
    assert.deepEqual(await (await request('/api/workspace', { owner: 'guest' })).json(), { revision: 0, workspace: null });
  } finally { close(); }
});

test('uploaded media retains its bytes and cannot be fetched by another owner', async () => {
  const { request, close } = fixture();
  const options = { method: 'POST', type: 'image/png', body: samplePng };
  try {
    assert.equal((await request('/api/media', { ...options, from: 'https://other.example' })).status, 403);
    assert.equal((await request('/api/media', { ...options, body: 'plain text' })).status, 415);
    const saved = await request('/api/media', options);
    assert.equal(saved.status, 201);
    const { url } = await saved.json();
    const loaded = await request(url);
    assert.equal(loaded.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await loaded.arrayBuffer()), samplePng);
    assert.equal((await request(url, { owner: 'guest' })).status, 404);
  } finally { close(); }
});

test('uploaded clips expose bounded ranges to an authorized player', async () => {
  const { request, close } = fixture();
  const wav = Buffer.from('524946460400000057415645666d7420', 'hex');
  try {
    const sent = await request('/api/media', { method: 'POST', type: 'audio/wav', body: wav });
    assert.equal(sent.status, 201);
    const { url } = await sent.json();
    const received = await request(url, { range: 'bytes=4-11' });
    assert.equal(received.status, 206);
    assert.equal(received.headers.get('content-range'), 'bytes 4-11/16');
    assert.deepEqual(Buffer.from(await received.arrayBuffer()), wav.subarray(4, 12));
    assert.equal((await request(url, { range: 'bytes=100-' })).status, 416);
    assert.equal((await request(url, { owner: 'guest', range: 'bytes=4-11' })).status, 404);
  } finally { close(); }
});
