import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyScore, createGame, createRun, finishClue, getClue, openClue, restoreClue,
  restoreScore, tileKey, videoSource,
} from '../web/model.js';

test('clue identity and point overrides survive column and row reordering', () => {
  const game = createGame();
  const category = game.categories[0];
  const row = game.rows[0];
  const key = tileKey(category.id, row.id);
  const clue = getClue(game, key);
  clue.points = 725;
  clue.question.text = 'Clue';
  game.categories.reverse();
  game.rows.reverse();
  assert.equal(getClue(game, key).question.text, 'Clue');
  assert.equal(getClue(game, key).points, 725);
});

test('scoring can happen before reveal and undo is independent of used tiles', () => {
  const run = createRun(['A', 'B']);
  const [a, b] = run.players;
  assert.equal(openClue(run, 'tile'), true);
  applyScore(run, a.id, -100);
  applyScore(run, b.id, 100);
  applyScore(run, a.id, 25, true);
  finishClue(run);
  assert.deepEqual(run.players.map(p => p.score), [25, 100]);
  assert.equal(openClue(run, 'tile'), false);
  restoreScore(run);
  assert.deepEqual(run.players.map(p => p.score), [-100, 100]);
  assert.deepEqual(run.used, ['tile']);
  restoreClue(run, 'tile');
  assert.equal(openClue(run, 'tile'), true);
  assert.deepEqual(createRun(['A', 'B']).used, []);
});

test('video embeds only supported HTTPS sources and preserves YouTube start time', () => {
  assert.equal(videoSource('https://youtu.be/dQw4w9WgXcQ?t=42').url,
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42');
  assert.equal(videoSource('https://vimeo.com/12345678').url, 'https://player.vimeo.com/video/12345678');
  assert.equal(videoSource('https://example.org/clue.mp4?key=1').type, 'video');
  assert.equal(videoSource('javascript:alert(1)'), null);
  assert.equal(videoSource('https://youtube.com.example.org/watch?v=dQw4w9WgXcQ'), null);
});
