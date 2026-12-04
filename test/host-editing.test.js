import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createGame, createRun, getClue, restoreScore, tileKey } from '../web/model.js';
import * as model from '../web/model.js';
import { board, scoreboard, slideCanvas } from '../web/view.js';
import * as screens from '../web/screens.js';

test('several team totals save atomically and undo together alongside legacy edits', () => {
  const run = createRun(['Red', 'Blue', 'Green']);
  const [red, blue, green] = run.players;
  run.adjustments.push({ playerId: red.id, previous: 0 });
  red.score = 50;

  assert.equal(model.applyScores(run, { [red.id]: 100, [blue.id]: 325, [green.id]: -200 }), true);
  assert.deepEqual(run.players.map(player => player.score), [100, 325, -200]);
  assert.equal(model.applyScores(run, { [red.id]: 500, [green.id]: 0.5 }), false);
  assert.deepEqual(run.players.map(player => player.score), [100, 325, -200]);
  assert.equal(restoreScore(run), true);
  assert.deepEqual(run.players.map(player => player.score), [50, 0, 0]);
  assert.equal(restoreScore(run), true);
  assert.deepEqual(run.players.map(player => player.score), [0, 0, 0]);
});

test('the score editor lists every team with its own total and clue controls', () => {
  const run = createRun(['Red', 'Blue', 'Green']);
  run.players[2].score = -100;
  const output = screens.scoreDialog(createGame(), run, 300);
  assert.equal((output.match(/name="total-/g) ?? []).length, 3);
  assert.match(output, /aria-label="Green score" value="-100"/);
  assert.match(output, /Add 300 to Blue/);
  assert.match(output, /Save scores/);
  assert.doesNotMatch(output, /type="color"/);
});

test('a team score opens the same editor scoped to that team', () => {
  const game = createGame();
  const run = createRun(['Red', 'Blue']);
  const blue = run.players[1];
  assert.match(scoreboard(game, run), new RegExp(`<button[^>]*data-action="open-player-score" data-key="${blue.id}"[^>]*aria-label="Edit Blue score"`));
  const output = screens.scoreDialog(game, run, 300, blue.id);
  assert.equal((output.match(/name="total-/g) ?? []).length, 1);
  assert.match(output, /Add 300 to Blue/);
  assert.doesNotMatch(output, /Red score/);
});

test('quick points follow the last numbered clue through returns to the board and Final', () => {
  const game = createGame();
  const run = createRun(['Blue']);
  const first = tileKey(game.categories[0].id, game.rows[0].id);
  const second = tileKey(game.categories[0].id, game.rows[1].id);
  assert.equal(model.lastCluePoints(game, run), undefined);
  model.openClue(run, first, 100);
  model.finishClue(run);
  assert.equal(model.lastCluePoints(game, run), 100);
  model.openClue(run, 'final', null);
  assert.equal(model.lastCluePoints(game, run), 100);
  model.cancelClue(run);
  model.openClue(run, second, 200);
  delete run.lastPoints;
  delete run.openPoints;
  assert.equal(model.lastCluePoints(game, run), 200, 'a saved game from an older version uses the active clue');
  model.finishClue(run);
  assert.equal(model.lastCluePoints(game, run), 200, 'an older saved board recovers the last numbered tile');
  model.restoreClue(run, second);
  model.openClue(run, second, 200);
  model.finishClue(run);
  assert.equal(model.lastCluePoints(game, run), 200);
});

test('the host can hide the score strip on the board or show it during a clue', () => {
  const game = createGame();
  const run = createRun(['Blue']);
  const ui = { saveStatus: 'Saved locally' };
  assert.match(screens.hostScreen(game, ui, run), /class="scoreboard" aria-label=/);
  assert.match(screens.hostScreen(game, { ...ui, scoreVisibility: false }, run), /class="scoreboard" hidden aria-label=/);
  const key = tileKey(game.categories[0].id, game.rows[0].id);
  getClue(game, key);
  model.openClue(run, key, 100);
  assert.match(screens.hostScreen(game, ui, run), /class="scoreboard" hidden aria-label=/);
  assert.match(screens.hostScreen(game, { ...ui, scoreVisibility: true }, run), /class="scoreboard" aria-label=/);
});

test('score text stays legible on dark team colors unless a custom text color is set', () => {
  const game = createGame();
  const run = createRun(['Blue']);
  run.players[0].color = '#123';
  assert.match(scoreboard(game, run), /--team-fill:#112233;--score-ink:#ffffff/);
  game.theme.scoreText = '#f1c485';
  assert.match(scoreboard(game, run), /--score-ink:#f1c485/);
});

test('a new board includes an optional Final row and independent header, row, and cell colors', () => {
  const game = createGame();
  const [category] = game.categories;
  const [row] = game.rows;
  category.color = '#112233';
  category.textColor = '#fef8e1';
  row.color = '#abc';
  row.accent = '#234567';
  const key = tileKey(category.id, row.id);
  getClue(game, key).tileColor = '#fedcba';
  getClue(game, 'final').answer.text = 'Kept between toggles';

  const output = board(game, { editing: true });
  assert.match(output, /--category-color:#112233;--category-ink:#fef8e1/);
  assert.match(output, /--row-color:#aabbcc;--row-accent:#234567/);
  assert.match(output, /--tile-color:#fedcba;--tile-accent:var\(--row-accent\)/);
  assert.match(output, /<tfoot>/);
  game.extras.final = false;
  assert.doesNotMatch(board(game), /<tfoot>/);
  const run = createRun([]);
  run.used.push('final');
  assert.doesNotMatch(screens.hostScreen(game, { saveStatus: 'Saved locally' }, run), /Restore tile/);
  assert.equal(getClue(game, 'final').answer.text, 'Kept between toggles');
});

test('reveal control is part of the clue canvas and editor renders a linked image in position', () => {
  const game = createGame();
  const slide = model.newSlide('Test clue');
  slide.media.push({ id: 'image', kind: 'image', src: 'https://example.org/linked.png', x: 55, y: 33, w: 38, h: 40, alt: 'Clue illustration' });
  slide.media.push({ id: 'video', kind: 'video', src: 'https://example.org/video.mp4', x: 5, y: 10, w: 30, h: 30 });

  const editor = slideCanvas(game, slide, '', { editing: true, selected: 'image' });
  assert.match(editor, /left:55%;top:33%;width:38%;height:40%[\s\S]*<img[^>]*src="https:\/\/example.org\/linked.png"[\s\S]*data-resize/);
  assert.doesNotMatch(editor, /data-action="reveal"/);
  const presentation = slideCanvas(game, slide, '', { clickLabel: 'Reveal answer' });
  assert.match(presentation, /class="slide-advance"[^>]*data-action="advance-slide"/);
  assert.match(presentation, /class="media-box interactive-media"[^>]*><video/);
});
