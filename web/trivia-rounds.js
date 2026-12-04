import { applyScores, gameColors, newId, readableInk, restoreScore, videoSource, webUrl } from './model.js';
import { color, esc, icon, teamPicture } from './view.js';
import { isStagedPlayable, stagedEditor } from './staged-clues.js';

const defaultTitle = 'Lightning round';
const kinds = new Map([['image', 'Picture'], ['audio', 'Audio clip'], ['choice', 'Multiple choice'], ['staged', 'Staged clue']]);
const letters = ['A', 'B', 'C', 'D'];
const revealOrder = [5, 14, 3, 8, 2, 11, 12, 7, 10, 0, 6, 13, 1, 4, 9, 15];
const limit = 9999;
const string = value => typeof value === 'string' ? value : '';
const roundSettings = game => game.lightning ?? (game.lightning = { enabled: false, title: '', points: 1, items: [] });
const configuredItems = game => game.lightning?.items ?? [];
const currentItem = run => lightningActive(run) ? run.lightning.items[run.lightning.index] : undefined;

function mediaAddress(value) {
  const source = string(value).trim();
  return /^\/api\/media\/[a-f\d-]{36}$/i.test(source) ? source : webUrl(source)?.href;
}

function audioSource(value, mediaType) {
  const video = videoSource(string(value));
  if (video) return video;
  const url = mediaAddress(value);
  if (!url) return null;
  const web = webUrl(url);
  const host = web?.hostname.replace(/^www\./, '');
  if (['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com', 'vimeo.com', 'player.vimeo.com'].includes(host)) return null;
  return { type: mediaType === 'video' || /\.(webm|m4v)$/i.test(web?.pathname ?? '') ? 'video' : 'audio', url };
}

export function isLightningItemPlayable(item) {
  if (item.kind === 'staged') return isStagedPlayable(item.staged);
  if (item.kind === 'image') return Boolean(mediaAddress(item.src));
  if (item.kind === 'audio') return Boolean(audioSource(item.src, item.mediaType));
  const choices = item.options?.map(option => string(option).trim()) ?? [];
  return item.kind === 'choice' && Boolean(string(item.prompt).trim() && choices[item.correct]) && choices.filter(Boolean).length >= 2;
}

export function addLightningItem(game, kind) {
  if (!kinds.has(kind)) return false;
  const item = { id: newId(), kind, src: '', prompt: '', answer: '', progressive: false, options: ['', '', '', ''], correct: null };
  roundSettings(game).items.push(item);
  return item;
}

export function moveLightningItem(game, id, offset) {
  const items = configuredItems(game);
  const index = items.findIndex(item => item.id === id);
  const next = index + offset;
  if (![-1, 1].includes(offset) || index < 0 || next < 0 || next >= items.length) return false;
  [items[index], items[next]] = [items[next], items[index]];
  return true;
}

export function removeLightningItem(game, id) {
  const items = configuredItems(game);
  const index = items.findIndex(item => item.id === id);
  if (index === -1) return false;
  items.splice(index, 1);
  return true;
}

function change(target, key, value) {
  if (target[key] === value) return false;
  target[key] = value;
  return true;
}

export function setLightningField(game, field, value, id = '') {
  switch (field) {
    case 'lightning-enabled': return change(roundSettings(game), 'enabled', value === true);
    case 'lightning-title': return change(roundSettings(game), 'title', string(value).slice(0, 80));
    case 'lightning-points': {
      const points = Number(value);
      return Number.isInteger(points) && points > 0 && points <= limit && change(roundSettings(game), 'points', points);
    }
  }
  const item = configuredItems(game).find(entry => entry.id === id);
  if (!item) return false;
  switch (field) {
    case 'lightning-kind': return kinds.has(value) && change(item, 'kind', value);
    case 'lightning-source': return change(item, 'src', string(value).slice(0, 4000));
    case 'lightning-prompt': return change(item, 'prompt', string(value).slice(0, 240));
    case 'lightning-answer': return change(item, 'answer', string(value).slice(0, 300));
    case 'lightning-progressive': return change(item, 'progressive', value === true);
    case 'lightning-correct': {
      const index = String(value).match(/^[0-3]$/) ? Number(value) : null;
      return change(item, 'correct', index);
    }
    default: {
      const index = /^lightning-option-([0-3])$/.exec(field)?.[1];
      return index !== undefined && change(item.options ??= ['', '', '', ''], index, string(value).slice(0, 160));
    }
  }
}

export function lightningAvailable(game, run) {
  return Boolean(game.lightning?.enabled && run && !run.lightning && !run.current && !run.slide &&
    !run.finalScores && !run.used.includes('final') && configuredItems(game).some(isLightningItemPlayable));
}

export function lightningActive(run) {
  return run?.lightning?.status === 'active';
}

export function startLightning(game, run) {
  if (!lightningAvailable(game, run)) return false;
  const { title, points } = game.lightning;
  run.lightning = {
    title: string(title).trim() || defaultTitle,
    points: Number.isInteger(points) && points > 0 && points <= limit ? points : 1,
    status: 'active',
    index: 0,
    items: configuredItems(game).filter(isLightningItemPlayable).map(item => ({
      ...item, options: item.options?.slice(), award: null, revealed: false, visibleSections: 0,
    })),
  };
  return true;
}

export function moveLightningRound(run, offset) {
  if (!lightningActive(run) || ![-1, 1].includes(offset)) return false;
  const index = run.lightning.index + offset;
  if (index < 0 || index >= run.lightning.items.length) return false;
  run.lightning.index = index;
  return true;
}

function itemAnswer(item) {
  return string(item.kind === 'choice' ? item.options?.[item.correct] : item.answer).trim();
}

export function revealLightningAnswer(run) {
  const item = currentItem(run);
  return Boolean(item && itemAnswer(item) && change(item, 'revealed', true));
}

export function revealLightningImage(run) {
  const item = currentItem(run);
  return Boolean(item?.kind === 'image' && item.progressive &&
    change(item, 'visibleSections', Math.min(revealOrder.length, item.visibleSections + 4)));
}

export function finishLightning(run) {
  if (!lightningActive(run)) return false;
  run.lightning.status = 'complete';
  return true;
}

function updateAward(run, item, player, amount, nextAward) {
  if (!applyScores(run, { [player.id]: player.score + amount })) return false;
  run.adjustments.at(-1).lightning = { itemId: item.id, previousAward: item.award };
  item.award = nextAward;
  return true;
}

export function awardLightningPoint(run, playerId) {
  const item = currentItem(run);
  if (!item || item.award) return false;
  const player = run.players.find(entry => entry.id === playerId);
  return Boolean(player && updateAward(run, item, player, run.lightning.points, player.id));
}

export function clearLightningAward(run) {
  const item = currentItem(run);
  if (!item?.award) return false;
  const player = run.players.find(entry => entry.id === item.award);
  return Boolean(player && updateAward(run, item, player, -run.lightning.points, null));
}

export function restoreScoreWithLightning(run) {
  const awardChange = run.adjustments.at(-1)?.lightning;
  if (!restoreScore(run)) return false;
  const item = awardChange && run.lightning?.items.find(entry => entry.id === awardChange.itemId);
  if (item) item.award = awardChange.previousAward;
  return true;
}

function lightningButton(action, label, { symbol = '', kind = 'outline', key = '', disabled = false, title = '' } = {}) {
  return `<button type="button" class="button ${kind}" data-action="lightning-${action}" data-key="${esc(key)}"${disabled ? ' disabled' : ''}${title ? ` aria-label="${esc(title)}" title="${esc(title)}"` : ''}>${symbol ? icon(symbol) : ''}<span${!label ? ' class="sr-only"' : ''}>${esc(label || title)}</span></button>`;
}

function inputField(label, field, value, { key = '', maxLength = 0, type = 'text', range = '', placeholder = '' } = {}) {
  return `<label class="field"><span>${esc(label)}</span><input type="${type}" data-field="lightning-${field}" data-key="${esc(key)}" value="${esc(value)}"${maxLength ? ` maxlength="${maxLength}"` : ''}${range}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}></label>`;
}

function editorItem(item, index, total, workspace, points) {
  const key = esc(item.id);
  const title = `${kinds.get(item.kind) ?? 'Item'} ${index + 1}`;
  const picture = item.kind === 'image';
  const choice = item.kind === 'choice';
  const address = picture && mediaAddress(item.src);
  const typeOptions = Array.from(kinds, ([value, label]) => `<option value="${value}"${value === item.kind ? ' selected' : ''}>${label}</option>`).join('');
  const answerOptions = letters.map((letter, option) => `<option value="${option}"${option === item.correct ? ' selected' : ''}>${letter}</option>`).join('');
  return `<li class="lightning-editor-item">
    <div class="lightning-editor-item-heading"><h3>${title}</h3><div class="lightning-editor-order">
      ${lightningButton('item-up', '', { symbol: 'up', kind: 'square', key: item.id, title: `Move ${title} up`, disabled: index === 0 })}
      ${lightningButton('item-down', '', { symbol: 'down', kind: 'square', key: item.id, title: `Move ${title} down`, disabled: index === total - 1 })}
      ${lightningButton('remove', '', { symbol: 'close', kind: 'square danger', key: item.id, title: `Remove ${title}` })}
    </div></div>
    <div class="lightning-editor-item-fields">
      <label class="field"><span>Item type</span><select data-field="lightning-kind" data-key="${key}">${typeOptions}</select></label>
      ${inputField(choice ? 'Question' : 'Prompt (optional)', 'prompt', item.prompt, { key: item.id, maxLength: 240 })}
      ${item.kind === 'staged' ? stagedEditor(item, workspace, { scope: 'lightning', defaultPoints: points }) : choice ? `<div class="lightning-editor-options">${letters.map((letter, option) => inputField(`Option ${letter}`, `option-${option}`, item.options?.[option], { key: item.id, maxLength: 160 })).join('')}</div>
        <label class="field"><span>Correct option</span><select data-field="lightning-correct" data-key="${key}"><option value=""${item.correct == null ? ' selected' : ''}>Choose an option</option>${answerOptions}</select></label>` : `
        <div class="lightning-editor-source">${address ? `<img src="${esc(address)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}${inputField(picture ? 'Image URL' : 'Audio or video URL', 'source', item.src, { key: item.id, maxLength: 4000, placeholder: picture ? 'https://…' : 'Direct audio, YouTube, Vimeo, or MP4' })}</div>
        ${picture ? `<label class="field"><span>Upload image</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" data-lightning-file="${key}" data-key="${key}"></label><label class="check-field"><input type="checkbox" data-field="lightning-progressive" data-key="${key}"${item.progressive ? ' checked' : ''}>Uncover this picture in steps</label>` : ''}
        ${inputField('Answer (optional)', 'answer', item.answer, { key: item.id, maxLength: 300 })}`}
    </div>
  </li>`;
}

export function lightningEditor(game, workspace = {}) {
  const settings = game.lightning;
  const items = configuredItems(game);
  return `<div class="lightning-editor">
    <label class="check-field"><input type="checkbox" data-field="lightning-enabled"${settings?.enabled ? ' checked' : ''}>Enable during hosting</label>
    <div class="lightning-editor-settings">
      ${inputField('Round name', 'title', settings?.title, { maxLength: 80, placeholder: defaultTitle })}
      ${inputField('Points per item', 'points', settings?.points ?? 1, { type: 'number', range: ` min="1" max="${limit}" step="1"` })}
    </div>
    <ol class="lightning-editor-items" aria-label="Round items">${items.map((item, index) => editorItem(item, index, items.length, workspace, settings?.points ?? 1)).join('')}</ol>
    <p class="lightning-editor-note">Only complete items appear during the round.</p>
    <div class="lightning-editor-add">
      ${lightningButton('add', 'Add picture', { symbol: 'image', key: 'image' })}
      ${lightningButton('add', 'Add audio clip', { symbol: 'plus', key: 'audio' })}
      ${lightningButton('add', 'Add multiple choice', { symbol: 'plus', key: 'choice' })}
      ${lightningButton('add', 'Add staged clue', { symbol: 'plus', key: 'staged' })}
    </div>
  </div>`;
}

function pictureContent(item) {
  const cover = item.progressive && item.visibleSections < revealOrder.length
    ? `<div class="lightning-cover-grid" aria-hidden="true">${revealOrder.map((_, cell) => {
      const covered = revealOrder.indexOf(cell) >= item.visibleSections;
      return `<span${covered ? ' class="lightning-cover"' : ''}></span>`;
    }).join('')}</div>` : '';
  return `<div class="lightning-picture"><div class="lightning-picture-frame${item.progressive ? ' lightning-picture-progressive' : ''}"><img src="${esc(mediaAddress(item.src))}" alt="Trivia picture" draggable="false" referrerpolicy="no-referrer">${cover}</div></div>`;
}

function audioContent(item) {
  const { type, url } = audioSource(item.src, item.mediaType);
  const source = `src="${esc(url)}" data-lightning-media="${esc(item.id)}"`;
  if (type === 'embed') return `<iframe ${source} title="Trivia clip" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  return `<${type} ${source} class="lightning-${type}" controls${type === 'video' ? ' playsinline' : ''} preload="metadata" aria-label="Trivia clip"></${type}>`;
}

function choicesContent(item) {
  return `<ul class="lightning-choices" aria-label="Answer options">${letters.map((letter, index) => {
    const option = string(item.options?.[index]).trim();
    const correct = item.revealed && index === item.correct;
    return option ? `<li${correct ? ' class="lightning-correct-answer"' : ''}><strong>${letter}</strong><span>${esc(option)}</span>${correct ? `${icon('check')}<span class="sr-only">Correct</span>` : ''}</li>` : '';
  }).join('')}</ul>`;
}

function lightningScores(game, run, item) {
  const { points, items } = run.lightning;
  const colors = gameColors(game);
  const scoreInk = color(game.theme.scoreText, readableInk(colors.scoreBar, colors.stage));
  const totals = new Map();
  for (const entry of items) {
    if (entry.award) totals.set(entry.award, (totals.get(entry.award) ?? 0) + points);
  }
  const teams = run.players.map(team => {
    const id = esc(team.id);
    const winner = item.award === team.id;
    const fill = color(team.color, colors.team);
    const ink = color(game.theme.scoreText, readableInk(fill, colors.scoreBar));
    const roundPoints = totals.get(team.id) ?? 0;
    const canAward = !item.award && Number.isSafeInteger(team.score + points);
    return `<li class="lightning-team${winner ? ' lightning-winner' : ''}" style="--lightning-team-fill:${fill};--lightning-team-ink:${ink}">
      <button type="button" class="lightning-award" data-action="lightning-award" data-key="${id}" aria-label="${esc(`Award ${points} ${points === 1 ? 'point' : 'points'} to ${team.name}`)}" aria-describedby="lightning-score-${id}"${canAward ? '' : ' disabled'}>
        ${teamPicture(team.photo, true)}<span class="lightning-team-copy"><span class="lightning-team-name">${esc(team.name)}</span>${roundPoints ? `<small>+${roundPoints} this round</small>` : ''}</span><strong id="lightning-score-${id}" data-player-score="${id}">${team.score}</strong>
      </button>
    </li>`;
  }).join('');
  const winner = run.players.find(player => player.id === item.award);
  return `<aside class="lightning-scores" aria-labelledby="lightning-scores-title" style="--lightning-score-ink:${scoreInk}">
    <div class="lightning-score-heading"><h3 id="lightning-scores-title">Team scores</h3>${run.players.length ? `<span>+${points} per item</span>` : ''}</div>
    ${teams ? `<ul class="lightning-team-list">${teams}</ul>` : '<p>No contestants added</p>'}
    ${winner ? `<div class="lightning-award-summary"><p role="status">${esc(winner.name)} earned ${points} ${points === 1 ? 'point' : 'points'}</p>${lightningButton('clear', 'Clear award', { symbol: 'undo', kind: 'quiet' })}</div>` : ''}
  </aside>`;
}

export function lightningHost(game, run) {
  const item = currentItem(run);
  if (!item) return '';
  const { index, items, title } = run.lightning;
  const hasAnswer = Boolean(itemAnswer(item));
  const prompt = string(item.prompt).trim();
  const content = item.kind === 'image' ? pictureContent(item) : item.kind === 'audio' ? audioContent(item) : choicesContent(item);
  return `<section class="lightning-round" aria-labelledby="lightning-title">
    <div class="lightning-main">
      <div class="lightning-heading"><h2 id="lightning-title">${esc(title)}</h2><span aria-live="polite">${index + 1} of ${items.length}</span></div>
      ${prompt ? `<p class="lightning-prompt">${esc(prompt)}</p>` : ''}
      <div class="lightning-content lightning-content-${item.kind}">${content}</div>
      ${item.revealed && hasAnswer && item.kind !== 'choice' ? `<p class="lightning-answer" role="status"><span>Answer</span> ${esc(itemAnswer(item))}</p>` : ''}
    </div>
    ${lightningScores(game, run, item)}
    <div class="lightning-controls" aria-label="Round controls">
      <div>${lightningButton('prev', 'Previous', { symbol: 'left', disabled: index === 0 })}${item.kind === 'image' && item.progressive && item.visibleSections < revealOrder.length ? lightningButton('reveal-image', 'Uncover more', { symbol: 'image' }) : ''}${hasAnswer && !item.revealed ? lightningButton('reveal', 'Reveal answer', { symbol: 'check' }) : ''}</div>
      <div>${index < items.length - 1 ? lightningButton('next', 'Next', { symbol: 'right', kind: 'primary' }) : ''}${lightningButton('finish', 'Finish round', { kind: index === items.length - 1 ? 'primary' : 'quiet' })}</div>
    </div>
  </section>`;
}
