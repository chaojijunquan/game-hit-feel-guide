// The Phaser examples are ESM, and this repo has no package.json "type": "module".
// Node's test command cannot take extra flags, so force those files to load as modules.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, context, nextLoad) {
    let path;
    try {
      path = fileURLToPath(url);
    } catch {
      return nextLoad(url, context);
    }
    const norm = path.replaceAll('\\', '/');
    if (norm.includes('/examples/phaser/') && norm.endsWith('.js')) {
      return { format: 'module', shortCircuit: true, source: readFileSync(path) };
    }
    return nextLoad(url, context);
  },
});

const ROOT = new URL('../skills/game-hit-feel-add/examples/phaser/', import.meta.url);

export function loadExample(file) {
  return import(new URL(file, ROOT));
}
