import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, createRun, restoreScore } from '../web/model.js';
import * as rounds from '../web/pin-draft.js';

function setup() {
  const game = createGame();
  const run = createRun(['Red', 'Blue']);
  const [red, blue] = run.players;
  return { game, run, red, blue };
}

function setUpPin(game) {
  rounds.setPinDraftField(game, 'pin-enabled', true);
  rounds.setPinDraftField(game, 'pin-image', '/api/media/9ea88732-64e8-4826-8c96-fa7ab8146e39');
  rounds.setPinDraftField(game, 'pin-image-ratio', 2);
  rounds.setPinDraftField(game, 'pin-mode', 'region');
  rounds.setPinDraftField(game, 'pin-radius', 10);
  rounds.setPinDraftField(game, 'pin-points', 150);
  rounds.setPinTarget(game, .5, .5);
}

function addCard(game, title, effect = 'challenge') {
  rounds.setPinDraftField(game, 'draft-enabled', true);
  const card = rounds.addDraftCard(game);
  rounds.setPinDraftField(game, 'draft-card-title', title, card.id);
  rounds.setPinDraftField(game, 'draft-card-effect', effect, card.id);
  rounds.setPinDraftField(game, 'draft-card-points', 75, card.id);
  return card;
}

function undoScore(run) {
  const adjustment = run.adjustments.at(-1);
  assert.equal(restoreScore(run), true);
  rounds.restorePinDraftScoreMetadata(run, adjustment);
}

test('replacing a pin image requires marking the new image', () => {
  const { game, run } = setup();
  setUpPin(game);
  assert.equal(rounds.pinAvailable(game, run), true);
  rounds.setPinDraftField(game, 'pin-image', 'https://example.test/new.png');
  assert.equal(rounds.pinAvailable(game, run), false);
  assert.equal(rounds.setPinTarget(game, -.5, .75), false);
  assert.equal(rounds.pinAvailable(game, run), false);
  assert.equal(rounds.setPinTarget(game, 0, 1), true);
  assert.equal(rounds.pinAvailable(game, run), true);
});

test('unrevealed pin positions stay out of host markup across a saved run', () => {
  const { game, run, red, blue } = setup();
  setUpPin(game);
  assert.equal(rounds.startPin(game, run), true);
  assert.equal(rounds.setPinGuess(run, .46, .5), true);
  assert.equal(rounds.selectPinTeam(run, blue.id), true);
  assert.equal(rounds.setPinGuess(run, .56, .5), true);
  const resumed = JSON.parse(JSON.stringify(run));
  assert.doesNotMatch(rounds.pinHost(game, resumed), /data-pin-marker=/);
  assert.match(rounds.pinHost(game, resumed), /Locked/);
  assert.equal(rounds.revealPins(resumed), true);
  assert.equal(rounds.setPinGuess(resumed, .5, .5), false);
  const revealed = rounds.pinHost(game, resumed);
  assert.match(revealed, /data-pin-marker="answer"/);
  assert.ok(revealed.includes(`data-pin-marker="${red.id}"`));
  assert.ok(revealed.includes(`data-pin-marker="${blue.id}"`));
});

test('pin results measure a circular region against the image aspect and apply once', () => {
  const { game, run, red, blue } = setup();
  setUpPin(game);
  rounds.startPin(game, run);
  rounds.setPinTarget(game, .05, .05);
  rounds.setPinGuess(run, .46, .5);
  rounds.selectPinTeam(run, blue.id);
  rounds.setPinGuess(run, .56, .5);
  assert.equal(rounds.applyPinResults(run), false);
  rounds.revealPins(run);
  assert.equal(rounds.applyPinResults(run), true);
  assert.deepEqual([red.score, blue.score], [150, 0]);
  assert.equal(rounds.applyPinResults(run), false);
  undoScore(run);
  assert.deepEqual([red.score, blue.score], [0, 0]);
  assert.equal(rounds.applyPinResults(run), true);
  assert.deepEqual([red.score, blue.score], [150, 0]);
});

test('matching guesses are distinguishable from each other and the answer', () => {
  const { game, run } = setup();
  setUpPin(game);
  rounds.startPin(game, run);
  rounds.setPinGuess(run, .5, .5);
  rounds.selectPinTeam(run, run.players[1].id);
  rounds.setPinGuess(run, .5, .5);
  rounds.revealPins(run);
  const markup = rounds.pinHost(game, run);
  const offsets = [...markup.matchAll(/--pin-offset:([-.\d]+)rem/g)].map(match => Number(match[1]));
  assert.equal(new Set(offsets).size, 2);
  assert.ok(offsets.every(offset => offset !== 0));
});

test('pointer coordinates use the actual displayed image box', () => {
  const rect = { left: 140, top: 25, width: 600, height: 300 };
  assert.deepEqual(rounds.pinPointFromClient(rect, 290, 250), { x: .25, y: .75 });
  assert.equal(rounds.pinPointFromClient(rect, 120, 250), null);
  assert.equal(rounds.pinPointFromClient({ ...rect, height: 0 }, 290, 250), null);
});

test('draft claims alternate turns and an undone pick can be claimed again', () => {
  const { game, run, red, blue } = setup();
  const first = addCard(game, 'Name three rivers');
  const second = addCard(game, 'Double the next correct answer', 'double');
  assert.equal(rounds.startDraft(game, run), true);
  assert.equal(rounds.claimDraftCard(run, first.id), true);
  rounds.setPinDraftField(game, 'draft-card-title', 'Edited after starting', first.id);
  assert.match(rounds.draftHost(game, run), /Name three rivers/);
  assert.doesNotMatch(rounds.draftHost(game, run), /Edited after starting/);
  assert.equal(rounds.claimDraftCard(run, first.id), false);
  assert.equal(rounds.claimDraftCard(run, second.id), true);
  assert.equal(rounds.pendingDraftDoubles(run, blue.id), 1);
  assert.equal(rounds.undoDraftPick(run), true);
  assert.equal(rounds.selectDraftTeam(run, red.id), true);
  assert.equal(rounds.claimDraftCard(run, second.id), true);
  assert.equal(rounds.pendingDraftDoubles(run, blue.id), 0);
  assert.equal(rounds.pendingDraftDoubles(run, red.id), 1);
});

test('awarding a completed challenge uses score history for undo', () => {
  const { game, run, red } = setup();
  const card = addCard(game, 'Name three rivers');
  rounds.startDraft(game, run);
  assert.equal(rounds.awardDraftChallenge(run, card.id), false);
  rounds.claimDraftCard(run, card.id);
  assert.equal(rounds.awardDraftChallenge(run, card.id), true);
  assert.equal(red.score, 75);
  assert.equal(rounds.awardDraftChallenge(run, card.id), false);
  assert.equal(rounds.undoDraftPick(run), false);
  undoScore(run);
  assert.equal(red.score, 0);
  assert.equal(rounds.undoDraftPick(run), true);
});

test('a drafted double applies once to a positive quick award and can be restored', () => {
  const { game, run, red, blue } = setup();
  const card = addCard(game, 'Double the next correct answer', 'double');
  rounds.startDraft(game, run);
  rounds.claimDraftCard(run, card.id);
  rounds.finishDraft(run);
  assert.equal(rounds.applyDraftQuickScore(run, red.id, -100), true);
  assert.equal(rounds.applyDraftQuickScore(run, blue.id, 100), true);
  assert.equal(rounds.pendingDraftDoubles(run, red.id), 1);
  assert.equal(rounds.applyDraftQuickScore(run, red.id, 100), true);
  assert.deepEqual([red.score, blue.score], [100, 100]);
  assert.equal(rounds.pendingDraftDoubles(run, red.id), 0);
  undoScore(run);
  assert.equal(red.score, -100);
  assert.equal(rounds.pendingDraftDoubles(run, red.id), 1);
  assert.equal(rounds.applyDraftQuickScore(run, red.id, 100), true);
  assert.equal(rounds.applyDraftQuickScore(run, red.id, 100), true);
  assert.equal(red.score, 200);
});
