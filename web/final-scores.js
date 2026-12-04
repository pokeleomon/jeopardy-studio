import { gameColors, readableInk } from './model.js';
import { button, color, esc, icon, teamPicture } from './view.js';

const results = [
  ['none', 'No change'],
  ['correct', 'Correct'],
  ['incorrect', 'Incorrect'],
];
export function projectFinalScore(score, wager, result) {
  const total = result === 'correct' ? score + wager : result === 'incorrect' ? score - wager : score;
  return Number.isSafeInteger(total) ? total : null;
}

function teamResult(run, player) {
  const { wager = run.lockedFinalWagers?.[player.id] ?? 0, result = 'none' } = run.finalScores?.[player.id] ?? {};
  return { wager, result, total: projectFinalScore(player.score, wager, result) };
}

const formatScore = score => score === null ? '—' : String(score);

export function finalScoresScreen(game, run) {
  const colors = gameColors(game);
  const cards = run.players.map(player => {
    const { result, total } = teamResult(run, player);
    const fill = color(player.color, colors.team);
    const ink = color(game.theme.scoreText, readableInk(fill, colors.stage));
    const formatted = formatScore(total);
    const resultLabel = results.find(([value]) => value === result)?.[1] ?? results[0][1];
    return `<li class="final-score-card" style="--final-team-fill:${fill};--final-team-ink:${ink}">
      <h3 class="final-score-team">${teamPicture(player.photo)}<span>${esc(player.name)}</span></h3>
      <p class="final-score-total" style="--final-score-length:${formatted.length}"><span class="sr-only">Final score </span>${formatted}</p>
      <dl class="final-score-details">
        <div><dt>Before Final</dt><dd>${formatScore(player.score)}</dd></div>
        <div><dt>Result</dt><dd>${resultLabel}</dd></div>
      </dl>
    </li>`;
  }).join('');

  return `<section class="final-scores-screen" aria-labelledby="final-scores-title">
    <div class="final-scores-content">
      <h2 id="final-scores-title">Final scores</h2>
      ${cards ? `<ul class="final-score-list" role="list">${cards}</ul>` : '<p>No contestants added</p>'}
    </div>
    ${cards ? `<div class="host-footer final-scores-actions"><button type="button" class="button outline" data-action="open-final-scores" aria-haspopup="dialog">${icon('score')}<span>Edit wagers</span></button></div>` : ''}
  </section>`;
}

export function finalScoresDialog(game, run) {
  const colors = gameColors(game);
  const rows = run.players.map(player => {
    const id = esc(player.id);
    const { wager, result, total } = teamResult(run, player);
    const fill = color(player.color, colors.team);
    return `<div class="final-score-entry" role="group" aria-labelledby="final-team-${id}" style="--entry-fill:${fill}">
      <div class="final-score-entry-team">
        <span class="score-entry-name" id="final-team-${id}">${teamPicture(player.photo)}<span>${esc(player.name)}</span></span>
        <span class="final-score-baseline">Before Final <strong>${formatScore(player.score)}</strong></span>
      </div>
      <label class="field final-score-wager"><span>Wager</span><input id="final-wager-${id}" name="wager-${id}" type="number" inputmode="numeric" step="1" min="0" max="${Number.MAX_SAFE_INTEGER}" value="${esc(wager)}" required></label>
      <label class="field final-score-result"><span>Result</span><select id="final-result-${id}" name="result-${id}">${results.map(([value, label]) => `<option value="${value}"${value === result ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="final-score-preview"><span>Final score</span><output for="final-wager-${id} final-result-${id}" aria-label="${esc(player.name)} final score" data-final-preview="${id}">${formatScore(total)}</output></div>
    </div>`;
  }).join('');

  return `<dialog class="dialog final-scores-dialog" aria-labelledby="final-wagers-title" data-final-scores-dialog>
    <form data-form="final-scores">
      <div class="dialog-heading"><h2 id="final-wagers-title">Final Jeopardy wagers</h2>${button('close-final-scores', '', 'close', 'square', '', 'Close wager editor')}</div>
      <div class="final-score-entries">${rows || '<p>No contestants added</p>'}</div>
      <div class="dialog-footer">${button('close-final-scores', 'Cancel', '', 'outline')}<button type="submit" class="button primary"${rows ? '' : ' disabled'}>Save final scores</button></div>
    </form>
  </dialog>`;
}
