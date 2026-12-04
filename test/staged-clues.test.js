import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, createRun } from '../web/model.js';
import {
  activeStaged, addStagedStep, advanceStaged, applyStagedTemplate, awardStaged, clearStagedAward, closeStaged,
  isStagedPlayable, moveStagedStep, removeStagedSequence, removeStagedStep, restoreScoreWithStaged, revealStaged,
  saveStagedTemplate, setStagedField, stagedEditor, stagedHost, startStaged, wireStagedMedia,
} from '../web/staged-clues.js';

const audio = '/api/media/ba135227-4641-4f10-9694-23f79477507e';
const sequence = {
  answer: 'Mercury <planet>',
  steps: [
    { id: 'guess', kind: 'text', text: 'Think close to the Sun.', points: 300 },
    { id: 'image', kind: 'image', text: 'The next hint.', src: 'https://example.com/picture.png', points: 200 },
    { id: 'clip', kind: 'audio', text: '', src: audio, points: 100, start: 12.5, end: 16 },
  ],
};

test('authoring changes step order and removes a sequence independently of ordinary clue fields', () => {
  const target = { question: { text: 'Original slide' } };
  const opening = addStagedStep(target, 400);
  const hint = addStagedStep(target, 400);
  assert.equal(opening.points, 400);
  assert.equal(setStagedField(target, 'staged-kind', 'video', hint.id), true);
  assert.equal(setStagedField(target, 'staged-points', -20, hint.id), false);
  assert.equal(moveStagedStep(target, hint.id, -1), true);
  assert.deepEqual(target.staged.steps.map(step => step.id), [hint.id, opening.id]);
  assert.equal(removeStagedStep(target, opening.id), true);
  assert.equal(removeStagedSequence(target), true);
  assert.deepEqual(target, { question: { text: 'Original slide' } });
});

test('templates can be applied to another game without sharing mutable step data', () => {
  const boardClue = { staged: structuredClone(sequence) };
  const lightningItem = { id: 'item' };
  const workspace = { games: [createGame('First'), createGame('Second')] };
  const template = saveStagedTemplate(workspace, boardClue, '  Mystery planet  ');
  assert.equal(template.name, 'Mystery planet');
  assert.equal(applyStagedTemplate(workspace, lightningItem, template.id), true);
  setStagedField(lightningItem, 'staged-text', 'A different starting clue.', lightningItem.staged.steps[0].id);
  assert.equal(boardClue.staged.steps[0].text, 'Think close to the Sun.');
  assert.equal(workspace.stagedTemplates[0].staged.steps[0].text, 'Think close to the Sun.');
});

test('playable sequences require safe, complete steps and increasing clip bounds', () => {
  assert.equal(isStagedPlayable(sequence), true);
  assert.equal(isStagedPlayable({ steps: [{ kind: 'text', text: '   ', points: 80 }] }), false);
  assert.equal(isStagedPlayable({ steps: [{ kind: 'image', src: 'javascript:alert(1)', points: 80 }] }), false);
  assert.equal(isStagedPlayable({ steps: [{ kind: 'audio', src: audio, start: 7, end: 6, points: 50 }] }), false);
});

test('host scores the current step once and can undo or clear the award', () => {
  const run = createRun(['The Orbiters']);
  const team = run.players[0];
  const draft = structuredClone(sequence);
  assert.equal(startStaged(run, draft, { key: 'board:tile', title: 'Planets' }), true);
  draft.steps[1].points = 999;
  assert.equal(advanceStaged(run), true);
  assert.equal(awardStaged(run, team.id), true);
  assert.equal(team.score, 200);
  assert.equal(awardStaged(run, team.id), false);
  assert.equal(advanceStaged(run), false);
  assert.equal(restoreScoreWithStaged(run), true);
  assert.equal(team.score, 0);
  assert.equal(advanceStaged(run), true);
  assert.equal(awardStaged(run, team.id), true);
  assert.equal(team.score, 100);
  assert.equal(clearStagedAward(run), true);
  assert.equal(team.score, 0);
  assert.equal(restoreScoreWithStaged(run), true);
  assert.equal(team.score, 100);
});

test('a staged Lightning item resumes at its saved hint after a workspace round trip', () => {
  let run = createRun(['Cats']);
  run.lightning = { status: 'active', index: 0, items: [{ id: 'lightning-1' }, { id: 'lightning-2' }] };
  assert.equal(startStaged(run, sequence, { scope: 'lightning', key: 'lightning-1' }), true);
  assert.equal(advanceStaged(run), true);
  run = JSON.parse(JSON.stringify(run));
  assert.equal(closeStaged(run), true);
  assert.equal(activeStaged(run), null);
  run.lightning.index = 1;
  startStaged(run, sequence, { scope: 'lightning', key: 'lightning-2' });
  closeStaged(run);
  run.lightning.index = 0;
  startStaged(run, sequence, { scope: 'lightning', key: 'lightning-1' });
  assert.equal(activeStaged(run, 'lightning').index, 1);
});

test('the stage keeps upcoming clues and the answer out of the markup until requested', () => {
  const game = createGame('Stars');
  const run = createRun(['The Orbiters']);
  startStaged(run, sequence, { title: 'Planets' });
  const first = stagedHost(game, run);
  assert.match(first, /Think close to the Sun\./);
  assert.match(first, /Award 300 points to The Orbiters/);
  assert.doesNotMatch(first, /Mercury|example\.com|\/api\/media/);
  advanceStaged(run);
  assert.match(stagedHost(game, run), /<img[^>]*https:\/\/example\.com\/picture\.png/);
  advanceStaged(run);
  assert.match(stagedHost(game, run), /<audio[^>]*data-staged-start="12\.5"[^>]*data-staged-end="16"/);
  assert.equal(revealStaged(run), true);
  assert.match(stagedHost(game, run), /Mercury &lt;planet&gt;/);
});

test('the same editor exposes timing, upload, and template controls for a Lightning item', () => {
  const workspace = {};
  const target = { id: 'item', staged: structuredClone(sequence) };
  saveStagedTemplate(workspace, target, 'Space');
  const markup = stagedEditor(target, workspace, { scope: 'lightning', defaultPoints: 15 });
  assert.match(markup, /data-staged-scope="lightning" data-staged-target="item"/);
  assert.match(markup, /data-field="staged-start"[^>]*value="12\.5"/);
  assert.match(markup, /data-staged-file="clip"[^>]*accept="audio\//);
  assert.match(markup, /data-action="staged-apply-template"/);
});

test('a native MP4 container uses the author’s audio or video presentation choice', () => {
  const game = createGame('Stars');
  const run = createRun([]);
  const src = 'https://example.com/song.mp4';
  startStaged(run, { steps: [{ kind: 'audio', src, points: 100 }] });
  assert.match(stagedHost(game, run), /<audio[^>]*src="https:\/\/example\.com\/song\.mp4"/);
});

test('YouTube start and end refer to the original timeline in whole seconds', () => {
  const game = createGame('Stars');
  const run = createRun([]);
  const src = 'https://youtu.be/abcdefghijk?t=20';
  startStaged(run, { steps: [{ kind: 'video', src, start: 5.4, end: 7.2, points: 100 }] });
  assert.match(stagedHost(game, run), /<iframe[^>]*src="https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk\?start=5&amp;end=8"/);
});

test('native playback seeks to the start and pauses at the end of a clip', () => {
  class Media extends EventTarget {
    dataset = { stagedStart: '12.5', stagedEnd: '16' };
    readyState = 0;
    duration = 120;
    currentTime = 0;
    paused = false;
    pause() { this.paused = true; }
  }
  const media = new Media();
  wireStagedMedia({ querySelectorAll: () => [media] });
  media.readyState = 1;
  media.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(media.currentTime, 12.5);
  media.currentTime = 16.04;
  media.dispatchEvent(new Event('timeupdate'));
  assert.equal(media.paused, true);
  assert.equal(media.currentTime, 16);
});
