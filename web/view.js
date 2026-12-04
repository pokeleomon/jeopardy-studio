import { boardLayout, cluePages, finalAvailable, gameColors, parseColor, primaryText, readableInk, textBox, tileInfo, tileKey, videoSource, webUrl } from './model.js';
import { slideTextElement } from './text-editor-view.js';

const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  play: '<path d="m9 5 11 7-11 7z"/>', folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  board: '<rect x="3" y="4" width="18" height="15" rx="2"/><path d="M3 9h18M9 9v10m6-10v10"/>',
  slide: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 10h8m-8 4h6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1"/><path d="m4 18 5-5 3 3 4-5 4 5"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 4 4 10-10"/>',
  fill: '<path d="m6 15 8-8 6 6-8 8zm4-12 6 6M3 21h18"/>',
  undo: '<path d="m8 6-5 5 5 5M3 11h12a5 5 0 0 1 0 10"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  score: '<path d="M5 19v-4m7 4v-8m7 8V5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-.6 2.4-2 .9L4 5.6 2.5 8l1.7 1.8-.2 2.4-1.5 1.5L4 16.4l2.4-.7 2 .9L9 19h3l.6-2.4 2-.9 2.4.7 1.5-2.7-1.5-1.5-.2-2.4L18.5 8 17 5.6l-2.4.7-2-.9L12 3z" transform="translate(1.5 1)"/>',
  text: '<path d="M4 6h16M12 6v12m-3 0h6M4 6v3m16-3v3"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6"/>',
};

export const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
export const button = (action, text, symbol = '', kind = 'quiet', data = '', title = '') =>
  `<button type="button" data-action="${action}" data-key="${esc(data)}" class="button ${kind}"${title ? ` title="${esc(title)}"${text ? ` aria-label="${esc(title)}"` : ''}` : ''}${action === 'open-scores' ? ' aria-haspopup="dialog"' : ''}>${symbol ? icon(symbol) : ''}${text ? `<span>${esc(text)}</span>` : `<span class="sr-only">${esc(title)}</span>`}</button>`;
export const color = (value, fallback) => parseColor(value) ?? fallback;
const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function themeStyle(game) {
  return Object.entries(gameColors(game)).filter(([, value]) => value).map(([key, value]) => `--board-${key}:${value}`).join(';');
}

export function layoutStyle(game) {
  const layout = boardLayout(game);
  const boardWeight = layout.headerHeight + layout.rowHeight * game.rows.length + (game.extras.final ? layout.finalHeight : 0);
  const weights = [['headerShare', layout.headerHeight], ['rowShare', layout.rowHeight], ['finalShare', layout.finalHeight]];
  return [...Object.entries(layout).map(([key, value]) => `--layout-${key}:${value / 100}`),
    ...weights.map(([key, value]) => `--layout-${key}:${100 * value / boardWeight}cqh`),
    `--layout-scoreShare:${100 * layout.scoreHeight / (layout.scoreHeight + boardWeight)}%`].join(';');
}

export function board(game, { editing = false, run, showFinal = game.extras.final } = {}) {
  const covered = new Set([...(run?.used ?? []), ...(run?.skipped ?? [])]);
  const header = game.categories.map(category => {
    const name = esc(category.name);
    return `<th scope="col" class="category-cell" data-category-id="${esc(category.id)}" style="--category-color:${color(category.color, 'var(--board-header)')};--category-ink:${color(category.textColor, 'var(--board-text)')}">${editing
      ? `<button type="button" class="category" data-action="category-settings" data-key="${esc(category.id)}">${name}</button>`
      : `<span class="category">${name}</span>`}</th>`;
  }).join('');
  const rows = game.rows.map(row => `<tr data-row-id="${esc(row.id)}" style="--row-color:${color(row.color, 'var(--board-tile)')};--row-accent:${color(row.accent, 'var(--board-accent)')}">${game.categories.map(category => {
    const key = tileKey(category.id, row.id);
    const { label } = tileInfo(game, key);
    const clue = game.clues[key];
    const isCovered = covered.has(key);
    const hasClue = clue?.staged?.steps?.some(step => step.text?.trim() || step.src?.trim()) ||
      cluePages(clue).some(({ slide }) => slide.text.trim() || slide.media.length || slide.textBoxes?.some(box => box.text.trim()));
    const overrides = `--tile-color:${color(clue?.tileColor, 'var(--row-color)')};--tile-accent:${color(clue?.tileAccent, 'var(--row-accent)')}`;
    return `<td class="tile-cell${isCovered ? ' covered-cell' : ''}" style="${overrides}"><button type="button" class="tile${isCovered ? ' covered' : ''}${row.kind === 'special' ? ' special' : ''}" data-action="${editing ? 'edit-clue' : 'play-clue'}" data-key="${esc(key)}" aria-label="${esc(`${category.name}, ${label}${isCovered ? ', used' : ''}`)}" ${isCovered ? 'disabled' : ''}>${isCovered ? '' : esc(row.kind === 'special' ? 'Special question' : label)}${editing && clue?.dailyDouble ? '<small class="daily-tile-mark">DD</small>' : ''}${editing && !hasClue ? '<i aria-hidden="true"></i>' : ''}</button></td>`;
  }).join('')}</tr>`).join('');
  const finalLocked = !editing && run && !finalAvailable(game, run);
  const final = showFinal ? `<tfoot><tr><td colspan="${game.categories.length}"><button type="button" class="final-tile" data-action="${editing ? 'edit-clue' : 'play-clue'}" data-key="final"${finalLocked ? ` disabled title="${covered.has('final') ? 'Final Jeopardy is used' : 'Finish the other clues to unlock Final Jeopardy'}"` : ''}>${covered.has('final') ? 'Final Jeopardy · Used' : 'Final Jeopardy'}</button></td></tr></tfoot>` : '';
  return `<div class="board-frame" style="${themeStyle(game)};${layoutStyle(game)}">
    <div class="board-scroll" data-board-scroll tabindex="0" role="region" aria-label="Board scroll area">
      <table class="board-grid" aria-label="Game board" style="--columns:${game.categories.length};--rows:${game.rows.length}"><thead><tr>${header}</tr></thead><tbody>${rows}</tbody>${final}</table>
    </div>
    <div class="board-overflow" hidden><div>More categories</div><div>${button('scroll-left', '', 'left', 'square', '', 'Previous categories')}${button('scroll-right', '', 'right', 'square', '', 'Next categories')}</div></div>
  </div>`;
}

export function slideCanvas(game, slide, title, { editing = false, selected = null, selectedText = null, id = '', clickLabel = '' } = {}) {
  const fonts = { sans: 'var(--body-font)', slab: 'var(--board-font)', serif: 'Georgia,serif', mono: 'Consolas,monospace' };
  const colors = gameColors(game);
  const foreground = color(slide.color, colors.slideText);
  const background = color(slide.background, colors.slide);
  const alignment = ['left', 'center', 'right'].includes(slide.align) ? slide.align : 'center';
  const media = slide.media.map(item => mediaBox(item, editing, selected === item.id)).join('');
  const primary = slide.hidePrimaryText ? '' : slideTextElement(slide, textBox(slide), { id: primaryText, editing, selected: selectedText === primaryText, primary: true });
  const textLayers = (slide.textBoxes ?? []).map((box, index) => slideTextElement(box, box, {
    id: box.id, editing, selected: selectedText === box.id, number: index + 1,
  })).join('');
  return `<div class="slide-canvas${editing ? ' editable' : ''}" ${id ? `id="${esc(id)}"` : ''} style="--slide-bg:${background};--slide-fg:${foreground};--slide-default-fg:${colors.slideText};--slide-font:${fonts[slide.font] ?? fonts.sans};--slide-size:${Math.max(16, Math.min(100, number(slide.size, 60))) / 12.8}cqw;--slide-align:${alignment};--slide-weight:${slide.font === 'slab' || !slide.bold ? '400' : '700'}" ${editing ? 'data-drop-zone' : ''}>
    ${title ? `<div class="slide-kicker">${esc(title)}</div>` : ''}
    ${primary}${media}${textLayers}${editing ? '<div class="design-guides" data-snap-guides aria-hidden="true"></div>' : ''}${clickLabel && !editing ? `<button type="button" class="slide-advance" data-action="advance-slide" aria-label="${esc(clickLabel)}"></button>` : ''}
  </div>`;
}

const boxStyle = (item) => `left:${number(item.x, 45)}%;top:${number(item.y, 27)}%;width:${number(item.w, 48)}%;height:${number(item.h, 60)}%`;

function mediaBox(item, editing, selected) {
  const style = boxStyle(item);
  const local = /^\/api\/media\/[a-f\d-]{36}$/i.test(item.src ?? '');
  const url = local ? item.src : webUrl(item.src ?? '')?.href;
  const source = item.kind === 'video' ? (local ? { type: 'video', url } : videoSource(item.src)) : item.kind === 'audio' && url ? { type: 'audio', url } : null;
  const label = item.alt || (item.kind === 'audio' ? 'Clue audio' : source ? 'Clue video' : 'Clue image');
  let content = '<span class="media-error">Media unavailable</span>';
  if (source && editing) content = `<div class="video-placeholder">${icon('video')}<span>${esc(label)}</span></div>`;
  else if (source?.type === 'embed') content = `<iframe src="${esc(source.url)}" title="${esc(label)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  else if (source?.type === 'video') content = `<video src="${esc(source.url)}" controls playsinline aria-label="${esc(label)}" preload="metadata"></video>`;
  else if (source?.type === 'audio') content = `<audio src="${esc(source.url)}" controls aria-label="${esc(label)}" preload="metadata"></audio>`;
  else if (url && item.kind === 'image') content = `<img draggable="false" src="${esc(url)}" alt="${esc(label)}" referrerpolicy="no-referrer">`;
  return `<div class="media-box${editing ? ' movable' : ''}${source && !editing ? ' interactive-media' : ''}${selected ? ' selected' : ''}" style="${style}"${editing ? ` data-media="${esc(item.id)}" tabindex="0" role="button" aria-label="${esc(label)}"` : ''}>${content}${editing && selected ? '<span class="resize-handle" data-resize aria-hidden="true"></span>' : ''}</div>`;
}

export function teamPicture(photo, placeholder = false) {
  const url = /^\/api\/media\/[a-f\d-]{36}$/i.test(photo ?? '') ? photo : null;
  if (url) return `<img class="team-photo" src="${esc(url)}" alt="">`;
  return placeholder ? `<span class="team-photo team-photo-empty" aria-hidden="true">${icon('image')}</span>` : '';
}

export function scoreboard(game, run, visible = true) {
  const colors = gameColors(game);
  const ink = fill => color(game.theme.scoreText, readableInk(fill, colors.scoreBar));
  return `<section class="scoreboard"${visible ? '' : ' hidden'} aria-label="Scoreboard" style="--scorebar-ink:${ink(colors.scoreBar)}"><div class="score-heading" style="--score-ink:${ink(colors.scoreLabel)}">${icon('score')}<span>Scores</span></div>
    <div class="score-list">${run.players.length ? run.players.map(player => {
      const fill = color(player.color, colors.team);
      return `<button type="button" class="score-item" data-action="open-player-score" data-key="${esc(player.id)}" aria-label="Edit ${esc(player.name)} score" aria-haspopup="dialog" aria-describedby="score-${esc(player.id)}" style="--team-fill:${fill};--score-ink:${ink(fill)}"><span class="score-team-name">${teamPicture(player.photo)}<span>${esc(player.name)}</span></span><strong id="score-${esc(player.id)}" data-player-score="${esc(player.id)}">${player.score}</strong></button>`;
    }).join('') : '<span class="no-scores">No contestants added</span>'}</div>
  </section>`;
}
