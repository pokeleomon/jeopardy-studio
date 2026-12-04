import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceClue, createRun, newClue, openClue, restoreScore } from '../web/model.js';
import { clockRemaining, lockDailyWager, resetClock, settleDailyDouble, setupDailyDouble, toggleClock } from '../web/host-tools.js';

test('the clue clock pauses, resumes from that time, and never goes negative', () => {
  const run = createRun([]);
  resetClock(run, 20);
  toggleClock(run, 1000);
  assert.equal(clockRemaining(run.clock, 7000), 14000);
  toggleClock(run, 7000);
  assert.equal(clockRemaining(run.clock, 50000), 14000);
  toggleClock(run, 50000);
  assert.equal(clockRemaining(run.clock, 64001), 0);
});

test('a Daily Double reaches the result even if the clue slide would normally return to the board', () => {
  const run = createRun(['Blue']);
  const clue = newClue();
  clue.dailyDouble = true;
  clue.question.onClick = 'board';
  openClue(run, 'tile', 500);
  setupDailyDouble(run, clue);
  lockDailyWager(run, run.players[0].id, 125);
  advanceClue(clue, run);
  assert.equal(run.page, 'answer');
  assert.equal(run.dailyDouble.wager, 125);
});

test('a Daily Double has one wager and scores it only when the clue finishes', () => {
  const run = createRun(['Blue', 'Red']);
  openClue(run, 'tile', 500);
  assert.equal(setupDailyDouble(run, { dailyDouble: true }), true);
  const player = run.players[0];
  assert.equal(lockDailyWager(run, player.id, -1), false);
  assert.equal(lockDailyWager(run, player.id, 125), true);
  assert.equal(lockDailyWager(run, player.id, 200), false);
  assert.equal(settleDailyDouble(run, 'correct'), false);
  run.page = 'answer';
  assert.equal(settleDailyDouble(run, 'incorrect'), true);
  assert.equal(player.score, -125);
  assert.deepEqual(run.used, ['tile']);
  assert.equal(settleDailyDouble(run, 'incorrect'), false);
  assert.equal(restoreScore(run), true);
  assert.equal(player.score, 0);
});
