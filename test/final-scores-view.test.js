import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createGame, createRun, newId } from '../web/model.js';
import { finalScoresDialog, finalScoresScreen, projectFinalScore } from '../web/final-scores.js';

test('final totals apply results to the starting score and reject unsafe totals', () => {
  assert.equal(projectFinalScore(500, 200, 'correct'), 700);
  assert.equal(projectFinalScore(500, 800, 'incorrect'), -300);
  assert.equal(projectFinalScore(-500, 200, 'none'), -500);
  assert.equal(projectFinalScore(Number.MAX_SAFE_INTEGER, 1, 'correct'), null);
  assert.equal(projectFinalScore(Number.MIN_SAFE_INTEGER, 1, 'incorrect'), null);
});

test('the final screen renders team photos and saved totals without scoring fields', () => {
  const game = createGame();
  const photo = `/api/media/${newId()}`;
  const run = createRun([{ name: 'Parks & Trails', photo }, 'Orchards']);
  const [parks, orchards] = run.players;
  parks.score = 2000;
  orchards.score = 1000;
  run.finalScores = { [parks.id]: { wager: 500, result: 'incorrect' } };

  const markup = finalScoresScreen(game, run);
  assert.ok(markup.includes(photo));
  assert.match(markup, /Parks &amp; Trails/);
  assert.match(markup, /Orchards/);
  assert.match(markup, />1500<\/p>/);
  assert.match(markup, />2000<\/dd>/);
  assert.match(markup, />1000<\/p>/);
  assert.match(markup, /data-action="open-final-scores"[^>]*aria-haspopup="dialog"/);
  assert.doesNotMatch(markup, /<(input|select)\b/);
});

test('the wager dialog loads saved entries and provides defaults for every other team', () => {
  const game = createGame();
  const run = createRun(['Parks', 'Orchards']);
  const [parks, orchards] = run.players;
  parks.score = 100;
  run.finalScores = { [parks.id]: { wager: 350, result: 'incorrect' } };

  const markup = finalScoresDialog(game, run);
  assert.match(markup, /<dialog\b[^>]*data-final-scores-dialog/);
  assert.match(markup, /<form\b[^>]*data-form="final-scores"/);
  assert.match(markup, new RegExp(`name="wager-${parks.id}"[^>]*value="350"`));
  assert.match(markup, new RegExp(`name="wager-${orchards.id}"[^>]*value="0"`));
  assert.match(markup, new RegExp(`name="result-${parks.id}"[^>]*>.*?value="incorrect" selected`, 's'));
  assert.match(markup, new RegExp(`name="result-${orchards.id}"[^>]*>.*?value="none" selected`, 's'));
  assert.match(markup, new RegExp(`<output[^>]+data-final-preview="${parks.id}"[^>]*>-250</output>`));
  assert.match(markup, /min="0" max="9007199254740991"/);
  assert.match(markup, /data-action="close-final-scores"/);
  assert.match(markup, /<button type="submit"/);
});
