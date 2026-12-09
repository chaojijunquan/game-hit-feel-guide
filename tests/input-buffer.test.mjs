import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadExample } from './phaser-esm.mjs';

const { InputBuffer } = await loadExample('input-buffer.js');
const { FeedbackDirector } = await loadExample('feedback-director.js');

function withWallClock(run) {
  const realDate = Date.now;
  const perf = globalThis.performance;
  const realPerf = perf?.now?.bind(perf);
  let wall = 1_000_000;
  Date.now = () => wall;
  if (perf) perf.now = () => wall;
  const clock = {
    advance(ms) { wall += ms; },
  };
  try {
    run(clock);
  } finally {
    Date.now = realDate;
    if (perf && realPerf) perf.now = realPerf;
  }
}

test('press at the start of a 150ms finisher freeze fires on the first actionable sim frame', () => {
  withWallClock((clock) => {
    const buffer = new InputBuffer({ windowMs: 120 });
    const sim = 5000;
    buffer.press('attack', sim);
    clock.advance(150);
    assert.equal(buffer.consume(sim + 16, ['attack']), 'attack');
  });
});

test('the same press is consumed only once', () => {
  const buffer = new InputBuffer({ windowMs: 150 });
  buffer.press('attack', 0);
  assert.equal(buffer.consume(16, ['attack']), 'attack');
  assert.equal(buffer.consume(16, ['attack']), null);
});

test('clear() drops every buffered press', () => {
  const buffer = new InputBuffer({ windowMs: 150 });
  buffer.press('attack', 0);
  buffer.press('dodge', 0);
  buffer.clear();
  assert.equal(buffer.consume(0), null);
});

test('a 100ms window expires on the sim clock, not because wall time moved', () => {
  withWallClock((clock) => {
    const buffer = new InputBuffer({ windowMs: 100 });
    buffer.press('attack', 0);
    clock.advance(10);
    assert.equal(buffer.consume(150, ['attack']), null);
  });
});

test('an earlier press beats a later higher-priority press', () => {
  const buffer = new InputBuffer({
    windowMs: 150,
    priority: ['attack', 'dodge', 'jump'],
  });
  buffer.press('jump', 1);
  buffer.press('attack', 5);
  assert.equal(buffer.consume(10, ['jump', 'attack']), 'jump');
});

test('tick unit converts the 120ms default to 6-9 ticks at 60Hz', () => {
  const buffer = new InputBuffer({ unit: 'tick' });
  assert.ok(buffer.window >= 6 && buffer.window <= 9);
  buffer.press('attack', 0);
  assert.equal(buffer.consume(buffer.window, ['attack']), 'attack');
  const late = new InputBuffer({ unit: 'tick' });
  late.press('attack', 0);
  assert.equal(late.consume(10, ['attack']), null);
});

test('director simNow follows scaled delta and is the default buffer clock', () => {
  let onUpdate;
  const scene = {
    time: { timeScale: 1 },
    events: {
      on(name, fn) { if (name === 'update') onUpdate = fn; },
      once() {},
    },
  };
  const director = new FeedbackDirector(scene, { bufferWindowMs: 120 });
  director.press('attack');
  scene.time.timeScale = 0.05;
  onUpdate(1_000_000, 150);
  assert.equal(director.simNow, 7.5);
  assert.equal(director.consume(['attack']), 'attack');
});

test('same tick keeps the action with the earlier fixed priority', () => {
  const buffer = new InputBuffer({
    windowMs: 150,
    priority: ['attack', 'dodge', 'jump'],
  });
  buffer.press('jump', 8);
  buffer.press('dodge', 8);
  buffer.press('attack', 8);
  assert.equal(buffer.consume(8, ['jump', 'dodge', 'attack']), 'attack');
  assert.equal(buffer.consume(8, ['jump', 'dodge']), 'dodge');
});

test('director stores presses and clears them when the scene shuts down', () => {
  const handlers = {};
  const scene = {
    events: {
      on() {},
      once(name, fn) { handlers[name] = fn; },
    },
  };
  const director = new FeedbackDirector(scene, { bufferWindowMs: 120 });
  director.press('attack', 1000);
  assert.equal(director.consume(1016, ['attack']), 'attack');
  director.press('attack', 2000);
  handlers.shutdown();
  assert.equal(director.consume(2016, ['attack']), null);
});
