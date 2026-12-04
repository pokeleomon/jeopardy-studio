const MEDIA_LIMIT = 10 * 1024 * 1024;
const CLIP_LIMIT = 32 * 1024 * 1024;
const mediaTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm', 'video/mp4', 'video/webm']);
const WORKSPACE_LIMIT = 2 * 1024 * 1024;
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https:; media-src 'self' https:; connect-src 'self' https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; object-src 'none'; base-uri 'none'; form-action 'self'";
const sourceHeaders = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const privateHeaders = { ...sourceHeaders, 'cache-control': 'private, no-store' };
const json = (value, status = 200) => Response.json(value, { status, headers: privateHeaders });

async function bodyWithLimit(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw new RequestError(413, 'The request is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'The request is empty.');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new RequestError(413, 'The request is too large.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

function originIsAllowed(request) {
  const origin = request.headers.get('origin');
  return request.headers.get('sec-fetch-site') !== 'cross-site' && (!origin || origin === new URL(request.url).origin);
}

async function workspaceRoute(request, env, owner) {
  if (request.method === 'GET') {
    const row = await env.DB.prepare('SELECT revision, content FROM studio_workspace WHERE owner_id = ?').bind(owner).first();
    const result = row ? { revision: row.revision, workspace: JSON.parse(row.content) } : { revision: 0, workspace: null };
    return json(env.PREVIEW ? { ...result, persistence: 'local' } : result);
  }
  if (request.method !== 'PUT') return json({ error: 'Method not allowed.' }, 405);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({ error: 'Expected JSON.' }, 415);
  const bytes = await bodyWithLimit(request, WORKSPACE_LIMIT);
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { return json({ error: 'Invalid JSON.' }, 400); }
  const { revision, workspace } = data ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0 || !validWorkspace(workspace)) return json({ error: 'Invalid workspace.' }, 400);
  const content = JSON.stringify(workspace);
  const written = revision === 0
    ? await env.DB.prepare('INSERT INTO studio_workspace (owner_id, revision, content) VALUES (?, 1, ?) ON CONFLICT(owner_id) DO NOTHING RETURNING revision').bind(owner, content).first()
    : await env.DB.prepare('UPDATE studio_workspace SET revision = revision + 1, content = ? WHERE owner_id = ? AND revision = ? RETURNING revision').bind(content, owner, revision).first();
  return written ? json(written) : json({ error: 'The workspace changed in another tab.' }, 409);
}

function validWorkspace(workspace) {
  return workspace && Array.isArray(workspace.games) && workspace.games.length > 0 &&
    workspace.runs && typeof workspace.runs === 'object' && !Array.isArray(workspace.runs) &&
    workspace.games.some(game => game?.id === workspace.activeId) && workspace.games.every(game =>
      game && UUID.test(game.id) && typeof game.title === 'string' && game.theme && game.extras && game.clues &&
      Array.isArray(game.categories) && game.categories.length > 0 && game.categories.every(category =>
        UUID.test(category?.id) && typeof category.name === 'string') && Array.isArray(game.rows) &&
      game.rows.length > 0 && game.rows.every(row => UUID.test(row?.id) && Number.isSafeInteger(row.points)));
}

async function ownerPrefix(owner) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(owner));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function startsWith(bytes, expected, offset = 0) {
  return expected.every((byte, index) => bytes[index + offset] === byte);
}

function hasSignature(bytes, type) {
  switch (type) {
    case 'image/png': return startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
    case 'image/jpeg': return startsWith(bytes, [255, 216, 255]);
    case 'image/gif': return startsWith(bytes, [71, 73, 70, 56]) && [55, 57].includes(bytes[4]) && bytes[5] === 97;
    case 'image/webp': return startsWith(bytes, [82, 73, 70, 70]) && startsWith(bytes, [87, 69, 66, 80], 8);
    case 'image/avif': {
      const box = new TextDecoder().decode(bytes.subarray(4, 32));
      return box.startsWith('ftyp') && /avif|avis/.test(box);
    }
    case 'audio/mpeg': return startsWith(bytes, [73, 68, 51]) || bytes[0] === 255 && (bytes[1] & 224) === 224;
    case 'audio/mp4':
    case 'video/mp4': return startsWith(bytes, [102, 116, 121, 112], 4);
    case 'audio/wav': return startsWith(bytes, [82, 73, 70, 70]) && startsWith(bytes, [87, 65, 86, 69], 8);
    case 'audio/ogg': return startsWith(bytes, [79, 103, 103, 83]);
    case 'audio/webm':
    case 'video/webm': return startsWith(bytes, [26, 69, 223, 163]);
    default: return false;
  }
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !size || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && start < size ? { start, end } : null;
}

async function mediaRoute(request, env, owner, pathname) {
  const prefix = await ownerPrefix(owner);
  if (pathname === '/api/media' && request.method === 'POST') {
    const suppliedType = request.headers.get('content-type');
    const type = suppliedType === 'audio/x-wav' || suppliedType === 'audio/wave' ? 'audio/wav' : suppliedType;
    if (!mediaTypes.has(type)) return json({ error: 'Unsupported file type.' }, 415);
    const bytes = await bodyWithLimit(request, type.startsWith('image/') ? MEDIA_LIMIT : CLIP_LIMIT);
    if (!hasSignature(bytes, type)) return json({ error: 'File contents do not match its media type.' }, 415);
    const id = crypto.randomUUID();
    await env.BUCKET.put(`${prefix}/${id}`, bytes, { httpMetadata: { contentType: type } });
    return json({ url: `/api/media/${id}` }, 201);
  }
  const id = pathname.slice('/api/media/'.length);
  if (['GET', 'HEAD'].includes(request.method) && UUID.test(id)) {
    const key = `${prefix}/${id}`;
    const header = request.headers.get('range');
    const metadata = header || request.method === 'HEAD' ? await env.BUCKET.head?.(key) : null;
    if (metadata && header) {
      const range = byteRange(header, metadata.size);
      if (!range) return new Response(null, { status: 416, headers: { ...privateHeaders, 'content-range': `bytes */${metadata.size}` } });
      const length = range.end - range.start + 1;
      const partial = await env.BUCKET.get(key, { range: { offset: range.start, length } });
      if (!partial) return json({ error: 'Media not found.' }, 404);
      if (request.method === 'HEAD') await partial.body.cancel();
      return new Response(request.method === 'HEAD' ? null : partial.body, { status: 206, headers: {
        ...privateHeaders, 'content-type': partial.httpMetadata.contentType, 'accept-ranges': 'bytes',
        'content-length': String(length), 'content-range': `bytes ${range.start}-${range.end}/${metadata.size}`,
      } });
    }
    const object = metadata ?? await env.BUCKET.get(key);
    if (!object) return json({ error: 'Image not found.' }, 404);
    const headers = { ...privateHeaders, 'content-type': object.httpMetadata.contentType, 'cache-control': 'private, max-age=3600', 'accept-ranges': 'bytes' };
    if (Number.isFinite(object.size)) headers['content-length'] = String(object.size);
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  }
  return json({ error: 'Image not found.' }, 404);
}

export function createHandler(assets) {
  return { async fetch(request, env) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname.startsWith('/api/')) {
        const owner = request.headers.get('oai-authenticated-user-id');
        if (!owner) return json({ error: 'Sign in to open this workspace.' }, 401);
        if (!['GET', 'HEAD'].includes(request.method) && !originIsAllowed(request)) return json({ error: 'Origin not allowed.' }, 403);
        if (pathname === '/api/workspace') return await workspaceRoute(request, env, owner);
        if (pathname === '/api/media' || pathname.startsWith('/api/media/')) return await mediaRoute(request, env, owner, pathname);
        return json({ error: 'Not found.' }, 404);
      }
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
      const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
      if (!asset) return new Response('Not found', { status: 404 });
      const body = request.method === 'HEAD' ? null : asset.base64 ? Uint8Array.from(atob(asset.base64), byte => byte.charCodeAt(0)) : asset.body;
      return new Response(body, { headers: { ...sourceHeaders, 'content-type': asset.type, 'content-security-policy': CSP, 'cache-control': 'no-cache' } });
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error('Jeopardy Studio request failed', error.name, error.message);
      return json({ error: 'The request could not be completed.' }, 500);
    }
  } };
}
