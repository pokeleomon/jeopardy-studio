import { readFile } from 'node:fs/promises';
import { startLocalServer } from './local-server.mjs';

await import('./build.mjs');
const { default: worker } = await import('../dist/server/index.js');
const profile = process.env.JEOPARDY_PREVIEW_PROFILE || 'first-draft';
if (!/^[a-z0-9-]{1,40}$/.test(profile)) throw new Error('Invalid preview profile.');
const { address } = await startLocalServer({
  worker,
  storage: new URL(`../.preview-data/${profile}/`, import.meta.url),
  schema: await readFile(new URL('../drizzle/0000_workspace.sql', import.meta.url), 'utf8'),
  port: Number(process.env.JEOPARDY_PREVIEW_PORT || 4173),
});
console.log(`Local preview: ${address}`);
