import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const court = path.join(root, 'src/ui/assets/court');
const manifestPath = path.join(court, 'media-manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

const additions = [
  ['cause-tree-ink.webp', 'Approved image_gen woodcut tree, light-theme ink tint; black background keyed to alpha, resized and encoded for embedded delivery.'],
  ['cause-tree-silver.webp', 'Approved image_gen woodcut tree, dark-theme silver tint; black background keyed to alpha, resized and encoded for embedded delivery.'],
  ['cause-fruit.webp', 'Approved image_gen woodcut fruit; authored with alpha, resized and encoded for embedded delivery.'],
];

const existing = new Set(manifest.assets.map((a) => a.id));
for (const [name, provenance] of additions) {
  const bytes = await readFile(path.join(court, name));
  const entry = {
    id: name.replace('.webp', ''),
    kind: 'image',
    source: { type: 'local', path: name },
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    preload: 'on-demand',
    lifetime: 'card',
    fallbackAssetId: null,
    provenance,
  };
  if (existing.has(entry.id)) {
    const i = manifest.assets.findIndex((a) => a.id === entry.id);
    manifest.assets[i] = entry;
  } else {
    manifest.assets.push(entry);
  }
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.info(JSON.stringify(manifest.assets.map((a) => [a.id, a.bytes]), null, 0));
