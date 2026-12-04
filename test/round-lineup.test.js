import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, createRun, tileKey } from '../web/model.js';
import { activeRound, addRound, advanceRound, boardById, moveRound, setLineupField, startLineup, tiedLeaders } from '../web/round-lineup.js';

test('a lineup persists the round order, keeps different boards distinct, and places Final last', () => {
  const game = createGame();
  game.categories = game.categories.slice(0, 1);
  game.rows = game.rows.slice(0, 1);
  const run = createRun(['Blue', 'Red']);
  assert.equal(startLineup(game, run), false);
  setLineupField(game, 'lineup-enabled', true);
  const board = addRound(game, 'board');
  const scene = addRound(game, 'interlude');
  assert.equal(boardById(game, board.id).rows[0].points, 200);
  assert.notEqual(boardById(game, board.id).categories[0].id, game.categories[0].id);
  assert(moveRound(game, scene.id, -1));
  assert(startLineup(game, run));
  assert.equal(activeRound(run).id, 'main');
  assert.equal(advanceRound(game, run), false);
  run.used.push(tileKey(game.categories[0].id, game.rows[0].id));
  assert(advanceRound(game, run));
  assert.equal(activeRound(run).id, scene.id);
  assert(advanceRound(game, run));
  assert.equal(activeRound(run).id, board.id);
  assert.equal(run.lineup.stages.at(-1).kind, 'final');
  assert.equal(run.players.length, 2);
});

test('tiebreak eligibility is based on the adjusted Final scores', () => {
  const run = createRun(['Blue', 'Red', 'Green']);
  const [a, b, c] = run.players;
  a.score = 300;
  b.score = 150;
  c.score = 50;
  run.finalScores = { [a.id]: { wager: 100, result: 'incorrect' }, [b.id]: { wager: 50, result: 'correct' } };
  assert.deepEqual(tiedLeaders(run).map(player => player.id), [a.id, b.id]);
});
