import assert from 'node:assert/strict';
import test from 'node:test';
import { applyScore, createGame, createRun } from '../web/model.js';

import * as rounds from '../web/trivia-rounds.js';

function setup() {
  const game = createGame();
  const run = createRun(['Red', 'Blue']);
  const [red, blue] = run.players;
  return { game, run, red, blue };
}

function addPicture(game, source = 'https://example.test/picture.png') {
  const item = rounds.addLightningItem(game, 'image');
  rounds.setLightningField(game, 'lightning-source', source, item.id);
  return item;
}

test('an enabled round needs at least one playable item', () => {
  const { game, run } = setup();
  assert.equal(rounds.lightningAvailable(game, run), false);
  rounds.setLightningField(game, 'lightning-enabled', true);
  addPicture(game, 'javascript:alert(1)');
  assert.equal(rounds.startLightning(game, run), false);
  addPicture(game, '/api/media/9ea88732-64e8-4826-8c96-fa7ab8146e39');
  assert.equal(rounds.startLightning(game, run), true);
  assert.match(rounds.lightningHost(game, run), /1 of 1/);
});

test('the round honors item order and snapshots its settings when play begins', () => {
  const { game, run, red } = setup();
  rounds.setLightningField(game, 'lightning-enabled', true);
  rounds.setLightningField(game, 'lightning-points', '3');
  const first = addPicture(game, 'https://example.test/first.png');
  const second = addPicture(game, 'https://example.test/second.png');
  assert.equal(rounds.moveLightningItem(game, second.id, -1), true);
  assert.equal(rounds.startLightning(game, run), true);
  rounds.removeLightningItem(game, second.id);
  rounds.setLightningField(game, 'lightning-source', 'https://example.test/new.png', first.id);
  rounds.setLightningField(game, 'lightning-points', '10');
  assert.match(rounds.lightningHost(game, run), /second\.png/);
  assert.equal(rounds.awardLightningPoint(run, red.id), true);
  assert.equal(red.score, 3);
  assert.equal(rounds.moveLightningRound(run, 1), true);
  assert.match(rounds.lightningHost(game, run), /first\.png/);
});

test('an item award remains locked after navigation and replacing the saved run', () => {
  const { game, run, red, blue } = setup();
  rounds.setLightningField(game, 'lightning-enabled', true);
  addPicture(game);
  addPicture(game, 'https://example.test/next.png');
  rounds.startLightning(game, run);
  assert.equal(rounds.awardLightningPoint(run, red.id), true);
  assert.equal(red.score, 1);
  assert.equal(rounds.awardLightningPoint(run, blue.id), false);
  assert.equal(rounds.moveLightningRound(run, 1), true);
  const resumed = JSON.parse(JSON.stringify(run));
  assert.match(rounds.lightningHost(game, resumed), /next\.png/);
  assert.equal(rounds.moveLightningRound(resumed, -1), true);
  assert.equal(rounds.awardLightningPoint(resumed, blue.id), false);
  assert.deepEqual(resumed.players.map(team => team.score), [1, 0]);
  assert.deepEqual(resumed.used, []);
  assert.equal(rounds.finishLightning(resumed), true);
  assert.equal(rounds.lightningActive(resumed), false);
  assert.equal(rounds.startLightning(game, resumed), false);
});

test('clearing a round award retains subsequent score changes and can be undone', () => {
  const { game, run, red, blue } = setup();
  rounds.setLightningField(game, 'lightning-enabled', true);
  addPicture(game);
  rounds.startLightning(game, run);
  rounds.awardLightningPoint(run, red.id);
  applyScore(run, red.id, 25);
  assert.equal(rounds.clearLightningAward(run), true);
  assert.equal(red.score, 25);
  assert.equal(rounds.restoreScoreWithLightning(run), true);
  assert.equal(red.score, 26);
  assert.equal(rounds.awardLightningPoint(run, blue.id), false);
  assert.equal(rounds.restoreScoreWithLightning(run), true);
  assert.equal(rounds.restoreScoreWithLightning(run), true);
  assert.equal(red.score, 0);
  assert.equal(rounds.awardLightningPoint(run, blue.id), true);
  assert.equal(blue.score, 1);
});

test('progressive pictures preserve their image and answer reveals across navigation', () => {
  const { game, run } = setup();
  rounds.setLightningField(game, 'lightning-enabled', true);
  const picture = addPicture(game);
  rounds.setLightningField(game, 'lightning-progressive', true, picture.id);
  rounds.setLightningField(game, 'lightning-answer', '<Paris>', picture.id);
  addPicture(game);
  rounds.startLightning(game, run);
  let stage = rounds.lightningHost(game, run);
  assert.doesNotMatch(stage, /&lt;Paris&gt;/);
  assert.equal((stage.match(/class="lightning-cover"/g) ?? []).length, 16);
  assert.equal(rounds.revealLightningImage(run), true);
  assert.equal(rounds.revealLightningAnswer(run), true);
  rounds.moveLightningRound(run, 1);
  assert.equal(rounds.revealLightningImage(run), false);
  rounds.moveLightningRound(run, -1);
  stage = rounds.lightningHost(game, run);
  assert.match(stage, /&lt;Paris&gt;/);
  assert.equal((stage.match(/class="lightning-cover"/g) ?? []).length, 12);
});

test('choice answers stay hidden until reveal and audio uses native playback', () => {
  const { game, run } = setup();
  rounds.setLightningField(game, 'lightning-enabled', true);
  const choice = rounds.addLightningItem(game, 'choice');
  rounds.setLightningField(game, 'lightning-prompt', 'How many sides?', choice.id);
  rounds.setLightningField(game, 'lightning-option-0', 'Three', choice.id);
  rounds.setLightningField(game, 'lightning-option-1', 'Four', choice.id);
  assert.equal(rounds.lightningAvailable(game, run), false);
  rounds.setLightningField(game, 'lightning-correct', '1', choice.id);
  const audio = rounds.addLightningItem(game, 'audio');
  rounds.setLightningField(game, 'lightning-source', 'https://example.test/clip.mp3?signature=ok', audio.id);
  rounds.startLightning(game, run);
  assert.doesNotMatch(rounds.lightningHost(game, run), /lightning-correct-answer/);
  rounds.revealLightningAnswer(run);
  assert.match(rounds.lightningHost(game, run), /lightning-correct-answer[^>]*>[\s\S]*?Four/);
  rounds.moveLightningRound(run, 1);
  assert.match(rounds.lightningHost(game, run), /<audio src="https:\/\/example.test\/clip.mp3\?signature=ok"[^>]*controls/);
});

test('the editor exposes per-item image upload and the stage shows team photos and overall scores', () => {
  const { game, run, red } = setup();
  const url = '/api/media/9ea88732-64e8-4826-8c96-fa7ab8146e39';
  red.photo = url;
  red.name = 'Red & White';
  red.score = 25;
  rounds.setLightningField(game, 'lightning-enabled', true);
  const picture = addPicture(game);
  assert.match(rounds.lightningEditor(game), new RegExp(`data-lightning-file="${picture.id}"`));
  rounds.startLightning(game, run);
  assert.match(rounds.lightningHost(game, run), /<aside[\s\S]*<img class="team-photo"[^>]*src="\/api\/media\/[^\"]+"[\s\S]*Red &amp; White[\s\S]*>25</);
});
