import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const require = createRequire(path.join(root, 'package.json'));
const webpack = require('webpack');
const original = require(path.join(root, 'webpack.config.cjs'));
const output = path.join(import.meta.dirname, 'build');
await mkdir(output, { recursive: true });
const config = { ...original, mode: 'development', devtool: false, entry: { workbench: original.entry.workbench, 'alchemy-preview-tools': path.join(import.meta.dirname, 'alchemy-preview-tools.ts') },
  output: { ...original.output, path: output, clean: false }, optimization: { minimize: false },
  module: { rules: original.module.rules.map(rule => rule.test?.source === '\\.(webp|woff2)$' ? { ...rule, type: 'asset/resource', generator: { filename: 'assets/[name][ext]' } } : rule) },
};
const stats = await new Promise((resolve, reject) => webpack(config, (error, stats) => error ? reject(error) : resolve(stats)));
if (stats.hasErrors()) throw new Error(stats.toString({ all: false, errors: true }));
const compilationFiles = [...new Set([...stats.compilation.fileDependencies].filter(file => file.startsWith(path.join(root, 'src'))))];
const files = {};
for (const file of compilationFiles) if ((await stat(file)).isFile()) files[path.relative(root, file).replaceAll('\\','/')] = createHash('sha256').update(await readFile(file)).digest('hex');
await writeFile(path.join(import.meta.dirname, 'source-receipt.json'), JSON.stringify({
  revision: 'v0.14.41-alchemy-body-settlement-source-candidate', entry: 'src/ui/workbenchPage.ts',
  unchangedModuleSources: ['genealogy'],
  updatedModuleSources: ['timeline','alchemy','biography','settings','ruin'],
  hierarchy: 'host document → workbench shell shadow → module shadow → native dialog top layer',
  files, assets: stats.toJson({ all: false, assets: true }).assets.map(asset => asset.name),
  distUpdated: false, realHostVerified: false, driverAccepted: false,
}, null, 2));
console.log(stats.toString({ all: false, errors: true, warnings: true, assets: true }));
