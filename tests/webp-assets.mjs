import fs from 'node:fs';
export async function load(url, context, next) {
  if (url.endsWith('.webp')) {
    const b64 = fs.readFileSync(new URL(url), 'base64');
    return { format: 'module', shortCircuit: true, source: `export default "data:image/webp;base64,${b64}";` };
  }
  return next(url, context);
}
