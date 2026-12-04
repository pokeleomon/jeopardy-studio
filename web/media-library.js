import { newId, tileInfo } from './model.js';
import { addLightningItem } from './trivia-rounds.js';
import { applyPowerPointPlan, powerPointDestinations, powerPointPlan, readPowerPoint } from './powerpoint-import.js';
import { button, esc, icon } from './view.js';

const maxImageBytes = 10 * 1024 * 1024;
const maxClipBytes = 32 * 1024 * 1024;
const ownMediaUrl = /^\/api\/media\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const byExtension = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'],
  ['webp', 'image/webp'], ['avif', 'image/avif'], ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'],
  ['ogg', 'audio/ogg'], ['oga', 'audio/ogg'], ['m4a', 'audio/mp4'], ['weba', 'audio/webm'],
  ['mp4', 'video/mp4'], ['webm', 'video/webm'],
]);
const mediaTypes = new Set(byExtension.values());
const acceptFiles = [...byExtension.keys()].map(extension => `.${extension}`).join(',');
const fieldLimits = new Map([['title', 160], ['answer', 300], ['credit', 300]]);
const acceptedKinds = new Set(['image', 'audio', 'video']);
const assetNames = { image: 'Image', audio: 'Audio', video: 'Video' };

function libraryEntries(game) {
  return Array.isArray(game.mediaLibrary) ? game.mediaLibrary.filter(asset => typeof asset?.id === 'string' &&
    acceptedKinds.has(asset.kind) && ownMediaUrl.test(asset.src)) : [];
}

function typeOf(file) {
  return mediaTypes.has(file.type) ? file.type : byExtension.get(file.name.split('.').at(-1).toLowerCase());
}

async function uploadFile(file, type) {
  let ratio;
  if (type.startsWith('image/') && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file.type === type ? file : file.slice(0, file.size, type));
      ratio = bitmap.width / bitmap.height;
      bitmap.close();
    } catch { throw new Error('Couldn’t read this image.'); }
  }
  const response = await fetch('/api/media', { method: 'POST', headers: { 'content-type': type }, body: file });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !ownMediaUrl.test(payload?.url)) throw new Error(payload?.error || 'Couldn’t save this media file.');
  return { src: payload.url, ratio };
}

export async function addLibraryFiles(game, files, upload = uploadFile, progress = () => {}) {
  const added = [];
  const rejected = [];
  for (const [index, file] of Array.from(files).entries()) {
    const { name } = file;
    const type = typeOf(file);
    try {
      if (!type) throw new Error('Unsupported file type.');
      if (!file.size) throw new Error('This file is empty.');
      const image = type.startsWith('image/');
      if (file.size > (image ? maxImageBytes : maxClipBytes)) throw new Error(`Choose a file up to ${image ? 10 : 32} MB.`);
      const { src, ratio } = await upload(file, type);
      if (!ownMediaUrl.test(src)) throw new Error('Couldn’t save this media file.');
      added.push({ id: newId(), kind: type.split('/')[0], src, name,
        title: name.replace(/\.[^.]+$/, '').slice(0, fieldLimits.get('title')), answer: '', credit: '', ratio });
    } catch (error) {
      rejected.push({ name, message: error.message });
    }
    progress(index + 1);
  }
  if (added.length) {
    if (!Array.isArray(game.mediaLibrary)) game.mediaLibrary = [];
    game.mediaLibrary.push(...added);
  }
  return { added, rejected };
}

export function setLibraryField(game, id, field, value) {
  if (!fieldLimits.has(field) || typeof value !== 'string') return false;
  const asset = libraryEntries(game).find(entry => entry.id === id);
  const next = value.slice(0, fieldLimits.get(field));
  if (!asset || asset[field] === next) return false;
  asset[field] = next;
  return true;
}

export function addLibraryLightning(game, selected) {
  let count = 0;
  for (const asset of libraryEntries(game)) {
    if (!selected.has(asset.id)) continue;
    const item = addLightningItem(game, asset.kind === 'image' ? 'image' : 'audio');
    Object.assign(item, { src: asset.src, title: asset.title, answer: asset.answer, credit: asset.credit });
    if (asset.kind === 'video') item.mediaType = 'video';
    count += 1;
  }
  if (count) game.lightning.enabled = true;
  return count;
}

function mediaButton(action, label, { symbol = '', style = 'outline', key = '', disabled = false, attributes = '' } = {}) {
  return `<button type="button" class="button ${style}" data-action="media-${action}" data-key="${esc(key)}"${disabled ? ' disabled' : ''}${attributes}>${symbol ? icon(symbol) : ''}<span>${esc(label)}</span></button>`;
}

function libraryRow(asset, state, canInsert) {
  const { id, name, kind, src } = asset;
  const key = esc(id);
  const filename = esc(name);
  const label = esc(asset.title || name || assetNames[kind]);
  const address = esc(src);
  const media = kind === 'image' ? `<img src="${address}" alt="" loading="lazy" draggable="false">` :
    `<${kind} src="${address}" controls preload="none"${kind === 'video' ? ' playsinline' : ''} aria-label="Preview ${label}"></${kind}>`;
  const fields = [...fieldLimits].map(([field, limit]) => {
    const title = `${field[0].toUpperCase()}${field.slice(1)}`;
    return `<label class="field"><span>${title}</span><input data-media-asset="${key}" data-media-field="${field}" value="${esc(asset[field])}" maxlength="${limit}" aria-label="${title} for ${filename}"></label>`;
  }).join('');
  return `<li class="library-media-row">
    <div class="library-media-file">
      <label class="check-field"><input type="checkbox" data-media-select="${key}"${state.selected?.has(id) ? ' checked' : ''} aria-label="Select ${filename}"><span>${filename}</span></label>
      <div class="library-media-preview">${media}</div>
    </div>
    <div class="library-media-fields">${fields}
      <div class="library-media-item-actions">
        ${canInsert ? mediaButton('insert', 'Insert on slide', { key: id }) : ''}
        ${mediaButton('remove', 'Remove from library', { key: id, style: 'quiet', attributes: ` aria-label="Remove ${filename} from library"` })}
      </div>
    </div>
  </li>`;
}

function libraryPane(game, state, canInsert) {
  const entries = libraryEntries(game);
  const selected = entries.filter(asset => state.selected?.has(asset.id)).length;
  return `<div class="library-media-inputs" data-media-drop>
    <p>Drop media files or folders here. Images can be up to 10 MB, and audio and video can be up to 32 MB.</p>
    <div class="library-media-buttons">
      ${mediaButton('choose-files', 'Choose files', { symbol: 'plus', disabled: state.busy })}
      ${mediaButton('choose-folder', 'Choose folder', { symbol: 'folder', disabled: state.busy })}
      <input type="file" accept="${acceptFiles}" multiple data-media-files hidden>
      <input type="file" webkitdirectory multiple data-media-files data-media-folder hidden>
    </div>
  </div>
  ${entries.length ? `<div class="library-media-selection">
    <label class="check-field"><input type="checkbox" data-media-select-all${selected === entries.length ? ' checked' : ''}> Select all files</label>
    <span data-media-selection-count aria-live="polite">${selected} selected</span>
    ${mediaButton('lightning', 'Add selected to Lightning', { style: 'primary', disabled: !selected })}
  </div><ul class="library-media-items" aria-label="Media files">${entries.map(asset => libraryRow(asset, state, canInsert)).join('')}</ul>` :
    '<p class="library-media-empty">Your uploads will appear here. Add answers and credits before creating Lightning items.</p>'}`;
}

function powerPointOptions(game) {
  return powerPointDestinations(game).flatMap(key => {
    const info = tileInfo(game, key);
    const label = key === 'final' ? info.title : `${info.title} · ${info.label}`;
    return [['question', 'Clue'], ['answer', 'Answer']].map(([face, name]) => [`${key}|${face}`, `${label} · ${name}`]);
  });
}

function powerPointPane(game, state) {
  const { deck, assignments, busy } = state;
  const options = deck ? powerPointOptions(game) : [];
  return `<div class="library-media-inputs">
    <p>Bring in slide text and embedded images from a .pptx file. Choose an empty clue or answer for each slide you want to import.</p>
    <p>Studio uses its own layout. PowerPoint formatting, links, animations, audio and video are omitted.</p>
    <div class="library-media-buttons">
      ${mediaButton('choose-powerpoint', deck ? 'Choose another PowerPoint' : 'Choose PowerPoint', { symbol: 'folder', disabled: busy })}
      <input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" data-media-powerpoint hidden>
    </div>
  </div>
  ${deck ? `<div class="library-media-selection"><strong>${esc(deck.name)}</strong>${mediaButton('apply-powerpoint', 'Import mapped slides', {
    style: 'primary', disabled: busy || !assignments?.size,
  })}</div><ol class="library-media-items library-powerpoint-slides" aria-label="PowerPoint slides">${deck.slides.map((slide, index) => {
    const dropdown = options.map(([value, label]) => `<option value="${esc(value)}"${assignments?.get(index) === value ? ' selected' : ''}>${esc(label)}</option>`).join('');
    return `<li class="library-powerpoint-slide"><div>
      <strong>Slide ${slide.number}</strong><p>${esc(slide.text.slice(0, 420))}${slide.text.length > 420 ? '…' : ''}</p>
      ${slide.images.length ? `<small>${slide.images.length} ${slide.images.length === 1 ? 'image' : 'images'}</small>` : slide.text ? '' : '<small>No supported text or images</small>'}
    </div><label class="field"><span>Destination</span><select data-media-powerpoint-target="${index}" aria-label="Destination for slide ${slide.number}"${!slide.text && !slide.images.length || busy ? ' disabled' : ''}>
      <option value="">Skip this slide</option>${dropdown}</select></label></li>`;
  }).join('')}</ol>` : ''}`;
}

function libraryStatus(state) {
  return `<p role="status" data-media-status>${esc(state.message)}</p>
    ${state.rejected?.length ? `<details class="library-media-errors"><summary>Files that couldn’t be added</summary><ul>${state.rejected.map(({ name, message }) => `<li><strong>${esc(name)}</strong> · ${esc(message)}</li>`).join('')}</ul></details>` : ''}`;
}

export function mediaLibraryDialog(game, state = {}, { canInsert = false, board = game } = {}) {
  const powerPoint = state.tab === 'powerpoint';
  return `<dialog class="dialog dialog-wide library-media-dialog" aria-labelledby="library-media-title" data-media-library-dialog>
    <div class="dialog-heading"><h2 id="library-media-title">Media Library</h2>${button('close-modal', '', 'close', 'square', '', 'Close')}</div>
    <div class="dialog-form library-media-body"${state.busy ? ' aria-busy="true"' : ''}>
      <nav class="library-media-nav" aria-label="Media tools">
        ${mediaButton('tab', 'Files', { key: 'files', style: powerPoint ? 'outline' : 'primary', attributes: ` aria-pressed="${!powerPoint}"` })}
        ${mediaButton('tab', 'Import PowerPoint', { key: 'powerpoint', style: powerPoint ? 'primary' : 'outline', attributes: ` aria-pressed="${powerPoint}"` })}
      </nav>
      ${powerPoint ? powerPointPane(board, state) : libraryPane(game, state, canInsert)}
      ${libraryStatus(state)}
    </div>
  </dialog>`;
}

async function filesIn(entry) {
  if (entry.isFile) return [await new Promise((resolve, reject) => entry.file(resolve, reject))];
  if (!entry.isDirectory) return [];
  const children = [];
  const reader = entry.createReader();
  while (true) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    children.push(...batch);
  }
  const files = [];
  for (const child of children) files.push(...await filesIn(child));
  return files;
}

function droppedFiles(dataTransfer) {
  const entries = [...dataTransfer.items].map(item => item.webkitGetAsEntry?.()).filter(Boolean);
  const files = [...dataTransfer.files];
  return entries.some(entry => entry.isDirectory) ? Promise.all(entries.map(filesIn)).then(items => items.flat()) : Promise.resolve(files);
}

export function createMediaLibraryController({ getGame, getBoard = getGame, getState, isCurrent, render, markDirty, notify, insert }) {
  const update = (game, state) => { if (isCurrent(game, state)) render(); };
  const dialogFor = event => event.target.closest?.('[data-media-library-dialog]');

  function selection(dialog, state, game) {
    const checks = [...dialog.querySelectorAll('[data-media-select]')];
    const total = libraryEntries(game).length;
    const count = checks.filter(check => state.selected?.has(check.dataset.mediaSelect)).length;
    for (const check of checks) check.checked = Boolean(state.selected?.has(check.dataset.mediaSelect));
    const all = dialog.querySelector('[data-media-select-all]');
    if (all) {
      all.checked = count === total;
      all.indeterminate = count > 0 && count < total;
    }
    const label = dialog.querySelector('[data-media-selection-count]');
    if (label) label.textContent = `${count} selected`;
    const add = dialog.querySelector('[data-action="media-lightning"]');
    if (add) add.disabled = count === 0;
  }

  async function runBusy(game, state, message, task) {
    if (state.busy) return;
    state.busy = true;
    state.message = message;
    state.rejected = [];
    update(game, state);
    try { await task(); } catch (error) { state.message = error.message; }
    finally {
      state.busy = false;
      update(game, state);
    }
  }

  function uploadFiles(game, state, readFiles, folder = false) {
    return runBusy(game, state, 'Reading media files…', async () => {
      const offered = await readFiles;
      const files = folder ? offered.filter(file => typeOf(file)) : offered;
      if (!files.length) {
        state.message = 'No supported media files found.';
        return;
      }
      const { added, rejected } = await addLibraryFiles(game, files, uploadFile, done => {
        if (!isCurrent(game, state)) return;
        const status = document.querySelector('[data-media-status]');
        if (status) status.textContent = `Adding media files (${done} of ${files.length})…`;
      });
      if (added.length) {
        state.selected ??= new Set();
        for (const asset of added) state.selected.add(asset.id);
        markDirty(game);
      }
      const skipped = rejected.length + offered.length - files.length;
      state.rejected = rejected;
      state.message = `Added ${added.length} ${added.length === 1 ? 'file' : 'files'}.${skipped ? ` ${skipped} skipped.` : ''}`;
      if (!isCurrent(game, state) && added.length) notify(state.message);
    });
  }

  function importPowerPoint(game, board, state) {
    return runBusy(game, state, 'Importing mapped slides…', async () => {
      if (!state.deck || !state.assignments?.size) return;
      const { deck } = state;
      const plan = powerPointPlan(board, deck.slides, state.assignments);
      const images = [...new Set(plan.entries.flatMap(({ source }) => source.images))];
      const uploaded = new Map();
      const rejected = [];
      for (const path of images) {
        try {
          const file = await deck.imageFile(path);
          uploaded.set(path, await uploadFile(file, file.type));
        } catch (error) {
          rejected.push({ name: path.split('/').at(-1), message: error.message });
        }
      }
      const count = applyPowerPointPlan(board, plan, uploaded);
      const skipped = plan.skipped + plan.entries.length - count;
      if (count) markDirty(game);
      state.rejected = rejected;
      state.message = `Imported ${count} ${count === 1 ? 'slide' : 'slides'}.${skipped ? ` ${skipped} mappings skipped because the destination was unavailable or the slide had no usable content.` : ''}${rejected.length ? ` ${rejected.length} images couldn’t be added.` : ''}`;
      state.assignments.clear();
      if (!isCurrent(game, state) && count) notify(state.message);
    });
  }

  return {
    action(action, key, control) {
      if (!action?.startsWith('media-')) return false;
      const dialog = control?.closest('[data-media-library-dialog]');
      const game = getGame();
      const state = getState();
      if (!dialog || !game || !state) return false;
      const target = libraryEntries(game).find(asset => asset.id === key);
      switch (action) {
        case 'media-tab':
          if (!['files', 'powerpoint'].includes(key) || key === (state.tab ?? 'files')) break;
          state.tab = key;
          if (!state.busy) { state.message = ''; state.rejected = []; }
          update(game, state);
          break;
        case 'media-choose-files': dialog.querySelector('[data-media-files]:not([data-media-folder])')?.click(); break;
        case 'media-choose-folder': dialog.querySelector('[data-media-folder]')?.click(); break;
        case 'media-choose-powerpoint': dialog.querySelector('[data-media-powerpoint]')?.click(); break;
        case 'media-apply-powerpoint': importPowerPoint(game, getBoard(), state); break;
        case 'media-insert': if (target) insert(target); break;
        case 'media-remove':
          if (!target) break;
          game.mediaLibrary = game.mediaLibrary.filter(asset => asset !== target);
          state.selected?.delete(key);
          markDirty(game);
          update(game, state);
          break;
        case 'media-lightning': {
          const count = addLibraryLightning(game, state.selected ?? new Set());
          if (!count) break;
          markDirty(game);
          state.selected.clear();
          state.message = `Added ${count} ${count === 1 ? 'item' : 'items'} to Lightning.`;
          selection(dialog, state, game);
          dialog.querySelector('[data-media-status]').textContent = state.message;
          break;
        }
        default: return false;
      }
      return true;
    },
    input(input) {
      if (!input.dataset.mediaField) return false;
      const game = getGame();
      if (game && setLibraryField(game, input.dataset.mediaAsset, input.dataset.mediaField, input.value)) markDirty(game);
      return true;
    },
    change(input) {
      const dialog = input.closest?.('[data-media-library-dialog]');
      if (!dialog) return false;
      const game = getGame();
      const state = getState();
      if (!game || !state) return false;
      if (input.hasAttribute('data-media-files')) {
        const files = [...input.files];
        input.value = '';
        if (files.length) uploadFiles(game, state, Promise.resolve(files), input.hasAttribute('data-media-folder'));
      } else if (input.hasAttribute('data-media-powerpoint')) {
        const file = input.files[0];
        input.value = '';
        if (file) runBusy(game, state, 'Reading PowerPoint…', async () => {
          state.deck = await readPowerPoint(file);
          state.assignments = new Map();
          state.message = `Ready to map ${state.deck.slides.length} ${state.deck.slides.length === 1 ? 'slide' : 'slides'}.`;
        });
      } else if (input.hasAttribute('data-media-powerpoint-target')) {
        const position = Number(input.dataset.mediaPowerpointTarget);
        if (input.value) state.assignments?.set(position, input.value);
        else state.assignments?.delete(position);
        dialog.querySelector('[data-action="media-apply-powerpoint"]').disabled = !state.assignments?.size;
      } else if (input.hasAttribute('data-media-select-all')) {
        state.selected = new Set(input.checked ? libraryEntries(game).map(asset => asset.id) : []);
        selection(dialog, state, game);
      } else if (input.dataset.mediaSelect) {
        state.selected ??= new Set();
        if (input.checked) state.selected.add(input.dataset.mediaSelect);
        else state.selected.delete(input.dataset.mediaSelect);
        selection(dialog, state, game);
      } else return false;
      return true;
    },
    dragOver(event) {
      if (!dialogFor(event) || ![...event.dataTransfer.types].includes('Files')) return false;
      event.preventDefault();
      event.dataTransfer.dropEffect = event.target.closest?.('[data-media-drop]') && !getState()?.busy ? 'copy' : 'none';
      return true;
    },
    drop(event) {
      if (!dialogFor(event)) return false;
      event.preventDefault();
      const game = getGame();
      const state = getState();
      if (game && state && !state.busy && event.target.closest?.('[data-media-drop]')) {
        const data = event.dataTransfer;
        const folder = [...data.items].some(item => item.webkitGetAsEntry?.()?.isDirectory);
        uploadFiles(game, state, droppedFiles(data), folder);
      }
      return true;
    },
  };
}
