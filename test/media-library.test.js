import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { createGame, getClue, tileKey } from '../web/model.js';
import { addLibraryFiles, addLibraryLightning, setLibraryField } from '../web/media-library.js';
import { applyPowerPointPlan, powerPointPlan, readPowerPointZip } from '../web/powerpoint-import.js';

const source = '/api/media/21c40462-83a6-4b50-8e02-448c81d3100f';

test('bulk media keeps successful uploads in selection order and reports rejected files', async () => {
  const game = createGame();
  const files = [new File(['sound'], 'Intro.MP3'), new File(['bad'], 'Notes.txt'),
    new File(['image'], 'River.png', { type: 'image/png' }), new File(['broken'], 'Bad.jpg')];
  const { added, rejected } = await addLibraryFiles(game, files, async (file, type) => {
    if (file.name === 'Bad.jpg') throw new Error('Upload failed.');
    assert.equal(type, file.name === 'Intro.MP3' ? 'audio/mpeg' : 'image/png');
    return { src: source, ratio: file.name === 'River.png' ? 2 : undefined };
  });
  assert.deepEqual(added.map(({ name, title, kind, ratio }) => ({ name, title, kind, ratio })), [
    { name: 'Intro.MP3', title: 'Intro', kind: 'audio', ratio: undefined },
    { name: 'River.png', title: 'River', kind: 'image', ratio: 2 },
  ]);
  assert.deepEqual(game.mediaLibrary, added);
  assert.deepEqual(rejected.map(({ name }) => name), ['Notes.txt', 'Bad.jpg']);
});

test('selected assets create independent Lightning items with their answer, credit, and media type', async () => {
  const game = createGame();
  const files = [new File(['img'], 'Who.png'), new File(['clip'], 'Who.mp4')];
  const { added: [picture, video] } = await addLibraryFiles(game, files, async () => ({ src: source }));
  assert.equal(setLibraryField(game, picture.id, 'answer', 'Heron'), true);
  assert.equal(setLibraryField(game, picture.id, 'credit', 'Photographer'), true);
  assert.equal(setLibraryField(game, picture.id, 'src', '/different'), false);
  assert.equal(addLibraryLightning(game, new Set([video.id, picture.id])), 2);
  assert.equal(game.lightning.enabled, true);
  assert.equal(game.lightning.items[0].answer, 'Heron');
  assert.equal(game.lightning.items[0].credit, 'Photographer');
  assert.equal(game.lightning.items[0].title, 'Who');
  assert.equal(game.lightning.items[1].mediaType, 'video');
  assert.notEqual(game.lightning.items[0].id, picture.id);
});

function zip(name, xml) {
  const filename = Buffer.from(name);
  const plain = Buffer.from(xml);
  const body = deflateRawSync(plain);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(plain.length, 22);
  local.writeUInt16LE(filename.length, 26);
  const directory = Buffer.alloc(46);
  directory.writeUInt32LE(0x02014b50);
  directory.writeUInt16LE(8, 10);
  directory.writeUInt32LE(body.length, 20);
  directory.writeUInt32LE(plain.length, 24);
  directory.writeUInt16LE(filename.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length + filename.length, 12);
  end.writeUInt32LE(local.length + filename.length + body.length, 16);
  return new File([local, filename, body, directory, filename, end], 'Deck.pptx');
}

test('the PowerPoint ZIP reader opens a deflated slide and ignores missing parts', async () => {
  const path = 'ppt/slides/slide1.xml';
  const text = '<a:t>Example clue</a:t>';
  const archive = await readPowerPointZip(zip(path, text));
  assert.equal(await archive.text(path), text);
  assert.equal(await archive.text('missing.xml'), null);
});

test('PowerPoint maps selected faces and preserves an existing authored face', () => {
  const game = createGame();
  const key = tileKey(game.categories[0].id, game.rows[0].id);
  game.clues[key] = getClue(game, key);
  game.clues[key].question.text = 'Keep my clue';
  const slides = [
    { text: 'My PowerPoint clue', images: [] },
    { text: 'My PowerPoint answer', images: [] },
  ];
  const plan = powerPointPlan(game, slides, new Map([[0, `${key}|question`], [1, `${key}|answer`]]));
  assert.equal(plan.entries.length, 1);
  assert.equal(plan.skipped, 1);
  assert.equal(applyPowerPointPlan(game, plan, new Map()), 1);
  assert.equal(game.clues[key].question.text, 'Keep my clue');
  assert.equal(game.clues[key].answer.text, 'My PowerPoint answer');
});
