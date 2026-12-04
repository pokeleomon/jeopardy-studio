import { escapeRichTextHtml as esc, renderRichText, RICH_TEXT_FONTS, RICH_TEXT_MIN_SIZE, RICH_TEXT_MAX_SIZE } from './rich-text.js';

const directions = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const alignments = ['left', 'center', 'right'];
const alignmentPaths = {
  left: 'M3 5h18M3 10h12M3 15h18M3 20h12',
  center: 'M3 5h18M6 10h12M3 15h18M6 20h12',
  right: 'M3 5h18M9 10h12M3 15h18M9 20h12',
};

function icon(path) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

export function slideTextElement(box, geometry = box, { id, editing = false, selected = false, primary = false, number } = {}) {
  const label = primary ? 'Slide text' : number ? `Text box ${number}` : 'Text box';
  const key = esc(id ?? box.id);
  const coordinate = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const { x, y, w, h } = geometry;
  const bounds = `left:${coordinate(x, 7)}%;top:${coordinate(y, 8)}%;width:${coordinate(w, 86)}%;height:${coordinate(h, 84)}%;--text-box-y:${coordinate(y, 8)}`;
  const positionAttrs = editing ? ` data-text-object="${key}" tabindex="0" role="group" aria-label="${label} position"` : '';
  const textAttrs = editing ? ` contenteditable="true" role="textbox" aria-multiline="true" aria-label="${label}" spellcheck="true" data-slide-text="${key}" data-placeholder="Type on the slide"` : '';
  const handles = editing ? `<span class="text-move-handle" data-text-move title="Move text box" aria-hidden="true">${icon('M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3')}</span>${directions.map(direction => `<span class="text-resize-handle" data-text-resize="${direction}" aria-hidden="true"></span>`).join('')}` : '';
  return `<div class="slide-text-object${primary ? ' is-primary' : ''}${editing && selected ? ' selected' : ''}" style="${bounds}"${positionAttrs}${!primary && alignments.includes(box.align) ? ` data-text-box-align="${box.align}"` : ''}><div class="slide-text"><div class="slide-text-content"${textAttrs}>${renderRichText(box)}</div></div>${handles}</div>`;
}

export function textToolbar({ disabled = false, canDelete = false } = {}) {
  const lock = disabled ? ' disabled' : '';
  return `<div class="text-edit-toolbar" data-text-toolbar role="group" aria-label="Text formatting">
    <div class="text-tool-group">
      <select class="text-font-family" data-text-format="fontFamily" aria-label="Font family" title="Font family"${lock}>${Object.entries(RICH_TEXT_FONTS).map(([id, font]) => `<option value="${esc(id)}">${esc(font.label)}</option>`).join('')}</select>
      <input class="text-font-size" type="number" data-text-format="fontSize" aria-label="Font size" title="Font size" placeholder="Size" min="${RICH_TEXT_MIN_SIZE}" max="${RICH_TEXT_MAX_SIZE}" step="1"${lock}>
    </div>
    <div class="text-tool-group" role="group" aria-label="Text style">
      <button type="button" class="button square" data-text-format="bold" aria-label="Bold" title="Bold" aria-pressed="false"${lock}><strong>B</strong></button>
      <button type="button" class="button square" data-text-format="italic" aria-label="Italic" title="Italic" aria-pressed="false"${lock}><em>I</em></button>
      <button type="button" class="button square" data-text-format="underline" aria-label="Underline" title="Underline" aria-pressed="false"${lock}><span class="text-underline-icon">U</span></button>
    </div>
    <div class="text-tool-group" role="group" aria-label="Text alignment">${alignments.map(align => {
      const label = `Align ${align}`;
      return `<button type="button" class="button square" data-text-align="${align}" aria-label="${label}" title="${label}" aria-pressed="false"${lock}>${icon(alignmentPaths[align])}</button>`;
    }).join('')}</div>
    <div class="text-tool-group text-tool-colors">
      <label>Text color<input type="color" data-text-format="color" value="#000000"${lock}></label>
      <label>Highlight<input type="color" data-text-format="highlight" value="#fff099"${lock}></label>
    </div>
    <button type="button" class="button" data-text-format="clear" aria-label="Clear formatting" title="Clear formatting"${lock}>Clear</button>
    <button type="button" class="button quiet danger" data-action="remove-text-box" title="Delete the selected text box"${canDelete ? '' : ' disabled'}>Delete text box</button>
  </div>`;
}
