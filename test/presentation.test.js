import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as model from '../web/model.js';
import { editorScreen, hostScreen } from '../web/screens.js';
import { board, scoreboard, slideCanvas } from '../web/view.js';

test('normal and Final clues support ordered instructions and end in the correct stage', () => {
  const game = model.createGame();
  for (const key of [model.tileKey(game.categories[0].id, game.rows[0].id), 'final']) {
    const run = model.createRun([]);
    const clue = model.getClue(game, key);
    clue.slides = [{ ...model.newSlide('Instructions'), id: 'intro' }, { ...model.newSlide('More instructions'), id: 'more' }];
    model.openClue(run, key);
    const seen = [];
    while (run.current && seen.length < 6) {
      seen.push(model.activeCluePage(clue, run).id);
      model.advanceClue(clue, run);
    }
    assert.deepEqual(seen, ['question', 'intro', 'more', 'answer']);
    assert.deepEqual(run.used, [key]);
    assert.equal(Boolean(run.finalScores), key === 'final');
  }
});

test('any slide can return to the board early and older live runs reopen on the answer', () => {
  const clue = model.newClue();
  clue.slides = [{ ...model.newSlide('Stop here'), id: 'stop', onClick: 'board' }];
  const run = model.createRun([]);
  model.openClue(run, 'tile');
  model.advanceClue(clue, run);
  assert.equal(model.activeCluePage(clue, run).id, 'stop');
  model.advanceClue(clue, run);
  assert.equal(run.current, null);
  assert.equal(model.activeCluePage(clue, { revealed: true }).id, 'answer');
});

test('presentation keeps board proportions and chrome colors without visible play hints', () => {
  const game = model.createGame();
  game.layout = { headerHeight: 150, finalHeight: 175, headerSize: 125 };
  game.theme.hostHeader = '#151e45';
  const tile = model.tileKey(game.categories[0].id, game.rows[0].id);
  model.getClue(game, tile);
  const run = model.createRun(['Team']);
  assert.match(board(game), /--layout-headerHeight:1\.5/);
  assert.match(board(game), /--layout-finalHeight:1\.75/);
  assert.match(board(game), /--layout-headerSize:1\.25/);
  const ui = { saveStatus: 'Saved locally' };
  const gameBoard = hostScreen(game, ui, run);
  assert.match(gameBoard, /--board-hostHeader:#151e45/);
  assert.doesNotMatch(gameBoard, /presentation-toggle|data-action="presentation-controls"/);
  assert.match(gameBoard, /<main[^>]*aria-keyshortcuts="H S B Q U T R L"/);
  assert.doesNotMatch(gameBoard, /clues? left/i);
  model.openClue(run, tile);
  assert.doesNotMatch(hostScreen(game, ui, run), /Click the clue to reveal/i);
});

test('Final unlocks after every board tile is used and backing out consumes no clue', () => {
  const game = model.createGame();
  const run = model.createRun(['Team']);
  const keys = game.categories.flatMap(category => game.rows.map(row => model.tileKey(category.id, row.id)));
  assert.equal(model.finalAvailable(game, run), false);
  assert.match(board(game, { run }), /data-key="final"[^>]*disabled/);
  for (const key of keys.slice(1)) {
    model.openClue(run, key);
    model.finishClue(run);
  }
  model.openClue(run, keys[0]);
  assert.equal(model.cancelClue(run), true);
  assert.equal(run.used.includes(keys[0]), false);
  assert.equal(model.finalAvailable(game, run), false);
  model.openClue(run, keys[0]);
  model.finishClue(run);
  assert.equal(model.finalAvailable(game, run), true);
  assert.doesNotMatch(board(game, { run }), /data-key="final"[^>]*disabled/);
  model.openClue(run, 'final');
  assert.equal(model.cancelClue(run), true);
  assert.equal(model.finalAvailable(game, run), true);
  assert.equal(run.used.includes('final'), false);
  model.openClue(run, 'final');
  model.finishClue(run);
  assert.match(hostScreen(game, { saveStatus: 'Saved locally' }, run), /showing-final-scores/);
  assert.doesNotMatch(hostScreen(game, { saveStatus: 'Saved locally' }, run), /aria-label="Game board"/);
  assert.equal(model.cancelClue(run), false);
});

test('slide text box bounds support moves and corner resizing without crossing the slide edge', () => {
  const geometry = { x: 10, y: 10, w: 60, h: 30 };
  assert.deepEqual(model.moveTextBox(geometry, 40, -15), { x: 40, y: 0, w: 60, h: 30 });
  assert.deepEqual(model.moveTextBox(geometry, -20, -20, 'nw'), { x: 0, y: 0, w: 70, h: 40 });
  assert.deepEqual(model.moveTextBox(geometry, 80, 50, 'nw'), { x: 64, y: 34, w: 6, h: 6 });
});

test('backing out restores the last completed clue value for quick scores', () => {
  const game = model.createGame();
  const run = model.createRun([]);
  model.openClue(run, model.tileKey(game.categories[0].id, game.rows[0].id), 100);
  model.finishClue(run);
  model.openClue(run, model.tileKey(game.categories[0].id, game.rows[4].id), 500);
  assert.equal(model.lastCluePoints(game, run), 500);
  model.cancelClue(run);
  assert.equal(model.lastCluePoints(game, run), 100);
});

test('resuming a completed legacy board opens its final scoreboard with saved totals', () => {
  const game = model.createGame();
  const run = model.createRun(['Team']);
  run.players[0].score = 6000;
  run.used = ['final'];
  assert.equal(model.resumeFinalScores(game, run), false);
  run.used.push(...game.categories.flatMap(category => game.rows.map(row => model.tileKey(category.id, row.id))));
  assert.equal(model.resumeFinalScores(game, run), true);
  assert.equal(run.players[0].score, 6000);
  assert.match(hostScreen(game, { saveStatus: 'Saved locally' }, run), /showing-final-scores/);
  assert.equal(model.resumeFinalScores(game, run), false);
});

test('team pictures appear beside their names and survive starting a run', () => {
  const photo = `/api/media/${model.newId()}`;
  const run = model.createRun([{ name: 'Blue Team', photo }, 'Gold Team']);
  assert.equal(run.players[0].photo, photo);
  const scores = scoreboard(model.createGame(), run);
  assert.match(scores, /class="score-team-name"><img class="team-photo"[^>]*><span>Blue Team<\/span>/);
  assert.match(scores, /class="score-team-name"><span>Gold Team<\/span>/);
});

test('every slide can use a saved name and unnamed slides keep their default labels', () => {
  const game = model.createGame();
  const key = model.tileKey(game.categories[0].id, game.rows[0].id);
  const clue = model.getClue(game, key);
  clue.question.label = 'Map & cities';
  clue.answer.label = 'Solution';
  game.extras.intro = { ...model.newSlide(), label: 'Welcome teams' };
  const workspace = { games: [game], activeId: game.id, runs: {} };
  const ui = { key, face: 'question', saveStatus: 'Saved locally' };
  assert.deepEqual(model.cluePages(clue).map(page => page.title), ['Map & cities', 'Solution']);
  const clueEditor = editorScreen(game, ui, workspace);
  assert.match(clueEditor, /data-field="slide-name" value="Map &amp; cities" placeholder="Clue"/);
  assert.match(clueEditor, /data-action="face" data-key="answer"[^>]*>Solution/);
  const introEditor = editorScreen(game, { ...ui, key: null, extra: 'intro' }, workspace);
  assert.match(introEditor, /data-field="slide-name" value="Welcome teams" placeholder="Title slide"/);
  clue.question.label = '';
  assert.equal(model.cluePages(clue)[0].title, 'Clue');
});

test('removing the original or an added text box leaves other slide elements in place', () => {
  const game = model.createGame();
  const slide = model.newSlide('Original text');
  slide.richText = [{ text: 'Original text', bold: true }];
  const added = { ...model.newTextBox(0), text: 'Extra text' };
  slide.textBoxes = [added];
  slide.media = [{ id: 'photo', kind: 'image', src: 'https://example.test/photo.png' }];
  assert.equal(model.removeSlideTextBox(slide, model.primaryText), true);
  assert.equal(model.slideTextObject(slide, model.primaryText), undefined);
  assert.equal(slide.richText, undefined);
  const output = slideCanvas(game, slide, '', { editing: true });
  assert.match(output, /Extra text/);
  assert.match(output, /photo\.png/);
  assert.doesNotMatch(output, /Original text|data-text-object="primary"/);
  assert.equal(model.removeSlideTextBox(slide, added.id), true);
  assert.doesNotMatch(slideCanvas(game, slide, ''), /Extra text/);
});
