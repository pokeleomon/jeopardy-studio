import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build the launcher using Windows x64 Node.js.');
const project = fileURLToPath(new URL('../', import.meta.url));
const portable = process.argv.includes('--portable');
const target = portable
  ? join(project, 'dist', 'release', 'Jeopardy-Studio-Windows-x64.exe')
  : fileURLToPath(new URL('../../Jeopardy Studio.exe', import.meta.url));
const artifacts = join(project, 'dist', 'windows-launcher');
const compiler = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const workspaceFolder = join(project, '.preview-data', 'first-draft');

await import('./build.mjs');
await mkdir(artifacts, { recursive: true });
const files = new Map([
  ['windows-entry.mjs', join(project, 'scripts', 'windows-entry.mjs')],
  ['local-server.mjs', join(project, 'scripts', 'local-server.mjs')],
  ['worker.mjs', join(project, 'dist', 'server', 'index.js')],
  ['workspace.sql', join(project, 'drizzle', '0000_workspace.sql')],
  ['Node-LICENSE.txt', join(dirname(process.execPath), 'LICENSE')],
]);
if (!portable) {
  const workspacePath = join(artifacts, 'workspace-path');
  await writeFile(workspacePath, workspaceFolder);
}
const hash = createHash('sha256');
for (const [name, filename] of files) {
  const contents = await readFile(filename);
  hash.update(name).update(contents);
  await writeFile(join(artifacts, name), contents);
}
for await (const chunk of createReadStream(process.execPath)) hash.update(chunk);
const buildId = hash.digest('hex').slice(0, 24);
const nodeGzip = join(artifacts, 'node.exe.gz');
await pipeline(createReadStream(process.execPath), createGzip(), createWriteStream(nodeGzip));
await writeFile(join(artifacts, 'build-id'), buildId);

const binary = join(artifacts, 'Jeopardy Studio.exe');
const resources = [...files.keys(), 'node.exe.gz', 'build-id'];
if (!portable) resources.push('workspace-path');
const result = spawnSync(compiler, [
  '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/reference:System.Windows.Forms.dll',
  `/out:${binary}`, ...resources.map(name => `/resource:${join(artifacts, name)},${name}`),
  join(project, 'scripts', 'JeopardyLauncher.cs'),
], { stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Windows launcher compilation failed (${result.status}).`);

await mkdir(dirname(target), { recursive: true });
await rename(binary, target);
await unlink(nodeGzip);
console.log(`Windows launcher: ${target} (${((await stat(target)).size / 1024 ** 2).toFixed(1)} MiB)`);
