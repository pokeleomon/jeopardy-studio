import { applyScore, finishClue, gameColors, lastCluePoints, readableInk } from './model.js';
import { button, color, esc, teamPicture } from './view.js';

export function hostOptions(game) {
  const settings = game.hostSettings ?? {};
  const seconds = Number.isSafeInteger(settings.timerSeconds) ? settings.timerSeconds : 30;
  return { fitCategories: settings.fitCategories !== false, timerEnabled: settings.timerEnabled === true, timerSeconds: Math.min(600, Math.max(5, seconds)) };
}

export function clockRemaining(clock, now = Date.now()) {
  return Math.max(0, clock.endsAt === null ? clock.left : clock.endsAt - now);
}

export function resetClock(run, seconds) {
  run.clock = { duration: seconds * 1000, left: seconds * 1000, endsAt: null };
}

export function pauseClock(run, now = Date.now()) {
  if (!run.clock || run.clock.endsAt === null) return;
  run.clock.left = clockRemaining(run.clock, now);
  run.clock.endsAt = null;
}

export function toggleClock(run, now = Date.now()) {
  const clock = run.clock;
  if (!clock) return false;
  if (clock.endsAt !== null && clockRemaining(clock, now)) pauseClock(run, now);
  else clock.endsAt = now + (clockRemaining(clock, now) || clock.duration);
  return true;
}

export function clockDigits(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function clueClock(run) {
  const left = clockRemaining(run.clock);
  return `<button type="button" class="clue-clock" data-action="clock-toggle" data-clock aria-label="Clue timer, start or pause (T)" title="Start or pause timer (T)"${left ? '' : ' data-expired'}>${clockDigits(left)}</button>`;
}

export function setupDailyDouble(run, clue) {
  if (!run.current || run.current === 'final' || !clue.dailyDouble || !run.players.length) return false;
  run.dailyDouble = { playerId: '', wager: null };
  return true;
}

export function lockDailyWager(run, playerId, wager) {
  const player = run.players.find(team => team.id === playerId);
  if (!player || !run.dailyDouble || run.dailyDouble.wager !== null || !Number.isSafeInteger(wager) || wager < 0) return false;
  if (!Number.isSafeInteger(player.score + wager) || !Number.isSafeInteger(player.score - wager)) return false;
  Object.assign(run.dailyDouble, { playerId, wager });
  return true;
}

export function settleDailyDouble(run, result) {
  const entry = run.dailyDouble;
  if (!entry || entry.wager === null || !(run.page === 'answer' || run.revealed) || !['correct', 'incorrect', 'pass'].includes(result)) return false;
  const wager = result === 'correct' ? entry.wager : result === 'incorrect' ? -entry.wager : 0;
  if (wager && !applyScore(run, entry.playerId, wager)) return false;
  finishClue(run);
  return true;
}

export function dailyWagerStage(run) {
  return `<section class="daily-wager" aria-labelledby="daily-wager-title">
    <form data-form="daily-double">
      <h2 id="daily-wager-title">Daily Double</h2>
      <div class="daily-wager-fields"><label class="field"><span>Team</span><select name="team" required>${run.players.map(team => `<option value="${esc(team.id)}">${esc(team.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Wager</span><input name="wager" type="number" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" inputmode="numeric" required></label></div>
      <p class="daily-actions">${button('back-to-board', 'Back to board', 'left', 'outline')}<button type="submit" class="button primary">Open clue</button></p>
    </form>
  </section>`;
}

export function dailyResult(run) {
  const { playerId, wager } = run.dailyDouble;
  const player = run.players.find(team => team.id === playerId);
  return `<div class="daily-result" aria-label="Daily Double result"><span><strong>${esc(player?.name)}</strong> · ${wager} wager</span>
    ${button('daily-result', `Correct +${wager}`, '', 'positive', 'correct')}${button('daily-result', `Incorrect −${wager}`, '', 'negative', 'incorrect')}${button('daily-result', 'Pass', '', 'outline', 'pass')}
  </div>`;
}

export function quickScoreDock(game, run) {
  const points = lastCluePoints(game, run);
  const colors = gameColors(game);
  const teams = points > 0 && Number.isSafeInteger(points) ? run.players.map(team => {
    const fill = color(team.color, colors.team);
    const ink = color(game.theme.scoreText, readableInk(fill, colors.scoreBar));
    return `<div class="quick-team" style="--team-fill:${fill};--score-ink:${ink}"><span class="quick-team-name">${teamPicture(team.photo)}${esc(team.name)}</span><strong data-quick-total="${esc(team.id)}">${team.score}</strong><div class="quick-team-actions">${button('quick-subtract', `−${points}`, '', 'negative', team.id, `Subtract ${points} from ${team.name}`)}${button('quick-add', `+${points}`, '', 'positive', team.id, `Add ${points} to ${team.name}`)}</div></div>`;
  }).join('') : '';
  return `<section class="quick-dock" aria-label="Quick scoring"><div class="quick-team-list">${teams || '<p>Open a numbered clue to use quick scoring.</p>'}</div><div class="quick-dock-actions">${button('undo-score', '', 'undo', 'square', '', 'Undo score (U)')}${button('quick-toggle', '', 'close', 'square', '', 'Close quick scoring (Q)')}</div></section>`;
}
