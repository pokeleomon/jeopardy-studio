import { readFile } from 'node:fs/promises';
import { sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startLocalServer } from './local-server.mjs';
import worker from './worker.mjs';

const folder = process.env.JEOPARDY_LOCAL_STORAGE;
if (!folder) throw new Error('The launcher did not specify a workspace folder.');

await startLocalServer({
  worker,
  storage: pathToFileURL(folder.endsWith(sep) ? folder : folder + sep),
  schema: await readFile(new URL('./workspace.sql', import.meta.url), 'utf8'),
  port: Number(process.env.JEOPARDY_LOCAL_PORT),
  build: process.env.JEOPARDY_LOCAL_BUILD,
});
