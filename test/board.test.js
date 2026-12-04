import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createGame, createRun, finishClue, openClue, tileKey } from '../web/model.js';
import { board } from '../web/view.js';

test('the board uses column headers and table cells without changing clue controls', () => {
  const game = createGame();
  game.extras.final = true;
  const key = tileKey(game.categories[0].id, game.rows[0].id);
  const run = createRun(['Team One']);
  openClue(run, key);
  finishClue(run);

  const hosted = board(game, { run });
  assert.match(hosted, /<table\b[^>]*>[\s\S]*<thead><tr>/);
  assert.equal((hosted.match(/<th\b[^>]*scope="col"/g) ?? []).length, game.categories.length);
  assert.equal((hosted.match(/<td\b[^>]*class="tile-cell/g) ?? []).length, game.categories.length * game.rows.length);
  assert.match(hosted, /<td[^>]*covered-cell[^>]*><button\b[^>]*aria-label="Category 1, 100, used"[^>]*disabled><\/button>/);
  assert.match(hosted, /<tfoot><tr><td colspan="5">[\s\S]*data-key="final"/);

  const editor = board(game, { editing: true });
  assert.match(editor, /data-action="category-settings"/);
  assert.match(editor, /data-action="edit-clue"/);
});
