// Mechanical delivery optimization only; the approved artwork is not redesigned.
import { createRequire } from 'node:module';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const sharp = require(path.join(process.env.EYON_NODE_DEPENDENCIES, 'sharp'));
const source = path.join(root, 'prototype/eyon-atelier/assets');
const output = path.join(root, 'src/ui/assets/court');
await mkdir(output, { recursive: true });
for (const [input, name, width] of [
  ['palace.png', 'palace-night.webp', 1400],
  ['palace-day.png', 'palace-day.webp', 1400],
  ['court-title.png', 'court-title.webp', 1200],
  ['crest-flat-v2.png', 'crest.webp', 256],
]) {
  await sharp(path.join(source, input)).resize({ width, withoutEnlargement: true })
    .webp({ quality: 88, alphaQuality: 100, effort: 6 }).toFile(path.join(output, name));
}
for (const name of ['OFL-LXGWZhenKai.txt', 'OFL-UnifrakturMaguntia.txt']) {
  await copyFile(path.join(source, name), path.join(output, name));
}
const images = [];
for (const name of ['palace-night.webp', 'palace-day.webp', 'court-title.webp', 'crest.webp']) {
  const bytes = await readFile(path.join(output, name));
  images.push({ id: name.replace('.webp', ''), kind: 'image', source: { type: 'local', path: name },
    bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    preload: 'on-demand', lifetime: 'card', fallbackAssetId: null,
    provenance: 'Approved image_gen prototype; resized and encoded for embedded delivery.' });
}
const fonts = [];
for (const [name, origin] of [['LXGWZhenKaiGB-Regular.woff2', 'LXGWZhenKaiGB-Regular.ttf'], ['UnifrakturMaguntia-Book.woff2', 'UnifrakturMaguntia-Book.ttf']]) {
  const bytes = await readFile(path.join(output, name));
  fonts.push({ name, original: origin, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    policy: 'Full original glyph repertoire; WOFF2 compression, no subsetting; SIL OFL 1.1.' });
}
await writeFile(path.join(output, 'media-manifest.json'), JSON.stringify({ schemaVersion: 1, cardId: 'eyon-history-workbench', assets: images, fonts }, null, 2) + '\n');
console.info(JSON.stringify({ imageBytes: images.reduce((n, a) => n + a.bytes, 0), fonts }, null, 2));
