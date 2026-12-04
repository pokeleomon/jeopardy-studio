import { getClue, newId, tileInfo, tileKey } from './model.js';

const maxDeckBytes = 64 * 1024 * 1024;
const maxPartBytes = 10 * 1024 * 1024;
const maxXmlBytes = 2 * 1024 * 1024;
const maxSlides = 250;
const decoder = new TextDecoder();
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const presentation = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const relationshipNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const imageTypes = new Map([['png', 'image/png'], ['jpeg', 'image/jpeg'], ['jpg', 'image/jpeg'],
  ['gif', 'image/gif'], ['webp', 'image/webp'], ['avif', 'image/avif']]);

function archiveError() { return new Error('Choose a readable, unencrypted .pptx file.'); }

export async function readPowerPointZip(file) {
  if (!/\.pptx$/i.test(file.name)) throw archiveError();
  if (file.size > maxDeckBytes) throw new Error('Choose a PowerPoint file up to 64 MB.');
  const data = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(data.buffer);
  const u16 = position => view.getUint16(position, true);
  const u32 = position => view.getUint32(position, true);

  let trailer = data.length - 22;
  const first = Math.max(0, trailer - 0xffff);
  while (trailer >= first && (u32(trailer) !== 0x06054b50 || trailer + 22 + u16(trailer + 20) !== data.length)) trailer -= 1;
  if (trailer < first || u16(trailer + 4) !== 0 || u16(trailer + 6) !== 0 || u16(trailer + 8) !== u16(trailer + 10)) throw archiveError();
  const count = u16(trailer + 10);
  const firstEntry = u32(trailer + 16);
  const end = firstEntry + u32(trailer + 12);
  if (count > 12000 || end > trailer) throw archiveError();
  const entries = new Map();
  let position = firstEntry;
  for (let index = 0; index < count; index += 1) {
    if (position + 46 > end || u32(position) !== 0x02014b50) throw archiveError();
    const nameLength = u16(position + 28);
    const next = position + 46 + nameLength + u16(position + 30) + u16(position + 32);
    if (next > end) throw archiveError();
    const name = decoder.decode(data.subarray(position + 46, position + 46 + nameLength));
    entries.set(name, { flags: u16(position + 8), method: u16(position + 10), packed: u32(position + 20),
      size: u32(position + 24), offset: u32(position + 42) });
    position = next;
  }

  async function bytes(name, limit = maxPartBytes) {
    const entry = entries.get(name);
    if (!entry) return null;
    const { flags, method, packed, size, offset } = entry;
    if ((flags & 1) || size > limit || offset + 30 > firstEntry || u32(offset) !== 0x04034b50 || ![0, 8].includes(method)) throw archiveError();
    const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
    if (start + packed > firstEntry) throw archiveError();
    const input = data.subarray(start, start + packed);
    if (method === 0) {
      if (packed !== size) throw archiveError();
      return input;
    }
    const reader = new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const result = new Uint8Array(size);
    let written = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (written + value.length > size) throw archiveError();
        result.set(value, written);
        written += value.length;
      }
      if (written !== size) throw archiveError();
    } catch {
      await reader.cancel().catch(() => {});
      throw archiveError();
    }
    return result;
  }

  return { bytes, text: async name => {
    const part = await bytes(name, maxXmlBytes);
    return part === null ? null : decoder.decode(part);
  } };
}

function packagePath(parent, target) {
  if (!target || /[?#\\]/.test(target)) return null;
  let decoded;
  try { decoded = decodeURIComponent(target); } catch { return null; }
  const source = decoded.startsWith('/') ? decoded : `${parent.slice(0, parent.lastIndexOf('/') + 1)}${decoded}`;
  const path = [];
  for (const section of source.split('/')) {
    if (section === '..') {
      if (!path.length) return null;
      path.pop();
    } else if (section && section !== '.') path.push(section);
  }
  return path.join('/');
}

function parseXml(source, parser) {
  if (!source || /<!DOCTYPE/i.test(source)) throw archiveError();
  const doc = parser.parseFromString(source, 'application/xml');
  if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw archiveError();
  return doc;
}

async function relations(archive, path, parser) {
  const split = path.lastIndexOf('/') + 1;
  const source = await archive.text(`${path.slice(0, split)}_rels/${path.slice(split)}.rels`);
  if (!source) return new Map();
  const doc = parseXml(source, parser);
  return new Map([...doc.getElementsByTagNameNS('*', 'Relationship')]
    .filter(item => item.getAttribute('TargetMode') !== 'External')
    .map(item => [item.getAttribute('Id'), packagePath(path, item.getAttribute('Target'))]));
}

function slideText(doc) {
  return [...doc.getElementsByTagNameNS(drawing, 'p')].map(paragraph => {
    return [...paragraph.getElementsByTagNameNS(drawing, '*')].map(part => {
      if (part.localName === 't') return part.textContent;
      return part.localName === 'br' ? '\n' : '';
    }).join('').trim();
  }).filter(Boolean).join('\n').slice(0, 10000);
}

export async function readPowerPoint(file, parser = new DOMParser()) {
  const zip = await readPowerPointZip(file);
  const path = 'ppt/presentation.xml';
  const doc = parseXml(await zip.text(path), parser);
  const links = await relations(zip, path, parser);
  const ordered = [...doc.getElementsByTagNameNS(presentation, 'sldId')];
  if (!ordered.length) throw new Error('This PowerPoint file has no slides to import.');
  if (ordered.length > maxSlides) throw new Error(`Choose a PowerPoint file with up to ${maxSlides} slides.`);
  const slides = [];
  for (const [index, slide] of ordered.entries()) {
    const slidePath = links.get(slide.getAttributeNS(relationshipNamespace, 'id'));
    if (!slidePath?.startsWith('ppt/slides/')) throw archiveError();
    const slideDoc = parseXml(await zip.text(slidePath), parser);
    const partLinks = await relations(zip, slidePath, parser);
    const images = [...new Set([...slideDoc.getElementsByTagNameNS(drawing, 'blip')].map(blip => {
      return partLinks.get(blip.getAttributeNS(relationshipNamespace, 'embed'));
    }).filter(image => image?.startsWith('ppt/media/') && imageTypes.has(image.split('.').at(-1).toLowerCase())))];
    slides.push({ number: index + 1, text: slideText(slideDoc), images });
  }
  return { name: file.name, slides, imageFile: async path => {
    const bytes = await zip.bytes(path);
    if (!bytes?.length) throw new Error('Couldn’t read an embedded image.');
    return new File([bytes], path.split('/').at(-1), { type: imageTypes.get(path.split('.').at(-1).toLowerCase()) });
  } };
}

export function powerPointDestinations(game) {
  const entries = game.categories.flatMap(category => game.rows.map(row => tileKey(category.id, row.id)));
  if (game.extras.final) entries.push('final');
  return entries;
}

function occupied(slide) {
  return slide && Boolean(slide.text?.trim() || slide.richText?.some(part => part.text?.trim()) ||
    slide.media?.length || slide.textBoxes?.length);
}

export function powerPointPlan(game, slides, assignments = new Map()) {
  const entries = [];
  const destinations = new Set();
  let skipped = 0;
  for (const [index, destination] of assignments) {
    if (!destination) continue;
    const source = slides[index];
    const [key, face] = destination.split('|');
    if (!source || !(source.text || source.images.length) || !tileInfo(game, key) || !['question', 'answer'].includes(face) ||
      destinations.has(destination) || occupied(game.clues[key]?.[face])) {
      skipped += 1;
      continue;
    }
    destinations.add(destination);
    entries.push({ key, face, source });
  }
  return { entries, skipped };
}

export function applyPowerPointPlan(game, plan, uploaded) {
  let changed = 0;
  for (const { key, face, source } of plan.entries) {
    if (!tileInfo(game, key) || occupied(game.clues[key]?.[face])) continue;
    const assets = source.images.map(path => uploaded.get(path)).filter(Boolean);
    if (!source.text && !assets.length) continue;
    const slide = getClue(game, key)[face];
    slide.text = source.text;
    if (source.text) {
      delete slide.hidePrimaryText;
      delete slide.richText;
    }
    for (const [index, asset] of assets.entries()) {
      const columns = Math.min(3, assets.length);
      const rows = Math.ceil(assets.length / columns);
      const area = source.text ? { x: 58, w: 38 } : { x: 6, w: 88 };
      const width = area.w / columns;
      const height = 86 / rows;
      slide.media.push({ id: newId(), kind: 'image', src: asset.src, alt: '', x: area.x + (index % columns) * width,
        y: 7 + Math.floor(index / columns) * height, w: width - 2, h: height - Math.min(2, height / 4) });
    }
    if (assets.length && source.text) slide.textBox = { x: 5, y: 10, w: 48, h: 80 };
    changed += 1;
  }
  return changed;
}
