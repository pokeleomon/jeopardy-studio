import { applyScore, applyScores, newId, webUrl } from './model.js';
import { esc, icon } from './view.js';

const pinDefaults = { enabled: false, title: '', prompt: '', src: '', alt: '', ratio: 1, target: null, mode: 'point', radius: 10, points: 100 };
const draftDefaults = { enabled: false, title: '' };
const effects = { challenge: 'Score a challenge', double: 'Double a correct answer' };
const pinTitle = 'Pin the answer';
const draftTitle = 'Team draft';
const maxPoints = 999999;
const localImage = /^\/api\/media\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const str = value => typeof value === 'string' ? value : '';
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const coordinate = value => Number.isFinite(value) && value >= 0 && value <= 1;
const validPoint = point => coordinate(point?.x) && coordinate(point?.y);
const validRatio = value => Number.isFinite(value) && value > 0;
const validRadius = value => Number.isFinite(value) && value >= .1 && value <= 100;
const validPoints = value => Number.isSafeInteger(value) && value > 0 && value <= maxPoints;
const validMode = value => value === 'point' || value === 'region';
const titleFor = (settings, fallback) => str(settings?.title).trim() || fallback;
const cardsFor = game => Array.isArray(game.draftRound?.cards) ? game.draftRound.cards : [];

function setProperty(target, name, value) {
  if (target[name] === value) return false;
  target[name] = value;
  return true;
}

function pinSettings(game) {
  if (!record(game.pinRound)) game.pinRound = { ...pinDefaults };
  return game.pinRound;
}

function draftSettings(game) {
  if (!record(game.draftRound)) game.draftRound = { ...draftDefaults, cards: [] };
  return game.draftRound;
}

function imageAddress(value) {
  const source = str(value).trim();
  return localImage.test(source) ? source : webUrl(source)?.href;
}

export function setPinDraftField(game, field, value, key = '') {
  switch (field) {
    case 'pin-enabled': return setProperty(pinSettings(game), 'enabled', value === true);
    case 'pin-title': return setProperty(pinSettings(game), 'title', str(value).slice(0, 80));
    case 'pin-prompt': return setProperty(pinSettings(game), 'prompt', str(value).slice(0, 240));
    case 'pin-alt': return setProperty(pinSettings(game), 'alt', str(value).slice(0, 240));
    case 'pin-image': {
      const settings = pinSettings(game);
      const src = str(value).trim().slice(0, 4000);
      if (!setProperty(settings, 'src', src)) return false;
      Object.assign(settings, { target: null, ratio: 1 });
      return true;
    }
    case 'pin-image-ratio': return validRatio(value) && setProperty(pinSettings(game), 'ratio', value);
    case 'pin-mode': return validMode(value) && setProperty(pinSettings(game), 'mode', value);
    case 'pin-radius': return validRadius(Number(value)) && setProperty(pinSettings(game), 'radius', Number(value));
    case 'pin-points': return validPoints(Number(value)) && setProperty(pinSettings(game), 'points', Number(value));
    case 'draft-enabled': return setProperty(draftSettings(game), 'enabled', value === true);
    case 'draft-title': return setProperty(draftSettings(game), 'title', str(value).slice(0, 80));
  }
  const card = cardsFor(game).find(entry => entry?.id === key);
  if (!card) return false;
  switch (field) {
    case 'draft-card-title': return setProperty(card, 'title', str(value).slice(0, 100));
    case 'draft-card-detail': return setProperty(card, 'detail', str(value).slice(0, 420));
    case 'draft-card-effect': return Object.hasOwn(effects, value) && setProperty(card, 'effect', value);
    case 'draft-card-points': return validPoints(Number(value)) && setProperty(card, 'points', Number(value));
    default: return false;
  }
}

export function setPinTarget(game, x, y, ratio) {
  const settings = game.pinRound;
  if (!imageAddress(settings?.src) || !coordinate(x) || !coordinate(y)) return false;
  if (settings.target?.x === x && settings.target.y === y && (!validRatio(ratio) || ratio === settings.ratio)) return false;
  settings.target = { x, y };
  if (validRatio(ratio)) settings.ratio = ratio;
  return true;
}

export function pinPointFromClient(rect, clientX, clientY) {
  if (!validRatio(rect?.width) || !validRatio(rect?.height)) return null;
  const point = { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  return validPoint(point) ? point : null;
}

const mayOpenRound = run => Boolean(run?.players.length && !run.current && !run.slide && !run.finalScores &&
  !run.used.includes('final') && run.lightning?.status !== 'active' && !pinActive(run) && !draftActive(run));

export const pinActive = run => run?.pinRound?.status === 'active';
export const draftActive = run => run?.draftRound?.status === 'active';

export function pinAvailable(game, run) {
  if (!mayOpenRound(run)) return false;
  if (run.pinRound) return run.pinRound.status === 'complete' && run.pinRound.revealed && !run.pinRound.applied;
  const settings = game.pinRound;
  return Boolean(settings?.enabled && imageAddress(settings.src) && validPoint(settings.target));
}

export function startPin(game, run) {
  if (!pinAvailable(game, run)) return false;
  if (run.pinRound) {
    run.pinRound.status = 'active';
    return true;
  }
  const { title, prompt, src, alt, target, mode, radius, ratio, points } = { ...pinDefaults, ...game.pinRound };
  run.pinRound = {
    title: titleFor({ title }, pinTitle), prompt: str(prompt).trim(), src: imageAddress(src), alt: str(alt).trim(),
    target: { ...target }, mode: validMode(mode) ? mode : pinDefaults.mode,
    radius: validRadius(radius) ? radius : pinDefaults.radius,
    ratio: validRatio(ratio) ? ratio : pinDefaults.ratio,
    points: validPoints(points) ? points : pinDefaults.points,
    status: 'active', teamId: run.players[0].id, guesses: [], revealed: false, applied: false,
  };
  return true;
}

export function selectPinTeam(run, teamId) {
  return Boolean(pinActive(run) && !run.pinRound.revealed && run.players.some(player => player.id === teamId) &&
    setProperty(run.pinRound, 'teamId', teamId));
}

export function setPinGuess(run, x, y, ratio) {
  if (!pinActive(run) || run.pinRound.revealed || !coordinate(x) || !coordinate(y)) return false;
  const round = run.pinRound;
  const { teamId } = round;
  if (!run.players.some(player => player.id === teamId) || round.guesses.some(guess => guess.teamId === teamId)) return false;
  round.guesses.push({ teamId, x, y });
  if (validRatio(ratio)) round.ratio = ratio;
  return true;
}

export function unlockPinGuess(run) {
  if (!pinActive(run) || run.pinRound.revealed) return false;
  const round = run.pinRound;
  const index = round.guesses.findIndex(guess => guess.teamId === round.teamId);
  if (index < 0) return false;
  round.guesses.splice(index, 1);
  return true;
}

export function revealPins(run) {
  return Boolean(pinActive(run) && setProperty(run.pinRound, 'revealed', true));
}

function pinHit(round, guess) {
  const dx = (guess.x - round.target.x) * Math.max(1, round.ratio);
  const dy = (guess.y - round.target.y) * Math.max(1, 1 / round.ratio);
  return Math.hypot(dx, dy) <= round.radius / 100 + Number.EPSILON;
}

function pinResults(run) {
  const round = run.pinRound;
  return run.players.map((player, index) => {
    const guess = round.guesses.find(entry => entry.teamId === player.id);
    return { player, number: index + 1, guess, hit: Boolean(guess && pinHit(round, guess)) };
  });
}

export function applyPinResults(run) {
  if (!pinActive(run) || !run.pinRound.revealed || run.pinRound.applied) return false;
  const winners = pinResults(run).filter(result => result.hit);
  if (winners.length) {
    const totals = Object.fromEntries(winners.map(({ player }) => [player.id, player.score + run.pinRound.points]));
    if (!applyScores(run, totals)) return false;
    run.adjustments.at(-1).pinResults = true;
  }
  run.pinRound.applied = true;
  return true;
}

export function finishPin(run) {
  if (!pinActive(run) || !run.pinRound.revealed || !run.pinRound.applied) return false;
  run.pinRound.status = 'complete';
  return true;
}

export function addDraftCard(game) {
  const settings = draftSettings(game);
  const cards = cardsFor(game);
  const card = { id: newId(), title: '', detail: '', effect: 'challenge', points: 100 };
  if (cards !== settings.cards) settings.cards = cards;
  cards.push(card);
  return card;
}

export function removeDraftCard(game, cardId) {
  const cards = cardsFor(game);
  const index = cards.findIndex(card => card?.id === cardId);
  if (index < 0) return false;
  cards.splice(index, 1);
  return true;
}

function playableCard(card) {
  return Boolean(str(card?.id) && str(card.title).trim() && Object.hasOwn(effects, card.effect));
}

export function draftAvailable(game, run) {
  return Boolean(mayOpenRound(run) && !run.draftRound && game.draftRound?.enabled && cardsFor(game).some(playableCard));
}

export function startDraft(game, run) {
  if (!draftAvailable(game, run)) return false;
  const cards = new Map();
  for (const { id, title, detail, effect, points } of cardsFor(game).filter(playableCard)) {
    cards.set(id, { id, title: title.trim(), detail: str(detail).trim(), effect, points: validPoints(points) ? points : 100 });
  }
  run.draftRound = { title: titleFor(game.draftRound, draftTitle), status: 'active', teamId: run.players[0].id, cards: [...cards.values()], picks: [] };
  return true;
}

export function selectDraftTeam(run, teamId) {
  return Boolean(draftActive(run) && run.players.some(player => player.id === teamId) &&
    setProperty(run.draftRound, 'teamId', teamId));
}

export function claimDraftCard(run, cardId) {
  if (!draftActive(run)) return false;
  const round = run.draftRound;
  const index = run.players.findIndex(player => player.id === round.teamId);
  if (index < 0 || !round.cards.some(card => card.id === cardId) || round.picks.some(pick => pick.cardId === cardId)) return false;
  round.picks.push({ cardId, teamId: round.teamId, used: false });
  round.teamId = run.players[(index + 1) % run.players.length].id;
  return true;
}

export function undoDraftPick(run) {
  if (!draftActive(run)) return false;
  const round = run.draftRound;
  const last = round.picks.at(-1);
  if (!last || last.used) return false;
  round.picks.pop();
  round.teamId = last.teamId;
  return true;
}

export function finishDraft(run) {
  if (!draftActive(run)) return false;
  run.draftRound.status = 'complete';
  return true;
}

function applyDraftEffect(run, pick, delta) {
  if (!applyScore(run, pick.teamId, delta)) return false;
  run.adjustments.at(-1).draftCardId = pick.cardId;
  pick.used = true;
  return true;
}

export function awardDraftChallenge(run, cardId) {
  if (!draftActive(run)) return false;
  const round = run.draftRound;
  const card = round.cards.find(entry => entry.id === cardId);
  const pick = round.picks.find(entry => entry.cardId === cardId);
  return Boolean(card?.effect === 'challenge' && pick && !pick.used && applyDraftEffect(run, pick, card.points));
}

function pendingDoublePicks(run, teamId) {
  const round = run?.draftRound;
  return round?.picks.filter(pick => pick.teamId === teamId && !pick.used &&
    round.cards.some(card => card.id === pick.cardId && card.effect === 'double')) ?? [];
}

export function pendingDraftDoubles(run, teamId) {
  return pendingDoublePicks(run, teamId).length;
}

export function applyDraftQuickScore(run, teamId, delta) {
  const pick = run.draftRound?.status === 'complete' && Number.isSafeInteger(delta) && delta > 0 && pendingDoublePicks(run, teamId)[0];
  return pick ? applyDraftEffect(run, pick, delta * 2) : applyScore(run, teamId, delta);
}

export function restorePinDraftScoreMetadata(run, adjustment) {
  if (adjustment?.pinResults && run.pinRound) run.pinRound.applied = false;
  const pick = adjustment?.draftCardId && run.draftRound?.picks.find(entry => entry.cardId === adjustment.draftCardId);
  if (pick) pick.used = false;
}

function roundButton(action, label, { key = '', kind = 'outline', symbol = '', disabled = false, pressed, ariaLabel = '' } = {}) {
  return `<button type="button" class="button ${kind}" data-action="${action}" data-key="${esc(key)}"${disabled ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${symbol ? icon(symbol) : ''}<span>${esc(label)}</span></button>`;
}

function roundField(label, field, value, { key = '', type = 'text', attributes = '' } = {}) {
  return `<label class="field"><span>${esc(label)}</span><input type="${type}" data-field="${field}" data-key="${esc(key)}" value="${esc(value)}" ${attributes}></label>`;
}

function selectField(label, field, selected, options, key = '') {
  return `<label class="field"><span>${esc(label)}</span><select data-field="${field}" data-key="${esc(key)}">${options.map(([value, name]) =>
    `<option value="${value}"${selected === value ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
}

function enabledField(type, enabled) {
  return `<label class="check-field"><input type="checkbox" data-field="${type}-enabled"${enabled ? ' checked' : ''}>Enable during hosting</label>`;
}

function coordinateEntry(action, title, point) {
  const field = (axis, label) => {
    const value = point?.[axis];
    return `<label class="field"><span>${label}</span><input type="number" data-pin-axis="${axis}" min="0" max="100" step="any" value="${coordinate(value) ? Number((value * 100).toFixed(4)) : ''}" required></label>`;
  };
  return `<details class="pin-coordinates"><summary>Enter coordinates</summary><div class="pin-coordinate-fields">
    ${field('x', 'From left (%)')}${field('y', 'From top (%)')}${roundButton(action, title)}
  </div></details>`;
}

function marker(point, id, label, number = '', offset = 0) {
  const position = `--pin-x:${point.x * 100}%;--pin-y:${point.y * 100}%`;
  const link = offset ? `<span class="pin-marker-link" aria-hidden="true" style="${position};--pin-link-start:${Math.min(0, offset)}rem;--pin-link-width:${Math.abs(offset)}rem"></span>` : '';
  return `${link}<span class="pin-marker${number ? '' : ' pin-marker-answer'}" data-pin-marker="${esc(id)}" style="${position}${offset ? `;--pin-offset:${offset}rem` : ''}" role="img" aria-label="${esc(label)}">${number || icon('check')}</span>`;
}

function pinTolerance(settings) {
  const { target } = settings;
  const ratio = validRatio(settings.ratio) ? settings.ratio : pinDefaults.ratio;
  const radius = validRadius(settings.radius) ? settings.radius : pinDefaults.radius;
  const width = 2 * radius / Math.max(1, ratio);
  const height = 2 * radius / Math.max(1, 1 / ratio);
  return `<span class="pin-tolerance" style="--pin-x:${target.x * 100}%;--pin-y:${target.y * 100}%;--pin-width:${width}%;--pin-height:${height}%" aria-hidden="true"></span>`;
}

function pinPicture(settings, { action = '', actionLabel = '', showTarget = false, results = [] } = {}) {
  const src = imageAddress(settings.src);
  if (!src) return '';
  const target = showTarget && validPoint(settings.target);
  const pointKey = point => `${point.x.toFixed(3)}:${point.y.toFixed(3)}`;
  const nearby = new Map(target ? [[pointKey(settings.target), 1]] : []);
  const pins = results.filter(result => result.guess).map(({ player, number, guess }) => {
    const key = pointKey(guess);
    const count = nearby.get(key) ?? 0;
    nearby.set(key, count + 1);
    const direction = guess.x < .1 ? 1 : guess.x > .9 ? -1 : count % 2 ? 1 : -1;
    const step = guess.x < .1 || guess.x > .9 ? count : Math.ceil(count / 2);
    return marker(guess, player.id, player.name, number, direction * step * 1.9);
  });
  return `<div class="pin-picture"><div class="pin-picture-frame">
    <img src="${esc(src)}" data-pin-image alt="${esc(str(settings.alt).trim() || 'Round image')}" referrerpolicy="no-referrer" draggable="false">
    ${action ? `<button type="button" class="pin-picture-surface" data-action="${action}" aria-label="${esc(actionLabel)}"></button>` : ''}
    ${target ? `<div class="pin-picture-plot">${pinTolerance(settings)}</div>` : ''}${pins.join('')}${target ? marker(settings.target, 'answer', 'Correct answer') : ''}
  </div></div>`;
}

export function pinEditor(game) {
  const settings = { ...pinDefaults, ...game.pinRound };
  const picture = pinPicture(settings, { action: 'pin-mark-image', actionLabel: 'Mark the answer on this image', showTarget: true });
  const radiusLabel = settings.mode === 'region' ? 'Region radius (% of shorter side)' : 'Near-answer tolerance (% of shorter side)';
  return `<div class="pin-draft-editor" data-pin-entry>
    ${enabledField('pin', settings.enabled)}
    <div class="pin-draft-fields">
      ${roundField('Round name', 'pin-title', settings.title, { attributes: 'maxlength="80" placeholder="Pin the answer"' })}
      ${roundField('Prompt', 'pin-prompt', settings.prompt, { attributes: 'maxlength="240"' })}
      ${roundField('Image URL', 'pin-image', settings.src, { attributes: 'maxlength="4000" placeholder="https://…"' })}
      <label class="field"><span>Upload image</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" data-pin-file></label>
      ${roundField('Image description', 'pin-alt', settings.alt, { attributes: 'maxlength="240"' })}
      ${selectField('Answer type', 'pin-mode', settings.mode, [['point', 'Point'], ['region', 'Circular region']])}
      ${roundField(radiusLabel, 'pin-radius', settings.radius, { type: 'number', attributes: 'min="0.1" max="100" step="0.1"' })}
      ${roundField('Points per correct guess', 'pin-points', settings.points, { type: 'number', attributes: `min="1" max="${maxPoints}" step="1"` })}
    </div>
    ${picture ? `<div class="pin-editor-preview"><p role="status">${validPoint(settings.target) ? 'Answer marked. Click the image to move it.' : 'Click the image to mark the answer.'}</p>
      ${picture}${coordinateEntry('pin-mark-coordinates', 'Mark answer', settings.target)}</div>` : '<p class="pin-draft-note">Upload an image or paste a direct image URL to mark the answer.</p>'}
  </div>`;
}

function editorDraftCard(card, index) {
  const { id, title, detail, effect, points } = card;
  return `<li class="draft-editor-card">
    <div class="pin-draft-card-heading"><h3>Card ${index + 1}</h3>${roundButton('draft-remove-card', 'Remove', { key: id, kind: 'quiet danger', symbol: 'close', ariaLabel: `Remove card ${index + 1}` })}</div>
    <div class="pin-draft-fields">
      ${roundField('Card name', 'draft-card-title', title, { key: id, attributes: 'maxlength="100"' })}
      ${selectField('Card effect', 'draft-card-effect', effect, Object.entries(effects), id)}
      <label class="field"><span>Instructions</span><textarea data-field="draft-card-detail" data-key="${esc(id)}" rows="2" maxlength="420">${esc(detail)}</textarea></label>
      ${effect === 'challenge' ? roundField('Points for completion', 'draft-card-points', points, { key: id, type: 'number', attributes: `min="1" max="${maxPoints}" step="1"` }) :
        '<p class="pin-draft-note">Doubles the team’s next positive quick-score award.</p>'}
    </div>
  </li>`;
}

export function draftEditor(game) {
  const settings = game.draftRound;
  const cards = cardsFor(game).filter(record);
  return `<div class="pin-draft-editor">
    ${enabledField('draft', settings?.enabled)}
    ${roundField('Round name', 'draft-title', settings?.title, { attributes: 'maxlength="80" placeholder="Team draft"' })}
    ${cards.length ? `<ol class="draft-editor-cards" aria-label="Draft card pool">${cards.map(editorDraftCard).join('')}</ol>` :
      '<p class="pin-draft-note">Add challenges teams can score or bonuses they can use on the board.</p>'}
    <div>${roundButton('draft-add-card', 'Add card', { symbol: 'plus' })}</div>
  </div>`;
}

function hostTeamList(run, action, teamId, statuses) {
  return `<ul class="pin-draft-team-list">${run.players.map(player => {
    const detail = statuses.get(player.id);
    return `<li class="pin-draft-team">
      ${action ? roundButton(action, player.name, { key: player.id, pressed: player.id === teamId }) : `<strong>${esc(player.name)}</strong>`}
      <span class="pin-draft-total"><span class="sr-only">Score </span>${player.score}</span>
      ${detail ? `<span class="pin-draft-team-detail">${esc(detail)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function pinHost(_game, run) {
  if (!pinActive(run)) return '';
  const round = run.pinRound;
  const { title, prompt, teamId, guesses, points, mode, revealed, applied } = round;
  const team = run.players.find(player => player.id === teamId);
  const locked = guesses.some(guess => guess.teamId === teamId);
  const results = revealed ? pinResults(run) : [];
  const statuses = new Map(revealed ? results.map(({ player, number, guess, hit }) =>
    [player.id, guess ? `Pin ${number} · ${hit ? `+${points} ${points === 1 ? 'point' : 'points'}` : mode === 'region' ? 'Outside' : 'Too far'}` : 'No guess']) :
    guesses.map(guess => [guess.teamId, 'Locked']));
  const picture = pinPicture(round, {
    action: team && !locked && !revealed ? 'pin-guess-image' : '',
    actionLabel: 'Place a guess on this image', showTarget: revealed, results,
  });
  const winners = results.filter(result => result.hit).length;
  return `<section class="pin-draft-host pin-host" aria-labelledby="pin-host-title" data-pin-entry>
    <header class="pin-draft-host-heading"><h2 id="pin-host-title">${esc(title)}</h2>${prompt ? `<p>${esc(prompt)}</p>` : ''}</header>
    <div class="pin-host-main">${picture}</div>
    <aside class="pin-draft-side">
      <h3>${revealed ? 'Round results' : 'Team guesses'}</h3>
      ${hostTeamList(run, revealed ? '' : 'pin-select-team', teamId, statuses)}
      ${!revealed && team ? (locked
        ? `<p role="status">${esc(team.name)}’s guess is locked.</p>${roundButton('pin-unlock', 'Unlock guess', { symbol: 'undo' })}`
        : `<p role="status">Place a pin for ${esc(team.name)}.</p>${coordinateEntry('pin-guess-coordinates', 'Lock guess')}`) :
        revealed && applied ? `<p role="status">${winners ? 'Results applied.' : 'No points awarded.'}</p>` : ''}
    </aside>
    <footer class="pin-draft-host-controls">
      ${applied && run.adjustments.at(-1)?.pinResults ? roundButton('undo-score', 'Undo results', { symbol: 'undo' }) : ''}
      ${!revealed ? roundButton('pin-reveal', 'Reveal pins', { kind: 'primary', symbol: 'check' }) : applied ? roundButton('pin-finish', 'Finish round', { kind: 'primary' }) :
        roundButton('pin-apply', winners ? 'Apply results' : 'Confirm results', { kind: 'primary', symbol: 'score' })}
    </footer>
  </section>`;
}

function hostDraftCard(card, run) {
  const { id, title, detail, effect, points } = card;
  const pick = run.draftRound.picks.find(entry => entry.cardId === id);
  const owner = pick && run.players.find(player => player.id === pick.teamId);
  const rule = effect === 'double' ? 'Doubles the next positive quick-score award' : `+${points} points for completion`;
  return `<li class="draft-host-card${pick ? ' draft-host-card-claimed' : ''}">
    <div class="draft-host-card-info"><h3>${esc(title)}</h3>${detail ? `<p>${esc(detail)}</p>` : ''}<p class="draft-host-card-effect">${rule}</p></div>
    ${owner ? `<div class="draft-host-card-claim"><span>Claimed by <strong>${esc(owner.name)}</strong></span>
      ${pick.used ? '<span>Scored</span>' : effect === 'challenge' ? roundButton('draft-award', 'Award points', { key: id, symbol: 'check', ariaLabel: `Award points for ${title}` }) : ''}</div>` :
      roundButton('draft-claim', 'Claim card', { key: id, kind: 'outline', symbol: 'plus', ariaLabel: `Claim card: ${title}` })}
  </li>`;
}

export function draftHost(_game, run) {
  if (!draftActive(run)) return '';
  const { title, teamId, cards, picks } = run.draftRound;
  const team = run.players.find(player => player.id === teamId);
  const statuses = new Map(run.players.map(player => {
    const count = picks.filter(pick => pick.teamId === player.id).length;
    return [player.id, count ? `${count} ${count === 1 ? 'card' : 'cards'}` : ''];
  }));
  return `<section class="pin-draft-host draft-host" aria-labelledby="draft-host-title">
    <header class="pin-draft-host-heading"><h2 id="draft-host-title">${esc(title)}</h2><p role="status">${picks.length === cards.length ? 'All cards claimed' : `${esc(team?.name)} picks next`}</p></header>
    <ul class="draft-host-pool" aria-label="Shared card pool">${cards.map(card => hostDraftCard(card, run)).join('')}</ul>
    <aside class="pin-draft-side">
      <h3>Pick order</h3>${hostTeamList(run, 'draft-select-team', teamId, statuses)}
      ${roundButton('draft-undo-pick', 'Undo last pick', { symbol: 'undo', disabled: !picks.length || picks.at(-1).used })}
    </aside>
    <footer class="pin-draft-host-controls">
      ${run.adjustments.at(-1)?.draftCardId ? roundButton('undo-score', 'Undo points', { symbol: 'undo' }) : ''}
      ${roundButton('draft-finish', 'Finish draft', { kind: 'primary' })}
    </footer>
  </section>`;
}

function imageRatio(image) {
  return image?.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : undefined;
}

function pinPlacement(control, event, fromImage) {
  const entry = control?.closest('[data-pin-entry]');
  const image = entry?.querySelector('[data-pin-image]');
  if (fromImage) {
    if (!event) return null;
    if (event.detail === 0) {
      const details = entry.querySelector('.pin-coordinates');
      if (details) {
        details.open = true;
        details.querySelector('input').focus();
      }
      return null;
    }
    if (!image?.naturalHeight) return null;
    const point = pinPointFromClient(image.getBoundingClientRect(), event.clientX, event.clientY);
    return point && { ...point, ratio: imageRatio(image) };
  }
  const fields = [...entry?.querySelectorAll('[data-pin-axis]') ?? []];
  if (fields.length !== 2 || !fields.every(field => field.reportValidity())) return null;
  const [x, y] = fields.map(field => field.valueAsNumber / 100);
  return { x, y, ratio: imageRatio(image) };
}

export function handlePinDraftAction({ game, run, action, key, control, event }) {
  switch (action) {
    case 'pin-start': return startPin(game, run);
    case 'pin-mark-image':
    case 'pin-mark-coordinates':
    case 'pin-guess-image':
    case 'pin-guess-coordinates': {
      const point = pinPlacement(control, event, action.endsWith('-image'));
      if (!point) return false;
      return action.startsWith('pin-mark-') ? setPinTarget(game, point.x, point.y, point.ratio) : setPinGuess(run, point.x, point.y, point.ratio);
    }
    case 'pin-select-team': return selectPinTeam(run, key);
    case 'pin-unlock': return unlockPinGuess(run);
    case 'pin-reveal': return revealPins(run);
    case 'pin-apply': return applyPinResults(run);
    case 'pin-finish': return finishPin(run);
    case 'draft-add-card': return Boolean(addDraftCard(game));
    case 'draft-remove-card': return removeDraftCard(game, key);
    case 'draft-start': return startDraft(game, run);
    case 'draft-select-team': return selectDraftTeam(run, key);
    case 'draft-claim': return claimDraftCard(run, key);
    case 'draft-award': return awardDraftChallenge(run, key);
    case 'draft-undo-pick': return undoDraftPick(run);
    case 'draft-finish': return finishDraft(run);
    default: return false;
  }
}
