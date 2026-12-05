import { activeCluePage, boardLayout, cluePages, extraSlideName, findClueSlide, gameColors, nextCluePage, nextExtraSlide, palettes, primaryText, slideAction, slideName, slideTextId, slideTextObject, textBox, tileInfo, tileKey } from './model.js';
import { board, button, color, esc, icon, layoutStyle, scoreboard, slideCanvas, teamPicture, themeStyle } from './view.js';
import { finalScoresScreen } from './final-scores.js';
import { textToolbar } from './text-editor-view.js';
import { preflightDialog, quickFillDialog } from './authoring-tools.js';
import { designToolbar, layerPanel, sidebarToggles, themeLibrary } from './design-tools.js';
import { clueClock, dailyResult, dailyWagerStage, hostOptions, quickScoreDock } from './host-tools.js';
import { lightningActive, lightningAvailable, lightningEditor, lightningHost } from './trivia-rounds.js';
import { activeRound, boardById, canAdvanceRound, finalWagerEntry, lineupEditor, roundLobby, tiebreakStage } from './round-lineup.js';
import { mediaLibraryDialog } from './media-library.js';
import { activeStaged, stagedEditor, stagedHost } from './staged-clues.js';
import { draftActive, draftAvailable, draftEditor, draftHost, pinActive, pinAvailable, pinEditor, pinHost } from './pin-draft.js';

export function editorScreen(game, ui, workspace, project = game) {
  const clue = game.clues[ui.key];
  const slide = ui.extra ? game.extras[ui.extra] : findClueSlide(clue, ui.face);
  const heading = slide ? slideName(slide, ui.extra ? extraSlideName(ui.extra) : tileInfo(game, ui.key)?.title) : game.id === project.id ? 'Game board' : game.title;
  const category = game.categories.find(item => item.id === ui.category) ?? game.categories[0];
  return `<header class="topbar">
    <a class="brand" href="/" aria-label="Jeopardy Studio home"><span class="brand-mark">${icon('grid')}</span><span>Jeopardy<span class="brand-studio"> Studio</span></span></a>
    <span class="top-divider"></span><input class="title-input" data-field="title" aria-label="Game title" value="${esc(project.title)}" maxlength="120">
    <div class="top-actions">${saveState(ui)}${button('settings', '', 'settings', 'square outline', '', 'Studio settings and keyboard shortcuts')}${button('games', 'My games', 'folder', 'outline')}${button('host', 'Host game', 'play', 'primary')}</div>
  </header>
  <div class="studio-layout${ui.slidesCollapsed ? ' slides-collapsed' : ''}${ui.inspectorCollapsed ? ' inspector-collapsed' : ''}">
    <aside class="filmstrip" aria-label="Game slides">
      <div class="pane-heading"><h2>Slides</h2>${button('show-extras', '', 'plus', 'square', '', 'Add optional slide')}</div>
      <div class="film-items">
        ${game.extras.intro ? slideLink('edit-extra', 'intro', slideName(game.extras.intro, extraSlideName('intro')), 'slide', ui.extra === 'intro') : ''}
        ${game.extras.rules ? slideLink('edit-extra', 'rules', slideName(game.extras.rules, extraSlideName('rules')), 'slide', ui.extra === 'rules') : ''}
        ${slideLink('edit-board', '', 'Game board', 'board', !slide)}
        <div class="sidebar-label">CLUE SLIDES</div>
        ${game.categories.map(item => {
          const open = ui.openCategory === item.id;
          return `<div class="film-group"><button class="film-category" data-action="toggle-film" data-key="${esc(item.id)}" aria-expanded="${open}"><span>${esc(item.name)}</span>${icon(open ? 'down' : 'right')}</button>
          ${open ? `<div class="film-clues">${game.rows.map(row => {
            const key = tileKey(item.id, row.id);
            const points = `${tileInfo(game, key).label}${row.kind === 'score' ? ' points' : ''}`;
            return slideLink('edit-clue', key, clueLinkName(game.clues[key], points), 'slide', ui.key === key);
          }).join('')}</div>` : ''}</div>`;
        }).join('')}
        ${game.extras.final ? slideLink('edit-clue', 'final', clueLinkName(game.clues.final, 'Final Jeopardy'), 'slide', ui.key === 'final') : ''}
      </div>
      <div class="film-bottom">${button('add-category', 'Add category', 'plus', 'outline')}</div>
    </aside>
    <main class="workspace">
      <div class="lineup-add workspace-lineup">
        ${button('lineup-edit', 'Round lineup', 'slide', 'outline')}${button('media-open', 'Media library', 'image', 'outline')}
        ${ui.key && ui.key !== 'final' ? button('staged-edit', 'Staged clue', '', 'outline') : ''}
        ${project.boards?.length ? `<label class="field"><span>Board</span><select data-field="lineup-board"><option value="main">Main board</option>${project.boards.map(board => `<option value="${esc(board.id)}"${board.id === game.id ? ' selected' : ''}>${esc(board.title)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="workspace-heading"><div><h1>${esc(heading ?? 'Clue slide')}</h1>${slide ? '' : `<span class="workspace-count">${game.categories.length} ${game.categories.length === 1 ? 'category' : 'categories'} · ${game.categories.length * game.rows.length + Number(game.extras.final)} clues</span>`}</div>
        ${slide ? button('edit-board', 'Game board', 'board', 'outline') : `<div class="toolbar-right board-authoring-actions">${button('quick-fill', 'Quick Fill', 'grid', 'outline')}${button('preflight', 'Check game', 'check', 'outline')}${button('lightning-edit', 'Lightning round', '', 'outline')}${button('add-row', 'Point row', 'plus', 'outline')}${button('add-category', 'Category', 'plus', 'outline')}</div>`}
      </div>
      ${sidebarToggles(ui)}
      <div class="canvas-shell">
        ${slide ? `<div class="canvas-toolbar"><div class="toolbar-left">${ui.extra ? '' : button('add-clue-slide', 'Add slide', 'plus', 'outline')}</div>
          <div class="toolbar-right">${button('add-text-box', 'Text box', 'text')}${button('add-image', 'Image', 'image')}${button('add-video', 'Video', 'video')}${button('preview-slide', '', 'play', 'square', '', 'Preview slide')}</div></div>` : ''}
        ${clue ? `<nav class="clue-pages" aria-label="Clue slide sequence">${cluePages(clue).map(page => faceButton(page.id, page.title, ui.face)).join('')}</nav>` : ''}
        ${slide ? textToolbar({ disabled: !slideTextId(slide), canDelete: Boolean(ui.textObject && slideTextObject(slide, ui.textObject)) }) : ''}
        ${slide ? designToolbar({ design: workspace.design, selection: ui.designSelection, canUndo: ui.canUndo, canRedo: ui.canRedo, snap: ui.snap, slide }) : ''}
        <div class="canvas-workarea">${slide ? slideCanvas(game, slide, '', { editing: true, selected: ui.media, selectedText: ui.textObject }) : board(game, { editing: true })}</div>
        <div class="canvas-footer"><span>${slide ? 'Drag a text box by its top handle. Drag any edge handle to resize it.' : 'Select a point value to edit the clue and answer.'}</span>${slide ? '<span>16:9</span>' : game.extras.final || game.id !== project.id ? '' : button('enable-final', 'Add Final Jeopardy', 'plus')}</div>
      </div>
    </main>
    <aside class="inspector" aria-label="${slide ? 'Slide settings' : 'Board settings'}">
      <div class="pane-heading"><h2>${slide ? 'Slide settings' : 'Board settings'}</h2>${icon(slide ? 'slide' : 'fill')}</div>
      ${slide ? slideInspector(game, ui, slide, clue) : boardInspector(game, category, ui.row, workspace.design, game.id === project.id)}
    </aside>
  </div><div class="modal-mount">${editorModal(game, ui, workspace, slide, project)}</div>`;
}

function saveState(ui) {
  return `<div class="save-state"><span class="save-status${ui.saveStatus.startsWith('Saved ') ? ' saved' : ''}" data-save-status role="status">${esc(ui.saveStatus)}</span><span data-save-retry ${ui.saveStatus === 'Couldn’t save' ? '' : 'hidden'}>${button('retry-save', 'Retry save', 'reset')}</span><span data-save-reload ${ui.saveStatus === 'Save conflict' ? '' : 'hidden'}>${button('reload-saved', 'Reload saved', 'reset')}</span></div>`;
}

function faceButton(face, label, active) {
  return `<button type="button" data-action="face" data-key="${esc(face)}" aria-pressed="${face === active}">${esc(label)}</button>`;
}

function clueLinkName(clue, context) {
  const name = slideName(clue?.question, '');
  return name ? `${context} · ${name}` : context;
}

function slideLink(action, key, text, symbol, active) {
  return `<button class="film-slide${active ? ' current' : ''}"${active ? ' aria-current="page"' : ''} data-action="${action}" data-key="${esc(key)}">${icon(symbol)}<span>${esc(text)}</span></button>`;
}

function colorField(label, field, value, fallback, key = '', displayLabel = label) {
  const resolved = color(value, fallback);
  const attrs = `data-field="${field}" data-key="${esc(key)}"`;
  return `<div class="color-line"><span>${esc(displayLabel)}</span><div class="color-well"><input aria-label="${esc(label)} color picker" type="color" ${attrs} value="${resolved.slice(0, 7)}"><input type="text" aria-label="${esc(label)} hex" spellcheck="false" autocomplete="off" maxlength="9" ${attrs} data-hex data-fallback="${fallback}" value="${resolved.toUpperCase()}"></div></div>`;
}

function boardInspector(game, category, styledRowId, design, isMainBoard) {
  const themes = Object.entries(palettes).map(([name, palette]) =>
    `<button class="preset${game.palette === name ? ' chosen' : ''}" title="${name}" aria-label="${name} color palette" aria-pressed="${game.palette === name}" data-action="palette" data-key="${name}"><span style="--swatch-bg:${palette.tile};--swatch-accent:${palette.accent}">${game.palette === name ? icon('check') : ''}</span><small>${name}</small></button>`).join('');
  const categoryIndex = game.categories.indexOf(category);
  const colors = gameColors(game);
  const styledRow = game.rows.find(row => row.id === styledRowId) ?? game.rows[0];
  const fields = keys => keys.map(([key, label]) => colorField(label, 'theme', game.theme[key], colors[key] ?? '#c8c5be', key)).join('');
  const host = hostOptions(game);
  return `<div class="inspector-content"><section class="setting-section layout-settings"><details data-section="board-layout"><summary>Board proportions</summary>${boardSizing(game)}</details></section>
  <section class="setting-section"><details data-section="host-settings"><summary>Hosting</summary><div class="field-stack">
  <label class="check-field"><input type="checkbox" data-field="host-fit"${host.fitCategories ? ' checked' : ''}> Fit categories to the screen</label>
  <label class="check-field"><input type="checkbox" data-field="host-clock"${host.timerEnabled ? ' checked' : ''}> Clue countdown</label>
  <label class="field"><span>Countdown seconds</span><input type="number" data-field="host-clock-seconds" min="5" max="600" step="1" value="${host.timerSeconds}"></label>
  </div></details></section><section class="setting-section"><h3>Color presets</h3><div class="presets">${themes}</div>${themeLibrary(design)}
  <details class="color-section" data-section="board-colors" open><summary>Board colors</summary><div class="field-stack theme-fields">
    ${fields([['background', 'Board'], ['header', 'Headers'], ['text', 'Header text'], ['tile', 'Clue cells'], ['accent', 'Point values'], ['line', 'Grid lines'], ['covered', 'Used cells']])}
    ${game.theme.covered ? button('reset-theme-color', 'Reset used cells', '', 'quiet', 'covered') : ''}
  </div></details>
  <details class="color-section" data-section="host-colors"><summary>Slide and stage colors</summary><div class="field-stack theme-fields">
    ${fields([['stage', 'Host background'], ['stageText', 'Host text'], ['slide', 'Slide background'], ['slideText', 'Slide text']])}
  </div></details>
  <details class="color-section" data-section="chrome-colors"><summary>Host controls</summary><div class="field-stack theme-fields">
    ${fields([['hostHeader', 'Top bar'], ['hostHeaderText', 'Top bar text'], ['hostFooter', 'Bottom bar'], ['hostFooterText', 'Bottom bar text'], ['hostButton', 'Buttons'], ['hostButtonText', 'Button text'], ['hostLine', 'Lines and borders']])}
  </div></details>
  <details class="color-section" data-section="score-colors"><summary>Scoreboard colors</summary><div class="field-stack theme-fields">
    ${fields([['scoreBar', 'Score strip'], ['scoreLabel', 'Scores label'], ['team', 'Team background'], ['scoreText', 'Score text'], ['scoreLine', 'Dividers']])}
  </div></details></section>
  <section class="setting-section"><h3>Category</h3><div class="field-stack"><label class="field"><span>Selected category</span><select data-field="select-category">${game.categories.map(item => `<option value="${item.id}"${item.id === category.id ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Category name</span><input data-field="category-name" data-key="${category.id}" value="${esc(category.name)}" maxlength="70"></label>
    ${colorField('Header background', 'category-color', category.color, colors.header, category.id)}${colorField('Category text', 'category-text', category.textColor, colors.text, category.id)}
    <div class="field-actions">${categoryIndex > 0 ? button('move-category-left', '', 'left', 'square outline', category.id, 'Move category left') : ''}${categoryIndex < game.categories.length - 1 ? button('move-category-right', '', 'right', 'square outline', category.id, 'Move category right') : ''}${category.color || category.textColor ? button('reset-category-color', 'Use theme', '', 'quiet', category.id) : ''}${game.categories.length > 1 ? button('remove-category', 'Remove', '', 'quiet danger', category.id) : ''}</div></div></section>
  <section class="setting-section"><div class="setting-title"><h3>Point rows</h3>${button('add-row', '', 'plus', 'square', '', 'Add point row')}</div><div class="row-list">${game.rows.map((row, index) => `<div class="row-field">${row.kind === 'special' ? '<span class="special-label">Special</span>' : `<input type="number" min="0" max="999999" step="1" aria-label="Point row ${index + 1}" data-field="row-points" data-key="${row.id}" value="${row.points}">`}${index ? button('move-row-up', '', 'up', 'square', row.id, `Move row ${index + 1} up`) : ''}${index < game.rows.length - 1 ? button('move-row-down', '', 'down', 'square', row.id, `Move row ${index + 1} down`) : ''}${game.rows.length > 1 ? button('remove-row', '', 'close', 'square danger', row.id, `Remove row ${index + 1}`) : ''}</div>`).join('')}</div>${button('add-special', 'Special row', 'plus', 'quiet')}
  <div class="field-stack row-style"><label class="field"><span>Style a row</span><select data-field="select-row">${game.rows.map((row, index) => `<option value="${row.id}"${row.id === styledRow.id ? ' selected' : ''}>Row ${index + 1} · ${row.kind === 'special' ? 'Special' : row.points}</option>`).join('')}</select></label>
  ${colorField('Row background', 'row-color', styledRow.color, colors.tile, styledRow.id)}${colorField('Row point values', 'row-accent', styledRow.accent, colors.accent, styledRow.id)}
  ${styledRow.color || styledRow.accent ? button('reset-row-colors', 'Use theme colors', '', 'quiet', styledRow.id) : ''}</div></section>
  ${isMainBoard ? `<section class="setting-section"><h3>Final Jeopardy</h3><label class="check-field"><input type="checkbox" data-field="show-final"${game.extras.final ? ' checked' : ''}> Show Final Jeopardy</label>
    ${game.extras.final ? `<div class="field-stack">${fields([['final', 'Final row'], ['finalText', 'Final text']])}${button('edit-clue', 'Edit final clue', 'slide', 'quiet', 'final')}</div>` : ''}</section>` : ''}
  <section class="setting-section">${button('show-extras', 'Optional slides', 'slide', 'quiet')}</section></div>`;
}

function boardSizing(game) {
  const settings = boardLayout(game);
  const groups = [
    ['Category', 'headerHeight', 'headerSize'], ['Points', 'rowHeight', 'rowSize'],
    ['Final', 'finalHeight', 'finalSize'], ['Score strip', 'scoreHeight', 'scoreSize'],
  ];
  return `<div class="field-stack sizing-fields"><p>Set the height relative to a point row at 100. Text is a percentage of its usual size.</p>${groups.map(([label, height, size]) => `<div class="two-fields"><label class="field"><span>${label} height</span><input type="number" data-field="layout" data-key="${height}" value="${settings[height]}" min="25" max="250" step="1"></label><label class="field"><span>${label} text %</span><input type="number" data-field="layout" data-key="${size}" value="${settings[size]}" min="25" max="250" step="1"></label></div>`).join('')}${button('reset-layout', 'Reset proportions', 'reset')}</div>`;
}

export function slideInspector(game, ui, slide, clue) {
  const selected = slide.media.find(item => item.id === ui.media);
  const textId = slideTextId(slide, ui.textObject);
  const text = slideTextObject(slide, textId);
  const isPrimary = text === slide;
  const tile = ui.key ? tileInfo(game, ui.key) : null;
  const colors = gameColors(game);
  const row = game.rows.find(item => item.id === ui.key?.split(':')[1]);
  const extraIndex = clue?.slides?.findIndex(item => item.id === ui.face) ?? -1;
  const namePlaceholder = ui.extra ? extraSlideName(ui.extra) : cluePages(clue).find(page => page.id === ui.face)?.defaultTitle ?? 'Slide';
  const action = slideAction(slide, ui.extra || ui.face === 'answer' ? 'board' : 'next');
  return `<div class="inspector-content"><section class="setting-section"><h3>Slide navigation</h3><div class="field-stack">
    <label class="field"><span>Slide name</span><input data-field="slide-name" value="${esc(slide.label)}" placeholder="${esc(namePlaceholder)}" maxlength="70"></label>
    ${ui.key === 'final' && ui.face === 'answer' ? '<p>Click the Final answer slide to open final scores.</p>' : `<label class="field"><span>On click</span><select data-field="slide-action"><option value="next"${action === 'next' ? ' selected' : ''}>Next slide</option><option value="board"${action === 'board' ? ' selected' : ''}>Return to board</option></select></label>`}
    ${extraIndex >= 0 ? `<div class="field-actions">${extraIndex > 0 ? button('slide-earlier', '', 'left', 'square outline', ui.face, 'Move slide earlier') : ''}${extraIndex < clue.slides.length - 1 ? button('slide-later', '', 'right', 'square outline', ui.face, 'Move slide later') : ''}${button('remove-clue-slide', 'Remove slide', '', 'quiet danger', ui.face)}</div>` : ''}
    </div></section>${tile && ui.key !== 'final' ? `<section class="setting-section"><h3>Board tile</h3><div class="field-stack"><label class="check-field"><input type="checkbox" data-field="daily-double"${clue.dailyDouble ? ' checked' : ''}> Daily Double wager</label><label class="field"><span>Tile point override</span><input type="number" min="0" max="999999" step="1" data-field="tile-points" value="${clue.points ?? ''}" placeholder="${tile.points ?? 'Manual scoring'}"></label>${colorField('Tile color', 'tile-color', clue.tileColor, color(row?.color, colors.tile))}${colorField('Point color', 'tile-accent', clue.tileAccent, color(row?.accent, colors.accent))}${clue.tileColor || clue.tileAccent ? button('reset-tile-colors', 'Use row colors') : ''}</div></section>` : ''}
    <section class="setting-section"><details data-section="design-layers" open><summary>Layers</summary>${layerPanel(slide, ui.designSelection)}</details></section>
    ${text ? `<section class="setting-section"><h3>Text box</h3><div class="field-stack">
      ${slide.textBoxes?.length ? `<label class="field"><span>Selected text box</span><select data-field="select-text-box">${slide.hidePrimaryText ? '' : `<option value="${primaryText}">Slide text</option>`}${slide.textBoxes.map((box, index) => `<option value="${esc(box.id)}"${text === box ? ' selected' : ''}>${esc(box.text.trim().replace(/\s+/g, ' ').slice(0, 28) || `Text box ${index + 1}`)}</option>`).join('')}</select></label>` : ''}
      ${isPrimary ? `
      <label class="field"><span>Font</span><select data-field="slide-font">${[['sans', 'Arial'], ['slab', 'Alfa Slab One'], ['serif', 'Georgia'], ['mono', 'Monospace']].map(([value, label]) => `<option value="${value}"${slide.font === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="two-fields"><label class="field"><span>Size</span><input type="number" data-field="slide-size" value="${slide.size}" min="16" max="100" step="1"></label><label class="field"><span>Alignment</span><select data-field="slide-align">${['left', 'center', 'right'].map(value => `<option${slide.align === value ? ' selected' : ''}>${value}</option>`).join('')}</select></label></div>
      ${slide.font === 'slab' ? '' : `<label class="check-field"><input type="checkbox" data-field="slide-bold"${slide.bold ? ' checked' : ''}> Bold text</label>`}
      ${colorField('Text color', 'slide-color', slide.color, colors.slideText)}` : ''}
      <details class="geometry"><summary>Text box position</summary>${geometryFields(isPrimary ? textBox(slide) : text, 'text-geometry')}${isPrimary ? button('reset-text-box', 'Reset text position') : ''}</details>
      ${isPrimary ? '' : `<div class="field-actions">${button('text-front', 'Bring to front')}${button('text-back', 'Send to back')}</div><div class="field-actions">${button('duplicate-text-box', 'Duplicate')}</div>`}
    </div></section>` : ''}
    <section class="setting-section"><h3>Slide background</h3><div class="field-stack">
      ${colorField('Background', 'slide-background', slide.background, colors.slide)}${button('reset-slide-colors', 'Use theme colors', '', 'quiet')}
    </div></section>
    ${selected ? `<section class="setting-section"><h3>${selected.kind === 'image' ? 'Selected image' : 'Selected video'}</h3><div class="field-stack"><label class="field"><span>${selected.kind === 'image' ? 'Image description' : 'Video title'}</span><input data-field="media-alt" value="${esc(selected.alt)}" maxlength="240"></label>${geometryFields(selected, 'media-geometry')}${button('remove-media', 'Remove media', 'close', 'quiet danger')}</div></section>` : `<section class="setting-section"><h3>Media</h3><div class="media-tools">${button('add-image', 'Add image', 'image', 'outline')}${button('add-video', 'Add video', 'video', 'outline')}</div></section>`}
  </div>`;
}

function geometryFields(box, field) {
  return `<div class="two-fields">${[['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']].map(([key, label]) => `<label class="field"><span>${label} (%)</span><input type="number" data-field="${field}" data-key="${key}" value="${Math.round(box[key])}" min="${key === 'x' || key === 'y' ? 0 : 6}" max="100"></label>`).join('')}</div>`;
}

export function dialog(title, content, wide = false) {
  return `<dialog class="dialog${wide ? ' dialog-wide' : ''}" aria-label="${esc(title)}"><div class="dialog-heading"><h2>${esc(title)}</h2>${button('close-modal', '', 'close', 'square', '', 'Close')}</div>${content}</dialog>`;
}

function editorModal(game, ui, workspace, slide, project = game) {
  switch (ui.modal) {
    case 'lineup': return dialog('Round lineup', lineupEditor(project)).replace('class="dialog"', 'class="dialog round-lineup-dialog"');
    case 'pin': return dialog('Pin the answer', pinEditor(project));
    case 'draft': return dialog('Draft round', draftEditor(project));
    case 'media-library': return mediaLibraryDialog(project, ui.mediaLibrary, { canInsert: Boolean(slide), board: game });
    case 'staged': return dialog('Staged clue', stagedEditor(game.clues[ui.key], workspace, { defaultPoints: tileInfo(game, ui.key)?.points || 100 }));
    case 'quick-fill': return quickFillDialog(game);
    case 'preflight': return preflightDialog(game, { mode: ui.preflightMode, issues: ui.preflightIssues, checking: ui.checkingReadiness });
    case 'lightning': return dialog('Lightning round', lightningEditor(project, workspace));
    case 'save-layout':
    case 'save-theme': return dialog(ui.modal === 'save-layout' ? 'Save slide layout' : 'Save game theme', `<form data-form="${ui.modal}" class="dialog-form"><label class="field"><span>Name</span><input name="name" maxlength="80" required></label><div class="dialog-footer"><button class="button primary" type="submit">Save</button></div></form>`);
    case 'settings': return dialog('Keyboard shortcuts', `<div class="shortcut-list">
      <h3>Hosting</h3><dl><div><dt><kbd>H</kbd></dt><dd>Show or hide fullscreen controls</dd></div><div><dt><kbd>S</kbd></dt><dd>Show or hide the scoreboard, or edit wagers on the Final scores screen</dd></div><div><dt><kbd>B</kbd></dt><dd>Return to the board without using the open clue</dd></div><div><dt><kbd>J</kbd></dt><dd>Move to the next scheduled round when ready</dd></div><div><dt><kbd>Q</kbd> / <kbd>U</kbd></dt><dd>Toggle quick scoring or undo the last score change</dd></div><div><dt><kbd>T</kbd> / <kbd>R</kbd></dt><dd>Start or pause the enabled countdown, or reset it</dd></div><div><dt><kbd>L</kbd></dt><dd>Start the enabled Lightning round from the board</dd></div><div><dt><kbd>←</kbd> / <kbd>→</kbd></dt><dd>Page across a wide board</dd></div><div><dt><kbd>Enter</kbd> / <kbd>Space</kbd></dt><dd>Open a focused clue or advance a focused slide</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Close a dialog or leave browser fullscreen</dd></div></dl>
      <h3>Slide editor</h3><dl><div><dt><kbd>Enter</kbd></dt><dd>Edit the selected text box or save a slide name</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Leave text editing and select the text box</dd></div><div><dt><kbd>Arrow keys</kbd></dt><dd>Move selected text boxes. Hold <kbd>Shift</kbd> for larger steps.</dd></div><div><dt><kbd>Shift</kbd> + click</dt><dd>Add or remove an object from the selection</dd></div><div><dt><kbd>Alt</kbd> + drag</dt><dd>Move or resize without snapping</dd></div><div><dt><kbd>Backspace</kbd> / <kbd>Delete</kbd></dt><dd>Remove selected slide objects</dd></div><div><dt><kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>B</kbd>, <kbd>I</kbd>, <kbd>U</kbd></dt><dd>Bold, italic, or underline text</dd></div><div><dt><kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>Z</kbd></dt><dd>Undo. Hold <kbd>Shift</kbd> to redo.</dd></div></dl></div>`);
    case 'games': return dialog('My games', `<div class="game-library">${workspace.games.map(item => `<button class="game-link" data-action="open-game" data-key="${esc(item.id)}">${icon('board')}<span><strong>${esc(item.title)}</strong><small>${item.categories.length} categories</small></span>${item.id === game.id ? icon('check') : icon('right')}</button>`).join('')}</div><div class="dialog-footer library-actions">${button('duplicate-game', 'Duplicate current', '', 'outline')}${button('export-game', 'Export current', '', 'outline')}${button('import-game', 'Import game', '', 'outline')}${button('new-demo', 'Add example game', '', 'outline')}${button('new-game', 'New blank game', 'plus', 'primary')}</div>`);
    case 'extras': {
      const extras = [['intro', 'Title slide'], ['rules', 'Rules slide']];
      if (project.id === game.id) extras.push(['final', 'Final Jeopardy']);
      return dialog('Optional slides', `<div class="extra-options">${extras.map(([key, name]) => `<div><span>${name}</span>${game.extras[key] ? `${button(key === 'final' ? 'edit-clue' : 'edit-extra', 'Edit', '', 'outline', key)}${button('remove-extra', '', 'close', 'square danger', key, `Remove ${name}`)}` : button('add-extra', 'Add', 'plus', 'outline', key)}</div>`).join('')}</div>`);
    }
    case 'image': return dialog('Add an image', `<form data-form="image" class="dialog-form"><label class="field"><span>Image URL</span><input name="url" type="url" placeholder="https://…" required></label><div class="dialog-footer">${button('pick-image', 'Choose image file', 'image', 'outline')}<button type="submit" class="button primary">Add image</button></div></form>`);
    case 'video': return dialog('Embed a video', `<form data-form="video" class="dialog-form"><label class="field"><span>YouTube, Vimeo, or MP4 URL</span><input name="url" type="url" placeholder="https://…" required></label><div class="dialog-footer"><button type="submit" class="button primary">Add video</button></div></form>`);
    case 'preview': return slide ? dialog('Slide preview', slideCanvas(game, slide, ''), true) : '';
    case 'setup': return dialog('Start a game', teamSetup(ui.teams, workspace.runs[project.id], ui.teamPhotoError, gameColors(project).team));
    case 'confirm': return dialog(ui.confirm.title, `<p class="dialog-copy">${esc(ui.confirm.message)}</p><div class="dialog-footer">${button('close-modal', 'Cancel', '', 'outline')}${button('confirm-action', ui.confirm.label, '', 'danger solid')}</div>`);
    default: return '';
  }
}

function teamSetup(teams, savedRun, error, background) {
  const loading = teams.some(team => team.pending);
  return `<form data-form="start" class="dialog-form"><div class="team-setup" aria-label="Contestants or teams">${teams.map((team, index) => `<div class="team-setup-row">
    ${teamPicture(team.photo, true)}<label class="field"><span class="sr-only">Team ${index + 1} name</span><input data-field="team-name" data-key="${team.id}" value="${esc(team.name)}" maxlength="70" placeholder="Team name"></label>
    <div class="team-setup-actions">${team.pending ? '<span class="team-picture-pending" aria-hidden="true">…</span>' : button('team-photo', '', 'image', 'square outline', team.id, `Choose photo for team ${index + 1}`)}${team.photo && !team.pending ? button('clear-team-photo', '', 'reset', 'square', team.id, `Remove photo for team ${index + 1}`) : ''}${button('remove-team', '', 'close', 'square danger', team.id, `Remove team ${index + 1}`)}</div>
    <div class="team-color">${colorField(`Team ${index + 1} background`, 'team-color', team.color, background, team.id, 'Background')}${button('team-reset-color', '', 'reset', 'square quiet', team.id, `Use default background for team ${index + 1}`)}</div>
  </div>`).join('')}</div>${button('add-team', 'Add team', 'plus', 'quiet')}${loading || error ? `<p class="team-picture-status" role="status">${loading ? 'Adding team picture…' : esc(error)}</p>` : ''}<div class="dialog-footer">${savedRun ? button('resume', 'Resume game', 'play', 'outline') : ''}<button type="submit" class="button primary"${loading ? ' disabled' : ''}>${savedRun ? 'Start fresh' : 'Start game'}</button></div></form>`;
}

export function lineupUnavailable(project, run) {
  const round = activeRound(run);
  const kind = round?.kind;
  if (kind === 'board') return !boardById(project, round.id);
  if (kind === 'lightning') return !run.lightning && !lightningAvailable(project, run);
  if (kind === 'pin') return !run.pinRound && !pinAvailable(project, run);
  if (kind === 'draft') return !run.draftRound && !draftAvailable(project, run);
  return false;
}

export function hostScreen(game, ui, run, project = game) {
  const round = activeRound(run);
  const tieBreak = round?.kind === 'tiebreak' && !run.tiebreak?.winner;
  const isFinalScores = Boolean(run.finalScores) && !tieBreak;
  const isStaged = Boolean(activeStaged(run));
  const isPin = pinActive(run);
  const isDraft = draftActive(run);
  const isLightning = lightningActive(run);
  const roundUnavailable = lineupUnavailable(project, run);
  const nextRound = canAdvanceRound(project, run, { unavailable: roundUnavailable });
  const dailyPending = run.dailyDouble?.wager === null;
  const info = run.current ? tileInfo(game, run.current) : null;
  const clue = info ? game.clues[run.current] : null;
  const page = activeCluePage(clue, run);
  const slide = run.slide ? game.extras[run.slide] : page?.slide;
  const usedClues = [...new Set([...run.used, ...(run.skipped ?? [])])].map(key => ({ key, info: tileInfo(game, key) })).filter(item => item.info);
  const heading = isLightning ? project.lightning?.title || 'Lightning round' : info ? `${info.title} · ${info.label}` : run.slide ? slideName(slide, run.slide === 'intro' ? 'Title slide' : 'Rules') : round?.title || game.title;
  const next = run.slide ? nextExtraSlide(game, run.slide) : nextCluePage(clue, run)?.id ?? (run.dailyDouble && page?.id !== 'answer' ? 'answer' : null);
  const clickLabel = next === 'answer' ? 'Reveal answer' : next ? 'Next slide' : run.current === 'final' && page?.id === 'answer' ? 'Show final scores' : 'Return to board';
  const dailyAwaiting = !!run.dailyDouble && page?.id === 'answer';
  const stage = dailyPending ? dailyWagerStage(run) : slide
    ? `<div class="host-slide" style="--slide-stage:${color(slide.background, gameColors(game).slide)}"${dailyAwaiting ? '' : ' data-advance-surface'}>${slideCanvas(game, slide, '', { id: 'presented-slide', clickLabel: dailyAwaiting ? '' : clickLabel })}${run.clock && page?.id !== 'answer' ? clueClock(run) : ''}</div>`
    : board(game, { run, showFinal: !round && game.extras.final });
  const nextControl = (label = 'Next round') => `<div class="lineup-board-complete">${button('lineup-next', label, 'right', 'primary')}</div>`;
  const bonus = isPin ? pinHost(project, run) : isDraft ? draftHost(project, run) : '';
  const lobby = round && (round.kind !== 'board' || roundUnavailable) && !run.current && !run.slide && !isLightning && !isPin && !isDraft;
  const results = isFinalScores ? `${finalScoresScreen(project, run)}${run.tiebreak?.winner ? `<p class="lineup-winner">${esc(run.players.find(team => team.id === run.tiebreak.winner)?.name)} wins the tiebreaker</p>` : nextRound ? nextControl('Start tiebreaker') : ''}` : '';
  const staged = isStaged ? `${stagedHost(game, run, isLightning ? { index: run.lightning.index, total: run.lightning.items.length } : {})}
    <div class="extra-round-controls">${isLightning
      ? `${run.lightning.index ? button('lightning-prev', 'Previous item', 'left', 'outline') : ''}${run.lightning.index < run.lightning.items.length - 1 ? button('lightning-next', 'Next item', 'right', 'primary') : ''}${button('lightning-finish', 'Finish round', 'check', 'outline')}`
      : `<span data-staged-back${run.staged.award ? ' hidden' : ''}>${button('back-to-board', 'Back without using tile', 'left', 'outline')}</span>${button('staged-finish', 'Finish clue', 'check', 'primary')}`}</div>` : '';
  return `<div class="host-app${hostOptions(game).fitCategories ? ' fit-categories' : ''}" style="${themeStyle(game)};${layoutStyle(game)}">
    <header class="host-header"><div class="host-title"><h1>${esc(heading)}</h1>${page ? `<span class="host-mode">${esc(page.title)}</span>` : ''}</div><div class="top-actions">${saveState(ui)}${button('toggle-fullscreen', '', 'expand', 'square', '', 'Toggle full screen')}${button('exit-host', 'Exit to editor', '', 'outline')}</div></header>
    <main class="host-workspace${isFinalScores ? ' showing-final-scores' : isStaged || isLightning || isPin || isDraft || lobby || tieBreak || run.enteringFinalWagers ? ' showing-lightning' : slide ? ' showing-slide' : ' showing-board'}" tabindex="-1" aria-keyshortcuts="H S B Q U T R L${round ? ' J' : ''}">
      ${results || (tieBreak ? tiebreakStage(run) : run.enteringFinalWagers ? finalWagerEntry(run) : staged || bonus || (isLightning ? lightningHost(project, run) : lobby ? `${roundLobby(project, run, { unavailable: roundUnavailable })}${scoreboard(project, run)}` : `${stage}${dailyAwaiting ? dailyResult(run) : ''}
      ${scoreboard(game, run, ui.scoreVisibility ?? !slide)}
      ${nextRound && round?.kind === 'board' && !slide ? nextControl() : ''}
      ${dailyPending ? '' : `<div class="host-footer" aria-label="${slide ? 'Slide controls' : 'Game controls'}">
        ${slide ? `<div class="host-leading">${button('back-to-board', 'Back to board', 'left', 'outline', '', 'Back to board without using this clue (B)')}${slide.media.some(item => item.kind === 'video') && !dailyAwaiting ? button('advance-slide', next ? 'Continue' : clickLabel, 'right', 'outline') : ''}${run.clock && page?.id !== 'answer' ? button('clock-reset', 'Reset timer', 'reset', 'quiet') : ''}</div>` : ''}
        <div class="host-actions">${!slide && game.extras.intro ? button('host-extra', 'Title', 'slide', 'quiet', 'intro') : ''}${!slide && game.extras.rules ? button('host-extra', 'Rules', 'slide', 'quiet', 'rules') : ''}
        ${!round && lightningAvailable(project, run) ? button('lightning-start', 'Lightning round', 'play', 'outline') : ''}${!round && pinAvailable(project, run) ? button('pin-start', 'Pin the answer', 'play', 'outline') : ''}${!round && draftAvailable(project, run) ? button('draft-start', 'Draft round', 'play', 'outline') : ''}${!run.dailyDouble && run.players.length ? button('quick-toggle', 'Quick score', 'score', 'quiet', '', 'Open quick scoring (Q)') : ''}
        ${run.adjustments.length ? button('undo-score', 'Undo score', 'undo', 'quiet') : ''}${!slide && usedClues.length ? button('restore-picker', 'Restore tile', 'reset', 'quiet') : ''}${run.players.length ? button('open-scores', 'Update scores', 'score', 'outline') : ''}</div>
      </div>`}${ui.quickScores && !run.dailyDouble && run.players.length ? quickScoreDock(game, run) : ''}`))}
    </main>
    ${ui.modal === 'confirm' ? editorModal(game, ui, {}, null) : ''}${ui.modal === 'restore' ? dialog('Restore a used tile', `<div class="game-library">${usedClues.map(({ key, info: item }) => `<button class="game-link" data-action="restore-tile" data-key="${esc(key)}">${icon('reset')}<span><strong>${esc(item.title)}</strong><small>${esc(item.label)}</small></span></button>`).join('')}</div>`) : ''}
  </div>`;
}

export function scoreDialog(game, run, points, playerId) {
  const colors = gameColors(game);
  const quick = Number.isSafeInteger(points) && points !== 0;
  const players = playerId ? run.players.filter(player => player.id === playerId) : run.players;
  const heading = playerId ? 'Update score' : 'Update scores';
  return `<dialog class="dialog score-dialog" aria-label="${heading}" data-score-dialog="${esc(playerId ?? '')}">
    <form data-form="scores">
      <div class="dialog-heading"><h2>${heading}</h2>${button('close-scores', '', 'close', 'square', '', 'Close score editor')}</div>
      <div class="score-entries">${players.map(player => {
        const id = esc(player.id);
        return `<div class="score-entry" style="--entry-fill:${color(player.color, colors.team)}"><span class="score-entry-name">${teamPicture(player.photo)}<span>${esc(player.name)}</span></span><div class="score-entry-total">
          ${quick ? button('score-subtract', `−${points}`, '', 'negative', player.id, `Subtract ${points} from ${player.name}`) : ''}
          <input type="number" aria-label="${esc(player.name)} score" value="${player.score}" name="total-${id}" step="1" min="${Number.MIN_SAFE_INTEGER}" max="${Number.MAX_SAFE_INTEGER}" required>
          ${quick ? button('score-add', `+${points}`, '', 'positive', player.id, `Add ${points} to ${player.name}`) : ''}</div></div>`;
      }).join('')}</div>
      <div class="dialog-footer">${button('close-scores', 'Cancel', '', 'outline')}<button type="submit" class="button primary">${playerId ? 'Save score' : 'Save scores'}</button></div>
    </form></dialog>`;
}
