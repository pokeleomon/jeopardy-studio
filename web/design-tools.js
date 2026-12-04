import { newId, newTextBox, primaryText, textBox } from './model.js';
import { esc, icon } from './view.js';

const rect = (x, y, w, h) => ({ x, y, w, h });
const canvas = rect(0, 0, 100, 100);
const mediaFallback = rect(45, 27, 48, 60);
const textFallback = rect(12, 16, 42, 20);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const precise = value => Math.round(value * 1000) / 1000;
const numeric = (value, fallback) => Number.isFinite(value) ? value : fallback;

function normalizeGeometry(value, fallback = textFallback) {
  const w = clamp(numeric(value?.w, fallback.w), 6, 100);
  const h = clamp(numeric(value?.h, fallback.h), 6, 100);
  return rect(clamp(numeric(value?.x, fallback.x), 0, 100 - w), clamp(numeric(value?.y, fallback.y), 0, 100 - h), w, h);
}

const layouts = [
  { id: 'text-only', name: 'Text only', primary: rect(7, 8, 86, 84), text: [], media: [] },
  { id: 'image-clue', name: 'Image + clue', primary: rect(6, 8, 39, 84), text: [], media: [{ kind: 'image', ...rect(50, 9, 44, 82) }] },
  { id: 'video-prompt', name: 'Video + prompt', primary: rect(9, 76, 82, 19), text: [], media: [{ kind: 'video', ...rect(12, 5, 76, 68) }] },
];

export function findLayout(design, id) {
  return layouts.find(layout => layout.id === id) ?? design?.layouts?.find(layout => layout.id === id) ?? null;
}

function savePreset(design, kind, name, values) {
  const cleanName = String(name ?? '').trim().slice(0, 80);
  if (!cleanName) return null;
  const id = newId();
  (design[kind] ??= []).push({ ...values, id, name: cleanName });
  return id;
}

const mediaSlot = item => ({ kind: item.kind, ...normalizeGeometry(item, mediaFallback) });
const validMedia = item => ['image', 'video'].includes(item.kind);

function savedMediaSlots(slide) {
  const items = (slide.media ?? []).filter(validMedia);
  const used = { image: 0, video: 0 };
  const counts = { image: 0, video: 0 };
  for (const item of items) used[item.kind] += 1;
  const unmatched = (slide.designMediaSlots ?? []).filter(validMedia).filter(item => {
    counts[item.kind] += 1;
    return counts[item.kind] > used[item.kind];
  });
  return [...items, ...unmatched].map(mediaSlot);
}

export function saveLayout(design, name, slide) {
  if (!slide) return null;
  const primary = slide.hidePrimaryText ? null : normalizeGeometry(textBox(slide));
  const text = (slide.textBoxes ?? []).map(item => ({ ...normalizeGeometry(item), align: item.align }));
  return savePreset(design, 'layouts', name, { primary, primaryAlign: slide.align, text, media: savedMediaSlots(slide) });
}

export function applySlideLayout(slide, layout) {
  if (!slide || !layout) return false;
  if (layout.primary) {
    delete slide.hidePrimaryText;
    slide.textBox = normalizeGeometry(layout.primary);
    if (['left', 'center', 'right'].includes(layout.primaryAlign)) slide.align = layout.primaryAlign;
  } else if (!slide.text?.trim() && !slide.richText?.some(run => run.text?.trim())) {
    slide.hidePrimaryText = true;
  }
  for (const [index, slot] of (layout.text ?? []).entries()) {
    const textLayers = slide.textBoxes ??= [];
    const item = textLayers[index] ??= newTextBox(index);
    Object.assign(item, normalizeGeometry(slot));
    if (['left', 'center', 'right'].includes(slot.align)) item.align = slot.align;
  }
  const slots = (layout.media ?? []).filter(validMedia).map(mediaSlot);
  const available = [...(slide.media ?? [])];
  for (const slot of slots) {
    const index = available.findIndex(item => item.kind === slot.kind);
    if (index >= 0) Object.assign(available.splice(index, 1)[0], normalizeGeometry(slot, mediaFallback));
  }
  if (slots.length) slide.designMediaSlots = slots;
  else delete slide.designMediaSlots;
  return true;
}

export function nextLayoutMediaBox(slide, kind) {
  const existing = (slide?.media ?? []).filter(item => item.kind === kind).length;
  const slot = (slide?.designMediaSlots ?? []).filter(item => item.kind === kind)[existing];
  return slot ? normalizeGeometry(slot, mediaFallback) : null;
}

export function saveTheme(design, name, game) {
  return savePreset(design, 'themes', name, { palette: game.palette, theme: { ...game.theme } });
}

export function applyTheme(game, design, id) {
  const saved = design?.themes?.find(theme => theme.id === id);
  if (!saved) return false;
  game.palette = saved.palette;
  game.theme = { ...saved.theme };
  return true;
}

export const layerKey = (kind, id) => `${kind}:${id}`;
const excerpt = value => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 64);

export function slideLayers(slide) {
  if (!slide) return [];
  const layers = [];
  if (!slide.hidePrimaryText) layers.push({
    key: layerKey('text', primaryText), id: primaryText, kind: 'text', type: 'Main text', label: excerpt(slide.text),
    geometry: normalizeGeometry(textBox(slide)),
  });
  for (const [index, item] of (slide.media ?? []).entries()) {
    const type = item.kind === 'video' ? 'Video' : 'Image';
    layers.push({
      key: layerKey('media', item.id), id: item.id, kind: item.kind, type, label: excerpt(item.alt) || `${type} ${index + 1}`,
      geometry: normalizeGeometry(item, mediaFallback),
    });
  }
  for (const [index, item] of (slide.textBoxes ?? []).entries()) layers.push({
    key: layerKey('text', item.id), id: item.id, kind: 'text', type: `Text box ${index + 1}`, label: excerpt(item.text),
    geometry: normalizeGeometry(item),
  });
  return layers;
}

export function applyLayerGeometry(slide, key, geometry) {
  if (key === layerKey('text', primaryText) && !slide.hidePrimaryText) {
    slide.textBox = normalizeGeometry(geometry);
    return true;
  }
  const separator = key.indexOf(':');
  const id = key.slice(separator + 1);
  const isMedia = key.startsWith('media:');
  const target = (isMedia ? slide.media : slide.textBoxes)?.find(item => item.id === id);
  if (!target) return false;
  Object.assign(target, normalizeGeometry(geometry, isMedia ? mediaFallback : textFallback));
  return true;
}

export function slideLayerBounds(geometries) {
  if (!geometries.length) return null;
  const x = Math.min(...geometries.map(box => box.x));
  const y = Math.min(...geometries.map(box => box.y));
  return rect(x, y, Math.max(...geometries.map(box => box.x + box.w)) - x, Math.max(...geometries.map(box => box.y + box.h)) - y);
}

export function translateLayerGeometry(geometries, dx, dy) {
  const bounds = slideLayerBounds(geometries);
  if (!bounds) return [];
  dx = clamp(dx, -bounds.x, 100 - bounds.x - bounds.w);
  dy = clamp(dy, -bounds.y, 100 - bounds.y - bounds.h);
  return geometries.map(({ x, y, w, h }) => rect(precise(x + dx), precise(y + dy), w, h));
}

const axes = [
  { start: 'x', size: 'w', low: 'w', high: 'e' },
  { start: 'y', size: 'h', low: 'n', high: 's' },
];
const anchors = (start, size) => [start, start + size / 2, start + size];

function snapAxis(start, size, targets, tolerance, minSize, low, high) {
  const positions = low ? [start] : high ? [start + size] : anchors(start, size);
  const min = low || (!low && !high) ? -start : minSize - size;
  const max = low ? size - minSize : 100 - start - size;
  let snap = null;
  for (const target of targets) {
    for (const position of positions) {
      const delta = target - position;
      if (delta < min || delta > max || Math.abs(delta) > tolerance) continue;
      if (!snap || Math.abs(delta) < Math.abs(snap.delta)) snap = { delta, target };
    }
  }
  return snap;
}

export function snapLayerGeometry(candidate, otherGeometries, {
  xTolerance = 1.2, yTolerance = 1.2, handle = '', minWidth = 6, minHeight = 6,
} = {}) {
  const geometry = { ...candidate };
  const guides = { x: null, y: null };
  const references = [canvas, ...otherGeometries];
  for (const [index, axis] of axes.entries()) {
    const { start, size } = axis;
    const low = handle.includes(axis.low);
    const high = handle.includes(axis.high);
    if (handle && !low && !high) continue;
    const targets = references.flatMap(box => anchors(box[start], box[size]));
    const snap = snapAxis(geometry[start], geometry[size], targets, index ? yTolerance : xTolerance, index ? minHeight : minWidth, low, high);
    if (!snap) continue;
    guides[start] = precise(snap.target);
    if (!high) geometry[start] = precise(geometry[start] + snap.delta);
    if (low || high) geometry[size] = precise(geometry[size] + (high ? snap.delta : -snap.delta));
  }
  return { geometry, guides };
}

const arrangements = {
  left: ['x', 'w', 0], center: ['x', 'w', 0.5], right: ['x', 'w', 1],
  top: ['y', 'h', 0], middle: ['y', 'h', 0.5], bottom: ['y', 'h', 1],
  'distribute-x': ['x', 'w'], 'distribute-y': ['y', 'h'],
};

export function arrangeLayers(slide, selection, action) {
  if (!Object.hasOwn(arrangements, action)) return false;
  const keys = new Set(selection);
  const layers = slideLayers(slide).filter(layer => keys.has(layer.key));
  const [start, size, fraction] = arrangements[action];
  const distribute = fraction === undefined;
  if (layers.length < (distribute ? 3 : 2)) return false;
  const bounds = slideLayerBounds(layers.map(layer => layer.geometry));
  if (distribute) layers.sort((a, b) => a.geometry[start] - b.geometry[start]);
  const gap = distribute ? (bounds[size] - layers.reduce((sum, layer) => sum + layer.geometry[size], 0)) / (layers.length - 1) : 0;
  let position = bounds[start];
  let changed = false;
  for (const { key, geometry } of layers) {
    const value = precise(distribute ? position : bounds[start] + (bounds[size] - geometry[size]) * fraction);
    if (value !== geometry[start]) changed = applyLayerGeometry(slide, key, { ...geometry, [start]: value }) || changed;
    position += geometry[size] + gap;
  }
  return changed;
}

export function createEditorHistory(initialState, { limit = 50 } = {}) {
  let present;
  let before = [];
  let after = [];
  let previousMergeKey = null;

  const snapshot = state => JSON.stringify(state);
  const reset = (state) => {
    present = snapshot(state);
    before = [];
    after = [];
    previousMergeKey = null;
  };
  reset(initialState);

  return {
    reset,
    commit(state, { mergeKey = null } = {}) {
      const nextState = snapshot(state);
      if (nextState === present) return false;
      if (!mergeKey || mergeKey !== previousMergeKey) {
        if (present !== undefined) before.push(present);
        if (before.length > limit) before.shift();
      }
      present = nextState;
      after = [];
      previousMergeKey = mergeKey;
      return true;
    },
    undo() {
      if (!before.length) return null;
      previousMergeKey = null;
      after.push(present);
      present = before.pop();
      return JSON.parse(present);
    },
    redo() {
      if (!after.length) return null;
      previousMergeKey = null;
      before.push(present);
      present = after.pop();
      return JSON.parse(present);
    },
    get canUndo() { return before.length > 0; },
    get canRedo() { return after.length > 0; },
  };
}

const actionButton = (action, label, options = {}) => {
  const { symbol, disabled, pressed, title } = options;
  const content = symbol ? icon(symbol) : esc(label);
  return `<button type="button" class="button design-button${symbol ? ' square' : ''}" data-action="${action}"${disabled ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}${symbol ? ` aria-label="${esc(label)}"` : ''}${title ? ` title="${esc(title)}"` : ''}>${content}</button>`;
};
const selectOption = ({ id, name }) => `<option value="${esc(id)}">${esc(name)}</option>`;

export function designToolbar({ design, selection, canUndo, canRedo, snap = true } = {}) {
  const selectedCount = new Set(selection).size;
  const options = layouts.map(selectOption).join('');
  const custom = design?.layouts?.length ? `<optgroup label="Saved layouts">${design.layouts.map(selectOption).join('')}</optgroup>` : '';
  return `<div class="design-toolbar" role="group" aria-label="Slide design tools">
    <div class="design-actions">
      ${actionButton('editor-undo', 'Undo edit', { symbol: 'undo', disabled: !canUndo, title: 'Undo edit' })}
      ${actionButton('editor-redo', 'Redo edit', { symbol: 'undo', disabled: !canRedo, title: 'Redo edit' })}
    </div>
    <div class="design-actions">
      <label class="sr-only" for="design-layout">Apply slide layout</label>
      <select id="design-layout" data-field="design-layout">
        <option value="" selected>Layout</option>${options}${custom}
      </select>
      ${actionButton('save-design-layout', 'Save layout')}
    </div>
    <div class="design-actions">
      ${actionButton('toggle-snapping', 'Snap', { pressed: snap, title: 'Snap to canvas and other objects' })}
      <label class="sr-only" for="design-arrange">Align and distribute objects</label>
      <select id="design-arrange" data-field="design-arrange"${selectedCount < 2 ? ' disabled' : ''}>
        <option value="" selected>Arrange</option>
        <optgroup label="Align">
          <option value="left">Align left</option><option value="center">Align horizontal center</option><option value="right">Align right</option>
          <option value="top">Align top</option><option value="middle">Align vertical center</option><option value="bottom">Align bottom</option>
        </optgroup>
        <optgroup label="Distribute" ${selectedCount < 3 ? 'disabled' : ''}>
          <option value="distribute-x">Distribute horizontally</option><option value="distribute-y">Distribute vertically</option>
        </optgroup>
      </select>
    </div>
  </div>`;
}

export function layerPanel(slide, selection) {
  const selected = new Set(selection);
  const layers = slideLayers(slide).reverse();
  if (!layers.length) return '<p class="design-layer-empty">Add a text box, image or video to this slide.</p>';
  return `<ul class="design-layer-list">${layers.map(({ key, kind, label, type }) => {
    const pressed = selected.has(key);
    const description = label && label !== type ? `${type}, ${label}` : type;
    return `<li class="design-layer${pressed ? ' selected' : ''}">
      <button type="button" class="design-layer-name" data-action="select-design-layer" data-key="${esc(key)}" aria-pressed="${pressed}" aria-label="${esc(description)}" title="${esc(description)}">
        ${icon(kind)}<span>${esc(label || type)}</span>
      </button>
      <button type="button" class="design-layer-toggle" data-action="select-design-layer" data-key="${esc(key)}" data-multiple aria-pressed="${pressed}" aria-label="${esc(`${pressed ? 'Remove from selection' : 'Add to selection'}: ${description}`)}">
        ${icon(pressed ? 'check' : 'plus')}
      </button>
    </li>`;
  }).join('')}</ul>`;
}

export function themeLibrary(design) {
  const themes = design?.themes ?? [];
  return `<div class="design-actions design-themes">
    ${themes.length ? `<label class="sr-only" for="design-theme">Apply saved theme</label><select id="design-theme" data-field="design-theme"><option value="" selected>Saved themes</option>${themes.map(selectOption).join('')}</select>` : ''}
    ${actionButton('save-design-theme', 'Save theme')}
  </div>`;
}

export function sidebarToggles({ slidesCollapsed, inspectorCollapsed } = {}) {
  return `<div class="design-actions design-sidebar-actions" role="group" aria-label="Editor panels">
    ${actionButton('toggle-design-slides', 'Slides panel', { symbol: 'slide', pressed: !slidesCollapsed, title: `${slidesCollapsed ? 'Show' : 'Hide'} slides panel` })}
    ${actionButton('toggle-design-inspector', 'Settings panel', { symbol: 'settings', pressed: !inspectorCollapsed, title: `${inspectorCollapsed ? 'Show' : 'Hide'} settings panel` })}
  </div>`;
}

export function snappingGuides(guides = {}) {
  return `${Number.isFinite(guides.x) ? `<i class="design-guide vertical" style="left:${guides.x}%"></i>` : ''}
    ${Number.isFinite(guides.y) ? `<i class="design-guide horizontal" style="top:${guides.y}%"></i>` : ''}`;
}
