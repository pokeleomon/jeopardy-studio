import {
  cluePages, extraSlideName, getClue, newId, textBox, tileInfo, tileKey, videoSource, webUrl,
} from './model.js';
import { normalizeRichText } from './rich-text.js';
import { isLightningItemPlayable } from './trivia-rounds.js';
import { isStagedPlayable } from './staged-clues.js';
import { button, esc, slideCanvas } from './view.js';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const localImage = /^\/api\/media\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const mediaTypes = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/gif', 'gif'], ['image/webp', 'webp'], ['image/avif', 'avif'],
  ['audio/mpeg', 'mp3'], ['audio/mp4', 'm4a'], ['audio/wav', 'wav'], ['audio/ogg', 'ogg'], ['audio/webm', 'weba'],
  ['video/mp4', 'mp4'], ['video/webm', 'webm'],
]);
const mediaLimit = type => (type?.startsWith('image/') ? 10 : 32) * 1024 * 1024;
const gameFormat = 'jeopardy-studio-game';
const faces = ['question', 'answer'];
const newlines = value => value.replace(/\r\n?/g, '\n');

function mainText(box) {
  const rich = normalizeRichText(box?.richText);
  return newlines(rich.length ? rich.map(run => run.text).join('') : box?.text ?? '');
}

function boardEntries(game) {
  const entries = game.categories.flatMap(category => game.rows.map(row => {
    const key = tileKey(category.id, row.id);
    const { label } = tileInfo(game, key);
    return { key, category: category.name, categoryId: category.id, points: label };
  }));
  if (game.extras.final) entries.push({ key: 'final', category: 'Final Jeopardy', points: 'Final' });
  return entries;
}

function authoringDialog(title, body, kind) {
  return `<dialog class="dialog dialog-wide ${kind}-dialog" aria-label="${esc(title)}" data-${kind}-dialog><div class="dialog-heading"><h2>${esc(title)}</h2>${button('close-modal', '', 'close', 'square', '', 'Close')}</div>${body}</dialog>`;
}

export function quickFillDialog(game) {
  const rows = boardEntries(game).map(({ key, category, points }) => {
    const clue = game.clues[key];
    const description = key === 'final' ? category : `${category}, ${points}`;
    const inputs = faces.map((face, index) => `<td><textarea name="${esc(`${key}:${face}`)}" aria-label="${esc(`${description} ${index === 0 ? 'clue' : 'answer'}`)}" rows="2">\n${esc(clue?.[face]?.hidePrimaryText ? '' : mainText(clue?.[face]))}</textarea></td>`);
    return `<tr><th scope="row"><strong>${esc(category)}</strong><small>${esc(points)}</small></th>${inputs.join('')}<td><input type="hidden" name="${esc(`${key}:intentional`)}" value="off"><input type="checkbox" name="${esc(`${key}:intentional`)}" aria-label="${esc(`Allow blank ${description}`)}"${clue?.allowIncomplete ? ' checked' : ''}></td></tr>`;
  });
  return authoringDialog('Quick Fill', `<form class="dialog-form quick-fill-form" data-form="quick-fill">
    <details class="quick-fill-paste"><summary>Paste from a spreadsheet</summary>
      <label class="field"><span>Paste four tab-separated columns in this order</span><textarea name="quick-paste" rows="3" placeholder="Category&#9;Points&#9;Clue&#9;Answer" aria-describedby="quick-paste-instructions"></textarea></label>
      <p id="quick-paste-instructions">Use the category and point value shown below. For Final Jeopardy, use Final Jeopardy and Final. A header row is optional. An empty clue or answer clears that field.</p>
      ${button('quick-paste', 'Apply paste', '', 'outline')}<div role="status" data-quick-paste-status></div>
    </details>
    <div class="quick-fill-scroll"><table class="quick-fill-table"><thead><tr><th scope="col">Tile</th><th scope="col">Clue</th><th scope="col">Answer</th><th scope="col">Allow blank</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    <div class="dialog-footer">${button('close-modal', 'Cancel', '', 'outline')}<button type="submit" class="button primary">Save clues</button></div>
  </form>`, 'quick-fill');
}

export function applyQuickFill(game, formData) {
  let changed = 0;
  for (const { key } of boardEntries(game)) {
    let clue = game.clues[key];
    for (const face of faces) {
      const submitted = formData.get(`${key}:${face}`);
      if (typeof submitted !== 'string') continue;
      const value = newlines(submitted);
      const slide = clue?.[face];
      const previous = slide?.hidePrimaryText ? '' : mainText(slide);
      if (value === previous || (!value.trim() && !previous)) continue;
      clue ??= getClue(game, key);
      const target = clue[face];
      target.text = value.trim() ? value : '';
      delete target.richText;
      if (target.text) delete target.hidePrimaryText;
      changed += 1;
    }
    const intent = `${key}:intentional`;
    if (!formData.has(intent)) continue;
    const checked = formData.getAll(intent).includes('on');
    if (checked === !!clue?.allowIncomplete) continue;
    clue ??= getClue(game, key);
    if (checked) clue.allowIncomplete = true;
    else delete clue.allowIncomplete;
    changed += 1;
  }
  return changed;
}

function spreadsheetRows(input) {
  const source = newlines(input.replace(/^\uFEFF/, ''));
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') { field += '"'; i += 1; }
      else { quoted = false; closed = true; }
    } else if (char === '\t' || char === '\n') {
      row.push(field);
      if (char === '\n') { rows.push(row); row = []; }
      field = '';
      closed = false;
    } else if (closed) {
      throw new Error('Separate a quoted field from the next field with a tab.');
    } else if (char === '"' && !field) quoted = true;
    else field += char;
  }
  if (quoted) throw new Error('Close the quotation marks in the pasted text and try again.');
  rows.push([...row, field]);
  return rows;
}

const matchName = value => value.trim().normalize('NFKC').toLowerCase();
const matchPoints = value => matchName(value).replace(/^\$/, '').replace(/,/g, '');

export function applyQuickPaste(form, text, game) {
  let rows;
  try { rows = spreadsheetRows(text); }
  catch (error) { return { applied: 0, errors: [error.message] }; }
  const tiles = boardEntries(game);
  const errors = [];
  const updated = new Set();
  let firstContent = true;
  rows.forEach(([category, points, question, answer, ...extra], index) => {
    if ([category, points, question, answer, ...extra].every(value => !value?.trim())) return;
    const header = firstContent && !extra.length && [category, points, question, answer].map(value => matchName(value ?? '')).join('|') === 'category|points|clue|answer';
    firstContent = false;
    if (header) return;
    if (answer === undefined || extra.length) {
      errors.push(`Row ${index + 1} needs four columns.`);
      return;
    }
    const candidates = tiles.filter(tile => matchName(tile.category) === matchName(category) && matchPoints(tile.points) === matchPoints(points));
    if (candidates.length !== 1) {
      errors.push(`Row ${index + 1} matches ${candidates.length ? 'more than one tile' : 'no tile'}.`);
      return;
    }
    const [{ key }] = candidates;
    if (updated.has(key)) {
      errors.push(`Row ${index + 1} repeats a tile already in the paste.`);
      return;
    }
    const questionInput = form.elements.namedItem(`${key}:question`);
    const answerInput = form.elements.namedItem(`${key}:answer`);
    if (!questionInput || !answerInput) return;
    questionInput.value = question;
    answerInput.value = answer;
    updated.add(key);
  });
  return { applied: updated.size, errors };
}

function validMedia(item) {
  if (['image', 'audio'].includes(item.kind)) return localImage.test(item.src) || !!webUrl(item.src ?? '');
  return item.kind === 'video' && (localImage.test(item.src) || !!videoSource(item.src ?? ''));
}

function slideHasContent(slide) {
  return slide && ((!slide.hidePrimaryText && mainText(slide).trim()) ||
    slide.textBoxes?.some(box => mainText(box).trim()) || slide.media?.some(validMedia));
}

function outsideCanvas({ x, y, w, h }) {
  return [x, y, w, h].every(Number.isFinite) && (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 100.01 || y + h > 100.01);
}

function entryPages(game, entries) {
  return [...entries.flatMap(entry => cluePages(game.clues[entry.key]).map(({ id, title, slide }) => ({ ...entry, page: id, title, slide }))),
    ...['intro', 'rules'].filter(key => game.extras[key]).map(key => ({ key, category: extraSlideName(key), extra: true, page: key, title: extraSlideName(key), slide: game.extras[key] }))];
}

function lightningEntries(game) {
  if (!game.lightning?.enabled) return [];
  const category = game.lightning.title?.trim() || 'Lightning round';
  return (game.lightning.items ?? []).map((item, index) => ({
    key: item.id, category, page: item.id, title: `Item ${index + 1}`, lightning: true, item,
  }));
}

export function getReadinessIssues(game) {
  const entries = boardEntries(game);
  const issues = [];
  for (const entry of entries) {
    const clue = game.clues[entry.key];
    if (clue?.allowIncomplete) continue;
    if (entry.key !== 'final' && !clue?.dailyDouble && isStagedPlayable(clue?.staged)) {
      if (!clue.staged.answer?.trim() && !slideHasContent(clue.answer)) issues.push({ ...entry, page: 'answer', code: 'empty-answer', message: 'Staged clue has no answer to reveal.' });
      continue;
    }
    if (!slideHasContent(clue?.question)) issues.push({ ...entry, page: 'question', code: 'empty-clue', message: 'Clue is empty.' });
    if (!slideHasContent(clue?.answer)) issues.push({ ...entry, page: 'answer', code: 'empty-answer', message: 'Answer is empty.' });
  }
  for (const { slide, ...entry } of entryPages(game, entries)) {
    for (const item of slide.media ?? []) {
      if (!item.src?.trim()) issues.push({ ...entry, code: 'missing-source', message: 'A media item has no source.' });
      else if (!validMedia(item)) issues.push({ ...entry, code: 'invalid-media', message: 'A media item has an unsupported source.' });
      if (outsideCanvas(item)) issues.push({ ...entry, code: 'outside-canvas', message: 'A media item extends outside the slide.' });
    }
    if ((!slide.hidePrimaryText && mainText(slide).trim() && outsideCanvas(textBox(slide))) ||
        slide.textBoxes?.some(box => mainText(box).trim() && outsideCanvas(box))) {
      issues.push({ ...entry, code: 'outside-canvas', message: 'A text box extends outside the slide.' });
    }
  }
  const lightning = lightningEntries(game);
  if (game.lightning?.enabled && !lightning.length) {
    issues.push({ key: 'lightning', category: game.lightning.title?.trim() || 'Lightning round', lightning: true, code: 'lightning-empty', message: 'Add a playable item to use this round.' });
  }
  for (const { item, ...entry } of lightning) {
    if (!isLightningItemPlayable(item)) issues.push({ ...entry, code: 'lightning-item', message: 'This item needs media or complete answer choices.' });
    else if (item.kind !== 'choice' && !item.answer?.trim() && !item.staged?.answer?.trim()) issues.push({ ...entry, code: 'lightning-answer', message: 'This item has no answer to reveal.' });
  }
  return issues;
}

async function renderedClipping(game, pages, document) {
  if (!document?.body || !pages.length) return [];
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:-200vw;top:0;width:1280px;visibility:hidden;pointer-events:none';
  const template = document.createElement('template');
  template.innerHTML = pages.map(({ slide }) => slideCanvas(game, slide, '')).join('');
  template.content.querySelectorAll('.media-box').forEach(media => media.remove());
  probe.append(template.content);
  document.body.append(probe);
  try {
    probe.getBoundingClientRect();
    await document.fonts?.ready;
    return Array.from(probe.children).flatMap((canvas, index) => {
      const clips = [...canvas.querySelectorAll('.slide-text')].some(element => element.clientWidth > 0 &&
        (element.scrollHeight > element.clientHeight + 2 || element.scrollWidth > element.clientWidth + 2));
      if (!clips) return [];
      const { slide, ...entry } = pages[index];
      return [{ ...entry, code: 'clipped-text', message: 'Text appears clipped when presented.' }];
    });
  } finally {
    probe.remove();
  }
}

async function checkUploads(game, pages, lightning, fetchMedia) {
  const sources = new Map();
  function add(src, entry) {
    if (!sources.has(src)) sources.set(src, []);
    sources.get(src).push(entry);
  }
  for (const { slide, ...entry } of pages) {
    for (const { kind, src } of slide.media ?? []) {
      if (!localImage.test(src)) continue;
      add(src, entry);
    }
    if (entry.page === 'question') for (const step of game.clues[entry.key]?.staged?.steps ?? []) {
      if (localImage.test(step.src)) add(step.src, entry);
    }
  }
  for (const { item, ...entry } of lightning) {
    if (localImage.test(item.src)) add(item.src, entry);
    for (const step of item.staged?.steps ?? []) if (localImage.test(step.src)) add(step.src, entry);
  }
  const checked = await Promise.all([...sources].map(async ([src, entries]) => {
    let message;
    try {
      const response = await fetchMedia(src, { cache: 'no-store', signal: AbortSignal.timeout?.(5000) });
      if (!response.ok) message = response.status === 404 ? 'An uploaded image is missing.' : 'An uploaded image could not be verified.';
      else if (!mediaTypes.has(response.headers.get('content-type'))) message = 'An uploaded image has an unsupported file type.';
      await response.body?.cancel().catch(() => {});
    } catch {
      message = 'An uploaded image could not be verified.';
    }
    return message ? entries.map(entry => ({ ...entry, code: 'missing-upload', message })) : [];
  }));
  return checked.flat();
}

export async function verifyReadiness(game, { fetchMedia = globalThis.fetch, document = globalThis.document } = {}) {
  const issues = getReadinessIssues(game);
  const pages = entryPages(game, boardEntries(game));
  const [clipping, uploads] = await Promise.all([
    renderedClipping(game, pages, document), fetchMedia ? checkUploads(game, pages, lightningEntries(game), fetchMedia) : [],
  ]);
  return [...issues, ...clipping, ...uploads];
}

export function preflightDialog(game, { mode = 'review', issues = getReadinessIssues(game), checking = false } = {}) {
  const boardBlanks = new Set(issues.filter(issue => issue.code === 'empty-clue' && issue.key !== 'final').map(issue => issue.key));
  const notice = checking ? 'Checking slide text and uploaded images…' : issues.length ? `${issues.length} ${issues.length === 1 ? 'item to review' : 'items to review'} before hosting.` : 'Your game is ready to host.';
  const list = issues.map(issue => {
    const { key, category, categoryId, points, title, page, extra, lightning, message } = issue;
    const name = categoryId ? `${category} · ${points}` : category;
    const target = (lightning ? ' data-lightning="true"' : extra ? ' data-extra="true"' : '') + (issue.board ? ` data-board="${esc(issue.board)}"` : '');
    const editLabel = title || (page === 'question' ? 'clue' : page === 'answer' ? 'answer' : '');
    return `<li><div><strong>${esc(name)}</strong><span>${title && title !== category ? `${esc(title)} · ` : ''}${esc(message)}</span></div><button type="button" class="button outline" data-action="preflight-edit" data-key="${esc(key)}" data-face="${esc(page)}"${target} aria-label="${esc(`Edit ${name} ${editLabel}`.trim())}">Edit</button></li>`;
  });
  return authoringDialog('Readiness check', `<div class="dialog-form"><p class="dialog-copy" role="status">${esc(notice)}</p>
    ${list.length ? `<ul class="preflight-list">${list.join('')}</ul>` : ''}
    ${mode === 'start' && boardBlanks.size ? `<label class="preflight-skip"><input type="checkbox" data-preflight-skip-empty${checking ? ' disabled' : ''}> Skip ${boardBlanks.size} blank board ${boardBlanks.size === 1 ? 'clue' : 'clues'} for this run</label>` : ''}
    <div class="dialog-footer">${button('close-modal', mode === 'start' ? 'Cancel' : 'Done', '', 'outline')}${mode === 'start' ? `<button type="button" class="button primary" data-action="start-after-preflight"${checking ? ' disabled' : ''}>${issues.length ? 'Start anyway' : 'Start game'}</button>` : ''}</div>
  </div>`, 'preflight');
}

export function duplicateGame(game, title = `${game.title} (copy)`) {
  return { ...structuredClone(game), id: newId(), title };
}

function uploadedImageRefs(game) {
  const refs = new Map();
  const pending = [game];
  while (pending.length) {
    const value = pending.pop();
    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === 'object') pending.push(child);
      else if ((key === 'src' || key === 'source' || key === 'photo') && localImage.test(child)) {
        if (!refs.has(child)) refs.set(child, []);
        refs.get(child).push([value, key]);
      }
    }
  }
  return refs;
}

function toBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 24_576) chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24_576))));
  return chunks.join('');
}

export async function exportGameFile(game, fetchMedia = globalThis.fetch) {
  const snapshot = structuredClone(game);
  const media = [];
  for (const src of uploadedImageRefs(snapshot).keys()) {
    try {
      const response = await fetchMedia(src);
      const type = response.headers.get('content-type');
      if (!response.ok || !mediaTypes.has(type)) throw new Error();
      const bytes = new Uint8Array(await response.arrayBuffer());
      media.push({ src, type, data: toBase64(bytes) });
    } catch {
      throw new Error('An uploaded image could not be copied. Run a readiness check and try exporting again.');
    }
  }
  const title = snapshot.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().replace(/[. ]+$/, '').slice(0, 120) || 'Jeopardy game';
  const blob = new Blob([JSON.stringify({ format: gameFormat, version: 1, game: snapshot, media })], { type: 'application/json' });
  return { filename: `${title}.jeopardy.json`, blob };
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validBox = box => record(box) && typeof box.text === 'string' && (box.richText === undefined || Array.isArray(box.richText));

function validSlide(slide) {
  return validBox(slide) && Array.isArray(slide.media) && slide.media.every(item => record(item) && (typeof item.src === 'string' || item.src == null)) &&
    (slide.textBoxes === undefined || Array.isArray(slide.textBoxes) && slide.textBoxes.every(validBox));
}

function validLightning(round) {
  return round == null || record(round) && Array.isArray(round.items) && round.items.every(item => record(item) && typeof item.id === 'string' &&
    ['image', 'audio', 'choice', 'staged'].includes(item.kind) && (item.options == null || Array.isArray(item.options) && item.options.every(option => typeof option === 'string')) &&
    ['prompt', 'answer', 'src'].every(field => item[field] == null || typeof item[field] === 'string')) && (round.title == null || typeof round.title === 'string');
}

function validLineup(lineup) {
  return lineup == null || record(lineup) && Array.isArray(lineup.stages) &&
    lineup.stages.every(stage => record(stage) && typeof stage.id === 'string' && typeof stage.title === 'string' &&
      ['board', 'lightning', 'pin', 'draft', 'interlude'].includes(stage.kind)) &&
    ['tieClue', 'tieAnswer'].every(field => lineup[field] == null || typeof lineup[field] === 'string');
}

function validImportedGame(game, nested = false) {
  return record(game) && typeof game.title === 'string' && record(game.theme) && record(game.extras) && record(game.clues) &&
    Array.isArray(game.categories) && game.categories.length > 0 && game.categories.every(category => uuid.test(category?.id) && typeof category.name === 'string') &&
    Array.isArray(game.rows) && game.rows.length > 0 && game.rows.every(row => uuid.test(row?.id) && Number.isSafeInteger(row.points)) &&
    Object.values(game.clues).every(clue => validSlide(clue?.question) && validSlide(clue.answer) &&
      (clue.slides === undefined || Array.isArray(clue.slides) && clue.slides.every(slide => validSlide(slide) && typeof slide.id === 'string'))) &&
    ['intro', 'rules'].every(key => !game.extras[key] || validSlide(game.extras[key])) && validLightning(game.lightning) && validLineup(game.lineup) &&
    (game.boards === undefined || !nested && Array.isArray(game.boards) && game.boards.length <= 50 && game.boards.every(board => uuid.test(board?.id) && validImportedGame(board, true)));
}

async function uploadImportedImage(file) {
  const response = await fetch('/api/media', { method: 'POST', headers: { 'content-type': file.type }, body: file });
  if (!response.ok) throw new Error('Couldn’t restore an uploaded image.');
  return (await response.json()).url;
}

export async function importGameFile(file, uploadMedia = uploadImportedImage) {
  let archive;
  try { archive = JSON.parse(await file.text()); }
  catch { throw new Error('Choose a valid Jeopardy Studio game file.'); }
  if (archive?.format !== gameFormat || archive.version !== 1 || !validImportedGame(archive.game) || !Array.isArray(archive.media)) {
    throw new Error('Choose a valid Jeopardy Studio game file.');
  }
  const media = new Map(archive.media.map(item => [item?.src, item]));
  const game = { ...archive.game, id: newId() };
  const uploads = [];
  for (const [src, refs] of uploadedImageRefs(game)) {
    const entry = media.get(src);
    const suffix = mediaTypes.get(entry?.type);
    if (!suffix || typeof entry?.data !== 'string' || entry.data.length > Math.ceil(mediaLimit(entry.type) / 3) * 4) {
      throw new Error('An uploaded image is missing or invalid in this game file.');
    }
    let bytes;
    try { bytes = Uint8Array.from(atob(entry.data), char => char.charCodeAt(0)); }
    catch { throw new Error('An uploaded image is invalid in this game file.'); }
    if (!bytes.length || bytes.length > mediaLimit(entry.type)) throw new Error('An uploaded image or clip is invalid in this game file.');
    uploads.push({ refs, file: new File([bytes], `${src.split('/').at(-1)}.${suffix}`, { type: entry.type }) });
  }
  for (const { refs, file } of uploads) {
    const result = await uploadMedia(file);
    const src = typeof result === 'string' ? result : result?.url;
    if (!localImage.test(src)) throw new Error('Couldn’t restore an uploaded image.');
    for (const [owner, key] of refs) owner[key] = src;
  }
  return game;
}
