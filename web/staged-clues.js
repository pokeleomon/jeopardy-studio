import { applyScores, gameColors, newId, readableInk, restoreScore, videoSource, webUrl } from './model.js';
import { color, esc, icon, slideCanvas, teamPicture } from './view.js';

const stepKinds = new Map([['text', 'Text'], ['image', 'Picture'], ['audio', 'Audio clip'], ['video', 'Video clip']]);
const uploadTypes = { image: 'image/png,image/jpeg,image/webp,image/gif,image/avif', audio: 'audio/*', video: 'video/*' };
const maxPoints = 9999;
const maxSeconds = 86400;
const maxSteps = 50;
const maxTemplates = 100;
const wiredMedia = new WeakMap();
const text = value => typeof value === 'string' ? value : '';
const validPoints = value => Number.isInteger(value) && value >= 1 && value <= maxPoints;
const clipKind = kind => kind === 'audio' || kind === 'video';
const stepsOf = sequence => Array.isArray(sequence?.steps) ? sequence.steps : [];

function seconds(value) {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= maxSeconds ? number : NaN;
}

function mediaAddress(value) {
  const source = text(value).trim();
  return /^\/api\/media\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(source) ? source : webUrl(source)?.href;
}

function clipSource(step) {
  const address = mediaAddress(step.src);
  if (!address) return null;
  const hosted = videoSource(address);
  if (hosted?.type !== 'embed') {
    const host = webUrl(address)?.hostname.replace(/^www\./, '');
    if (['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com', 'vimeo.com', 'player.vimeo.com'].includes(host)) return null;
    return { tag: step.kind, url: address };
  }
  const url = new URL(hosted.url);
  const start = seconds(step.start);
  const end = seconds(step.end);
  if (url.hostname === 'player.vimeo.com') {
    if (start > 0) url.hash = `t=${Math.floor(start)}s`;
  } else {
    const requestedStart = start ?? Number(url.searchParams.get('start'));
    const startAt = end != null && end <= requestedStart ? 0 : Math.floor(requestedStart);
    if (startAt > 0) url.searchParams.set('start', startAt);
    else url.searchParams.delete('start');
    if (end > 0) url.searchParams.set('end', Math.ceil(end));
  }
  return { tag: 'iframe', url: url.href };
}

function validStep(step, defaultPoints) {
  if (!step || !validPoints(step.points ?? defaultPoints)) return false;
  if (step.kind === 'text') return Boolean(text(step.text).trim());
  if (step.kind === 'image') return Boolean(mediaAddress(step.src));
  if (!clipKind(step.kind)) return false;
  const start = seconds(step.start);
  const end = seconds(step.end);
  return !Number.isNaN(start) && !Number.isNaN(end) && (end == null || end > (start ?? 0)) && Boolean(clipSource(step));
}

export function isStagedPlayable(sequence, defaultPoints) {
  const steps = stepsOf(sequence);
  return steps.length > 0 && steps.every(step => validStep(step, defaultPoints));
}

function copySequence(sequence) {
  return { answer: text(sequence?.answer), steps: stepsOf(sequence).map(step => ({ ...step })) };
}

export function addStagedStep(target, defaultPoints = 100) {
  if (!target || stepsOf(target.staged).length >= maxSteps) return false;
  const staged = target.staged ??= { steps: [], answer: '' };
  const step = { id: newId(), kind: 'text', text: '', src: '', points: validPoints(defaultPoints) ? defaultPoints : 100, start: null, end: null };
  staged.steps.push(step);
  return step;
}

function changed(object, key, value) {
  if (object[key] === value) return false;
  object[key] = value;
  return true;
}

export function setStagedField(target, field, value, stepId = '') {
  const staged = target?.staged;
  if (!staged) return false;
  if (field === 'staged-answer') return changed(staged, 'answer', text(value).slice(0, 2000));
  const step = stepsOf(staged).find(item => item.id === stepId);
  if (!step) return false;
  switch (field) {
    case 'staged-kind': return stepKinds.has(value) && changed(step, 'kind', value);
    case 'staged-text': return changed(step, 'text', text(value).slice(0, 2000));
    case 'staged-src': return changed(step, 'src', text(value).slice(0, 4000));
    case 'staged-points': return validPoints(Number(value)) && changed(step, 'points', Number(value));
    case 'staged-start':
    case 'staged-end': {
      const time = seconds(value);
      return !Number.isNaN(time) && changed(step, field.slice(7), time);
    }
    default: return false;
  }
}

export function moveStagedStep(target, id, direction) {
  const steps = stepsOf(target?.staged);
  const index = steps.findIndex(step => step.id === id);
  const next = index + direction;
  if (![-1, 1].includes(direction) || index < 0 || next < 0 || next >= steps.length) return false;
  [steps[index], steps[next]] = [steps[next], steps[index]];
  return true;
}

export function removeStagedStep(target, id) {
  const steps = stepsOf(target?.staged);
  const index = steps.findIndex(step => step.id === id);
  if (index < 0) return false;
  steps.splice(index, 1);
  if (!steps.length) removeStagedSequence(target);
  return true;
}

export function removeStagedSequence(target) {
  if (!target?.staged) return false;
  delete target.staged;
  return true;
}

export function saveStagedTemplate(workspace, target, name) {
  const label = text(name).trim().slice(0, 80);
  if (!workspace || !label || !isStagedPlayable(target?.staged)) return false;
  const templates = workspace.stagedTemplates ??= [];
  if (templates.length >= maxTemplates) return false;
  const template = { id: newId(), name: label, staged: copySequence(target.staged) };
  templates.push(template);
  return template;
}

export function applyStagedTemplate(workspace, target, templateId) {
  const template = workspace?.stagedTemplates?.find(item => item.id === templateId);
  if (!target || !isStagedPlayable(template?.staged)) return false;
  target.staged = copySequence(template.staged);
  for (const step of target.staged.steps) step.id = newId();
  return true;
}

const lightningItem = (run, key) => run.lightning?.items?.find(item => item.id === key);

export function activeStaged(run, scope) {
  const stage = run?.staged;
  return stage && (!scope || stage.scope === scope) && stage.steps?.[stage.index] ? stage : null;
}

export function startStaged(run, sequence, { scope = 'board', key = '', title = '', answer = '', answerSlide, defaultPoints = 100 } = {}) {
  if (!run || activeStaged(run) || !['board', 'lightning'].includes(scope) || !isStagedPlayable(sequence, defaultPoints)) return false;
  const item = scope === 'lightning' ? lightningItem(run, key) : null;
  run.staged = item?.stagedRun ?? {
    ...copySequence(sequence), id: newId(), scope, key, title: text(title), index: 0, revealed: false, award: null,
    answer: text(sequence.answer).trim() || text(answer).trim(),
  };
  if (answerSlide && !run.staged.answer) run.staged.answerSlide = structuredClone(answerSlide);
  for (const step of run.staged.steps) step.points ??= defaultPoints;
  return true;
}

export function advanceStaged(run) {
  const stage = activeStaged(run);
  if (!stage || stage.revealed || stage.award || stage.index >= stage.steps.length - 1) return false;
  stage.index += 1;
  return true;
}

export function revealStaged(run) {
  const stage = activeStaged(run);
  return Boolean((stage?.answer || stage?.answerSlide) && changed(stage, 'revealed', true));
}

function setAward(run, stage, playerId, points, award) {
  const player = run.players.find(team => team.id === playerId);
  if (!player || !applyScores(run, { [player.id]: player.score + points })) return false;
  run.adjustments.at(-1).staged = { stageId: stage.id, itemId: stage.scope === 'lightning' ? stage.key : null, previousAward: stage.award };
  stage.award = award;
  return true;
}

export function awardStaged(run, playerId) {
  const stage = activeStaged(run);
  if (!stage || stage.award) return false;
  const points = stage.steps[stage.index].points;
  return setAward(run, stage, playerId, points, { playerId, points });
}

export function clearStagedAward(run) {
  const stage = activeStaged(run);
  return Boolean(stage?.award && setAward(run, stage, stage.award.playerId, -stage.award.points, null));
}

export function closeStaged(run) {
  const stage = activeStaged(run);
  if (!stage) return false;
  const item = stage.scope === 'lightning' ? lightningItem(run, stage.key) : null;
  if (item) item.stagedRun = stage;
  delete run.staged;
  return true;
}

export function restoreScoreWithStaged(run, restore = restoreScore) {
  const adjustment = run.adjustments.at(-1)?.staged;
  if (!restore(run)) return false;
  if (adjustment) {
    const stage = run.staged?.id === adjustment.stageId ? run.staged : lightningItem(run, adjustment.itemId)?.stagedRun;
    if (stage?.id === adjustment.stageId) stage.award = adjustment.previousAward;
  }
  return true;
}

function stagedButton(action, label, { key = '', symbol = '', kind = 'outline', disabled = false, title = '' } = {}) {
  return `<button type="button" class="button ${kind}" data-action="staged-${action}" data-key="${esc(key)}"${disabled ? ' disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>${symbol ? icon(symbol) : ''}<span${label ? '' : ' class="sr-only"'}>${esc(label || title)}</span></button>`;
}

function editorInput(label, field, value, { id = '', type = 'text', attributes = '' } = {}) {
  return `<label class="field"><span>${esc(label)}</span><input type="${type}" data-field="staged-${field}" data-key="${esc(id)}" value="${esc(value)}"${attributes}></label>`;
}

function editorText(label, field, value, id) {
  return `<label class="field staged-field-wide"><span>${esc(label)}</span><textarea rows="2" maxlength="2000" data-field="staged-${field}" data-key="${esc(id)}">${esc(value)}</textarea></label>`;
}

function editorStep(step, index, total, defaultPoints) {
  const number = index + 1;
  const id = step.id;
  const kind = step.kind;
  const media = kind !== 'text';
  const address = clipKind(kind) ? clipSource(step)?.url : '';
  const vimeo = address?.startsWith('https://player.vimeo.com/');
  const youtube = address?.startsWith('https://www.youtube-nocookie.com/');
  const timeAttributes = ` min="0" max="${maxSeconds}" step="any"`;
  const start = seconds(step.start);
  const end = seconds(step.end);
  const invalidRange = clipKind(kind) && end != null && end <= (start ?? 0);
  const options = Array.from(stepKinds, ([type, label]) => `<option value="${type}"${kind === type ? ' selected' : ''}>${label}</option>`).join('');
  return `<li class="staged-editor-step">
    <div class="staged-step-heading"><h3>Step ${number}</h3><div class="staged-button-row">
      ${stagedButton('up', '', { key: id, symbol: 'up', kind: 'square', disabled: index === 0, title: `Move step ${number} up` })}
      ${stagedButton('down', '', { key: id, symbol: 'down', kind: 'square', disabled: index === total - 1, title: `Move step ${number} down` })}
      ${stagedButton('remove', '', { key: id, symbol: 'close', kind: 'square danger', title: `Remove step ${number}` })}
    </div></div>
    <div class="staged-step-fields">
      <label class="field"><span>Step type</span><select data-field="staged-kind" data-key="${esc(id)}">${options}</select></label>
      ${editorInput('Points', 'points', step.points ?? defaultPoints, { id, type: 'number', attributes: ` min="1" max="${maxPoints}" step="1"` })}
      ${editorText(media ? kind === 'image' ? 'Caption or picture description (optional)' : 'Caption (optional)' : 'Clue text', 'text', step.text, id)}
      ${media ? `<div class="staged-editor-source staged-field-wide">
        ${editorInput(kind === 'image' ? 'Picture URL' : 'Clip URL', 'src', step.src, { id, attributes: ' maxlength="4000" placeholder="https://…"' })}
        <label class="field"><span>${kind === 'image' ? 'Upload picture' : 'Upload clip'}</span><input type="file" data-staged-file="${esc(id)}" data-key="${esc(id)}" accept="${uploadTypes[kind] ?? ''}"></label>
      </div>` : ''}
      ${clipKind(kind) ? `<div class="staged-editor-timing staged-field-wide">${editorInput('Start (seconds)', 'start', step.start, { id, type: 'number', attributes: timeAttributes })}${editorInput('End (seconds)', 'end', step.end, { id, type: 'number', attributes: timeAttributes })}</div>` : ''}
      ${invalidRange ? '<p class="staged-editor-note staged-field-wide" role="status">Enter an end time after the start time.</p>' : ''}
      ${vimeo ? '<p class="staged-editor-note staged-field-wide">Vimeo embeds start at the chosen time. Use the player controls to stop at the end of the clip.</p>' : ''}
      ${youtube ? '<p class="staged-editor-note staged-field-wide">YouTube uses whole seconds and may start at a nearby keyframe.</p>' : ''}
    </div>
  </li>`;
}

export function stagedEditor(target, workspace, { scope = 'board', defaultPoints = 100 } = {}) {
  const sequence = target?.staged;
  const steps = stepsOf(sequence);
  const templates = workspace?.stagedTemplates ?? [];
  const complete = isStagedPlayable(sequence, defaultPoints);
  return `<div class="staged-editor" data-staged-scope="${esc(scope)}" data-staged-target="${esc(target?.id)}">
    ${steps.length ? `<ol class="staged-editor-steps" aria-label="Clue steps">${steps.map((step, index) => editorStep(step, index, steps.length, defaultPoints)).join('')}</ol>` : ''}
    <div class="staged-button-row">
      ${stagedButton('add', 'Add step', { symbol: 'plus', kind: steps.length ? 'outline' : 'primary', disabled: steps.length >= maxSteps })}
      ${steps.length > 1 && scope === 'board' ? stagedButton('reset', 'Remove all steps', { kind: 'quiet' }) : ''}
    </div>
    ${steps.length ? `${editorText('Separate answer (optional)', 'answer', sequence?.answer, '')}${!complete ? '<p class="staged-editor-note" role="status">Complete every step before hosting the staged clue.</p>' : ''}` : ''}
    ${steps.length || templates.length ? `<div class="staged-templates">
      ${templates.length ? `<div class="staged-template-row"><label class="field"><span>Saved template</span><select data-staged-template><option value="">Choose a template</option>${templates.map(item => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></label>${stagedButton('apply-template', 'Apply template')}</div>` : ''}
      ${steps.length && templates.length < maxTemplates ? `<div class="staged-template-row"><label class="field"><span>Template name</span><input maxlength="80" data-staged-template-name></label>${stagedButton('save-template', 'Save template')}</div>` : ''}
    </div>` : ''}
  </div>`;
}

function stepContent(step) {
  const caption = text(step.text).trim();
  if (step.kind === 'text') return `<p class="staged-clue-copy">${esc(caption)}</p>`;
  if (step.kind === 'image') return `<figure class="staged-picture"><img src="${esc(mediaAddress(step.src))}" alt="${esc(caption || 'Picture clue')}" referrerpolicy="no-referrer" draggable="false" data-staged-asset>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  const { tag, url } = clipSource(step);
  const clip = tag === 'iframe'
    ? `<iframe src="${esc(url)}" data-staged-embed title="Clue clip" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
    : `<${tag} src="${esc(url)}" data-staged-asset data-staged-start="${seconds(step.start) ?? 0}" data-staged-end="${seconds(step.end) ?? ''}" controls preload="metadata"${tag === 'video' ? ' playsinline' : ''} aria-label="Clue clip"></${tag}>`;
  return `<figure class="staged-clip">${clip}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
}

function scoreControls(game, run, stage, points) {
  if (!run.players.length) return '';
  const colors = gameColors(game);
  const awarded = stage.award;
  const winner = awarded && run.players.find(player => player.id === awarded.playerId);
  return `<div class="staged-scores" aria-label="Award points">${!awarded ? '<span class="staged-score-label">Award to</span>' : ''}${run.players.map(team => {
    const fill = color(team.color, colors.team);
    const ink = color(game.theme.scoreText, readableInk(fill, colors.scoreBar));
    const won = awarded?.playerId === team.id;
    const disabled = awarded || !Number.isSafeInteger(team.score + points);
    return `<button type="button" class="staged-team${won ? ' staged-team-winner' : ''}" data-action="staged-award" data-key="${esc(team.id)}" aria-label="${esc(`Award ${points} ${points === 1 ? 'point' : 'points'} to ${team.name}`)}" style="--staged-team-fill:${fill};--staged-team-ink:${ink}"${disabled ? ' disabled' : ''}>${teamPicture(team.photo)}<span>${esc(team.name)}</span><strong data-player-score="${esc(team.id)}">${team.score}</strong></button>`;
  }).join('')}${winner ? `<div class="staged-award"><span role="status">${esc(winner.name)} earned ${awarded.points} ${awarded.points === 1 ? 'point' : 'points'}</span>${stagedButton('clear', 'Clear award', { symbol: 'undo', kind: 'quiet' })}</div>` : ''}</div>`;
}

export function stagedHost(game, run, { index, total } = {}) {
  const stage = activeStaged(run);
  if (!stage) return '';
  const step = stage.steps[stage.index];
  const next = !stage.revealed && !stage.award && stage.index < stage.steps.length - 1;
  const showAnswer = Boolean(stage.revealed && stage.answerSlide);
  const reveal = (stage.answer || stage.answerSlide) && !stage.revealed;
  const hasRoundPosition = Number.isInteger(index) && Number.isInteger(total);
  const status = `${hasRoundPosition ? `Item ${index + 1} of ${total} · ` : ''}Step ${stage.index + 1} of ${stage.steps.length}`;
  return `<section class="staged-host" aria-label="Staged clue" data-staged-host="${esc(stage.id)}">
    <div class="staged-host-heading">${stage.title ? `<h2>${esc(stage.title)}</h2>` : ''}<span aria-live="polite">${status}</span><strong>${step.points} ${step.points === 1 ? 'point' : 'points'}</strong></div>
    <div class="staged-content staged-content-${showAnswer ? 'answer' : step.kind}" data-staged-content="${esc(`${stage.id}:${stage.index}`)}">
      ${showAnswer ? slideCanvas(game, stage.answerSlide, '') : stepContent(step)}<p class="staged-media-status" data-staged-media-status role="status" hidden>Media unavailable. Continue to another step or reveal the answer.</p>
    </div>
    ${stage.revealed && stage.answer ? `<p class="staged-answer" role="status"><strong>Answer</strong> ${esc(stage.answer)}</p>` : ''}
    ${next || reveal || run.players.length ? `<div class="staged-host-controls" aria-label="Staged clue controls">
      <div class="staged-button-row">${next ? stagedButton('advance', 'Next hint', { symbol: 'right', kind: 'primary' }) : ''}${reveal ? stagedButton('reveal', 'Reveal answer', { symbol: 'check' }) : ''}</div>
      ${scoreControls(game, run, stage, step.points)}
    </div>` : ''}
  </section>`;
}

export function wireStagedMedia(root) {
  for (const asset of root.querySelectorAll('[data-staged-asset]')) {
    if (wiredMedia.has(asset)) continue;
    const fail = () => {
      const status = asset.closest?.('[data-staged-content]')?.querySelector('[data-staged-media-status]');
      if (status) status.hidden = false;
    };
    asset.addEventListener('error', fail);
    if (asset.dataset.stagedStart === undefined) {
      wiredMedia.set(asset, null);
      if (asset.complete && !asset.naturalWidth) fail();
      continue;
    }
    const start = Number(asset.dataset.stagedStart);
    const end = seconds(asset.dataset.stagedEnd);
    const position = () => Math.min(start, Number.isFinite(asset.duration) ? asset.duration : start);
    const seekStart = () => {
      if (asset.readyState > 0 && asset.currentTime !== position()) asset.currentTime = position();
    };
    const bound = () => {
      if (asset.readyState === 0) return;
      if (asset.currentTime < position()) seekStart();
      if (end !== null && asset.currentTime >= end) {
        asset.pause();
        if (asset.currentTime > end) asset.currentTime = end;
      }
    };
    wiredMedia.set(asset, { seekStart });
    asset.addEventListener('loadedmetadata', seekStart);
    asset.addEventListener('timeupdate', bound);
    asset.addEventListener('seeking', bound);
    asset.addEventListener('play', () => {
      if (end !== null && asset.currentTime >= end) seekStart();
      bound();
    });
    seekStart();
    if (asset.error) fail();
  }
}

export function playStagedMedia(root) {
  wireStagedMedia(root);
  const media = root.querySelector('[data-staged-start]');
  if (media) {
    wiredMedia.get(media)?.seekStart();
    void media.play().catch(() => {});
    return;
  }
  const embed = root.querySelector('[data-staged-embed]');
  if (!embed) return;
  const url = new URL(embed.src);
  url.searchParams.set('autoplay', '1');
  embed.src = url.href;
}
