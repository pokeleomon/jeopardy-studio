import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRichText, renderRichText } from '../web/rich-text.js';

test('plain-text slides preserve line breaks and escape markup characters', () => {
  assert.equal(renderRichText({ text: '<slide> "A&B"\nNext' }), '&lt;slide&gt; &quot;A&amp;B&quot;\nNext');
});

test('rich text renders safe formatting alongside unchanged surrounding text', () => {
  const html = renderRichText({ richText: [
    { text: 'Before ' },
    { text: '<answer>', color: '#E23', highlight: '#FFF431', fontFamily: 'georgia', fontSize: 56, bold: false, italic: true, underline: true },
    { text: '\nafter' },
  ] });

  assert.match(html, /^Before <span style="[^>]+">&lt;answer&gt;<\/span>\nafter$/);
  assert.match(html, /color:#ee2233/);
  assert.match(html, /background-color:#fff431/);
  assert.match(html, /font-family:Georgia,serif/);
  assert.match(html, /font-size:calc\(56 \* var\(--rich-text-scale, 1px\)\)/);
  assert.match(html, /font-weight:normal/);
  assert.match(html, /font-style:italic/);
  assert.match(html, /text-decoration:underline/);
});

test('stored runs cannot inject markup, URLs, or arbitrary CSS', () => {
  assert.equal(renderRichText({ richText: [{
    text: '<img src=x onerror=alert(1)>', color: 'red;display:none', highlight: 'url(evil)',
    fontFamily: 'constructor', fontSize: '40px;background:green', bold: 'true', style: 'display:none',
  }] }), '&lt;img src=x onerror=alert(1)&gt;');
});

test('run normalization coalesces adjacent text with equivalent formatting', () => {
  assert.deepEqual(normalizeRichText([
    { text: 'A', color: '#E23' }, { text: 'B', color: '#ee2233' }, { text: '' }, { text: 'C' }, null,
  ]), [{ text: 'AB', color: '#ee2233' }, { text: 'C' }]);
});

test('unusable stored runs fall back to the plain-text field', () => {
  assert.equal(renderRichText({ text: 'Saved text', richText: [null, { text: 123 }] }), 'Saved text');
});
