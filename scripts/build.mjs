import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const base = new URL('../', import.meta.url);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', txt: 'text/plain', ttf: 'font/ttf' };
const assets = {};
for (const name of await readdir(new URL('web/', base))) {
  const extension = name.split('.').at(-1);
  const type = types[extension];
  if (!type) continue;
  const file = new URL(`web/${name}`, base);
  assets[name === 'index.html' ? '/' : `/${name}`] = extension === 'ttf'
    ? { type, base64: await readFile(file, 'base64') }
    : { type: `${type}; charset=utf-8`, body: await readFile(file, 'utf8') };
}
const server = new URL('dist/server/', base);
const manifest = new URL('dist/.openai/', base);
await Promise.all([mkdir(server, { recursive: true }), mkdir(manifest, { recursive: true })]);
await Promise.all([
  writeFile(new URL('index.js', server), `${await readFile(new URL('worker/index.js', base), 'utf8')}\nexport default createHandler(${JSON.stringify(assets)});\n`),
  copyFile(new URL('.openai/hosting.json', base), new URL('hosting.json', manifest)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return rm(new URL('hosting.json', manifest), { force: true });
  }),
]);
console.log(`Built Jeopardy Studio with ${Object.keys(assets).length} browser assets.`);
