import assert from 'node:assert/strict';
import test from 'node:test';
import { newSlide } from '../web/model.js';
import {
  applySlideLayout, applyTheme, arrangeLayers, createEditorHistory, findLayout, layerKey, layerPanel, nextLayoutMediaBox,
  saveLayout, saveTheme, slideLayerBounds, slideLayers, snapLayerGeometry, translateLayerGeometry,
} from '../web/design-tools.js';

const box = (x, y, w, h) => ({ x, y, w, h });

test('the image layout positions existing media and preserves the clue, answer navigation, and rich text', () => {
  const slide = {
    ...newSlide('The clue'), onClick: 'board', richText: [{ text: 'The clue', bold: true }],
    media: [{ id: 'image', kind: 'image', src: '/sample.jpg' }, { id: 'other', kind: 'video', src: '/sample.mp4' }],
  };
  assert.equal(applySlideLayout(slide, findLayout({}, 'image-clue')), true);
  assert.equal(slide.text, 'The clue');
  assert.equal(slide.onClick, 'board');
  assert.deepEqual(slide.richText, [{ text: 'The clue', bold: true }]);
  assert.equal(slide.media[1].src, '/sample.mp4');
  assert.ok(slide.textBox.x + slide.textBox.w < slide.media[0].x);
  assert.equal(nextLayoutMediaBox(slide, 'image'), null);
});

test('the video layout reserves space when the video will be added after applying the layout', () => {
  const slide = newSlide('Prompt');
  applySlideLayout(slide, findLayout({}, 'video-prompt'));
  const slot = nextLayoutMediaBox(slide, 'video');
  assert.ok(slot.h >= 50);
  assert.ok(slide.textBox.y >= slot.y + slot.h);
  assert.equal(nextLayoutMediaBox(slide, 'image'), null);
});

test('saved custom layouts copy box placement without copying clue text, formatting spans or media URLs', () => {
  const design = {};
  const source = {
    ...newSlide('Original'), textBox: box(7, 11, 34, 43), richText: [{ text: 'Original', italic: true }],
    textBoxes: [{ ...box(11, 65, 20, 15), id: 'secondary', align: 'right', text: 'Private answer' }],
    media: [{ ...box(55, 8, 30, 40), id: 'photo', kind: 'image', src: '/original.jpg' }],
  };
  const id = saveLayout(design, 'Offer', source);
  const target = { ...newSlide('Destination'), media: [{ id: 'new', kind: 'image', src: '/destination.jpg' }] };
  applySlideLayout(target, findLayout(design, id));
  assert.deepEqual(target.textBox, box(7, 11, 34, 43));
  assert.equal(target.text, 'Destination');
  assert.equal(target.richText, undefined);
  assert.equal(target.textBoxes[0].text, '');
  assert.notEqual(target.textBoxes[0].id, 'secondary');
  assert.deepEqual(target.media[0], { ...box(55, 8, 30, 40), id: 'new', kind: 'image', src: '/destination.jpg' });
  assert.doesNotMatch(JSON.stringify(design), /Private answer|Original|original\.jpg/);
});

test('layouts can add or remove a blank main box while keeping existing clue text', () => {
  const design = {};
  const source = { ...newSlide(), hidePrimaryText: true };
  const id = saveLayout(design, 'Extra boxes only', source);
  const empty = newSlide();
  const ready = newSlide('An actual clue');
  applySlideLayout(empty, findLayout(design, id));
  applySlideLayout(ready, findLayout(design, id));
  assert.equal(slideLayers(empty).length, 0);
  assert.equal(slideLayers(ready)[0].label, 'An actual clue');
  applySlideLayout(empty, findLayout(design, 'text-only'));
  assert.equal(slideLayers(empty)[0].id, 'primary');
});

test('saved theme colors match the source game even when applying to a different palette', () => {
  const design = {};
  const source = { theme: { line: '#123456', slideText: '#abcdef' }, palette: 'Paper' };
  const id = saveTheme(design, 'My colors', source);
  source.theme.line = '#000000';
  const target = { theme: { line: '#555555', finalText: '#333333' }, palette: 'Classic' };
  assert.equal(applyTheme(target, design, id), true);
  assert.deepEqual(target, { theme: { line: '#123456', slideText: '#abcdef' }, palette: 'Paper' });
});

test('a move snaps the closest edges and centers on either axis', () => {
  const moved = snapLayerGeometry(box(29, 39, 20, 30), [box(50, 5, 10, 70)]);
  assert.deepEqual(moved, { geometry: box(30, 40, 20, 30), guides: { x: 50, y: 40 } });
});

test('a resize snaps only the active edge and respects the minimum size', () => {
  const result = snapLayerGeometry(box(10, 12, 9, 15), [box(20, 0, 20, 100)], { handle: 'e' });
  assert.deepEqual(result, { geometry: box(10, 12, 10, 15), guides: { x: 20, y: null } });
  const constrained = snapLayerGeometry(box(10, 12, 6, 15), [box(15, 0, 20, 100)], { handle: 'e' });
  assert.deepEqual(constrained, { geometry: box(10, 12, 6, 15), guides: { x: null, y: null } });
});

test('a group drag shares one bounded delta and preserves spacing', () => {
  const layers = [box(10, 20, 20, 20), box(65, 50, 25, 30)];
  assert.deepEqual(slideLayerBounds(layers), box(10, 20, 80, 60));
  assert.deepEqual(translateLayerGeometry(layers, 30, -35), [box(20, 0, 20, 20), box(75, 30, 25, 30)]);
});

test('selected text and media align to selection edges while unselected objects stay in place', () => {
  const slide = {
    ...newSlide('Clue'), textBox: box(9, 10, 20, 30),
    media: [{ ...box(38, 35, 15, 30), id: 'image', kind: 'image' }, { ...box(65, 8, 25, 30), id: 'other', kind: 'image' }],
  };
  const selected = [layerKey('text', 'primary'), layerKey('media', 'image')];
  assert.equal(arrangeLayers(slide, selected, 'right'), true);
  assert.deepEqual(slideLayers(slide).map(layer => layer.geometry.x), [33, 38, 65]);
});

test('horizontal distribution evenly spaces different-sized layers between outer edges', () => {
  const slide = {
    ...newSlide('Clue'), textBox: box(7, 10, 20, 30),
    textBoxes: [{ ...box(30, 10, 17, 30), text: 'More', id: 'secondary' }],
    media: [{ ...box(75, 35, 15, 30), id: 'image', kind: 'image' }],
  };
  const selected = slideLayers(slide).map(layer => layer.key);
  assert.equal(arrangeLayers(slide, selected, 'distribute-x'), true);
  assert.deepEqual(slideLayers(slide).map(layer => layer.geometry.x).sort((a, b) => a - b), [7, 42.5, 75]);
});

test('the layer list exposes additive selection and escapes user content in labels', () => {
  const slide = { ...newSlide('<img onerror=x>'), media: [{ id: 'image', kind: 'image', alt: 'Clue photo' }] };
  const markup = layerPanel(slide, new Set([layerKey('media', 'image')]));
  assert.match(markup, /data-key="media:image"[^>]*aria-pressed="true"/);
  assert.match(markup, /data-multiple/);
  assert.match(markup, /&lt;img onerror=x&gt;/);
  assert.doesNotMatch(markup, /<img/);
});

test('editor history groups one edit, restores independent snapshots, and clears redo after a branch', () => {
  const state = { slide: { text: 'Clue', textBox: box(7, 10, 20, 30) } };
  const history = createEditorHistory(state);
  state.slide.text = 'Clue a';
  assert.equal(history.commit(state, { mergeKey: 'text' }), true);
  state.slide.text = 'Clue answer';
  assert.equal(history.commit(state, { mergeKey: 'text' }), true);
  assert.equal(history.commit(state), false);
  const restored = history.undo();
  assert.equal(restored.slide.text, 'Clue');
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  restored.slide.textBox.x = 9;
  assert.equal(history.redo().slide.textBox.x, 7);
  assert.equal(history.undo().slide.textBox.x, 7);
  assert.equal(history.commit(restored), true);
  assert.equal(history.canRedo, false);
});
