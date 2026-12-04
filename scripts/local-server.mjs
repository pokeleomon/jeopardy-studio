import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';

export function localHealth(request, build) {
  if (new URL(request.url).pathname !== '/__jeopardy/health') return null;
  const headers = { 'cache-control': 'no-store', 'x-jeopardy-studio': '1' };
  if (request.method === 'HEAD') return new Response(null, { headers });
  if (request.method !== 'GET') return new Response(null, { status: 405, headers });
  return Response.json({ app: 'Jeopardy Studio', build, pid: process.pid }, { headers });
}

export function localRequestUrl(target, host, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (port === 80) hosts.push('127.0.0.1', 'localhost');
  const hostname = host?.toLowerCase();
  if (!hosts.includes(hostname) || !target?.startsWith('/')) return null;
  const base = new URL(`http://${hostname}`);
  const url = new URL(target, base);
  return url.origin === base.origin ? url : null;
}

export async function startLocalServer({ worker, storage, schema, port, build = 'development' }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid preview port.');
  await mkdir(storage, { recursive: true });
  const database = new DatabaseSync(new URL('workspace.sqlite', storage));
  database.exec(schema);
  const DB = { prepare: query => ({ bind: (...args) => ({ first: async () => database.prepare(query).get(...args) ?? null }) }) };
  async function mediaMetadata(key) {
    const file = new URL(key, storage);
    try {
      const { size } = await stat(file);
      return { file, size, httpMetadata: JSON.parse(await readFile(new URL(`${key}.json`, storage), 'utf8')) };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  const BUCKET = {
    async put(key, bytes, { httpMetadata }) {
      const file = new URL(key, storage);
      await mkdir(new URL('./', file), { recursive: true });
      await writeFile(file, bytes);
      await writeFile(new URL(`${key}.json`, storage), JSON.stringify(httpMetadata));
    },
    head: mediaMetadata,
    async get(key, options) {
      const metadata = await mediaMetadata(key);
      if (!metadata) return null;
      const range = options?.range;
      const fileOptions = range ? { start: range.offset, end: range.offset + range.length - 1 } : undefined;
      return { ...metadata, body: Readable.toWeb(createReadStream(metadata.file, fileOptions)) };
    },
  };
  const address = `http://127.0.0.1:${port}`;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = localRequestUrl(incoming.url, incoming.headers.host, port);
      if (!url) { outgoing.writeHead(400).end('Use the local Jeopardy Studio address.'); return; }
      const headers = new Headers(incoming.headers);
      headers.set('oai-authenticated-user-id', 'local-preview');
      const body = ['GET', 'HEAD'].includes(incoming.method) ? null : Readable.toWeb(incoming);
      const request = new Request(url, { method: incoming.method, headers, body, duplex: 'half' });
      const response = localHealth(request, build) ?? await worker.fetch(request, { DB, BUCKET, PREVIEW: true });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) {
        const stream = Readable.fromWeb(response.body);
        stream.on('error', () => outgoing.destroy());
        stream.pipe(outgoing);
      } else outgoing.end();
    } catch (error) {
      console.error(error.message);
      if (outgoing.headersSent) outgoing.destroy();
      else outgoing.writeHead(500).end();
    }
  });
  server.once('close', () => database.close());
  await new Promise((resolve, reject) => {
    const fail = error => { database.close(); reject(error); };
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => { server.off('error', fail); resolve(); });
  });
  return { address, server };
}
