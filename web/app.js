import {
  advanceClue, applyScores, boardLayout, cancelClue, createGame, createRun, demoGame, finalAvailable, findClueSlide, finishClue, gameColors, getClue,
  lastCluePoints, layoutDefaults, moveTextBox, newCategory, newId, newRow, newSlide, newTextBox, nextExtraSlide, openClue, palettes, parseColor,
  primaryText, removeSlideTextBox, restoreClue, resumeFinalScores, slideTextId, slideTextObject, textBox, tileInfo, videoSource, webUrl,
} from './model.js';
import { editorScreen, hostScreen, lineupUnavailable, scoreDialog, slideInspector } from './screens.js';
import { button, layoutStyle } from './view.js';
import { finalScoresDialog, projectFinalScore } from './final-scores.js';
import { applyRichTextFormat, getRichTextFormat, readRichText } from './rich-text.js';
import { applyQuickFill, applyQuickPaste, duplicateGame, exportGameFile, getReadinessIssues, importGameFile, verifyReadiness } from './authoring-tools.js';
import { applyLayerGeometry, applySlideLayout, applyTheme, arrangeLayers, createEditorHistory, findLayout, layerKey, layerPanel,
  nextLayoutMediaBox, saveLayout, saveTheme, slideLayerBounds, slideLayers, snapLayerGeometry, snappingGuides, translateLayerGeometry } from './design-tools.js';
import { clockDigits, clockRemaining, hostOptions, lockDailyWager, pauseClock, quickScoreDock, resetClock, settleDailyDouble, setupDailyDouble, toggleClock } from './host-tools.js';
import { addLightningItem, awardLightningPoint, clearLightningAward, finishLightning, lightningActive, lightningHost, moveLightningItem, moveLightningRound,
  removeLightningItem, restoreScoreWithLightning, revealLightningAnswer, revealLightningImage, setLightningField, startLightning } from './trivia-rounds.js';
import { activeRound, addRound, advanceRound, boardById, configuredRounds, moveRound, removeRound, restoreBoardRound, setLineupField, startLineup, tiedLeaders } from './round-lineup.js';
import { createMediaLibraryController } from './media-library.js';
import { activeStaged, addStagedStep, advanceStaged, applyStagedTemplate, awardStaged, clearStagedAward, closeStaged, moveStagedStep,
  playStagedMedia, removeStagedSequence, removeStagedStep, restoreScoreWithStaged, revealStaged, saveStagedTemplate, setStagedField, stagedHost, startStaged, wireStagedMedia } from './staged-clues.js';
import { applyDraftQuickScore, draftActive, handlePinDraftAction, pinActive, restorePinDraftScoreMetadata, setPinDraftField } from './pin-draft.js';

const root = document.querySelector('#app');
const notice = document.querySelector('#notice');
const filePicker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', hidden: true });
const packagePicker = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', hidden: true });
document.body.append(filePicker, packagePicker);
let workspace;
let revision = 0;
let changes = 0;
let synced = 0;
let saving = false;
let saveTimer;
let noticeTimer;
let hostScroll = 0;
let editorScroll = 0;
let boardObserver;
let fileTarget;
let requestedFocus = '';
let pointerDown = false;
let pendingRender = false;
let renderTimer;
let conflicted = false;
let localPreview = false;
let textSelection = null;
let designSlide;
let editorHistory;
let historyGame;
let clockInterval;
let readinessRequest = 0;
const ui = { mode: 'editor', key: null, extra: null, face: 'question', media: null, textObject: null, category: null, openCategory: null,
  row: null, modal: null, saveStatus: 'Connecting…', teams: [], teamGame: null, teamPhotoError: '', fit: false, controls: false,
  designSelection: new Set(), snap: true, quickScores: false };

const rootGame = () => workspace.games.find(item => item.id === workspace.activeId) ?? workspace.games[0];
const run = () => workspace.runs[rootGame().id];
const game = () => {
  const round = ui.mode === 'host' ? activeRound(run()) : null;
  const id = ui.mode === 'host' ? (round?.kind === 'board' ? round.id : null) : ui.boardId;
  return boardById(rootGame(), id) ?? rootGame();
};
const slide = () => ui.extra ? game().extras[ui.extra] : findClueSlide(game().clues[ui.key], ui.face);
const selectedMedia = () => slide()?.media.find(item => item.id === ui.media);
const mediaLibrary = createMediaLibraryController({
  getGame: rootGame,
  getBoard: game,
  getState: () => ui.mediaLibrary,
  isCurrent: (project, state) => ui.modal === 'media-library' && rootGame() === project && ui.mediaLibrary === state,
  render,
  markDirty: project => markDirty(null, rootGame() === project),
  notify,
  insert: asset => {
    if (!slide()) return;
    addMedia(currentSlideTarget(), asset.kind, asset.src, null, asset.ratio, asset.credit || asset.title);
  },
});

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.add('visible');
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3300);
}

function setStatus(status) {
  ui.saveStatus = status;
  const label = root.querySelector('[data-save-status]');
  if (!label) return;
  label.textContent = status;
  label.classList.toggle('saved', status.startsWith('Saved '));
  root.querySelector('[data-save-retry]').hidden = status !== 'Couldn’t save';
  root.querySelector('[data-save-reload]').hidden = status !== 'Save conflict';
}

function historyForGame() {
  const current = rootGame();
  if (historyGame !== current.id) {
    historyGame = current.id;
    editorHistory = createEditorHistory(current);
  }
  return editorHistory;
}

function markDirty(mergeKey, capture = true) {
  if (ui.mode === 'editor' && capture) {
    historyForGame().commit(rootGame(), { mergeKey: mergeKey ? `${mergeKey}:${Math.floor(Date.now() / 1500)}` : undefined });
    syncHistoryControls();
  }
  changes += 1;
  if (conflicted) return;
  setStatus('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 320);
}

async function save() {
  if (saving || conflicted || changes === synced) return;
  saving = true;
  const sent = changes;
  try {
    const response = await fetch('/api/workspace', { method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revision, workspace }) });
    if (response.status === 409) {
      notify('Another tab saved newer changes. This tab still has your edits.');
      conflicted = true;
      setStatus('Save conflict');
      return;
    }
    if (!response.ok) throw new Error('Save failed');
    revision = (await response.json()).revision;
    synced = sent;
    setStatus(changes === synced ? (localPreview ? 'Saved locally' : 'Saved online') : 'Saving…');
  } catch {
    setStatus('Couldn’t save');
    notify('Couldn’t save online. Your edits are still open here.');
  } finally {
    saving = false;
    if (synced === sent && changes > synced) void save();
  }
}

function render() {
  pendingRender = false;
  clearTimeout(renderTimer);
  const active = document.activeElement;
  const dialogWasOpen = !!root.querySelector('dialog[open]');
  const focusedAction = active?.dataset?.action;
  const focusedKey = active?.dataset?.key;
  const focusedField = active?.dataset?.field;
  const focusedHex = active?.hasAttribute('data-hex');
  const focusedText = active?.dataset?.slideText;
  const focusedTextBox = active?.dataset?.textObject;
  const focusedMedia = active?.dataset?.media;
  const geometryOpen = root.querySelector('.geometry')?.open;
  const colorSections = new Map([...root.querySelectorAll('[data-section]')].map(section => [section.dataset.section, section.open]));
  const filmScroll = root.querySelector('.film-items')?.scrollTop;
  const settingsScroll = root.querySelector('.inspector-content')?.scrollTop;
  boardObserver?.disconnect();
  if (ui.mode === 'editor') {
    const history = historyForGame();
    Object.assign(ui, { canUndo: history.canUndo, canRedo: history.canRedo });
    if (designSlide !== slide()) {
      designSlide = slide();
      ui.designSelection.clear();
    }
  }
  root.innerHTML = ui.mode === 'host' ? hostScreen(game(), ui, run(), rootGame()) : editorScreen(game(), ui, workspace, rootGame());
  if (ui.mode === 'host') wireStagedMedia(root);
  root.querySelector('dialog')?.showModal();
  syncPresentation();
  const film = root.querySelector('.film-items');
  const settings = root.querySelector('.inspector-content');
  if (film && filmScroll) film.scrollTop = filmScroll;
  if (settings && settingsScroll) settings.scrollTop = settingsScroll;
  if (geometryOpen && root.querySelector('.geometry')) root.querySelector('.geometry').open = true;
  root.querySelectorAll('[data-section]').forEach(section => {
    if (colorSections.has(section.dataset.section)) section.open = colorSections.get(section.dataset.section);
  });
  const pages = root.querySelector('.clue-pages');
  const selectedPage = pages?.querySelector('[aria-pressed="true"]');
  if (selectedPage) {
    const selection = selectedPage.getBoundingClientRect();
    const strip = pages.getBoundingClientRect();
    if (selection.right > strip.right) pages.scrollLeft += selection.right - strip.right;
  }
  const deck = root.querySelector('[data-board-scroll]');
  if (deck) {
    deck.scrollLeft = ui.mode === 'host' ? hostScroll : editorScroll;
    const overflow = root.querySelector('.board-overflow');
    const update = () => {
      const max = deck.scrollWidth - deck.clientWidth;
      overflow.hidden = max <= 2;
      overflow.querySelector('[data-action="scroll-left"]').disabled = deck.scrollLeft <= 2;
      overflow.querySelector('[data-action="scroll-right"]').disabled = deck.scrollLeft >= max - 2;
    };
    deck.addEventListener('scroll', () => {
      if (ui.mode === 'host') hostScroll = deck.scrollLeft;
      else editorScroll = deck.scrollLeft;
      update();
    });
    boardObserver = new ResizeObserver(update);
    boardObserver.observe(deck);
    update();
  }
  if (requestedFocus) {
    root.querySelector(requestedFocus)?.focus({ preventScroll: true });
    requestedFocus = '';
  } else if (dialogWasOpen && !root.querySelector('dialog')) {
    root.querySelector(ui.mode === 'host' ? '.host-header button' : '.workspace-heading button, .top-actions button')?.focus({ preventScroll: true });
  } else if (focusedAction || focusedField) {
    const candidate = [...root.querySelectorAll(focusedAction ? '[data-action]' : '[data-field]')].find(item =>
      (focusedAction ? item.dataset.action === focusedAction : item.dataset.field === focusedField) &&
      item.dataset.key === focusedKey && item.hasAttribute('data-hex') === focusedHex);
    if (candidate && (!root.querySelector('dialog') || candidate.closest('dialog'))) {
      if (focusedField === 'team-color' && focusedHex) {
        candidate.value = active.value;
        candidate.setCustomValidity(active.validationMessage);
        candidate.setSelectionRange(active.selectionStart, active.selectionEnd);
      }
      candidate.focus({ preventScroll: true });
    }
  } else if (focusedText) editableText(focusedText)?.focus({ preventScroll: true });
  else if (focusedTextBox) textWrapper(focusedTextBox)?.focus({ preventScroll: true });
  else if (focusedMedia) containerForLayer(layerKey('media', focusedMedia))?.focus({ preventScroll: true });
  syncTextToolbar();
  syncDesignSelection();
  updateClock();
  root.removeAttribute('aria-busy');
}

function queueRender() {
  pendingRender = true;
  if (pointerDown) return;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => { if (pendingRender && !pointerDown) render(); }, 0);
}

window.addEventListener('pointerdown', () => { pointerDown = true; }, true);
for (const event of ['pointerup', 'pointercancel']) window.addEventListener(event, () => {
  pointerDown = false;
  if (pendingRender) queueRender();
}, true);

function boardMode() {
  Object.assign(ui, { key: null, extra: null, face: 'question', media: null, textObject: null, modal: null });
}

function openGame(item) {
  workspace.activeId = item.id;
  ui.boardId = null;
  editorScroll = 0;
  Object.assign(ui, { category: null, openCategory: null, row: null });
  boardMode();
  markDirty();
}

function editClue(key) {
  if (!tileInfo(game(), key)) return;
  getClue(game(), key);
  Object.assign(ui, { key, extra: null, face: 'question', media: null, textObject: null, modal: null });
  if (key !== 'final') ui.openCategory = key.split(':')[0];
}

function ask(title, message, label, callback) {
  ui.confirm = { title, message, label, callback };
  ui.modal = 'confirm';
  render();
}

function host(resume) {
  Object.assign(ui, { mode: 'host', modal: null, fit: false, controls: false, scoreVisibility: null, quickScores: false });
  if (!resume) hostScroll = 0;
  const currentRun = run();
  if (resume && ((currentRun.current && !tileInfo(game(), currentRun.current)) || (currentRun.slide && !game().extras[currentRun.slide]))) {
    if (activeStaged(currentRun, 'board')) closeStaged(currentRun);
    if (cancelClue(currentRun)) markDirty();
  }
  if (resume) {
    const settings = hostOptions(game());
    if (currentRun.clock && !settings.timerEnabled) { delete currentRun.clock; markDirty(); }
    else if (settings.timerEnabled && currentRun.current && currentRun.page !== 'answer' && !currentRun.revealed &&
        !currentRun.clock && currentRun.dailyDouble?.wager !== null) {
      resetClock(currentRun, settings.timerSeconds);
      markDirty();
    }
  }
  if (resume && resumeFinalScores(game(), run())) markDirty();
  history.replaceState(null, '', '#host');
  requestedFocus = run().finalScores || lightningActive(run()) ? '.host-workspace' : '[data-action="play-clue"]:not(:disabled), [data-action="advance-slide"]';
}

function move(list, id, offset) {
  const index = list.findIndex(item => item.id === id);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  markDirty();
}

function removeKeys(predicate) {
  const currentGame = game();
  for (const key of Object.keys(currentGame.clues)) if (predicate(key)) delete currentGame.clues[key];
}

function showFinal(visible) {
  game().extras.final = visible;
}

function syncPresentation() {
  const app = root.querySelector('.host-app');
  if (!app) return;
  const active = Boolean(document.fullscreenElement) || ui.fit;
  const clean = active && !ui.controls;
  const hidingFocusedControls = clean && document.activeElement?.closest('.host-header, .host-footer');
  app.classList.toggle('presentation-mode', active);
  app.classList.toggle('clean-presentation', clean);
  app.querySelector('[data-action="toggle-fullscreen"]').setAttribute('aria-pressed', String(active));
  if (hidingFocusedControls) app.querySelector('.host-workspace').focus({ preventScroll: true });
}

function togglePresentationControls() {
  ui.controls = !ui.controls;
  syncPresentation();
}

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }
  if (!ui.fit && document.documentElement.requestFullscreen) {
    ui.controls = false;
    try { await document.documentElement.requestFullscreen(); return; } catch { /* The preview pane may block browser fullscreen. */ }
  }
  ui.fit = !ui.fit;
  ui.controls = false;
  syncPresentation();
}

document.addEventListener('fullscreenchange', syncPresentation);
document.addEventListener('keydown', event => {
  if (ui.mode !== 'host' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  if (!['h', 's', 'b', 'q', 'u', 't', 'r', 'l', 'j', 'arrowleft', 'arrowright'].includes(key)) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
  const app = root.querySelector('.host-app');
  if (!app || app.querySelector('dialog[open]')) return;
  if (key === 'h' && !app.classList.contains('presentation-mode')) return;
  if (key.startsWith('arrow') && !app.querySelector('.showing-board .board-overflow:not([hidden])')) return;
  event.preventDefault();
  if (key === 'h') return togglePresentationControls();
  if (key === 'b') return clickAction('back-to-board');
  if (key === 'q') return clickAction('quick-toggle');
  if (key === 'u') return clickAction('undo-score');
  if (key === 't') return clickAction('clock-toggle');
  if (key === 'r') return clickAction('clock-reset');
  if (key === 'l') return clickAction('lightning-start');
  if (key === 'j') return clickAction('lineup-next');
  if (key === 'arrowleft' || key === 'arrowright') return clickAction(key === 'arrowleft' ? 'scroll-left' : 'scroll-right');
  if (run().finalScores && (activeRound(run())?.kind !== 'tiebreak' || run().tiebreak?.winner)) return openFinalScores();
  const scores = app.querySelector('.scoreboard');
  if (!scores) return;
  if (!scores.hidden && scores.contains(document.activeElement)) {
    app.querySelector('.host-workspace').focus({ preventScroll: true });
  }
  ui.scoreVisibility = scores.hidden;
  scores.hidden = !ui.scoreVisibility;
});

function prepareTeams() {
  if (ui.teamGame === rootGame().id) return;
  const saved = run()?.players ?? [{ name: 'Team One' }, { name: 'Team Two' }];
  ui.teamGame = rootGame().id;
  ui.teamPhotoError = '';
  ui.teams = saved.map(({ id, name, photo, color }) => ({ id: newId(), playerId: id, name, photo, color }));
}

function clickAction(action, key, control, event) {
  const current = game();
  if (ui.modal === 'media-library' && action !== 'media-open' && mediaLibrary.action(action, key, control)) return;
  switch (action) {
    case 'media-open': Object.assign(ui, { modal: 'media-library', mediaLibrary: {} }); break;
    case 'pin-edit': ui.modal = 'pin'; break;
    case 'draft-edit': ui.modal = 'draft'; break;
    case 'staged-edit':
      if (!ui.key || ui.key === 'final') return;
      ui.modal = 'staged'; break;
    case 'staged-add':
    case 'staged-up':
    case 'staged-down':
    case 'staged-remove':
    case 'staged-reset':
    case 'staged-save-template':
    case 'staged-apply-template': return editStaged(action, key, control);
    case 'staged-advance': return changeStaged(advanceStaged);
    case 'staged-reveal': return changeStaged(revealStaged);
    case 'staged-award': return changeStaged(run => awardStaged(run, key));
    case 'staged-clear': return changeStaged(clearStagedAward);
    case 'staged-finish':
      if (!activeStaged(run(), 'board')) return;
      closeStaged(run()); finishClue(run());
      requestedFocus = '[data-action="play-clue"]:not(:disabled)'; markDirty(); break;
    case 'lineup-edit': ui.modal = 'lineup'; break;
    case 'lineup-edit-board':
      if (!boardById(rootGame(), key)) return;
      ui.boardId = key === 'main' ? null : key; boardMode(); break;
    case 'lineup-add': if (addRound(rootGame(), key)) markDirty(); break;
    case 'lineup-remove': if (removeRound(rootGame(), key)) markDirty(); break;
    case 'lineup-restore': if (restoreBoardRound(rootGame(), key)) markDirty(); break;
    case 'lineup-up':
    case 'lineup-down': if (moveRound(rootGame(), key, action === 'lineup-up' ? -1 : 1)) markDirty(); break;
    case 'lineup-next': {
      if (ui.mode !== 'host' || !advanceRound(rootGame(), run(), { unavailable: lineupUnavailable(rootGame(), run()) })) return;
      ui.quickScores = false;
      hostScroll = 0;
      requestedFocus = '.host-workspace';
      markDirty(); break;
    }
    case 'lineup-tie-reveal':
      if (activeRound(run())?.kind !== 'tiebreak' || run().tiebreak?.winner) return;
      run().tiebreak = { revealed: true };
      markDirty(); break;
    case 'lineup-tie-win':
      if (activeRound(run())?.kind !== 'tiebreak' || !run().tiebreak?.revealed || !tiedLeaders(run()).some(player => player.id === key)) return;
      run().tiebreak.winner = key;
      markDirty(); break;
    case 'quick-fill': ui.modal = 'quick-fill'; break;
    case 'quick-paste': return pasteQuickFill(root.querySelector('[data-form="quick-fill"]'));
    case 'preflight': return openPreflight('review');
    case 'start-after-preflight': {
      if (ui.checkingReadiness || !ui.pendingTeams) return;
      const skip = root.querySelector('[data-preflight-skip-empty]')?.checked;
      return startNewRun(ui.pendingTeams, skip ? ui.preflightIssues.filter(issue => issue.code === 'empty-clue' && issue.key !== 'final').map(issue => issue.key) : []);
    }
    case 'preflight-edit':
      if (control?.dataset.lightning) ui.modal = 'lightning';
      else {
        ui.boardId = control?.dataset.board || null;
        if (control?.dataset.extra) Object.assign(ui, { extra: key, key: null, media: null, textObject: null, modal: null });
        else { editClue(key); ui.face = control?.dataset.face || 'question'; }
      }
      break;
    case 'duplicate-game': workspace.games.push(duplicateGame(rootGame())); openGame(workspace.games.at(-1)); break;
    case 'export-game': return void downloadGame(rootGame());
    case 'import-game': packagePicker.click(); return;
    case 'toggle-design-slides': ui.slidesCollapsed = !ui.slidesCollapsed; break;
    case 'toggle-design-inspector': ui.inspectorCollapsed = !ui.inspectorCollapsed; break;
    case 'toggle-snapping': ui.snap = !ui.snap; break;
    case 'save-design-layout': ui.modal = 'save-layout'; break;
    case 'save-design-theme': ui.modal = 'save-theme'; break;
    case 'editor-undo': return travelHistory('undo');
    case 'editor-redo': return travelHistory('redo');
    case 'select-design-layer': {
      const multiple = control?.hasAttribute('data-multiple');
      requestedFocus = `[data-action="select-design-layer"][data-key="${CSS.escape(key)}"]${multiple ? '[data-multiple]' : ':not([data-multiple])'}`;
      return selectLayer(key, multiple);
    }
    case 'lightning-edit': ui.modal = 'lightning'; break;
    case 'lightning-add': addLightningItem(rootGame(), key); markDirty(); break;
    case 'lightning-remove': if (removeLightningItem(rootGame(), key)) markDirty(); break;
    case 'lightning-item-up':
    case 'lightning-item-down': if (moveLightningItem(rootGame(), key, action === 'lightning-item-up' ? -1 : 1)) markDirty(); break;
    case 'lightning-start':
      if (ui.mode !== 'host' || activeRound(run()) && activeRound(run()).kind !== 'lightning' || !startLightning(rootGame(), run())) return;
      beginLightningStaged();
      ui.quickScores = false;
      requestedFocus = '.host-workspace'; markDirty(); break;
    case 'lightning-prev':
    case 'lightning-next': return changeLightning(run => moveLightningRound(run, action === 'lightning-prev' ? -1 : 1));
    case 'lightning-reveal': return changeLightning(revealLightningAnswer);
    case 'lightning-reveal-image': return changeLightning(revealLightningImage);
    case 'lightning-award': return changeLightning(run => awardLightningPoint(run, key));
    case 'lightning-clear': return changeLightning(clearLightningAward);
    case 'lightning-finish': return changeLightning(finishLightning);
    case 'settings': ui.modal = 'settings'; break;
    case 'games': ui.modal = 'games'; break;
    case 'open-game': { const item = workspace.games.find(value => value.id === key); if (item) openGame(item); break; }
    case 'new-game':
    case 'new-demo': { const item = action === 'new-demo' ? demoGame() : createGame(); workspace.games.push(item); openGame(item); requestedFocus = '.title-input'; break; }
    case 'edit-board': boardMode(); break;
    case 'edit-clue': editClue(key); break;
    case 'edit-extra': Object.assign(ui, { extra: key, key: null, media: null, textObject: null, modal: null }); break;
    case 'face': Object.assign(ui, { face: key, media: null, textObject: null }); break;
    case 'add-clue-slide': {
      const pages = current.clues[ui.key].slides ??= [];
      const index = ui.face === 'answer' ? pages.length : pages.findIndex(page => page.id === ui.face) + 1;
      const page = { ...newSlide(), id: newId() };
      pages.splice(index, 0, page); Object.assign(ui, { face: page.id, media: null, textObject: null }); markDirty();
      requestedFocus = '[data-slide-text]'; break;
    }
    case 'slide-earlier': move(current.clues[ui.key].slides, key, -1); break;
    case 'slide-later': move(current.clues[ui.key].slides, key, 1); break;
    case 'remove-clue-slide': return ask('Remove this slide?', 'Its text and media will be removed from this clue.', 'Remove slide', () => {
      const clue = current.clues[ui.key];
      const index = clue.slides.findIndex(page => page.id === key);
      clue.slides.splice(index, 1);
      ui.face = clue.slides[index]?.id ?? 'answer';
      Object.assign(ui, { media: null, textObject: null }); markDirty();
    });
    case 'show-extras': ui.modal = 'extras'; break;
    case 'enable-final': showFinal(true); markDirty(); requestedFocus = 'tfoot [data-key="final"]'; break;
    case 'add-extra':
      if (key === 'final' && ui.boardId) return notify('Edit Final Jeopardy from the main board.');
      current.extras[key] = key === 'final' ? true : newSlide(key === 'intro' ? current.title : 'How to play');
      if (key === 'final') editClue(key);
      else Object.assign(ui, { extra: key, key: null, media: null, textObject: null, modal: null });
      markDirty(); break;
    case 'remove-extra':
      if (key === 'final') { showFinal(false); boardMode(); markDirty(); break; }
      return ask('Remove this slide?', 'Its text and media will be removed from this game.', 'Remove slide', () => {
      current.extras[key] = null;
      boardMode(); markDirty();
    });
    case 'toggle-film': ui.openCategory = ui.openCategory === key ? null : key; break;
    case 'category-settings': boardMode(); ui.category = key; break;
    case 'add-category': {
      const category = newCategory(`Category ${current.categories.length + 1}`);
      current.categories.push(category); boardMode(); ui.category = category.id;
      markDirty(); requestedFocus = '[data-field="category-name"]'; break;
    }
    case 'move-category-left': move(current.categories, key, -1); break;
    case 'move-category-right': move(current.categories, key, 1); break;
    case 'reset-category-color': Object.assign(current.categories.find(item => item.id === key), { color: '', textColor: '' }); markDirty(); break;
    case 'reset-row-colors': Object.assign(current.rows.find(item => item.id === key), { color: '', accent: '' }); markDirty(); break;
    case 'reset-theme-color': delete current.theme[key]; markDirty(); break;
    case 'reset-layout': delete current.layout; markDirty(); break;
    case 'remove-category':
      if (current.categories.length <= 1) return;
      return ask('Remove this category?', 'All clues in this category will be removed from the game.', 'Remove category', () => {
        current.categories = current.categories.filter(item => item.id !== key);
        removeKeys(tile => tile.startsWith(`${key}:`));
        ui.category = current.categories[0].id; markDirty();
      });
    case 'add-row': {
      const points = current.rows.filter(row => row.kind === 'score').at(-1)?.points ?? 0;
      const row = newRow(Math.min(999999, points + 100));
      const special = current.rows.findIndex(item => item.kind === 'special');
      current.rows.splice(special < 0 ? current.rows.length : special, 0, row);
      ui.row = row.id;
      markDirty(); break;
    }
    case 'add-special': { const row = newRow(0, 'special'); current.rows.push(row); ui.row = row.id; markDirty(); break; }
    case 'move-row-up': move(current.rows, key, -1); break;
    case 'move-row-down': move(current.rows, key, 1); break;
    case 'remove-row':
      if (current.rows.length <= 1) return;
      return ask('Remove this row?', 'All clues in this row will be removed from the game.', 'Remove row', () => {
        current.rows = current.rows.filter(row => row.id !== key);
        removeKeys(tile => tile.endsWith(`:${key}`)); markDirty();
      });
    case 'palette': Object.assign(current.theme, palettes[key]); current.palette = key; markDirty(); break;
    case 'add-image': ui.modal = 'image'; break;
    case 'add-video': ui.modal = 'video'; break;
    case 'pick-image': fileTarget = currentSlideTarget(); filePicker.click(); return;
    case 'preview-slide': ui.modal = 'preview'; break;
    case 'remove-media': { const active = slide(); active.media = active.media.filter(item => item.id !== ui.media); ui.media = null; markDirty(); break; }
    case 'add-text-box':
    case 'duplicate-text-box': {
      const boxes = slide().textBoxes ??= [];
      const box = newTextBox(boxes.length);
      const source = action === 'duplicate-text-box' ? slideTextObject(slide(), slideTextId(slide(), ui.textObject)) : null;
      if (source && source !== slide()) boxes.push({ ...structuredClone(source), ...moveTextBox(source, 4, 4), id: box.id });
      else boxes.push(box);
      Object.assign(ui, { textObject: box.id, media: null });
      requestedFocus = `[data-slide-text="${box.id}"]`;
      markDirty(); break;
    }
    case 'remove-text-box': {
      const active = slide();
      if (!removeSlideTextBox(active, ui.textObject)) return;
      ui.textObject = slideTextId(active);
      requestedFocus = ui.textObject ? `[data-text-object="${CSS.escape(ui.textObject)}"]` : '[data-action="add-text-box"]';
      markDirty(); break;
    }
    case 'text-front':
    case 'text-back': {
      const boxes = slide().textBoxes;
      const selected = slideTextId(slide(), ui.textObject);
      const index = boxes?.findIndex(box => box.id === selected) ?? -1;
      if (index < 0) return;
      const [box] = boxes.splice(index, 1);
      if (action === 'text-front') boxes.push(box);
      else boxes.unshift(box);
      markDirty(); break;
    }
    case 'reset-slide-colors': Object.assign(slide(), { color: '', background: '' }); markDirty(); break;
    case 'reset-tile-colors': Object.assign(current.clues[ui.key], { tileColor: '', tileAccent: '' }); markDirty(); break;
    case 'reset-text-box': delete slide().textBox; markDirty(); break;
    case 'host': prepareTeams(); ui.modal = 'setup'; break;
    case 'add-team': {
      const team = { id: newId(), name: '', photo: '' };
      ui.teams.push(team); requestedFocus = `[data-field="team-name"][data-key="${team.id}"]`; break;
    }
    case 'remove-team': ui.teams = ui.teams.filter(team => team.id !== key); break;
    case 'team-reset-color': {
      const input = root.querySelector(`[data-field="team-color"][data-key="${CSS.escape(key)}"][data-hex]`);
      updateColorInputs(input, input.dataset.fallback);
      ui.teams.find(team => team.id === key).color = '';
      return;
    }
    case 'clear-team-photo': ui.teams.find(team => team.id === key).photo = ''; break;
    case 'team-photo': fileTarget = { teamId: key, gameId: rootGame().id }; filePicker.click(); return;
    case 'resume': {
      if (!root.querySelector('[data-form="start"]').reportValidity()) return;
      for (const team of ui.teams) {
        const player = run().players.find(item => item.id === team.playerId);
        if (!player || (player.color ?? '') === (team.color ?? '')) continue;
        player.color = team.color ?? '';
        markDirty();
      }
      ui.teamGame = null;
      host(true); break;
    }
    case 'exit-host':
      if (document.fullscreenElement) void document.exitFullscreen();
      history.replaceState(null, '', location.pathname); Object.assign(ui, { mode: 'editor', modal: null, fit: false, controls: false });
      requestedFocus = '[data-action="host"]'; break;
    case 'host-extra': run().slide = key; requestedFocus = '[data-action="advance-slide"]'; markDirty(); break;
    case 'play-clue': {
      const info = tileInfo(current, key);
      if (lightningActive(run()) || pinActive(run()) || draftActive(run())) return;
      const round = activeRound(run());
      if (key === 'final' && (round ? round.kind !== 'final' || run().used.includes('final') : !finalAvailable(current, run()))) return;
      if (key !== 'final' && round && (round.kind !== 'board' || !boardById(rootGame(), round.id))) return;
      if (!info || !openClue(run(), key, info.points)) return;
      const clue = getClue(current, key);
      if (key === 'final' && round && run().lineup.privateWagers && run().players.length) {
        run().enteringFinalWagers = true;
        requestedFocus = '[data-form="private-final"] input'; markDirty(); break;
      }
      const daily = setupDailyDouble(run(), clue);
      const useAnswerSlide = !clue.staged?.answer?.trim() && (clue.answer?.media?.length || clue.answer?.richText?.length || clue.answer?.textBoxes?.length);
      if (!daily && key !== 'final' && startStaged(run(), clue.staged, { key, title: info.title, answer: useAnswerSlide ? '' : clue.answer?.text,
        answerSlide: useAnswerSlide ? clue.answer : null, defaultPoints: info.points || 100 })) {
        ui.quickScores = false; requestedFocus = '.host-workspace'; markDirty(); break;
      }
      if (hostOptions(current).timerEnabled && !daily) resetClock(run(), hostOptions(current).timerSeconds);
      if (daily) ui.quickScores = false;
      requestedFocus = daily ? '[data-form="daily-double"] select' : '[data-action="advance-slide"]'; markDirty(); break;
    }
    case 'advance-slide': {
      const currentRun = run();
      if (currentRun.enteringFinalWagers || activeStaged(currentRun)) return;
      if (currentRun.dailyDouble && (currentRun.dailyDouble.wager === null || currentRun.page === 'answer')) return;
      if (currentRun.slide) currentRun.slide = nextExtraSlide(current, currentRun.slide);
      else if (currentRun.current) advanceClue(current.clues[currentRun.current], currentRun);
      else return;
      if (currentRun.page === 'answer') pauseClock(currentRun);
      requestedFocus = currentRun.finalScores ? '.host-workspace' : currentRun.dailyDouble && currentRun.page === 'answer' ? '[data-action="daily-result"]' : currentRun.current || currentRun.slide ? '[data-action="advance-slide"]' : '[data-action="play-clue"]:not(:disabled)';
      markDirty(); break;
    }
    case 'back-to-board': {
      const open = run().current;
      if (activeStaged(run(), 'board')) {
        if (run().staged.award) return;
        closeStaged(run());
      }
      if (!cancelClue(run())) return;
      delete run().enteringFinalWagers;
      requestedFocus = open ? `[data-action="play-clue"][data-key="${CSS.escape(open)}"]` : '[data-action="play-clue"]:not(:disabled)';
      markDirty(); break;
    }
    case 'open-final-scores': return openFinalScores();
    case 'daily-result':
      if (!settleDailyDouble(run(), key)) return notify('That wager could not be applied.');
      requestedFocus = '[data-action="play-clue"]:not(:disabled)'; markDirty(); break;
    case 'clock-toggle':
      if (run()?.page !== 'answer' && toggleClock(run())) { markDirty(); updateClock(); }
      return;
    case 'clock-reset':
      if (run()?.clock) { resetClock(run(), hostOptions(current).timerSeconds); markDirty(); updateClock(); }
      return;
    case 'quick-toggle': return toggleQuickScores();
    case 'quick-add':
    case 'quick-subtract': {
      const points = lastCluePoints(current, run());
      if (points > 0 && applyDraftQuickScore(run(), key, action === 'quick-add' ? points : -points)) { markDirty(); paintScores(); }
      return;
    }
    case 'close-final-scores': return closeFinalScores();
    case 'open-scores': return openScores();
    case 'open-player-score': return openScores(key);
    case 'close-scores': return closeScores();
    case 'score-add':
    case 'score-subtract': return nudgeScore(key, action === 'score-add' ? 1 : -1);
    case 'undo-score':
      if (activeStaged(run())) return changeStaged(restoreRoundScore);
      if (lightningActive(run())) return changeLightning(restoreRoundScore);
      if (!run()?.finalScores && restoreRoundScore(run())) {
        if (pinActive(run()) || draftActive(run())) { markDirty(); render(); return; }
        markDirty(); paintScores(); notify('Score update undone.');
      }
      return;
    case 'restore-picker': ui.modal = 'restore'; break;
    case 'restore-tile': restoreClue(run(), key); ui.modal = null; markDirty(); notify('Tile restored.'); break;
    case 'toggle-fullscreen': void toggleFullscreen(); return;
    case 'scroll-left':
    case 'scroll-right': { const deck = root.querySelector('[data-board-scroll]'); deck.scrollBy({ left: (action === 'scroll-left' ? -1 : 1) * deck.clientWidth * .8, behavior: 'smooth' }); return; }
    case 'close-modal':
      if (ui.modal === 'settings') requestedFocus = '[data-action="settings"]';
      ui.modal = null; break;
    case 'confirm-action': { const callback = ui.confirm.callback; ui.modal = null; ui.confirm = null; callback(); break; }
    case 'retry-save': void save(); return;
    case 'reload-saved': return ask('Reload the saved game?', 'The newer saved version will replace the unsaved changes in this tab.', 'Reload saved', () => { changes = synced; location.reload(); });
    default:
      if (action.startsWith('pin-') || action.startsWith('draft-')) {
        const round = activeRound(run());
        if (action.endsWith('-start') && (ui.mode !== 'host' || round && !action.startsWith(round.kind + '-'))) return;
        if (!handlePinDraftAction({ game: rootGame(), run: run(), action, key, control, event })) return;
        if (action.endsWith('-start')) { ui.quickScores = false; requestedFocus = '.host-workspace'; }
        markDirty(); break;
      }
      return;
  }
  render();
}

function paintScores() {
  for (const player of run().players) {
    const id = CSS.escape(player.id);
    for (const total of root.querySelectorAll(`[data-player-score="${id}"], [data-quick-total="${id}"]`)) total.textContent = String(player.score);
  }
  const undo = root.querySelector('.host-actions [data-action="undo-score"]');
  if (run().adjustments.length && !undo) {
    root.querySelector('.host-actions')?.insertAdjacentHTML('afterbegin', button('undo-score', 'Undo score', 'undo', 'quiet'));
  } else if (undo && !run().adjustments.length) {
    if (undo === document.activeElement) root.querySelector('[data-action="open-scores"]')?.focus();
    undo.remove();
  }
}

function toggleQuickScores() {
  if (ui.mode !== 'host' || !run()?.players.length || run().dailyDouble || run().finalScores || lightningActive(run()) ||
      activeStaged(run()) || pinActive(run()) || draftActive(run()) || run().enteringFinalWagers || !root.querySelector('.showing-board, .showing-slide')) return;
  const workspace = root.querySelector('.host-workspace');
  const dock = workspace.querySelector('.quick-dock');
  ui.quickScores = !dock;
  if (dock) {
    if (dock.contains(document.activeElement)) workspace.focus({ preventScroll: true });
    dock.remove();
  } else {
    workspace.insertAdjacentHTML('beforeend', quickScoreDock(game(), run()));
    workspace.querySelector('.quick-dock button')?.focus({ preventScroll: true });
  }
}

function updateClock() {
  clearInterval(clockInterval);
  const element = root.querySelector('[data-clock]');
  const clock = ui.mode === 'host' ? run()?.clock : null;
  if (!element || !clock) return;
  const paint = () => {
    const left = clockRemaining(clock);
    const digits = clockDigits(left);
    if (element.textContent !== digits) element.textContent = digits;
    element.toggleAttribute('data-expired', left === 0);
    if (left === 0 || !element.isConnected) clearInterval(clockInterval);
  };
  if (clock.endsAt !== null && clockRemaining(clock) > 0) clockInterval = setInterval(paint, 125);
  paint();
}

function changeLightning(change) {
  if (!lightningActive(run())) return;
  const index = run().lightning.index;
  if (!change(run())) return;
  if (!lightningActive(run()) || run().lightning.index !== index) {
    if (activeStaged(run(), 'lightning')) closeStaged(run());
    beginLightningStaged();
  }
  markDirty();
  const stage = root.querySelector('.lightning-round');
  const media = stage?.querySelector('audio[data-lightning-media], video[data-lightning-media], iframe[data-lightning-media]');
  if (!lightningActive(run()) || run().lightning.index !== index || !media) return render();
  const template = document.createElement('template');
  template.innerHTML = lightningHost(game(), run());
  for (const region of ['.lightning-scores', '.lightning-controls']) {
    stage.querySelector(region).replaceWith(template.content.querySelector(region));
  }
  stage.querySelector('.lightning-answer')?.remove();
  const answer = template.content.querySelector('.lightning-answer');
  if (answer) stage.querySelector('.lightning-main').append(answer);
}

function beginLightningStaged() {
  if (!lightningActive(run())) return;
  const item = run().lightning.items[run().lightning.index];
  if (item?.kind !== 'staged') return;
  startStaged(run(), item.staged, { scope: 'lightning', key: item.id, title: item.prompt || run().lightning.title, answer: item.answer, defaultPoints: run().lightning.points });
}

function restoreRoundScore(currentRun) {
  const adjustment = currentRun.adjustments.at(-1);
  if (!restoreScoreWithStaged(currentRun, restoreScoreWithLightning)) return false;
  restorePinDraftScoreMetadata(currentRun, adjustment);
  return true;
}

function changeStaged(change) {
  const stage = activeStaged(run());
  if (!stage) return;
  const before = stage.index;
  const beforeReveal = stage.revealed;
  if (!change(run())) return;
  markDirty();
  const panel = root.querySelector('.staged-host');
  if (!panel || before !== stage.index || stage.answerSlide && beforeReveal !== stage.revealed) {
    render();
    if (before !== stage.index) playStagedMedia(root);
    return;
  }
  const template = document.createElement('template');
  template.innerHTML = stagedHost(game(), run(), stage.scope === 'lightning' ? { index: run().lightning.index, total: run().lightning.items.length } : {});
  const back = root.querySelector('[data-staged-back]');
  if (back) back.hidden = Boolean(stage.award);
  for (const selector of ['.staged-answer', '.staged-host-controls']) {
    const old = panel.querySelector(selector);
    const fresh = template.content.querySelector(selector);
    if (old && fresh) old.replaceWith(fresh);
    else if (old) old.remove();
    else if (fresh) {
      if (selector === '.staged-answer') panel.querySelector('[data-staged-content]').after(fresh);
      else panel.append(fresh);
    }
  }
}

function stagedTarget(control) {
  const container = control?.closest('[data-staged-scope]');
  if (container?.dataset.stagedScope === 'lightning') return rootGame().lightning?.items?.find(item => item.id === container.dataset.stagedTarget);
  return ui.key ? game().clues[ui.key] : null;
}

function editStaged(action, key, control) {
  const target = stagedTarget(control);
  if (!target) return;
  const wrapper = control.closest('[data-staged-scope]');
  let changed;
  switch (action) {
    case 'staged-add': changed = addStagedStep(target, wrapper.dataset.stagedScope === 'lightning' ? rootGame().lightning?.points ?? 1 : tileInfo(game(), ui.key)?.points || 100); break;
    case 'staged-up': changed = moveStagedStep(target, key, -1); break;
    case 'staged-down': changed = moveStagedStep(target, key, 1); break;
    case 'staged-remove': changed = removeStagedStep(target, key); break;
    case 'staged-reset': changed = removeStagedSequence(target); break;
    case 'staged-save-template': changed = saveStagedTemplate(workspace, target, wrapper.querySelector('[data-staged-template-name]')?.value ?? ''); break;
    case 'staged-apply-template': changed = applyStagedTemplate(workspace, target, wrapper.querySelector('[data-staged-template]')?.value); break;
    default: return;
  }
  if (changed) { markDirty(); render(); }
}

function editRoundField(input) {
  const { field, key } = input.dataset;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  const target = field.startsWith('staged-') ? stagedTarget(input) : null;
  const changed = field.startsWith('lineup-') ? setLineupField(rootGame(), field, value, key)
    : field.startsWith('staged-') ? target && setStagedField(target, field, value, key)
      : setPinDraftField(rootGame(), field, value, key);
  if (changed) markDirty(field + (key ?? ''));
}

async function openPreflight(mode) {
  const current = rootGame();
  const boards = [current];
  if (current.lineup?.enabled) for (const stage of configuredRounds(current)) {
    const added = stage.kind === 'board' && stage.id !== 'main' ? boardById(current, stage.id) : null;
    if (added) boards.push(added);
  }
  const withBoard = (board, issues) => board === current ? issues
    : issues.map(issue => ({ ...issue, board: board.id, category: `${board.title} · ${issue.category}` }));
  const requestId = ++readinessRequest;
  Object.assign(ui, { modal: 'preflight', preflightMode: mode, preflightIssues: boards.flatMap(board => withBoard(board, getReadinessIssues(board))), checkingReadiness: true });
  render();
  try {
    const results = await Promise.all(boards.map(async board => withBoard(board, await verifyReadiness(board, { fetchMedia: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(6000) }) }))));
    if (ui.modal === 'preflight' && requestId === readinessRequest && rootGame() === current) ui.preflightIssues = results.flat();
  } catch {
    if (ui.modal === 'preflight' && requestId === readinessRequest) notify('Some media checks could not finish.');
  }
  if (ui.modal === 'preflight' && requestId === readinessRequest && rootGame() === current) {
    if (mode === 'start' && !ui.preflightIssues.length && ui.pendingTeams) return startNewRun(ui.pendingTeams);
    const skip = root.querySelector('[data-preflight-skip-empty]')?.checked;
    ui.checkingReadiness = false;
    render();
    const checkbox = root.querySelector('[data-preflight-skip-empty]');
    if (checkbox && skip) checkbox.checked = true;
  }
}

function startNewRun(teams, skipped = []) {
  const currentRun = createRun(teams);
  if (skipped.length) currentRun.skipped = [...new Set(skipped)];
  startLineup(rootGame(), currentRun);
  workspace.runs[rootGame().id] = currentRun;
  Object.assign(ui, { teamGame: null, pendingTeams: null });
  host(false);
  markDirty();
  render();
}

function pasteQuickFill(form, text = form?.elements.namedItem('quick-paste')?.value ?? '') {
  if (!form) return;
  const result = applyQuickPaste(form, text, game());
  const status = form.querySelector('[data-quick-paste-status]');
  status.textContent = [result.applied ? `Filled ${result.applied} ${result.applied === 1 ? 'tile' : 'tiles'}.` : '', ...result.errors].filter(Boolean).join(' ') || 'No tiles were filled.';
}

async function downloadGame(target) {
  try {
    const { filename, blob } = await exportGameFile(target);
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { notify(error.message); }
}

packagePicker.addEventListener('change', async () => {
  const file = packagePicker.files[0];
  packagePicker.value = '';
  if (!file) return;
  try {
    const imported = await importGameFile(file);
    workspace.games.push(imported);
    openGame(imported);
    render();
    notify('Game imported.');
  } catch (error) { notify(error.message); }
});

function openScores(playerId) {
  const currentRun = run();
  if (!currentRun.players.length || root.querySelector('[data-score-dialog]')) return;
  if (playerId && !currentRun.players.some(player => player.id === playerId)) return;
  // Mount only the dialog so a clue video can keep playing.
  root.querySelector('.host-app').insertAdjacentHTML('beforeend', scoreDialog(game(), currentRun, lastCluePoints(game(), currentRun), playerId));
  const dialog = root.querySelector('[data-score-dialog]');
  dialog.showModal();
  dialog.querySelector('input[type="number"]').focus();
}

function closeScores() {
  const dialog = root.querySelector('[data-score-dialog]');
  if (!dialog) return;
  const { scoreDialog: playerId } = dialog.dataset;
  dialog.close();
  dialog.remove();
  const trigger = playerId
    ? `[data-action="open-player-score"][data-key="${CSS.escape(playerId)}"]`
    : '[data-action="open-scores"]';
  root.querySelector(trigger)?.focus({ preventScroll: true });
}

function nudgeScore(id, direction) {
  const input = root.querySelector('[data-form="scores"]')?.elements.namedItem(`total-${id}`);
  const points = lastCluePoints(game(), run());
  if (!input || !Number.isSafeInteger(points)) return;
  const current = input.valueAsNumber;
  const next = (Number.isSafeInteger(current) ? current : run().players.find(player => player.id === id).score) + direction * points;
  if (Number.isSafeInteger(next)) input.value = next;
}

function openFinalScores() {
  const currentRun = run();
  if (!currentRun.finalScores || !currentRun.players.length || root.querySelector('[data-final-scores-dialog]')) return;
  root.querySelector('.host-app').insertAdjacentHTML('beforeend', finalScoresDialog(game(), currentRun));
  const dialog = root.querySelector('[data-final-scores-dialog]');
  dialog.showModal();
  dialog.querySelector('input').focus();
}

function closeFinalScores() {
  const dialog = root.querySelector('[data-final-scores-dialog]');
  if (!dialog) return;
  dialog.close();
  dialog.remove();
  const app = root.querySelector('.host-app');
  app.querySelector(app.classList.contains('clean-presentation') ? '.host-workspace' : '[data-action="open-final-scores"]')?.focus({ preventScroll: true });
}

function finalWagerFields(form, player) {
  const input = form.elements.namedItem(`wager-${player.id}`);
  const wager = input.valueAsNumber;
  const result = form.elements.namedItem(`result-${player.id}`).value;
  const total = Number.isSafeInteger(wager) && wager >= 0 ? projectFinalScore(player.score, wager, result) : null;
  return { input, wager, result, total };
}

function updateWagerPreviews(form) {
  for (const player of run().players) {
    const { input, total } = finalWagerFields(form, player);
    input.setCustomValidity('');
    form.querySelector(`[data-final-preview="${CSS.escape(player.id)}"]`).value = total === null ? '—' : String(total);
  }
}

function saveFinalScores(form) {
  const finalScores = {};
  for (const player of run().players) {
    const { input, wager, result, total } = finalWagerFields(form, player);
    if (total === null || !['none', 'correct', 'incorrect'].includes(result)) {
      input.setCustomValidity('Enter a whole-number wager that keeps the final score within range.');
      input.reportValidity();
      return;
    }
    finalScores[player.id] = { wager, result };
  }
  run().finalScores = finalScores;
  if (run().tiebreak?.winner) {
    const leaders = tiedLeaders(run());
    if (leaders.length < 2 || !leaders.some(player => player.id === run().tiebreak.winner)) {
      delete run().tiebreak;
      run().lineup.index = run().lineup.stages.findIndex(stage => stage.kind === 'final');
    }
  }
  closeFinalScores();
  requestedFocus = root.querySelector('.clean-presentation') ? '.host-workspace' : '[data-action="open-final-scores"]';
  markDirty();
  render();
}

root.addEventListener('click', event => {
  const format = event.target.closest('button[data-text-format]');
  if (format) return formatText(format.dataset.textFormat, format.getAttribute('aria-pressed') !== 'true');
  const alignment = event.target.closest('[data-text-align]');
  if (alignment) return alignText(alignment.dataset.textAlign);
  const target = event.target.closest('[data-action]');
  if (target) {
    const { action, key } = target.dataset;
    return clickAction(action, key, target, event);
  }
  if (event.target.matches('[data-advance-surface]')) return clickAction('advance-slide');
  const item = event.target.closest('[data-media]');
  if (item && ui.media !== item.dataset.media) { Object.assign(ui, { media: item.dataset.media, textObject: null }); render(); }
  const box = event.target.closest('[data-text-object]');
  if (box && !event.target.closest('[data-slide-text]')) box.focus({ preventScroll: true });
});

root.addEventListener('cancel', event => {
  event.preventDefault();
  if (event.target.hasAttribute('data-final-scores-dialog')) return closeFinalScores();
  if (event.target.hasAttribute('data-score-dialog')) return closeScores();
  clickAction('close-modal');
}, true);

const editableText = id => root.querySelector(`[data-slide-text="${CSS.escape(id)}"]`);
const textWrapper = id => root.querySelector(`[data-text-object="${CSS.escape(id)}"]`);

function textGeometry(id) {
  const active = slide();
  return id === primaryText ? active.textBox ??= { ...textBox(active) } : slideTextObject(active, id);
}

function saveEditableText(editable) {
  const box = slideTextObject(slide(), editable.dataset.slideText);
  if (!box) return;
  const { text, richText } = readRichText(editable);
  if (text === box.text && JSON.stringify(richText) === JSON.stringify(box.richText ?? null)) return;
  box.text = text;
  if (richText) box.richText = richText;
  else delete box.richText;
  markDirty(`text:${ui.key ?? ui.extra}:${ui.face}:${editable.dataset.slideText}`);
  const option = root.querySelector(`[data-field="select-text-box"] option[value="${CSS.escape(box.id ?? primaryText)}"]`);
  if (box !== slide() && option && text.trim()) option.textContent = text.trim().replace(/\s+/g, ' ').slice(0, 28);
}

function syncTextToolbar() {
  const toolbar = root.querySelector('[data-text-toolbar]');
  if (!toolbar) return;
  const active = slide();
  const id = slideTextId(active, ui.textObject);
  toolbar.querySelector('[data-action="remove-text-box"]').disabled = !ui.textObject || !slideTextObject(active, ui.textObject);
  if (!id) return;
  const box = slideTextObject(active, id);
  const editable = editableText(id);
  const inline = textSelection?.editable === editable ? getRichTextFormat(editable, textSelection.range) : {};
  const isPrimary = box === active;
  const fonts = { sans: 'arial', slab: 'alfa', serif: 'georgia', mono: 'courier' };
  const state = {
    fontFamily: inline.fontFamily ?? (isPrimary ? fonts[box.font] : 'arial') ?? 'default',
    fontSize: inline.fontSize ?? (isPrimary ? box.size : 36),
    bold: inline.bold ?? (isPrimary && box.font !== 'slab' && box.bold),
    italic: inline.italic ?? false,
    underline: inline.underline ?? false,
    color: (inline.color ?? (isPrimary ? parseColor(box.color) : null) ?? gameColors(game()).slideText).slice(0, 7),
    highlight: (inline.highlight ?? '#fff099').slice(0, 7),
  };
  for (const [field, value] of Object.entries(state)) {
    const control = toolbar.querySelector(`[data-text-format="${field}"]`);
    if (!control) continue;
    if (control.tagName === 'BUTTON') control.setAttribute('aria-pressed', String(Boolean(value)));
    else if (control !== document.activeElement) control.value = value;
  }
  const align = box.align ?? (isPrimary ? 'center' : 'left');
  toolbar.querySelectorAll('[data-text-align]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.textAlign === align)));
}

function syncHistoryControls() {
  if (!editorHistory || ui.mode !== 'editor') return;
  ui.canUndo = editorHistory.canUndo;
  ui.canRedo = editorHistory.canRedo;
  for (const [action, available] of [['editor-undo', ui.canUndo], ['editor-redo', ui.canRedo]]) {
    const button = root.querySelector(`[data-action="${action}"]`);
    if (button) button.disabled = !available;
  }
}

function travelHistory(direction) {
  if (ui.mode !== 'editor') return;
  const snapshot = historyForGame()[direction]();
  if (!snapshot) return;
  workspace.games[workspace.games.findIndex(item => item.id === snapshot.id)] = snapshot;
  ui.modal = null;
  if (ui.boardId && !boardById(snapshot, ui.boardId)) ui.boardId = null;
  if (ui.key && !tileInfo(game(), ui.key) || ui.extra && !game().extras[ui.extra]) boardMode();
  else if (ui.key && !findClueSlide(getClue(game(), ui.key), ui.face)) ui.face = 'question';
  Object.assign(ui, { media: null, textObject: null });
  markDirty(null, false);
  render();
}

function containerForLayer(key) {
  const split = key.indexOf(':');
  const kind = key.slice(0, split);
  const id = key.slice(split + 1);
  return kind === 'text' ? textWrapper(id) : root.querySelector(`[data-media="${CSS.escape(id)}"]`);
}

function syncDesignSelection() {
  if (ui.mode !== 'editor' || !slide()) return;
  const arranger = root.querySelector('[data-field="design-arrange"]');
  if (arranger) {
    arranger.disabled = ui.designSelection.size < 2;
    arranger.querySelector('optgroup[label="Distribute"]').disabled = ui.designSelection.size < 3;
  }
  for (const box of root.querySelectorAll('[data-text-object], [data-media]')) {
    const key = box.dataset.textObject ? layerKey('text', box.dataset.textObject) : layerKey('media', box.dataset.media);
    box.classList.toggle('design-selected', ui.designSelection.has(key));
  }
}

function selectLayer(key, multiple) {
  if (!slideLayers(slide()).some(item => item.key === key)) return;
  if (!multiple) ui.designSelection = new Set([key]);
  else if (ui.designSelection.has(key)) ui.designSelection.delete(key);
  else ui.designSelection.add(key);
  const selected = [...ui.designSelection].at(-1);
  const target = selected ? containerForLayer(selected) : null;
  Object.assign(ui, { textObject: target?.dataset.textObject ?? null, media: target?.dataset.media ?? null });
  render();
}

function selectTextObject(id) {
  const selected = layerKey('text', id);
  if (!ui.designSelection.has(selected)) ui.designSelection = new Set([selected]);
  if (ui.textObject === id && !ui.media) return;
  Object.assign(ui, { textObject: id, media: null });
  root.querySelectorAll('[data-text-object]').forEach(box => box.classList.toggle('selected', box.dataset.textObject === id));
  root.querySelector('[data-media].selected')?.classList.remove('selected');
  const inspector = root.querySelector('.inspector-content');
  if (inspector) {
    const scroll = inspector.scrollTop;
    const geometryOpen = inspector.querySelector('.geometry')?.open;
    inspector.outerHTML = slideInspector(game(), ui, slide(), game().clues[ui.key]);
    const refreshed = root.querySelector('.inspector-content');
    refreshed.scrollTop = scroll;
    const geometry = refreshed.querySelector('.geometry');
    if (geometry && geometryOpen) geometry.open = true;
  }
  syncTextToolbar();
  syncDesignSelection();
}

function rememberTextSelection() {
  const editable = document.activeElement?.closest('[data-slide-text]');
  const selection = document.getSelection();
  if (!editable || !selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!editable.contains(range.startContainer) || !editable.contains(range.endContainer)) return;
  textSelection = { editable, range: range.cloneRange() };
  syncTextToolbar();
}

function formatText(field, value) {
  const id = slideTextId(slide(), ui.textObject);
  if (!id) return;
  const editable = editableText(id);
  if (!editable) return;
  let range = textSelection?.editable === editable ? textSelection.range : null;
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(editable);
  }
  const updated = applyRichTextFormat(editable, range, field, value);
  if (updated) textSelection = { editable, range: updated };
  saveEditableText(editable);
  syncTextToolbar();
}

function alignText(value) {
  const id = slideTextId(slide(), ui.textObject);
  if (!id) return;
  const editable = editableText(id);
  const box = slideTextObject(slide(), id);
  if (!editable || !box || box.align === value) return;
  box.align = value;
  const wrapper = textWrapper(id);
  if (id === primaryText) wrapper.style.setProperty('--slide-align', value);
  else wrapper.dataset.textBoxAlign = value;
  const field = root.querySelector('[data-field="slide-align"]');
  if (field) field.value = value;
  markDirty();
  syncTextToolbar();
}

root.addEventListener('focusin', event => {
  const wrapper = event.target.closest('[data-text-object]');
  if (!wrapper) return;
  if (event.target === wrapper) textSelection = null;
  selectTextObject(wrapper.dataset.textObject);
});
document.addEventListener('selectionchange', rememberTextSelection);

function updateColorInputs(input, value) {
  const well = input.closest('.color-well');
  const hex = well.querySelector('[data-hex]');
  hex.value = value.toUpperCase();
  hex.setCustomValidity('');
  hex.dataset.current = value;
  well.querySelector('input[type="color"]').value = value.slice(0, 7);
  return hex;
}

function editColor(input, value) {
  const { field, key } = input.dataset;
  updateColorInputs(input, value);
  if (field === 'team-color') {
    ui.teams.find(team => team.id === key).color = value;
    return;
  }
  const current = game();
  const selected = CSS.escape(key);
  switch (field) {
    case 'theme':
      current.theme.line ??= gameColors(current).line;
      current.theme[key] = value;
      current.palette = 'Custom';
      root.querySelector('.board-frame')?.style.setProperty(`--board-${key}`, value);
      root.querySelectorAll('.preset.chosen').forEach(item => {
        item.classList.remove('chosen');
        item.setAttribute('aria-pressed', 'false');
        item.firstElementChild.replaceChildren();
      });
      break;
    case 'category-color':
    case 'category-text': {
      const isFill = field === 'category-color';
      current.categories.find(item => item.id === key)[isFill ? 'color' : 'textColor'] = value;
      root.querySelector(`[data-category-id="${selected}"]`)?.style.setProperty(isFill ? '--category-color' : '--category-ink', value);
      break;
    }
    case 'row-color':
    case 'row-accent': {
      const property = field === 'row-color' ? 'color' : 'accent';
      current.rows.find(item => item.id === key)[property] = value;
      root.querySelector(`[data-row-id="${selected}"]`)?.style.setProperty(`--row-${property}`, value);
      break;
    }
    case 'slide-color': slide().color = value; root.querySelector('.slide-canvas')?.style.setProperty('--slide-fg', value); break;
    case 'slide-background': slide().background = value; root.querySelector('.slide-canvas')?.style.setProperty('--slide-bg', value); break;
    case 'tile-color': current.clues[ui.key].tileColor = value; break;
    case 'tile-accent': current.clues[ui.key].tileAccent = value; break;
    default: return;
  }
  markDirty();
}

function commitHex(input) {
  const value = parseColor(input.value);
  if (!value) {
    if (input.dataset.field === 'team-color') {
      input.setCustomValidity('Enter a hex color such as #24486B.');
      return;
    }
    notify('Enter a hex color such as #24486B.');
    updateColorInputs(input, input.dataset.current ?? input.defaultValue);
    return;
  }
  input.setCustomValidity('');
  if (input.dataset.current !== value) editColor(input, value);
  if (input.dataset.field !== 'team-color') queueRender();
}

root.addEventListener('input', event => {
  const target = event.target;
  if (ui.modal === 'media-library' && mediaLibrary.input(target)) return;
  if (target.form?.dataset.form === 'final-scores') return updateWagerPreviews(target.form);
  if (target.hasAttribute('data-slide-text')) return saveEditableText(target);
  if (target.hasAttribute('data-text-format')) return;
  const { field, key } = target.dataset;
  if (['lineup-', 'staged-', 'pin-', 'draft-'].some(prefix => field?.startsWith(prefix))) {
    if (target.matches('input[type="text"], input[type="url"], textarea')) editRoundField(target);
    return;
  }
  if (field?.startsWith('lightning-')) {
    if (target.matches('input[type="text"], input[type="url"], textarea') && setLightningField(rootGame(), field, target.value, key)) markDirty(field + key);
    return;
  }
  if (field === 'title') { rootGame().title = target.value; markDirty('title'); return; }
  if (field === 'team-name') {
    ui.teams.find(team => team.id === key).name = target.value;
    return;
  }
  if (field === 'slide-name') { slide().label = target.value.trim(); markDirty(); return; }
  if (field === 'layout' && Object.hasOwn(layoutDefaults, key) && target.validity.valid && target.value) {
    const layout = game().layout ??= {};
    layout[key] = target.valueAsNumber;
    const frame = root.querySelector('.board-frame');
    for (const variable of layoutStyle(game()).split(';')) {
      const [name, value] = variable.split(':');
      frame?.style.setProperty(name, value);
    }
    markDirty();
    return;
  }
  if (field === 'category-name') {
    if (target.value.trim()) {
      game().categories.find(item => item.id === key).name = target.value.trim();
      markDirty();
    }
    return;
  }
  if (['row-points', 'tile-points'].includes(field) && !target.validity.badInput) {
    const points = target.valueAsNumber;
    if (field === 'tile-points' && target.value === '') game().clues[ui.key].points = null;
    else if (!Number.isSafeInteger(points) || points < 0 || points > 999999) return;
    else if (field === 'tile-points') game().clues[ui.key].points = points;
    else game().rows.find(item => item.id === key).points = points;
    markDirty();
    return;
  }
  if (target.type === 'color') editColor(target, target.value);
  if (target.hasAttribute('data-hex')) target.setCustomValidity('');
});

const int = (value, fallback, min, max) => value === '' || !Number.isFinite(Number(value)) ? fallback : Math.min(max, Math.max(min, Math.round(Number(value))));

root.addEventListener('change', event => {
  const input = event.target;
  if (ui.modal === 'media-library' && mediaLibrary.change(input)) return;
  if (input.hasAttribute('data-pin-file')) {
    if (!input.files[0]) return;
    const project = rootGame();
    void saveImage(input.files[0]).then(({ url, ratio }) => {
      setPinDraftField(project, 'pin-image', url);
      setPinDraftField(project, 'pin-image-ratio', ratio);
      markDirty(null, rootGame() === project);
      if (ui.modal === 'pin' && rootGame() === project) render();
    }).catch(error => notify(error.message));
    return;
  }
  if (input.hasAttribute('data-staged-file')) {
    const file = input.files[0];
    if (!file) return;
    const target = stagedTarget(input);
    const project = rootGame();
    const key = input.dataset.stagedFile;
    void uploadStagedFile(file).then(url => {
      if (!target || !setStagedField(target, 'staged-src', url, key)) return;
      markDirty(null, rootGame() === project);
      if (rootGame() === project && ['staged', 'lightning'].includes(ui.modal)) render();
    }).catch(error => notify(error.message));
    return;
  }
  if (input.dataset.lightningFile) {
    const file = input.files[0];
    if (!file) return;
    const current = rootGame();
    const id = input.dataset.lightningFile;
    void saveImage(file).then(({ url }) => {
      if (!setLightningField(current, 'lightning-source', url, id)) return;
      markDirty(null, rootGame() === current);
      if (ui.modal === 'lightning' && rootGame() === current) render();
    }).catch(error => notify(error.message));
    return;
  }
  if (input.form?.dataset.form === 'final-scores') return updateWagerPreviews(input.form);
  if (input.hasAttribute('data-text-format')) {
    if (input.validity.valid && input.value) formatText(input.dataset.textFormat, input.type === 'number' ? input.valueAsNumber : input.value);
    return;
  }
  const { field, key } = input.dataset;
  const value = input.value;
  if (field === 'lineup-board') return clickAction('lineup-edit-board', value);
  if (['lineup-', 'staged-', 'pin-', 'draft-'].some(prefix => field?.startsWith(prefix))) {
    editRoundField(input);
    if (!input.matches('input[type="text"], input[type="url"], textarea') || field === 'pin-image' || field === 'staged-src') render();
    return;
  }
  if (field?.startsWith('lightning-')) {
    if (setLightningField(rootGame(), field, input.type === 'checkbox' ? input.checked : value, key)) markDirty();
    if (!input.matches('input[type="text"], input[type="url"], textarea')) render();
    return;
  }
  if (input.hasAttribute('data-hex')) return commitHex(input);
  if (input.type === 'color') {
    if (field !== 'team-color') queueRender();
    return;
  }
  if (!field || field === 'title') {
    if (field === 'title' && !value.trim()) { rootGame().title = 'Untitled game'; input.value = rootGame().title; markDirty(); }
    return;
  }
  switch (field) {
    case 'design-layout':
      if (!applySlideLayout(slide(), findLayout(workspace.design, value))) return;
      break;
    case 'design-arrange':
      if (!arrangeLayers(slide(), ui.designSelection, value)) { input.value = ''; return; }
      break;
    case 'design-theme':
      if (!applyTheme(game(), workspace.design, value)) return;
      break;
    case 'host-fit': (game().hostSettings ??= {}).fitCategories = input.checked; break;
    case 'host-clock': (game().hostSettings ??= {}).timerEnabled = input.checked; break;
    case 'host-clock-seconds': (game().hostSettings ??= {}).timerSeconds = int(value, hostOptions(game()).timerSeconds, 5, 600); break;
    case 'daily-double': game().clues[ui.key].dailyDouble = input.checked; break;
    case 'select-text-box': return textWrapper(value)?.focus({ preventScroll: true });
    case 'select-category': ui.category = value; return render();
    case 'select-row': ui.row = value; return render();
    case 'show-final': if (ui.boardId) return; showFinal(input.checked); break;
    case 'category-name': game().categories.find(item => item.id === key).name = value.trim() || 'Untitled category'; break;
    case 'row-points': { const row = game().rows.find(item => item.id === key); row.points = int(value, row.points, 0, 999999); break; }
    case 'tile-points': game().clues[ui.key].points = value === '' && !input.validity.badInput ? null : int(value, game().clues[ui.key].points, 0, 999999); break;
    case 'slide-font': slide().font = value; break;
    case 'slide-action': slide().onClick = value; break;
    case 'slide-name': slide().label = value.trim(); break;
    case 'layout': {
      if (!Object.hasOwn(layoutDefaults, key)) return;
      const layout = game().layout ??= {};
      layout[key] = int(value, boardLayout(game())[key], 25, 250); break;
    }
    case 'slide-size': slide().size = int(value, slide().size, 16, 100); break;
    case 'slide-align': slide().align = value; break;
    case 'slide-bold': slide().bold = input.checked; break;
    case 'media-alt': selectedMedia().alt = value; break;
    case 'media-geometry':
    case 'text-geometry': {
      const item = field === 'media-geometry' ? selectedMedia() : textGeometry(slideTextId(slide(), ui.textObject));
      const minimum = key === 'x' || key === 'y' ? 0 : 6;
      const max = { x: 100 - item.w, y: 100 - item.h, w: 100 - item.x, h: 100 - item.y };
      item[key] = int(value, item[key], minimum, max[key]); break;
    }
    default: return;
  }
  markDirty(); queueRender();
});

root.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const values = new FormData(form);
  switch (form.dataset.form) {
    case 'private-final': {
      const current = run();
      if (!current.enteringFinalWagers) return;
      const entries = current.players.map(team => [team.id, Number(values.get(`wager-${team.id}`))]);
      if (entries.some(([, wager]) => !Number.isSafeInteger(wager) || wager < 0)) return notify('Enter a whole-number wager for each team.');
      current.lockedFinalWagers = Object.fromEntries(entries);
      delete current.enteringFinalWagers;
      if (hostOptions(game()).timerEnabled) resetClock(current, hostOptions(game()).timerSeconds);
      requestedFocus = '[data-action="advance-slide"]'; markDirty(); render(); break;
    }
    case 'quick-fill':
      if (applyQuickFill(game(), values)) markDirty();
      ui.modal = null; render(); break;
    case 'save-layout':
    case 'save-theme': {
      const name = String(values.get('name')).trim();
      if (!name) return;
      const design = workspace.design ??= {};
      if (form.dataset.form === 'save-layout') saveLayout(design, name, slide());
      else saveTheme(design, name, game());
      ui.modal = null; markDirty(null, false); render(); break;
    }
    case 'start': {
      if (ui.teams.some(team => team.pending)) return;
      const teams = ui.teams.map(team => ({ ...team, name: team.name.trim() })).filter(team => team.name);
      ui.pendingTeams = teams;
      return openPreflight('start');
    }
    case 'daily-double': {
      const wager = form.elements.namedItem('wager');
      if (!lockDailyWager(run(), values.get('team'), wager.valueAsNumber)) return notify('Enter a whole-number wager within the score range.');
      if (hostOptions(game()).timerEnabled) resetClock(run(), hostOptions(game()).timerSeconds);
      requestedFocus = '[data-action="advance-slide"]'; markDirty(); render(); break;
    }
    case 'scores': return saveScoreForm(form);
    case 'final-scores': return saveFinalScores(form);
    case 'video': {
      const source = values.get('url');
      if (!videoSource(source)) return notify('Use a YouTube, Vimeo, or direct HTTPS MP4 link.');
      addMedia(currentSlideTarget(), 'video', source); break;
    }
    case 'image': await importUrl(values.get('url'), currentSlideTarget()); break;
    default: break;
  }
});

function saveScoreForm(form) {
  const current = run();
  const totals = {};
  for (const player of current.players) {
    const total = form.elements.namedItem(`total-${player.id}`);
    if (!total) continue;
    if (!Number.isSafeInteger(total.valueAsNumber)) { total.reportValidity(); return; }
    totals[player.id] = total.valueAsNumber;
  }
  const scoresChanged = applyScores(current, totals);
  closeScores();
  if (!scoresChanged) return;
  markDirty();
  paintScores();
}

function currentSlideTarget() { return { projectId: rootGame().id, gameId: game().id, key: ui.key, extra: ui.extra, face: ui.face, slide: slide() }; }

function addMedia(target, kind, src, coordinates, ratio, alt = '') {
  const project = workspace.games.find(value => value.id === target.projectId);
  const item = project?.id === target.gameId ? project : project?.boards?.find(value => value.id === target.gameId);
  const destination = target.extra ? item?.extras[target.extra] : findClueSlide(item?.clues[target.key], target.face);
  if (!destination || target.slide !== destination) return;
  const h = kind === 'audio' ? 16 : ratio ? Math.min(70, Math.max(6, (46 * 16) / (9 * ratio))) : 56;
  const w = ratio ? Math.min(46, Math.max(6, (h * 9 * ratio) / 16)) : 46;
  const center = coordinates ?? { x: 73, y: 50 };
  const x = Math.min(100 - w, Math.max(0, center.x - w / 2));
  const y = Math.min(100 - h, Math.max(0, center.y - h / 2));
  const slot = !coordinates && nextLayoutMediaBox(destination, kind);
  const media = { id: newId(), kind, src, alt, ...(slot || { x, y, w, h }) };
  destination.media.push(media);
  markDirty(null, project === rootGame());
  if (slide() === destination && ui.mode === 'editor') { Object.assign(ui, { media: media.id, textObject: null, modal: null }); render(); }
}

async function imageRatio(file) {
  try {
    const image = await createImageBitmap(file);
    const ratio = image.width / image.height;
    image.close();
    return ratio;
  } catch { throw new Error('Couldn’t read this image.'); }
}

async function saveImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) throw new Error('Choose a PNG, JPEG, WebP, GIF, or AVIF image.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image up to 10 MB.');
  const ratio = await imageRatio(file);
  const response = await fetch('/api/media', { method: 'POST', headers: { 'content-type': file.type }, body: file });
  if (!response.ok) throw new Error('Couldn’t upload this image.');
  const data = await response.json();
  return { url: data.url, ratio };
}

async function uploadStagedFile(file) {
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  const types = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', weba: 'audio/webm',
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };
  const type = file.type && file.type !== 'application/octet-stream' ? file.type : types[extension];
  if (type?.startsWith('image/')) return (await saveImage(file)).url;
  if (!type?.startsWith('audio/') && !type?.startsWith('video/')) throw new Error('Choose a supported picture, audio clip, or video.');
  if (file.size > 32 * 1024 * 1024) throw new Error('Choose a clip up to 32 MB.');
  const response = await fetch('/api/media', { method: 'POST', headers: { 'content-type': type }, body: file });
  const result = await response.json();
  if (!response.ok || !result.url) throw new Error(result.error || 'Couldn’t save this clip.');
  return result.url;
}

async function uploadImage(file, target, coordinates) {
  const { url, ratio } = await saveImage(file);
  addMedia(target, 'image', url, coordinates, ratio);
  notify(localPreview ? 'Image saved locally.' : 'Image saved online.');
}

async function importUrl(value, target, coordinates) {
  const url = webUrl(value);
  if (!url) return notify('Use an HTTPS image URL.');
  notify('Adding image…');
  try {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(4500) });
    if (!response.ok) throw new Error('Image unavailable');
    if (Number(response.headers.get('content-length')) > 10 * 1024 * 1024) throw new Error('Image too large');
    await uploadImage(await response.blob(), target, coordinates);
  } catch {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.src = url.href;
    let timer;
    try {
      await Promise.race([image.decode(), new Promise((_, reject) => { timer = setTimeout(reject, 4500); })]);
      addMedia(target, 'image', url.href, coordinates, image.naturalWidth / image.naturalHeight);
      notify('Linked image. Its source controls whether it stays available.');
    } catch {
      notify('Couldn’t open this image. Try its direct image URL or choose an image file.');
    } finally { clearTimeout(timer); }
  }
}

filePicker.addEventListener('change', async () => {
  const file = filePicker.files[0];
  filePicker.value = '';
  const target = fileTarget;
  fileTarget = null;
  if (!file || !target) return;
  if (!target.teamId) {
    try { await uploadImage(file, target); } catch (error) { notify(error.message); }
    return;
  }
  const team = ui.teamGame === target.gameId && ui.teams.find(item => item.id === target.teamId);
  if (!team) return;
  team.pending = true;
  ui.teamPhotoError = '';
  if (ui.modal === 'setup') render();
  try {
    const { url } = await saveImage(file);
    team.photo = url;
  } catch (error) {
    if (ui.teamGame === target.gameId && ui.teams.includes(team)) ui.teamPhotoError = error.message;
  } finally {
    team.pending = false;
    if (ui.modal === 'setup' && ui.teamGame === target.gameId && ui.teams.includes(team)) render();
  }
});

function imageUrl(transfer) {
  const html = transfer.getData('text/html');
  if (html) {
    const document = new DOMParser().parseFromString(html, 'text/html');
    const image = document.querySelector('img')?.getAttribute('src');
    if (image && webUrl(image)) return image;
  }
  return (transfer.getData('text/uri-list').split('\n').find(line => line.trim() && !line.startsWith('#')) ?? transfer.getData('text/plain')).trim();
}

root.addEventListener('dragstart', event => {
  const row = event.target.closest('[data-lineup-row]');
  if (ui.modal === 'lineup' && row) event.dataTransfer.setData('application/x-jeopardy-lineup', row.dataset.lineupRow);
});

root.addEventListener('dragover', event => {
  if (ui.modal === 'media-library' && mediaLibrary.dragOver(event)) return;
  if (ui.modal === 'lineup' && event.target.closest('[data-lineup-row]')) { event.preventDefault(); return; }
  const zone = event.target.closest('[data-drop-zone]');
  if (!zone) return;
  event.preventDefault(); zone.classList.add('drop-active');
});
root.addEventListener('dragleave', event => {
  const zone = event.target.closest('[data-drop-zone]');
  if (!zone?.contains(event.relatedTarget)) zone?.classList.remove('drop-active');
});
root.addEventListener('drop', async event => {
  if (ui.modal === 'media-library' && mediaLibrary.drop(event)) return;
  const row = event.target.closest('[data-lineup-row]');
  if (ui.modal === 'lineup' && row) {
    event.preventDefault();
    const source = event.dataTransfer.getData('application/x-jeopardy-lineup');
    if (moveRound(rootGame(), source, row.dataset.lineupRow)) { markDirty(); render(); }
    return;
  }
  const zone = event.target.closest('[data-drop-zone]');
  if (!zone) return;
  event.preventDefault(); zone.classList.remove('drop-active');
  const rect = zone.getBoundingClientRect();
  const coordinates = { x: 100 * (event.clientX - rect.left) / rect.width, y: 100 * (event.clientY - rect.top) / rect.height };
  const file = [...event.dataTransfer.files].find(item => item.type.startsWith('image/'));
  try {
    if (file) await uploadImage(file, currentSlideTarget(), coordinates);
    else await importUrl(imageUrl(event.dataTransfer), currentSlideTarget(), coordinates);
  } catch (error) { notify(error.message); }
});
root.addEventListener('paste', async event => {
  if (event.target.closest('[data-form="quick-fill"]') && !event.target.matches('[name="quick-paste"]')) {
    const text = event.clipboardData.getData('text/plain');
    if (text.includes('\t')) { event.preventDefault(); pasteQuickFill(event.target.closest('form'), text); }
    return;
  }
  if (!event.target.closest('[data-drop-zone]')) return;
  const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
  if (!file) {
    if (event.target.closest('[data-slide-text]')) {
      event.preventDefault();
      document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
    }
    return;
  }
  event.preventDefault();
  try { await uploadImage(file, currentSlideTarget()); } catch (error) { notify(error.message); }
});

function writeLayerBounds(element, geometry) {
  if (!element) return;
  Object.assign(element.style, { left: `${geometry.x}%`, top: `${geometry.y}%`, width: `${geometry.w}%`, height: `${geometry.h}%` });
  const type = element.dataset.textObject ? 'text' : 'media';
  if (type === 'text') element.style.setProperty('--text-box-y', geometry.y);
  if (element.dataset.textObject === ui.textObject || element.dataset.media === ui.media) {
    for (const field of root.querySelectorAll(`[data-field="${type}-geometry"]`)) field.value = Math.round(geometry[field.dataset.key]);
  }
}

function dragLayers(event, element, key, handle = '') {
  const active = slide();
  const layers = slideLayers(active);
  const moving = layers.filter(item => item.key === key || (!handle && ui.designSelection.has(item.key)));
  if (!moving.length) return;
  const other = layers.filter(item => !moving.includes(item)).map(item => item.geometry);
  const geometries = moving.map(item => item.geometry);
  const start = slideLayerBounds(geometries);
  const canvas = element.closest('[data-drop-zone]');
  const guides = canvas.querySelector('[data-snap-guides]');
  const rect = canvas.getBoundingClientRect();
  const isMedia = Boolean(element.dataset.media);
  let changed = false;
  event.preventDefault();
  element.focus({ preventScroll: true });
  const move = next => {
    if (next.pointerId !== event.pointerId || slide() !== active) return;
    const dx = 100 * (next.clientX - event.clientX) / rect.width;
    const dy = 100 * (next.clientY - event.clientY) / rect.height;
    if (!changed && Math.abs(dx) + Math.abs(dy) < .35) return;
    const candidate = moveTextBox(start, dx, dy, handle);
    const snapped = ui.snap && !next.altKey
      ? snapLayerGeometry(candidate, other, { xTolerance: 450 / rect.width, yTolerance: 450 / rect.height, handle })
      : { geometry: candidate, guides: {} };
    guides.innerHTML = snappingGuides(snapped.guides);
    const positions = handle ? [snapped.geometry] : translateLayerGeometry(geometries, snapped.geometry.x - start.x, snapped.geometry.y - start.y);
    for (const [index, position] of positions.entries()) {
      const { key: layer, geometry } = moving[index];
      changed ||= ['x', 'y', 'w', 'h'].some(axis => position[axis] !== geometry[axis]);
      applyLayerGeometry(active, layer, position);
      writeLayerBounds(containerForLayer(layer), position);
    }
  };
  const end = next => {
    if (next.pointerId !== event.pointerId) return;
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    guides.replaceChildren();
    if (changed) markDirty();
    if (isMedia && slide() === active) render();
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}

root.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  if (event.target.closest('button[data-text-format], [data-text-align]')) {
    event.preventDefault();
    return;
  }
  const element = event.target.closest('[data-text-object], [data-media]');
  if (!element) return;
  const id = element.dataset.textObject ?? element.dataset.media;
  const type = element.dataset.textObject ? 'text' : 'media';
  const key = layerKey(type, id);
  const handle = event.target.closest('[data-text-move], [data-text-resize], [data-resize]');
  if (event.shiftKey && !handle && !event.target.closest('[data-slide-text]')) {
    event.preventDefault();
    selectLayer(key, true);
    return;
  }
  if (!ui.designSelection.has(key)) ui.designSelection = new Set([key]);
  if (!handle && type === 'text') return;
  Object.assign(ui, { textObject: type === 'text' ? id : null, media: type === 'media' ? id : null });
  syncDesignSelection();
  dragLayers(event, element, key, handle?.dataset.textResize ?? (handle?.hasAttribute('data-resize') ? 'se' : ''));
});

root.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (ui.mode === 'editor' && (event.ctrlKey || event.metaKey) && !event.altKey && ['z', 'y'].includes(key) &&
      !event.target.closest('input, textarea, select, [contenteditable], dialog')) {
    event.preventDefault();
    return travelHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  }
  if (event.key === 'Enter' && event.target.dataset.field === 'slide-name') {
    event.preventDefault();
    event.target.blur();
    return;
  }
  if (event.key === 'Enter' && event.target.hasAttribute('data-hex')) {
    event.preventDefault(); commitHex(event.target); return;
  }
  const wrapper = event.target.closest('[data-text-object]');
  if (wrapper) {
    const editable = event.target.closest('[data-slide-text]');
    if (editable && event.key === 'Enter' && event.shiftKey && !event.isComposing) {
      event.preventDefault();
      document.execCommand('insertParagraph');
      return;
    }
    if (editable && event.key === 'Escape') {
      event.preventDefault();
      wrapper.focus({ preventScroll: true });
      return;
    }
    const format = { b: 'bold', i: 'italic', u: 'underline' }[event.key.toLowerCase()];
    if (editable && format && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const button = root.querySelector(`[data-text-format="${format}"]`);
      event.preventDefault();
      rememberTextSelection();
      formatText(format, button.getAttribute('aria-pressed') !== 'true');
      return;
    }
    if (event.target === wrapper) {
      if (event.key === 'Enter') {
        event.preventDefault();
        editableText(wrapper.dataset.textObject).focus({ preventScroll: true });
        return;
      }
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (direction) {
        event.preventDefault();
        const scale = event.shiftKey ? 5 : 1;
        const active = slide();
        const key = layerKey('text', wrapper.dataset.textObject);
        const layers = slideLayers(active).filter(item => ui.designSelection.has(item.key) || item.key === key);
        const positions = translateLayerGeometry(layers.map(item => item.geometry), direction[0] * scale, direction[1] * scale);
        for (const [index, geometry] of positions.entries()) {
          applyLayerGeometry(active, layers[index].key, geometry);
          writeLayerBounds(containerForLayer(layers[index].key), geometry);
        }
        markDirty();
      }
      return;
    }
  }
  const item = event.target.closest('[data-media]');
  if (item && ['Enter', ' '].includes(event.key)) { event.preventDefault(); Object.assign(ui, { media: item.dataset.media, textObject: null }); render(); }
});

document.addEventListener('keydown', event => {
  if (ui.mode !== 'editor' || ui.modal || event.defaultPrevented || event.repeat || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || !['Backspace', 'Delete'].includes(event.key) ||
      event.target.closest('input, textarea, select, [contenteditable], dialog')) return;

  const active = slide();
  if (!active || (!ui.media && !ui.textObject)) return;
  const primary = ui.media ? layerKey('media', ui.media) : layerKey('text', ui.textObject);
  const selected = ui.designSelection.has(primary) ? ui.designSelection : new Set([primary]);
  const layers = slideLayers(active).filter(layer => selected.has(layer.key));
  if (!layers.length) return;

  event.preventDefault();
  for (const { kind, id } of layers) {
    if (kind === 'text') removeSlideTextBox(active, id);
  }
  active.media = active.media.filter(item => !selected.has(layerKey('media', item.id)));
  ui.designSelection.clear();
  Object.assign(ui, { media: null, textObject: null });
  requestedFocus = '[data-action="add-text-box"]';
  markDirty();
  render();
});

window.addEventListener('beforeunload', event => {
  if (changes !== synced) { event.preventDefault(); event.returnValue = ''; }
});

async function start() {
  try {
    const response = await fetch('/api/workspace');
    if (!response.ok) throw new Error('Workspace unavailable');
    const data = await response.json();
    revision = data.revision;
    localPreview = data.persistence === 'local';
    workspace = data.workspace;
    if (!workspace) {
      const starter = demoGame();
      workspace = { activeId: starter.id, games: [starter], runs: {} };
      markDirty();
    } else setStatus(localPreview ? 'Saved locally' : 'Saved online');
    if (location.hash === '#host' && run()) host(true);
    render();
  } catch {
    root.innerHTML = '<div class="boot"><p>Couldn’t open your workspace.</p><button class="button primary" type="button">Try again</button></div>';
    root.querySelector('button').addEventListener('click', start, { once: true });
    root.removeAttribute('aria-busy');
  }
}

void start();
