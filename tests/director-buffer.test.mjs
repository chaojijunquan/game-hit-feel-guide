import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadExample } from './phaser-esm.mjs';

const { FeedbackDirector } = await loadExample('feedback-director.js');

const FRAME_MS = 17;
const TICK_MS = 1000 / 60;

// Minimal stand-in for Phaser's scene.sys.events (eventemitter3): on / once / off / emit / listenerCount.
class FakeEvents {
  constructor() { this.map = new Map(); }
  _add(name, fn, once) {
    if (!this.map.has(name)) this.map.set(name, []);
    this.map.get(name).push({ fn, once });
    return this;
  }
  on(name, fn) { return this._add(name, fn, false); }
  once(name, fn) { return this._add(name, fn, true); }
  off(name, fn) {
    const list = this.map.get(name);
    if (!list) return this;
    this.map.set(name, list.filter((l) => l.fn !== fn));
    return this;
  }
  emit(name, ...args) {
    const list = [...(this.map.get(name) ?? [])];
    this.map.set(name, (this.map.get(name) ?? []).filter((l) => !l.once));
    for (const l of list) l.fn(...args);
  }
  listenerCount(name) { return (this.map.get(name) ?? []).length; }
  total() {
    let n = 0;
    for (const list of this.map.values()) n += list.length;
    return n;
  }
}

function fakeScene() {
  return {
    events: new FakeEvents(),
    time: { timeScale: 1 },
    tweens: { timeScale: 1 },
    game: { loop: { delta: FRAME_MS } },
    cameras: { main: {} },
  };
}

function target() {
  return { setTintFill() {}, clearTint() {} };
}

// One frame: wall time moves first (HitStop's restore timer may fire), then Phaser emits update.
function frame(t, scene) {
  t.mock.timers.tick(FRAME_MS);
  scene.events.emit('update', Date.now(), FRAME_MS);
}

// Freeze starts, the key is pressed right away, and the game consumes on every actionable frame.
// Returns the first action fired and the frame it fired on, plus the frame the freeze ended on.
function pressAtFinisherStart(t, scene, director, tick = () => {}) {
  director.hit('finisher', { target: target() });
  assert.ok(scene.time.timeScale < 1, 'finisher should start a hit-stop');
  director.press('attack');
  let firstActionable = -1;
  for (let i = 1; i <= 20; i++) {
    frame(t, scene);
    tick();
    if (scene.time.timeScale !== 1) continue;
    if (firstActionable < 0) firstActionable = i;
    const action = director.consume(['attack', 'dodge']);
    if (action) return { action, frame: i, firstActionable };
  }
  return { action: null, frame: -1, firstActionable };
}

test('default ms clock: a press at the start of a 150ms finisher freeze fires on the first actionable frame', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scene = fakeScene();
  const director = new FeedbackDirector(scene);
  assert.equal(director.inputBuffer.window, 120);
  const r = pressAtFinisherStart(t, scene, director);
  assert.equal(r.action, 'attack');
  assert.equal(r.frame, r.firstActionable);
  assert.ok(r.frame >= Math.ceil(150 / FRAME_MS), 'must not fire before the freeze ends');
});

test('tick clock: the same press fires on the first actionable frame and the window is counted in ticks', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scene = fakeScene();
  // Fixed-step counter the game advances with scaled time, so it barely moves during the freeze.
  let scaledMs = 0;
  let tick = 0;
  const director = new FeedbackDirector(scene, { bufferTickClock: () => tick });
  assert.ok(director.inputBuffer.window >= 6 && director.inputBuffer.window <= 9);
  const r = pressAtFinisherStart(t, scene, director, () => {
    scaledMs += FRAME_MS * scene.time.timeScale;
    tick = Math.floor(scaledMs / TICK_MS);
  });
  assert.equal(r.action, 'attack');
  assert.equal(r.frame, r.firstActionable);

  // The window really is ticks: window + 1 ticks later the press is gone, whatever simNow says.
  const w = director.inputBuffer.window;
  director.press('dodge');
  tick += w + 1;
  assert.equal(director.consume(['attack', 'dodge']), null);
  director.press('dodge');
  tick += w;
  assert.equal(director.consume(['attack', 'dodge']), 'dodge');
});

test('a tick clock that stops returning numbers is dropped: queue cleared, back to simNow + the ms window', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const warnings = [];
  const realWarn = console.warn;
  console.warn = (...args) => { warnings.push(args); };
  try {
    for (const [opts, msWindow] of [[{}, 120], [{ bufferWindowMs: 150 }, 150]]) {
      const scene = fakeScene();
      let owner = { tick: 0 };
      const director = new FeedbackDirector(scene, { ...opts, bufferTickClock: () => owner?.tick });
      assert.ok(director.inputBuffer.window >= 6 && director.inputBuffer.window <= 9);
      director.press('attack');
      owner = null; // whatever owned the tick counter is gone
      director.press('dodge');
      assert.deepEqual(director.inputBuffer._queue.map((e) => e.action), ['dodge'], 'tick-stamped presses are cleared');
      assert.equal(director.inputBuffer.window, msWindow);
      frame(t, scene);
      frame(t, scene);
      assert.equal(director.consume(['attack', 'dodge']), 'dodge');
      assert.equal(director.consume(['attack', 'dodge']), null);
    }
    assert.equal(warnings.length, 2);
  } finally {
    console.warn = realWarn;
  }
});

test('the director ms clock always keeps an ms window (unit cannot be switched on its own)', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scene = fakeScene();
  const director = new FeedbackDirector(scene, { bufferUnit: 'tick' });
  assert.equal(director.inputBuffer.window, 120);
  director.press('attack');
  frame(t, scene);
  frame(t, scene);
  assert.equal(director.consume(['attack']), 'attack');
});

test('scene restart does not pile up update / postupdate / lifecycle listeners', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scene = fakeScene();
  const first = new FeedbackDirector(scene);
  const counts = () => ({
    update: scene.events.listenerCount('update'),
    postupdate: scene.events.listenerCount('postupdate'),
    shutdown: scene.events.listenerCount('shutdown'),
    destroy: scene.events.listenerCount('destroy'),
    total: scene.events.total(),
  });
  const baseline = counts();
  assert.equal(baseline.update, 1);
  assert.equal(baseline.postupdate, 1);

  scene.events.emit('shutdown');
  const second = new FeedbackDirector(scene); // create() runs again on restart
  assert.deepEqual(counts(), baseline);

  scene.events.emit('shutdown');
  new FeedbackDirector(scene);
  assert.deepEqual(counts(), baseline);

  // Directors from earlier runs no longer tick.
  const before = [first.simNow, second.simNow];
  frame(t, scene);
  assert.deepEqual([first.simNow, second.simNow], before);
});

test('scene shutdown clears buffered presses', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scene = fakeScene();
  const director = new FeedbackDirector(scene);
  director.press('attack');
  frame(t, scene);
  assert.equal(director.consume(['attack']), 'attack');
  director.press('attack');
  scene.events.emit('shutdown');
  assert.equal(director.consume(['attack']), null);
});
