export const palettes = {
  Slides: { background: '#ffffff', header: '#f4f0e6', tile: '#ffffff', accent: '#1e1b17', text: '#1e1b17', slide: '#fffefa', line: '#211e19' },
  Classic: { background: '#101c3c', header: '#142951', tile: '#183c83', accent: '#ffdb71', text: '#ffffff', slide: '#142951', line: '#8ea2c9' },
  Midnight: { background: '#1c1535', header: '#392a59', tile: '#593d86', accent: '#f9c1e9', text: '#ffffff', slide: '#392a59', line: '#a997cb' },
  Arcade: { background: '#082828', header: '#144743', tile: '#1c5d56', accent: '#cafa89', text: '#ffffff', slide: '#144743', line: '#80b6a9' },
  Ember: { background: '#321b1c', header: '#662b37', tile: '#8e3843', accent: '#ffdf9a', text: '#ffffff', slide: '#662b37', line: '#cc9398' },
  Paper: { background: '#e8e2d5', header: '#ffffff', tile: '#fbf4df', accent: '#704427', text: '#2a2830', slide: '#ffffff', line: '#7f6853' },
};

export const extraColors = {
  stage: '#eeece6', scoreBar: '#fffefa', scoreLabel: '#f4f0e6',
  team: '#fffefa', scoreText: '#262520', scoreLine: '#c9c3b6',
  hostHeader: '#fffefa', hostFooter: '#fffefa', hostButton: '#fffefa', hostLine: '#c9c3b6',
};

export function parseColor(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^#?([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i);
  if (!match) return null;
  const hex = match[1].toLowerCase();
  return `#${hex.length <= 4 ? [...hex].map(letter => letter.repeat(2)).join('') : hex}`;
}

export function readableInk(fill, backdrop = '#ffffff') {
  const channels = value => (parseColor(value) ?? '#ffffff').slice(1).match(/.{2}/g).map(pair => parseInt(pair, 16) / 255);
  const foreground = channels(fill);
  const background = channels(backdrop);
  const opacity = foreground[3] ?? 1;
  const luminance = [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = foreground[index] * opacity + background[index] * (1 - opacity);
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
  return luminance < 0.179 ? '#ffffff' : '#000000';
}

export function gameColors(game) {
  const theme = game.theme;
  const base = palettes[game.palette] ?? palettes.Classic;
  const colors = Object.fromEntries(Object.entries({ ...base, ...extraColors }).map(([key, value]) => [key, parseColor(theme[key]) ?? value]));
  return {
    ...colors,
    final: parseColor(theme.final) ?? colors.header,
    finalText: parseColor(theme.finalText) ?? colors.text,
    slideText: parseColor(theme.slideText) ?? colors.text,
    stageText: parseColor(theme.stageText) ?? readableInk(colors.stage),
    hostHeaderText: parseColor(theme.hostHeaderText) ?? readableInk(colors.hostHeader),
    hostFooterText: parseColor(theme.hostFooterText) ?? readableInk(colors.hostFooter),
    hostButtonText: parseColor(theme.hostButtonText) ?? readableInk(colors.hostButton),
    covered: parseColor(theme.covered),
  };
}

export const layoutDefaults = {
  headerHeight: 55, rowHeight: 100, finalHeight: 55, scoreHeight: 45,
  headerSize: 100, rowSize: 100, finalSize: 100, scoreSize: 100,
};

export function boardLayout(game) {
  return Object.fromEntries(Object.entries(layoutDefaults).map(([key, fallback]) => {
    const value = game.layout?.[key];
    return [key, Number.isFinite(value) ? Math.min(250, Math.max(25, value)) : fallback];
  }));
}

export const newId = () => crypto.randomUUID();
export const tileKey = (categoryId, rowId) => `${categoryId}:${rowId}`;
export const newCategory = (name = 'New category') => ({ id: newId(), name, color: '' });
export const newRow = (points = 100, kind = 'score') => ({ id: newId(), points, kind });
export const newSlide = (text = '') => ({ text, background: '', color: '', font: 'sans', align: 'center', size: 60, bold: true, media: [] });
export const newClue = () => ({ points: null, question: newSlide(), answer: newSlide() });
export const textBox = (slide) => slide.textBox ?? { x: slide.media.length ? 5 : 7, y: 8, w: slide.media.length ? 43 : 86, h: 84 };
export const primaryText = 'primary';
export const slideTextObject = (slide, id = primaryText) => id === primaryText
  ? (slide?.hidePrimaryText ? undefined : slide)
  : slide?.textBoxes?.find(box => box.id === id);

export function slideTextId(slide, id) {
  if (id && slideTextObject(slide, id)) return id;
  if (slideTextObject(slide, primaryText)) return primaryText;
  return slide?.textBoxes?.[0]?.id ?? null;
}

export function removeSlideTextBox(slide, id) {
  if (!id || !slideTextObject(slide, id)) return false;
  if (id === primaryText) {
    slide.hidePrimaryText = true;
    slide.text = '';
    delete slide.richText;
    delete slide.textBox;
  } else {
    slide.textBoxes = slide.textBoxes.filter(box => box.id !== id);
  }
  return true;
}

export function newTextBox(index) {
  const offset = 4 * (index % 8);
  return { id: newId(), text: '', align: 'left', x: 12 + offset, y: 16 + offset, w: 42, h: 20 };
}

export function moveTextBox({ x, y, w, h }, dx, dy, handle = '') {
  const bound = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));
  if (!handle) return { x: bound(x + dx, 0, 100 - w), y: bound(y + dy, 0, 100 - h), w, h };
  let right = x + w;
  let bottom = y + h;
  if (handle.includes('w')) x = bound(x + dx, 0, right - 6);
  if (handle.includes('n')) y = bound(y + dy, 0, bottom - 6);
  if (handle.includes('e')) right = bound(right + dx, x + 6, 100);
  if (handle.includes('s')) bottom = bound(bottom + dy, y + 6, 100);
  return { x, y, w: right - x, h: bottom - y };
}

export function createGame(title = 'Untitled game') {
  return {
    id: newId(), title, theme: { ...palettes.Slides }, palette: 'Slides',
    categories: Array.from({ length: 5 }, (_, index) => newCategory(`Category ${index + 1}`)),
    rows: [100, 200, 300, 400, 500].map(points => newRow(points)),
    clues: {}, extras: { intro: null, rules: null, final: true },
  };
}

export function getClue(game, key) {
  return game.clues[key] ??= newClue();
}

export const slideName = (slide, fallback) => (typeof slide?.label === 'string' ? slide.label.trim() : '') || fallback;
export const extraSlideName = key => key === 'intro' ? 'Title slide' : 'Rules slide';

export function cluePages(clue) {
  if (!clue) return [];
  const page = (id, slide, defaultTitle) => ({ id, title: slideName(slide, defaultTitle), defaultTitle, slide });
  return [
    page('question', clue.question, 'Clue'),
    ...(clue.slides ?? []).map((slide, index) => page(slide.id, slide, `Slide ${index + 2}`)),
    page('answer', clue.answer, 'Answer'),
  ];
}

export const findClueSlide = (clue, pageId) => cluePages(clue).find(page => page.id === pageId)?.slide;

export function activeCluePage(clue, run) {
  const pages = cluePages(clue);
  const id = run.page ?? (run.revealed ? 'answer' : 'question');
  return pages.find(page => page.id === id) ?? pages[0];
}

export function slideAction(slide, defaultAction = 'next') {
  return slide?.onClick === 'board' || slide?.onClick === 'next' ? slide.onClick : defaultAction;
}

export function nextCluePage(clue, run) {
  const active = activeCluePage(clue, run);
  if (!active || slideAction(active.slide, active.id === 'answer' ? 'board' : 'next') === 'board') return null;
  const pages = cluePages(clue);
  return pages[pages.findIndex(page => page.id === active.id) + 1] ?? null;
}

export function advanceClue(clue, run) {
  if (!run.current) return;
  const active = activeCluePage(clue, run);
  if (run.current === 'final' && active?.id !== 'answer' && active?.slide.onClick === 'board') return cancelClue(run);
  const next = nextCluePage(clue, run) ?? (run.dailyDouble && active?.id !== 'answer' ? { id: 'answer' } : null);
  if (!next) return finishClue(run);
  run.page = next.id;
  run.revealed = next.id === 'answer';
}

export function nextExtraSlide(game, current) {
  return current === 'intro' && game.extras.rules && slideAction(game.extras.intro, 'board') === 'next' ? 'rules' : null;
}

export function tileInfo(game, key) {
  if (!key) return null;
  if (key === 'final' && game.extras.final) return { title: 'Final Jeopardy', label: 'Final', points: null };
  const [categoryId, rowId] = key.split(':');
  const category = game.categories.find(item => item.id === categoryId);
  const row = game.rows.find(item => item.id === rowId);
  if (!category || !row) return null;
  const points = game.clues[key]?.points ?? (row.kind === 'special' ? null : row.points);
  return { title: category.name, label: row.kind === 'special' ? 'Special' : String(points), points };
}

export function createRun(teams) {
  const players = teams.map(team => {
    if (typeof team === 'string') return { id: newId(), name: team, score: 0 };
    return { id: newId(), name: team.name, score: 0, photo: team.photo ?? '', color: team.color ?? '' };
  });
  return { id: newId(), players, used: [], adjustments: [], current: null, revealed: false, slide: null, lastPoints: null };
}

export function lastCluePoints(game, run) {
  const points = run.openPoints ?? run.lastPoints ?? tileInfo(game, run.current)?.points;
  if (Number.isSafeInteger(points)) return points;
  for (let index = run.used.length - 1; index >= 0; index -= 1) {
    const previous = tileInfo(game, run.used[index])?.points;
    if (Number.isSafeInteger(previous)) return previous;
  }
}

export function openClue(run, key, points) {
  if (run.current || run.finalScores || run.used.includes(key) || run.skipped?.includes(key)) return false;
  run.current = key;
  run.page = 'question';
  run.revealed = false;
  run.slide = null;
  run.openPoints = Number.isSafeInteger(points) ? points : null;
  return true;
}

function boardCleared(game, used) {
  return game.categories.every(category => game.rows.every(row => used.has(tileKey(category.id, row.id))));
}

export function finalAvailable(game, run) {
  if (!game.extras.final || !run || run.current || run.slide || run.finalScores) return false;
  const used = new Set([...run.used, ...(run.skipped ?? [])]);
  return !used.has('final') && boardCleared(game, used);
}

export function resumeFinalScores(game, run) {
  if (!game.extras.final || run.current || run.slide || run.finalScores) return false;
  const used = new Set([...run.used, ...(run.skipped ?? [])]);
  if (!used.has('final') || !boardCleared(game, used)) return false;
  run.finalScores = {};
  return true;
}

export function cancelClue(run) {
  if (!run.current && !run.slide) return false;
  delete run.dailyDouble;
  delete run.clock;
  Object.assign(run, { current: null, page: null, revealed: false, slide: null, openPoints: null });
  return true;
}

export function finishClue(run) {
  if (!run.current) return;
  if (!run.used.includes(run.current)) run.used.push(run.current);
  if (Number.isSafeInteger(run.openPoints)) run.lastPoints = run.openPoints;
  if (run.current === 'final') run.finalScores = {};
  cancelClue(run);
}

export function restoreClue(run, key) {
  run.used = run.used.filter(used => used !== key);
  if (run.skipped) run.skipped = run.skipped.filter(skipped => skipped !== key);
}

export function applyScore(run, playerId, value, exact = false) {
  const player = run.players.find(item => item.id === playerId);
  if (!player || !Number.isSafeInteger(value)) return false;
  return applyScores(run, { [playerId]: exact ? value : player.score + value });
}

export function applyScores(run, totals) {
  const entries = Object.entries(totals);
  const players = new Map(run.players.map(player => [player.id, player]));
  if (entries.some(([id, score]) => !players.has(id) || !Number.isSafeInteger(score))) return false;
  const changes = entries.filter(([id, score]) => players.get(id).score !== score);
  if (!changes.length) return false;
  run.adjustments.push({ changes: changes.map(([playerId]) => ({ playerId, previous: players.get(playerId).score })) });
  for (const [id, score] of changes) players.get(id).score = score;
  return true;
}

export function restoreScore(run) {
  const adjustment = run.adjustments.pop();
  if (!adjustment) return false;
  const changes = adjustment.changes ?? [adjustment];
  const players = new Map(run.players.map(player => [player.id, player]));
  for (const { playerId, previous } of changes) {
    const player = players.get(playerId);
    if (player) player.score = previous;
  }
  return changes.some(({ playerId }) => players.has(playerId));
}

export function webUrl(value) {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function videoSource(value) {
  const url = webUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) {
    const id = host === 'youtu.be' ? parts[0] : url.searchParams.get('v') ??
      (['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : null);
    if (!/^[\w-]{11}$/.test(id ?? '')) return null;
    const time = (url.searchParams.get('start') ?? url.searchParams.get('t') ?? '').match(/^(\d+)s?$/)?.[1];
    return { type: 'embed', url: `https://www.youtube-nocookie.com/embed/${id}${time ? `?start=${time}` : ''}` };
  }
  if (['vimeo.com', 'player.vimeo.com'].includes(host)) {
    const id = parts.find(part => /^\d+$/.test(part));
    if (!id) return null;
    const privacy = url.searchParams.get('h') ?? parts[parts.indexOf(id) + 1];
    return { type: 'embed', url: `https://player.vimeo.com/video/${id}${/^[\w-]+$/.test(privacy ?? '') ? `?h=${encodeURIComponent(privacy)}` : ''}` };
  }
  return /\.mp4$/i.test(url.pathname) ? { type: 'video', url: url.href } : null;
}

const sample = [
  ['Around the World', ['This country is home to the city of Kyoto.', 'Which continent has the most countries?', 'Which river runs through Paris?', 'Name the capital of New Zealand.', 'Which country borders both the Atlantic and Indian oceans at their commonly used meeting point?'], ['Japan', 'Africa', 'The Seine', 'Wellington', 'South Africa']],
  ['On Screen', ['What animated film follows a young lion named Simba?', 'What is the name of the cowboy toy in Toy Story?', 'Which film series features a droid called R2-D2?', 'What subject does Indiana Jones teach?', 'What is the name of the fictional kingdom in Black Panther?'], ['The Lion King', 'Woody', 'Star Wars', 'Archaeology', 'Wakanda']],
  ['Science & Space', ['What is the largest planet in our solar system?', 'What gas do humans breathe out in greater concentration than they breathe in?', 'What force keeps planets in orbit around the Sun?', 'Which element has the chemical symbol Fe?', 'What is the point in a planet’s orbit closest to the Sun called?'], ['Jupiter', 'Carbon dioxide', 'Gravity', 'Iron', 'Perihelion']],
  ['Game Night', ['How many sides does a standard die have?', 'Which chess piece moves in an L shape?', 'How many properties make up the dark blue group in classic U.S. Monopoly?', 'In Scrabble, how many points is a blank tile worth?', 'How many spaces are on a standard chessboard?'], ['Six', 'The knight', 'Two', 'Zero', '64']],
  ['In the Kitchen', ['What fruit is the main ingredient in guacamole?', 'What is the main ingredient in hummus?', 'Which herb is the base of traditional pesto alla genovese?', 'What grain is traditionally used in risotto?', 'What French term means having ingredients prepared and arranged before cooking?'], ['Avocado', 'Chickpeas', 'Basil', 'Rice', 'Mise en place']],
];

export function demoGame() {
  const game = createGame('Friday Night Trivia');
  game.categories.forEach((category, column) => {
    const [title, questions, answers] = sample[column];
    category.name = title;
    game.rows.forEach((row, index) => {
      game.clues[tileKey(category.id, row.id)] = {
        points: null, question: newSlide(questions[index]), answer: newSlide(answers[index]),
      };
    });
  });
  game.clues.final = {
    ...newClue(), question: newSlide('This continent lies in all four hemispheres.'), answer: newSlide('Africa'),
  };
  return game;
}
