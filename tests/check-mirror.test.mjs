// Runs tests/check_mirror.py against throwaway fixture trees (passed as its first argument).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./check_mirror.py', import.meta.url));
const PYTHON = [process.env.PYTHON, 'python', 'python3'].filter(Boolean).find((exe) => {
  const r = spawnSync(exe, ['--version'], { encoding: 'utf8' });
  return r.status === 0;
});

function fixture(t, layout) {
  const root = mkdtempSync(path.join(tmpdir(), 'hf-mirror-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [rel, body] of Object.entries(layout)) {
    const file = path.join(root, ...rel.split('/'));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
  }
  return root;
}

function both(engine, file = 'a.txt', body = 'x') {
  return {
    [`code/${engine}/${file}`]: body,
    [`skills/game-hit-feel-add/examples/${engine}/${file}`]: body,
  };
}

function run(root) {
  const r = spawnSync(PYTHON, ['-B', SCRIPT, root], { encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const REQUIRED = { ...both('godot'), ...both('phaser'), ...both('unity') };

test('matching trees, including an extra engine on both sides, pass', { skip: !PYTHON && 'python not found' }, (t) => {
  const r = run(fixture(t, { ...REQUIRED, ...both('bevy') }));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /mirror ok \(4 engines\)/);
});

test('an engine directory on only one side fails', { skip: !PYTHON && 'python not found' }, (t) => {
  const r = run(fixture(t, { ...REQUIRED, 'code/bevy/a.txt': 'x' }));
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /bevy/);
});

test('a differing file inside an extra engine fails', { skip: !PYTHON && 'python not found' }, (t) => {
  const r = run(fixture(t, {
    ...REQUIRED,
    'code/bevy/a.txt': 'x',
    'skills/game-hit-feel-add/examples/bevy/a.txt': 'y',
  }));
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /differ: bevy\/a\.txt/);
});

test('a required engine missing on both sides still fails', { skip: !PYTHON && 'python not found' }, (t) => {
  const r = run(fixture(t, { ...both('godot'), ...both('phaser') }));
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /unity/);
});

test('a required engine that is empty on both sides still fails', { skip: !PYTHON && 'python not found' }, (t) => {
  const root = fixture(t, { ...both('godot'), ...both('phaser') });
  mkdirSync(path.join(root, 'code', 'unity'), { recursive: true });
  mkdirSync(path.join(root, 'skills', 'game-hit-feel-add', 'examples', 'unity'), { recursive: true });
  const r = run(root);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /empty engine on both sides: unity/);
});
