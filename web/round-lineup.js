import { createGame, newId, tileKey } from './model.js';
import { projectFinalScore } from './final-scores.js';
import { button, esc, teamPicture } from './view.js';

const mainRound = { id: 'main', kind: 'board', title: 'Main board' };
const kinds = { board: 'Board', lightning: 'Lightning', pin: 'Pin the answer', draft: 'Draft', interlude: 'Interlude' };
export const configuredRounds = game => game.lineup?.stages ?? [mainRound];
export const activeRound = run => run?.lineup?.stages?.[run.lineup.index] ?? null;
export const boardById = (game, id) => !id || id === 'main' ? game : game.boards?.find(board => board.id === id);

function ensureLineup(game) {
  return game.lineup ??= { enabled: false, stages: [{ ...mainRound }] };
}

export function setLineupField(game, field, value, id) {
  const settings = ensureLineup(game);
  if (field === 'lineup-enabled') settings.enabled = Boolean(value);
  else if (field === 'lineup-tiebreak') settings.tiebreak = Boolean(value);
  else if (field === 'lineup-private-wagers') settings.privateWagers = Boolean(value);
  else if (['lineup-tie-clue', 'lineup-tie-answer'].includes(field)) settings[field === 'lineup-tie-clue' ? 'tieClue' : 'tieAnswer'] = String(value).slice(0, 2400);
  else {
    const row = settings.stages.find(entry => entry.id === id);
    if (!row) return false;
    if (field === 'lineup-title') {
      row.title = String(value).slice(0, 100);
      const board = row.kind === 'board' && row.id !== 'main' ? boardById(game, id) : null;
      if (board) board.title = row.title.trim() || 'Bonus board';
    } else if (field === 'lineup-message' && row.kind === 'interlude') row.message = String(value).slice(0, 2400);
    else return false;
  }
  return true;
}

export function addRound(game, kind) {
  if (!Object.hasOwn(kinds, kind)) return null;
  const settings = ensureLineup(game);
  if (['lightning', 'pin', 'draft'].includes(kind) && settings.stages.some(round => round.kind === kind)) return null;
  let round = { id: newId(), kind, title: kinds[kind] };
  if (kind === 'board') {
    const title = `Board ${(game.boards?.length ?? 0) + 2}`;
    const board = createGame(title);
    board.theme = structuredClone(game.theme);
    board.palette = game.palette;
    if (game.layout) board.layout = structuredClone(game.layout);
    if (game.hostSettings) board.hostSettings = { ...game.hostSettings };
    board.extras.final = false;
    for (const row of board.rows) row.points *= 2;
    (game.boards ??= []).push(board);
    round = { id: board.id, kind, title };
  }
  settings.stages.push(round);
  return round;
}

export function removeRound(game, id) {
  const settings = ensureLineup(game);
  if (id === 'main' || !settings.stages.some(round => round.id === id)) return false;
  settings.stages = settings.stages.filter(round => round.id !== id);
  return true;
}

export function restoreBoardRound(game, id) {
  const board = boardById(game, id);
  const settings = ensureLineup(game);
  if (!board || id === 'main' || settings.stages.some(stage => stage.id === id)) return false;
  settings.stages.push({ id, kind: 'board', title: board.title });
  return true;
}

export function moveRound(game, id, position) {
  const stages = ensureLineup(game).stages;
  const start = stages.findIndex(item => item.id === id);
  const end = typeof position === 'number' ? start + position : stages.findIndex(item => item.id === position);
  if (start < 0 || end < 0 || end >= stages.length || start === end) return false;
  const [round] = stages.splice(start, 1);
  stages.splice(end, 0, round);
  return true;
}

export function startLineup(game, run) {
  if (!game.lineup?.enabled) return false;
  const stages = configuredRounds(game).filter(item => item.kind !== 'board' || boardById(game, item.id)).map(item => ({ ...item }));
  if (!stages.some(item => item.id === 'main')) stages.unshift({ ...mainRound });
  if (game.extras.final) {
    stages.push({ id: 'final', kind: 'final', title: 'Final Jeopardy' });
    if (game.lineup.tiebreak && game.lineup.tieClue?.trim() && game.lineup.tieAnswer?.trim()) {
      stages.push({ id: 'tiebreak', kind: 'tiebreak', title: 'Tiebreaker', clue: game.lineup.tieClue, answer: game.lineup.tieAnswer });
    }
  }
  run.lineup = { stages, index: 0, privateWagers: Boolean(game.lineup.privateWagers) };
  return true;
}

export function roundBoardComplete(game, run) {
  const used = new Set([...(run.used ?? []), ...(run.skipped ?? [])]);
  return game.categories.every(category => game.rows.every(row => used.has(tileKey(category.id, row.id))));
}

export function tiedLeaders(run) {
  const totals = run.players.map(player => {
    const result = run.finalScores?.[player.id];
    return { player, total: projectFinalScore(player.score, result?.wager ?? 0, result?.result) ?? player.score };
  });
  const max = Math.max(...totals.map(entry => entry.total));
  return totals.filter(entry => entry.total === max).map(entry => entry.player);
}

export function canAdvanceRound(game, run, { unavailable = false } = {}) {
  const round = activeRound(run);
  const next = run.lineup?.stages[run.lineup.index + 1];
  if (!round || !next || run.current || run.slide || run.staged) return false;
  if (round.kind === 'board') return !boardById(game, round.id) || roundBoardComplete(boardById(game, round.id), run);
  if (round.kind === 'lightning') return unavailable || run.lightning?.status === 'complete';
  if (round.kind === 'pin') return unavailable || roundCompleted(round, run);
  if (round.kind === 'draft') return unavailable || run.draftRound?.status === 'complete';
  if (round.kind === 'final') return Boolean(run.finalScores) && next.kind === 'tiebreak' &&
    run.players.every(team => Object.hasOwn(run.finalScores, team.id)) && tiedLeaders(run).length > 1;
  return round.kind === 'interlude';
}

function roundCompleted(round, run) {
  if (round.kind === 'pin') return run.pinRound?.status === 'complete' && run.pinRound.applied;
  if (round.kind === 'lightning') return run.lightning?.status === 'complete';
  if (round.kind === 'draft') return run.draftRound?.status === 'complete';
  return false;
}

export function advanceRound(game, run, status) {
  if (!canAdvanceRound(game, run, status)) return false;
  run.lineup.index += 1;
  return true;
}

export function lineupEditor(game) {
  const settings = game.lineup ?? {};
  const stages = configuredRounds(game);
  const detached = (game.boards ?? []).filter(board => !stages.some(stage => stage.id === board.id));
  return `<div class="lineup-editor">
    <label class="check-field"><input type="checkbox" data-field="lineup-enabled"${settings.enabled ? ' checked' : ''}> Enable the lineup when hosting</label>
    <ol class="lineup-list">${stages.map((round, index) => `<li data-lineup-row="${esc(round.id)}" draggable="true">
      <div class="lineup-row-main"><label class="field"><span>${kinds[round.kind]} name</span><input data-field="lineup-title" data-key="${esc(round.id)}" value="${esc(round.title)}" maxlength="100"></label><div class="lineup-row-actions">
        ${round.kind === 'board' ? button('lineup-edit-board', 'Edit board', '', 'outline', round.id) : round.kind !== 'interlude' ? button(`${round.kind}-edit`, 'Set up', '', 'outline') : ''}
        ${index ? button('lineup-up', '', 'up', 'square', round.id, 'Move round up') : ''}${index < stages.length - 1 ? button('lineup-down', '', 'down', 'square', round.id, 'Move round down') : ''}
        ${round.id === 'main' ? '' : button('lineup-remove', '', 'close', 'square', round.id, 'Remove from lineup')}
      </div></div>${round.kind === 'interlude' ? `<label class="field"><span>Message to display</span><textarea data-field="lineup-message" data-key="${esc(round.id)}" maxlength="2400">${esc(round.message)}</textarea></label>` : ''}</li>`).join('')}</ol>
    <div class="lineup-add">${Object.entries(kinds).filter(([key]) => key === 'board' || key === 'interlude' || !stages.some(item => item.kind === key)).map(([key, label]) => button('lineup-add', `Add ${label.toLowerCase()}`, 'plus', 'outline', key)).join('')}</div>
    ${detached.length ? `<details><summary>Boards outside the lineup</summary><div class="lineup-add">${detached.map(board => button('lineup-restore', `Add ${board.title}`, 'plus', 'outline', board.id)).join('')}</div></details>` : ''}
    ${game.extras.final ? `<fieldset><legend>Final Jeopardy</legend><p>Final follows the last round in the lineup.</p><label class="check-field"><input type="checkbox" data-field="lineup-private-wagers"${settings.privateWagers ? ' checked' : ''}> Lock in hidden wagers before the Final clue</label>
    <label class="check-field"><input type="checkbox" data-field="lineup-tiebreak"${settings.tiebreak ? ' checked' : ''}> Enable a tiebreaker for tied leaders</label>
    ${settings.tiebreak ? `<label class="field"><span>Tiebreaker clue</span><textarea maxlength="2400" data-field="lineup-tie-clue">${esc(settings.tieClue)}</textarea></label><label class="field"><span>Tiebreaker answer</span><textarea maxlength="2400" data-field="lineup-tie-answer">${esc(settings.tieAnswer)}</textarea></label>` : ''}</fieldset>` : ''}
  </div>`;
}

export function roundLobby(game, run, { unavailable = false } = {}) {
  const active = activeRound(run);
  const advance = canAdvanceRound(game, run, { unavailable });
  const completed = roundCompleted(active, run);
  const start = active.kind === 'final' ? button('play-clue', 'Start Final', 'play', 'primary', 'final')
    : ['lightning', 'pin', 'draft'].includes(active.kind) && !completed && !unavailable ? button(`${active.kind}-start`, 'Start round', 'play', 'primary') : '';
  const done = `Round ${run.lineup.index + 1} of ${run.lineup.stages.length}`;
  return `<section class="round-lobby"><div><p>${done}</p><h2>${esc(active.title || kinds[active.kind])}</h2>
    ${unavailable ? '<p>This round has no playable setup.</p>' : completed ? `<p>${advance ? 'Round complete' : 'Game complete'}</p>` : active.message ? `<p class="round-message">${esc(active.message)}</p>` : ''}
    <div class="round-actions">${start}${advance ? button('lineup-next', 'Next round', 'right', 'primary') : ''}</div></div></section>`;
}

export function finalWagerEntry(run) {
  return `<section class="round-lobby"><div><h2>Final wagers</h2><form class="private-wagers" data-form="private-final">
    ${run.players.map(team => `<label class="field"><span>${teamPicture(team.photo)}${esc(team.name)}</span><input type="password" inputmode="numeric" autocomplete="off" name="wager-${esc(team.id)}" pattern="[0-9]+" maxlength="16" value="${esc(run.lockedFinalWagers?.[team.id] ?? '0')}" required></label>`).join('')}
    <div class="round-actions">${button('back-to-board', 'Back', 'left', 'outline')}<button type="submit" class="button primary">Lock wagers and open clue</button></div>
  </form></div></section>`;
}

export function tiebreakStage(run) {
  const round = activeRound(run);
  const revealed = Boolean(run.tiebreak?.revealed);
  return `<section class="round-lobby"><div><h2>Tiebreaker</h2><p class="round-message">${esc(revealed ? round.answer : round.clue)}</p>
  <div class="round-actions">${revealed
    ? tiedLeaders(run).map(team => button('lineup-tie-win', `${team.name} wins`, '', 'outline', team.id)).join('')
    : button('lineup-tie-reveal', 'Reveal answer', 'check', 'primary')}</div></div></section>`;
}
