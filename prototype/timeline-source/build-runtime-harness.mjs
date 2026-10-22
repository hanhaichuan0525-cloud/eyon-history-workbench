import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const require = createRequire(path.join(root, 'package.json'));
const webpack = require('webpack'), original = require(path.join(root, 'webpack.config.cjs'));
const output = path.join(import.meta.dirname, 'build'); await mkdir(output, { recursive: true });
const entry = path.join(import.meta.dirname, 'alchemy-runtime-harness.ts');
const stats = await new Promise((resolve, reject) => webpack({ ...original, mode: 'development', devtool: false,
  entry: { 'alchemy-runtime-harness': entry }, output: { ...original.output, path: output, clean: false }, optimization: { minimize: false },
}, (error, stats) => error ? reject(error) : resolve(stats)));
if (stats.hasErrors()) throw new Error(stats.toString({ all: false, errors: true }));
const sourceFiles = {};
for (const file of [...new Set(stats.compilation.fileDependencies)].filter(file => file.startsWith(path.join(root, 'src')) || file === entry)) {
  if ((await stat(file)).isFile()) sourceFiles[path.relative(root, file).replaceAll('\\', '/')] = createHash('sha256').update(await readFile(file)).digest('hex');
}
const bundle = path.join(output, 'alchemy-runtime-harness.js');
await writeFile(path.join(import.meta.dirname, 'runtime-source-receipt.json'), JSON.stringify({
  entry: path.relative(root, entry).replaceAll('\\', '/'), sourceFiles,
  bundleSha256: createHash('sha256').update(await readFile(bundle)).digest('hex'),
  runtime: 'Real AlchemyController, payment/parser/projection, IndexedDB repositories, original ruin entry/host bridge, native-floor binder and maintained UI/client',
  synthetic: ['model responses', 'MVU variables and FP source', 'host runtime'], distUpdated: false, realHostVerified: false, realApiCalled: false,
}, null, 2));
console.log(stats.toString({ all: false, errors: true, warnings: true, assets: true }));
