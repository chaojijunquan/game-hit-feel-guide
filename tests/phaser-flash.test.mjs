import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadExample } from './phaser-esm.mjs';

const { FeedbackDirector } = await loadExample('feedback-director.js');

function scene() {
  return { events: { on() {}, once() {} } };
}

function phaser3Target() {
  const state = { color: null };
  return {
    state,
    setTintFill(color) { state.color = color; },
    clearTint() { state.color = null; },
  };
}

function phaser4Target() {
  const state = { color: null, mode: null, fillCalls: 0 };
  return {
    state,
    setTintFill() { state.fillCalls += 1; },
    setTint(color) { state.color = color; return this; },
    setTintMode(mode) { state.mode = mode; return this; },
    clearTint() { state.color = null; state.mode = null; },
  };
}

test('Phaser 3.60 setTintFill sets the fill color and clearTint resets it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const target = phaser3Target();
  const director = new FeedbackDirector(scene());
  assert.equal(director.flash(target, 40), true);
  assert.equal(target.state.color, 0xffffff);
  t.mock.timers.tick(40);
  assert.equal(target.state.color, null);
});

test('Phaser 4 setTintMode sets the fill color when setTintFill is a no-op', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const FILL = { id: 'FILL' };
  const previous = globalThis.Phaser;
  globalThis.Phaser = { TintModes: { FILL } };
  try {
    const target = phaser4Target();
    const director = new FeedbackDirector(scene());
    assert.equal(director.flash(target, 40), true);
    assert.equal(target.state.color, 0xffffff);
    assert.equal(target.state.mode, FILL);
    assert.equal(target.state.fillCalls, 0);
    t.mock.timers.tick(40);
    assert.equal(target.state.color, null);
    assert.equal(target.state.mode, null);
  } finally {
    if (previous === undefined) delete globalThis.Phaser;
    else globalThis.Phaser = previous;
  }
});

test('caller-supplied fill mode is used when Phaser.TintModes is missing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const FILL = 7;
  const previous = globalThis.Phaser;
  delete globalThis.Phaser;
  try {
    const target = phaser4Target();
    const director = new FeedbackDirector(scene(), { tintFillMode: FILL });
    assert.equal(director.flash(target, 30), true);
    assert.equal(target.state.color, 0xffffff);
    assert.equal(target.state.mode, FILL);
    assert.equal(target.state.fillCalls, 0);
    t.mock.timers.tick(30);
    assert.equal(target.state.color, null);
    assert.equal(target.state.mode, null);
  } finally {
    if (previous === undefined) delete globalThis.Phaser;
    else globalThis.Phaser = previous;
  }
});

test('missing fill-mode constant falls back to setTintFill', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = globalThis.Phaser;
  delete globalThis.Phaser;
  const state = { color: null };
  const target = {
    state,
    setTint() { throw new Error('setTint without a fill mode'); },
    setTintMode() { throw new Error('setTintMode without a fill mode'); },
    setTintFill(color) { state.color = color; },
    clearTint() { state.color = null; },
  };
  try {
    const director = new FeedbackDirector(scene());
    assert.equal(director.flash(target, 20), true);
    assert.equal(state.color, 0xffffff);
    t.mock.timers.tick(20);
    assert.equal(state.color, null);
  } finally {
    if (previous === undefined) delete globalThis.Phaser;
    else globalThis.Phaser = previous;
  }
});
