// Minimum Node.js 22.15: module.registerHooks does not exist before that.
// This repo has no package.json "type": "module". The test command cannot take extra flags,
// so only the Phaser example files below are loaded as ESM.
// Match normalized absolute path prefixes. Do not match a path substring.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = [
  path.resolve(repoRoot, 'skills', 'game-hit-feel-add', 'examples', 'phaser'),
  path.resolve(repoRoot, 'code', 'phaser'),
];

function isExampleScript(filePath) {
  const norm = path.resolve(filePath);
  if (path.extname(norm) !== '.js') return false;
  return roots.some((dir) => norm.startsWith(dir + path.sep));
}

registerHooks({
  load(url, context, nextLoad) {
    let filePath;
    try {
      filePath = fileURLToPath(url);
    } catch {
      return nextLoad(url, context);
    }
    if (!isExampleScript(filePath)) return nextLoad(url, context);
    return { format: 'module', shortCircuit: true, source: readFileSync(filePath) };
  },
});

const ROOT = new URL('../skills/game-hit-feel-add/examples/phaser/', import.meta.url);

export function loadExample(file) {
  return import(new URL(file, ROOT));
}
