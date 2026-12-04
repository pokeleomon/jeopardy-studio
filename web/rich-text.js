export const RICH_TEXT_FONTS = Object.freeze({
  default: { label: 'Slide default', stack: 'var(--slide-font)' },
  arial: { label: 'Arial', stack: 'Arial,sans-serif' },
  georgia: { label: 'Georgia', stack: 'Georgia,serif' },
  times: { label: 'Times New Roman', stack: 'Times New Roman,serif' },
  verdana: { label: 'Verdana', stack: 'Verdana,sans-serif' },
  trebuchet: { label: 'Trebuchet MS', stack: 'Trebuchet MS,sans-serif' },
  courier: { label: 'Courier New', stack: 'Courier New,monospace' },
  alfa: { label: 'Alfa Slab One', stack: 'Alfa Slab One,serif' },
});

export const RICH_TEXT_MIN_SIZE = 8;
export const RICH_TEXT_MAX_SIZE = 144;

const flags = ['bold', 'italic', 'underline'];
const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const sizeStyle = size => `calc(${size} * var(--rich-text-scale, 1px))`;
const caretMarker = '\u200b';
let nextCaretMarker = 0;

export const escapeRichTextHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => htmlEscapes[char]);

function normalizeColor(value) {
  if (typeof value !== 'string') return undefined;
  const hex = value.trim().match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i)?.[1].toLowerCase();
  if (!hex) return undefined;
  return `#${hex.length <= 4 ? [...hex].map(char => char.repeat(2)).join('') : hex}`;
}

function cssColor(value) {
  const hex = normalizeColor(value);
  if (hex || !value) return hex;
  const match = value.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/i);
  if (!match) return undefined;
  const colors = match.slice(1, 4).map(Number);
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (colors.some(channel => channel > 255) || !Number.isFinite(alpha) || alpha > 1 || alpha < 0) return undefined;
  if (alpha < 1) colors.push(Math.round(alpha * 255));
  return `#${colors.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function normalizeSize(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) value = Number(value);
  if (!Number.isFinite(value)) return undefined;
  return Math.round(Math.min(RICH_TEXT_MAX_SIZE, Math.max(RICH_TEXT_MIN_SIZE, value)));
}

function normalizeFormat(run) {
  const format = {};
  const color = normalizeColor(run.color);
  const highlight = normalizeColor(run.highlight);
  const fontSize = normalizeSize(run.fontSize);
  if (color) format.color = color;
  if (highlight) format.highlight = highlight;
  if (typeof run.fontFamily === 'string' && Object.hasOwn(RICH_TEXT_FONTS, run.fontFamily)) format.fontFamily = run.fontFamily;
  if (fontSize !== undefined) format.fontSize = fontSize;
  for (const flag of flags) {
    if (typeof run[flag] === 'boolean') format[flag] = run[flag];
  }
  return format;
}

function appendRun(runs, text, format) {
  if (!text) return;
  const previous = runs.at(-1);
  if (previous && Object.keys(format).length === Object.keys(previous).length - 1 &&
      Object.entries(format).every(([field, value]) => previous[field] === value)) {
    previous.text += text;
  } else {
    runs.push({ text, ...format });
  }
}

export function normalizeRichText(richText) {
  const runs = [];
  if (!Array.isArray(richText)) return runs;
  for (const run of richText) {
    if (typeof run?.text === 'string') appendRun(runs, run.text, normalizeFormat(run));
  }
  return runs;
}

function formatStyles(run) {
  const styles = [];
  if (run.color) styles.push(`color:${run.color}`);
  if (run.highlight) styles.push(`background-color:${run.highlight}`);
  if (run.fontFamily) styles.push(`font-family:${RICH_TEXT_FONTS[run.fontFamily].stack}`);
  if (run.fontSize) styles.push(`font-size:${sizeStyle(run.fontSize)}`);
  if (run.bold !== undefined) styles.push(`font-weight:${run.bold ? 'bold' : 'normal'}`);
  if (run.italic !== undefined) styles.push(`font-style:${run.italic ? 'italic' : 'normal'}`);
  if (run.underline !== undefined) styles.push(`text-decoration:${run.underline ? 'underline' : 'none'}`);
  return styles.join(';');
}

function renderRun(run) {
  const styles = formatStyles(run);
  const text = escapeRichTextHtml(run.text);
  return styles ? `<span style="${styles}">${text}</span>` : text;
}

export function renderRichText(box) {
  const runs = normalizeRichText(box?.richText);
  return runs.length ? runs.map(renderRun).join('') : escapeRichTextHtml(box?.text);
}

const simplifiedFamily = value => value.replace(/["'\s]/g, '').toLowerCase();
function cssFont(value) {
  if (!value) return undefined;
  const family = simplifiedFamily(value);
  return Object.keys(RICH_TEXT_FONTS).find(key => {
    const stack = simplifiedFamily(RICH_TEXT_FONTS[key].stack);
    return family === stack || family === stack.split(',')[0];
  });
}

function formatForNode(node, inherited) {
  const format = { ...inherited };
  const { style, tagName } = node;
  if (tagName === 'B' || tagName === 'STRONG') format.bold = true;
  if (tagName === 'I' || tagName === 'EM') format.italic = true;
  if (tagName === 'U') format.underline = true;
  if (!style) return format;

  const color = cssColor(style.color || (tagName === 'FONT' ? node.getAttribute('color') : ''));
  const highlight = cssColor(style.backgroundColor);
  const fontFamily = cssFont(style.fontFamily || (tagName === 'FONT' ? node.getAttribute('face') : ''));
  const fontSize = normalizeSize(style.fontSize.match(/^calc\(\s*(\d+)\s*\*\s*var\(--rich-text-scale,\s*1px\)\s*\)$/)?.[1]);
  if (color) format.color = color;
  if (highlight) format.highlight = highlight;
  if (fontFamily) format.fontFamily = fontFamily;
  if (fontSize) format.fontSize = fontSize;
  if (style.fontWeight === 'normal' || style.fontWeight === '400') format.bold = false;
  else if (style.fontWeight === 'bold' || Number(style.fontWeight) >= 600) format.bold = true;
  if (style.fontStyle === 'normal') format.italic = false;
  else if (/^(italic|oblique)/.test(style.fontStyle)) format.italic = true;
  const decoration = style.textDecorationLine || style.textDecoration;
  if (decoration === 'none') format.underline = false;
  else if (/\bunderline\b/.test(decoration)) format.underline = true;
  return format;
}

const isTextBlock = node => node.nodeType === 1 && /^(DIV|P|LI)$/.test(node.tagName);
const hiddenMarkup = new Set(['SCRIPT', 'STYLE', 'TEMPLATE']);

function readChildren(parent, runs, format, inCaretMarker = false) {
  let previous;
  for (const child of parent.childNodes) {
    if (child.nodeType === 3 && !child.data) continue;
    if (child.nodeType !== 3 && (child.nodeType !== 1 || hiddenMarkup.has(child.tagName))) continue;
    if (previous && (isTextBlock(previous) || isTextBlock(child))) appendRun(runs, '\n', {});

    if (child.nodeType === 3) {
      appendRun(runs, inCaretMarker ? child.data.replaceAll(caretMarker, '') : child.data, format);
    } else if (child.tagName === 'BR') {
      // Chromium leaves a terminal BR as a caret placeholder in an otherwise empty line.
      if (child.nextSibling) appendRun(runs, '\n', format);
    } else {
      readChildren(child, runs, formatForNode(child, format), inCaretMarker || child.hasAttribute('data-rich-text-caret'));
    }
    previous = child;
  }
}

export function readRichText(editable) {
  const runs = [];
  readChildren(editable, runs, {});
  return {
    text: runs.map(run => run.text).join(''),
    richText: runs.some(run => Object.keys(run).length > 1) ? runs : null,
  };
}

function inside(editable, range) {
  return range && editable.contains(range.startContainer) && editable.contains(range.endContainer);
}

export function getRichTextFormat(editable, range) {
  if (!inside(editable, range)) return {};
  const ancestors = [];
  let node = range.startContainer;
  if (node.nodeType === 1 && !range.collapsed) node = node.childNodes[range.startOffset] ?? node;
  while (node !== editable) {
    if (node.nodeType === 1) ancestors.unshift(node);
    node = node.parentNode;
  }
  return ancestors.reduce((format, ancestor) => formatForNode(ancestor, format), {});
}

function selectCaretMarker(editable, selection, range) {
  const doc = editable.ownerDocument;
  let node = range.startContainer;
  let offset = range.startOffset;
  if (node.nodeType !== 3 || node.data[offset - 1] !== caretMarker ||
      !node.parentElement.closest('[data-rich-text-caret]')) {
    const marker = String(++nextCaretMarker);
    const styles = formatStyles(getRichTextFormat(editable, range));
    // A styled character keeps pending formatting when a toolbar control takes focus.
    doc.execCommand('insertHTML', false, `<span data-rich-text-caret="${marker}"${styles ? ` style="${styles}"` : ''}>${caretMarker}</span>`);
    node = editable.querySelector(`[data-rich-text-caret="${marker}"]`)?.firstChild;
    if (node?.nodeType !== 3) return false;
    offset = 1;
  }

  const markerRange = doc.createRange();
  markerRange.setStart(node, offset - 1);
  markerRange.setEnd(node, offset);
  selection.removeAllRanges();
  selection.addRange(markerRange);
  return true;
}

function applyFontSize(editable, value) {
  const doc = editable.ownerDocument;
  doc.execCommand('styleWithCSS', false, false);
  // Chromium's native size command preserves undo and only accepts HTML font steps.
  doc.execCommand('fontSize', false, '7');

  for (const font of editable.querySelectorAll('font[size="7"]')) {
    font.removeAttribute('size');
    font.style.fontSize = sizeStyle(value);
  }
}

export function applyRichTextFormat(editable, range, field, value) {
  const doc = editable.ownerDocument;
  const selection = doc.getSelection();
  if (!selection || !inside(editable, range)) return null;

  editable.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);
  const format = normalizeFormat({ [field]: value });
  const formattedValue = format[field];
  const valid = flags.includes(field) || field === 'clear' || formattedValue !== undefined || field === 'highlight' && value === null;
  if (!valid) return range.cloneRange();
  const markerSelected = selection.isCollapsed && selectCaretMarker(editable, selection, range);

  if (field === 'fontSize' && formattedValue) {
    applyFontSize(editable, formattedValue);
  } else if (field === 'clear') {
    doc.execCommand('removeFormat');
  } else {
    doc.execCommand('styleWithCSS', false, true);
    if (flags.includes(field)) {
      if (typeof formattedValue !== 'boolean' || doc.queryCommandState(field) !== formattedValue || doc.queryCommandIndeterm(field)) {
        doc.execCommand(field);
      }
    } else if (field === 'fontFamily' && formattedValue) {
      doc.execCommand('fontName', false, RICH_TEXT_FONTS[formattedValue].stack);
    } else if (field === 'color' && formattedValue) {
      doc.execCommand('foreColor', false, formattedValue);
    } else if (field === 'highlight' && (formattedValue || value === null)) {
      doc.execCommand('hiliteColor', false, formattedValue || 'transparent');
    }
  }

  if (markerSelected) selection.collapseToEnd();
  const updated = selection.rangeCount ? selection.getRangeAt(0) : null;
  return inside(editable, updated) ? updated.cloneRange() : null;
}
