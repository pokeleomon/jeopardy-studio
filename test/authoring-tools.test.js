import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyQuickFill, applyQuickPaste, duplicateGame, exportGameFile, getReadinessIssues,
  importGameFile, preflightDialog, quickFillDialog, verifyReadiness,
} from '../web/authoring-tools.js';
import { createGame, demoGame, getClue, newSlide, tileKey } from '../web/model.js';

const localImage = '/api/media/81636289-8de1-49c5-b437-5a8f6f424f70';
const restoredImage = '/api/media/ede857b1-46bd-4e4d-bb7a-13c23e5db991';

function twoTiles() {
  const game = createGame('Trivia');
  game.categories = game.categories.slice(0, 2);
  game.categories[0].name = 'Science';
  game.categories[1].name = 'History';
  game.rows = game.rows.slice(0, 1);
  return [game, ...game.categories.map(category => tileKey(category.id, game.rows[0].id))];
}

test('Quick Fill preserves rich text, secondary boxes, and extra slides on save', () => {
  const [game, key, unused] = twoTiles();
  const clue = getClue(game, key);
  Object.assign(clue.question, {
    text: 'First\nline', richText: [{ text: 'First\n', bold: true }, { text: 'line', color: '#abcdef' }],
    textBoxes: [{ id: 'box', text: 'Side caption' }], media: [{ src: localImage }],
  });
  clue.slides = [{ ...newSlide('Hint'), id: 'hint' }];
  const previous = structuredClone(clue);
  const form = new FormData();
  form.set(`${key}:question`, 'First\r\nline');
  form.set(`${key}:answer`, 'New answer');
  form.set(`${unused}:question`, '');
  form.set('forged:question', 'Ignored');

  assert.equal(applyQuickFill(game, form), 1);
  assert.deepEqual(clue.question, previous.question);
  assert.deepEqual(clue.slides, previous.slides);
  assert.equal(clue.answer.text, 'New answer');
  assert.equal(game.clues[unused], undefined);
  assert.equal(game.clues.forged, undefined);
});

test('Quick Fill clears the primary text and retains its geometry and neighboring content', () => {
  const [game, key] = twoTiles();
  const clue = getClue(game, key);
  Object.assign(clue.question, {
    text: 'Clue', richText: [{ text: 'Clue', bold: true }],
    textBox: { x: 7, y: 8, w: 61, h: 52 },
    textBoxes: [{ id: 'box', text: 'Side caption' }],
  });
  const form = new FormData();
  form.set(`${key}:question`, '');
  assert.equal(applyQuickFill(game, form), 1);
  assert.equal(clue.question.text, '');
  assert.equal(clue.question.richText, undefined);
  assert.equal(clue.question.textBox.w, 61);
  assert.equal(clue.question.textBoxes[0].text, 'Side caption');
});

test('Quick Fill gives every visible tile and Final a named field with escaped text', () => {
  const [game, key, other] = twoTiles();
  getClue(game, key).question.text = '\n</textarea><script>bad</script>';
  const html = quickFillDialog(game);
  assert.match(html, new RegExp(`name="${key}:question"`));
  assert.match(html, new RegExp(`name="${other}:answer"`));
  assert.match(html, /name="final:question"/);
  assert.match(html, /\n\n&lt;\/textarea&gt;&lt;script&gt;/);
  game.extras.final = false;
  assert.doesNotMatch(quickFillDialog(game), /name="final:question"/);
});

test('spreadsheet paste accepts quoted tabs and newlines and reports unmatched rows', () => {
  const [game, science, history] = twoTiles();
  getClue(game, history).points = 250;
  const values = new Map([science, history, 'final'].flatMap(key => [
    [`${key}:question`, { value: 'Old clue' }], [`${key}:answer`, { value: 'Old answer' }],
  ]));
  const form = { elements: { namedItem: name => values.get(name) } };
  const result = applyQuickPaste(form, [
    'Category\tPoints\tClue\tAnswer',
    'science\t$100\t"An answer with a\ttab\nand a line"\t"A quote: ""hello"""',
    'History\t250\tA matching custom value\t',
    'Final Jeopardy\tFinal\tThe last clue\tLast answer',
    'Unknown\t100\tUnmatched\tUnmatched',
  ].join('\r\n'), game);

  assert.equal(result.applied, 3);
  assert.equal(result.errors.length, 1);
  assert.equal(values.get(`${science}:question`).value, 'An answer with a\ttab\nand a line');
  assert.equal(values.get(`${science}:answer`).value, 'A quote: "hello"');
  assert.equal(values.get(`${history}:answer`).value, '');
  assert.equal(values.get('final:question').value, 'The last clue');
});

test('readiness accepts media-only clues and reports issues against the right slide', () => {
  const [game, key, unused] = twoTiles();
  const clue = getClue(game, key);
  clue.question.media.push({ kind: 'image', src: localImage });
  clue.answer.text = 'Answer';
  clue.slides = [{ ...newSlide('The hint'), id: 'hint' }];
  clue.slides[0].media.push({ kind: 'video', src: 'https://example.com/invalid', x: 90, y: 1, w: 20, h: 50 });
  const intentional = new FormData();
  intentional.set(`${unused}:intentional`, 'on');
  applyQuickFill(game, intentional);
  game.extras.final = false;

  const issues = getReadinessIssues(game);
  assert.deepEqual(issues.map(({ key, page, code }) => [key, page, code]), [
    [key, 'hint', 'invalid-media'], [key, 'hint', 'outside-canvas'],
  ]);
  const html = preflightDialog(game, { mode: 'start', issues });
  assert.match(html, new RegExp(`data-key="${key}"[^>]*data-face="hint"`));
  assert.match(html, /data-action="start-after-preflight"/);
});

test('readiness reports an empty clue and answer, and verifies uploaded image availability', async () => {
  const [game, key, unused] = twoTiles();
  game.extras.final = false;
  getClue(game, key).question.media.push({ kind: 'image', src: localImage });
  getClue(game, key).answer.text = 'Answer';
  const issues = await verifyReadiness(game, { fetchMedia: async () => new Response(null, { status: 404 }) });
  assert.deepEqual(issues.map(({ key, code }) => [key, code]), [
    [unused, 'empty-clue'], [unused, 'empty-answer'], [key, 'missing-upload'],
  ]);
  assert.equal(getReadinessIssues(demoGame()).length, 0);
});

test('readiness flags incomplete Lightning items with a link to the round editor', () => {
  const game = demoGame();
  game.lightning = { enabled: true, items: [
    { id: 'missing-options', kind: 'choice', prompt: 'Pick one', options: ['Alfa', 'Bravo'], correct: null },
    { id: 'valid-media', kind: 'image', src: localImage, answer: 'Example' },
  ] };
  const issues = getReadinessIssues(game);
  assert.deepEqual(issues.map(({ key, code }) => [key, code]), [['missing-options', 'lightning-item']]);
  assert.match(preflightDialog(game, { issues }), /data-key="missing-options"[^>]*data-lightning="true"/);
});

test('duplicating a game preserves settings and deeply copies clues under a fresh identity', () => {
  const [game, key] = twoTiles();
  game.layout = { rowSize: 75 };
  getClue(game, key).question.text = 'Original';
  const copy = duplicateGame(game);
  assert.notEqual(copy.id, game.id);
  assert.equal(copy.title, 'Trivia (copy)');
  assert.deepEqual(copy.layout, game.layout);
  assert.deepEqual(copy.theme, game.theme);
  copy.clues[key].question.text = 'Changed';
  assert.equal(game.clues[key].question.text, 'Original');
});

test('portable exports embed local images once and import them under a new game identity', async () => {
  const [game, key] = twoTiles();
  getClue(game, key).question.media = [
    { kind: 'image', src: localImage }, { kind: 'image', src: 'https://example.com/remote.png' },
  ];
  game.extras.intro = { ...newSlide('Title'), media: [{ kind: 'image', src: localImage }] };
  game.lightning = { enabled: true, items: [{ id: 'picture', kind: 'image', src: localImage, answer: 'Example' }] };
  const requested = [];
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const { filename, blob } = await exportGameFile(game, async src => {
    requested.push(src);
    return new Response(png, { headers: { 'content-type': 'image/png' } });
  });
  assert.match(filename, /\.json$/);
  assert.deepEqual(requested, [localImage]);
  const uploaded = [];
  const imported = await importGameFile(blob, async file => {
    uploaded.push([file.type, new Uint8Array(await file.arrayBuffer())]);
    return restoredImage;
  });

  assert.deepEqual(uploaded, [['image/png', png]]);
  assert.notEqual(imported.id, game.id);
  assert.equal(imported.title, game.title);
  assert.equal(imported.clues[key].question.media[0].src, restoredImage);
  assert.equal(imported.extras.intro.media[0].src, restoredImage);
  assert.equal(imported.lightning.items[0].src, restoredImage);
  assert.equal(imported.clues[key].question.media[1].src, 'https://example.com/remote.png');
});

test('export fails clearly when an uploaded image cannot be copied', async () => {
  const [game, key] = twoTiles();
  getClue(game, key).answer.media.push({ kind: 'image', src: localImage });
  await assert.rejects(exportGameFile(game, async () => new Response(null, { status: 404 })), /uploaded image/i);
});

test('import rejects an invalid game before uploading embedded bytes', async () => {
  const file = new Blob([JSON.stringify({ format: 'jeopardy-studio-game', version: 1, game: { title: 'Bad' } })]);
  await assert.rejects(importGameFile(file, () => assert.fail('Invalid game invoked upload')), /valid Jeopardy Studio game/i);
});
