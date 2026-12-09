// Phaser 3.60+ / 4.x 反馈导演（核对日期 2026-12-09）：战斗层只调用 director.hit('heavy', { target, x, y, dirX })
// 闪白：有 setTintMode 时 setTint(0xffffff) + setTintMode(FILL)。拿不到 FILL 就警告一次并返回 false，不调用 setTintFill。
// 没有 setTintMode 才用 setTintFill（3.60+）。Phaser 4 的 setTintFill 是空方法。
// simNow 在 update 里按 delta * time.timeScale 累加。不要把 update(time) 或 Date.now() 当模拟时钟。
// 缓冲的时钟与窗口单位绑在一个配置上：默认 simNow（毫秒）+ bufferWindowMs；传 bufferTickClock 才换成 tick + bufferWindowTicks。
// 在 create() 里建导演。场景 shutdown / destroy 时它清缓冲并摘掉自己挂的监听，重启后新建的导演不会叠加监听。
// 依赖同目录 feel.js（HitStop / TraumaShake）与 input-buffer.js。Node 下用假对象测过；未在真实 Phaser 画面里跑过。
import { HitStop, TraumaShake } from './feel.js';
import { InputBuffer, msToTicks } from './input-buffer.js';

let warnedMissingFill = false;

function resolveFillMode(explicit) {
  if (explicit !== undefined && explicit !== null) return explicit;
  const fill = globalThis.Phaser?.TintModes?.FILL;
  return fill === undefined ? undefined : fill;
}

function warnMissingFillOnce() {
  if (warnedMissingFill) return;
  warnedMissingFill = true;
  console.warn('Hit flash skipped: TintModes.FILL is missing, so setTintFill was not called.');
}

// 有 setTintMode 却没有 FILL 常量：闪白没生效，返回 false。没有 setTintMode 才走 setTintFill。
function applyFillTint(target, explicit) {
  if (typeof target.setTintMode === 'function') {
    const mode = resolveFillMode(explicit);
    if (mode === undefined) {
      warnMissingFillOnce();
      return false;
    }
    if (typeof target.setTint !== 'function') return false;
    target.setTint(0xffffff);
    target.setTintMode(mode);
    return true;
  }
  if (typeof target.setTintFill === 'function') {
    target.setTintFill(0xffffff);
    return true;
  }
  return false;
}

// 起步值，试玩后再调
export const TIERS = {
  small:    { stopMs: 0,   trauma: 0.15, flashMs: 0,  knock: 0,   sparks: 4 },
  medium:   { stopMs: 50,  trauma: 0.35, flashMs: 33, knock: 120, sparks: 10 },
  heavy:    { stopMs: 100, trauma: 0.7,  flashMs: 33, knock: 260, sparks: 24 },
  finisher: { stopMs: 150, trauma: 0.95, flashMs: 50, knock: 420, sparks: 40 },
};

export class FeedbackDirector {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ camera?: any, sounds?: Record<string, string[]>, sparkTexture?: string, reduceFlash?: boolean, shakeStrength?: number, tintFillMode?: *, bufferWindowMs?: number, bufferTickClock?: () => number, bufferWindowTicks?: number, bufferPriority?: string[] }} opts
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.hitStop = new HitStop(scene);
    this.shake = new TraumaShake(opts.camera ?? scene.cameras?.main, { strength: opts.shakeStrength ?? 1 });
    this.sounds = opts.sounds ?? {};        // { heavy: ['hit_low', 'hit_crack'] } —— 多个 key 同时播 = 分层
    this.sparkTexture = opts.sparkTexture;  // 可选粒子贴图
    this.reduceFlash = !!opts.reduceFlash;
    this.tintFillMode = opts.tintFillMode;  // Phaser 4 传 Phaser.TintModes?.FILL；不传则尝试全局 Phaser.TintModes?.FILL
    this.simNow = 0;                        // 缩放后的模拟时钟（毫秒）。顿帧降低 timeScale 时它跟着变慢
    // 缓冲的时钟和窗口单位只在这里一起定，不能各设各的：
    //   默认：时钟 = simNow（毫秒），窗口 = bufferWindowMs（默认 120，建议 100–150）
    //   传 bufferTickClock（返回整数 tick 的函数）：时钟 = 它，窗口 = bufferWindowTicks（默认 7，60Hz 下 6–9）
    //   tick 时钟要只随玩家模拟前进（例如按缩放后时间推进的固定步计数），不能用 game.loop.frame 这类渲染帧计数。
    //   tick 时钟返回的不是有限数（来源对象没了）时：清队，退回 simNow + bufferWindowMs，两者仍配套。
    this._windowMs = opts.bufferWindowMs ?? 120;
    this._tickClock = typeof opts.bufferTickClock === 'function' ? opts.bufferTickClock : null;
    this.inputBuffer = new InputBuffer({
      window: this._tickClock ? (opts.bufferWindowTicks ?? msToTicks(120)) : this._windowMs,
      priority: opts.bufferPriority,
    });
    this._flashTimes = [];
    this._flashId = new WeakMap();
    // 忽略 update 的 time（墙钟）。delta 再乘当前 timeScale，才是顿帧规则下的模拟时钟。
    this._onUpdate = (_time, delta = 0) => {
      this.simNow += delta * (scene.time?.timeScale ?? 1);
    };
    // 震屏用真实时间衰减：game.loop.delta 不受 scene.time.timeScale 影响
    this._onPostUpdate = () => this.shake.update((scene.game?.loop?.delta ?? 16.7) / 1000);
    this._onSceneEnd = () => this._detach();
    scene.events?.on?.('update', this._onUpdate);
    scene.events?.on?.('postupdate', this._onPostUpdate);
    scene.events?.once?.('shutdown', this._onSceneEnd);
    scene.events?.once?.('destroy', this._onSceneEnd);
  }

  // 场景 shutdown（含 restart）/ destroy：清缓冲，摘掉本导演挂的全部监听。死亡 / 暂停 / 过场由战斗层再 clear()。
  _detach() {
    this.inputBuffer.clear();
    const events = this.scene.events;
    events?.off?.('update', this._onUpdate);
    events?.off?.('postupdate', this._onPostUpdate);
    events?.off?.('shutdown', this._onSceneEnd);
    events?.off?.('destroy', this._onSceneEnd);
  }

  // 缓冲用的当前时间戳：默认 simNow（毫秒）；传了 bufferTickClock 就是它返回的 tick。
  get bufferNow() {
    if (!this._tickClock) return this.simNow;
    const tick = this._tickClock();
    if (Number.isFinite(tick)) return tick;
    this._dropTickClock();
    return this.simNow;
  }

  // tick 时钟失效：tick 时间戳和 tick 窗口一起作废，换回毫秒时钟 + 毫秒窗口。
  _dropTickClock() {
    console.warn('Input buffer: tick clock returned a non-number; cleared the buffer and fell back to simNow with the ms window.');
    this._tickClock = null;
    this.inputBuffer.clear();
    this.inputBuffer.window = this._windowMs;
  }

  // 时间戳一律取 bufferNow，与窗口同单位。调用方不再另传时间。
  press(action) {
    if (arguments.length > 1) throw new TypeError('press(action): the timestamp comes from the director clock');
    this.inputBuffer.press(action, this.bufferNow);
  }

  consume(legal = null) {
    if (legal != null && !Array.isArray(legal)) throw new TypeError('consume(legal): pass only the legal action list');
    return this.inputBuffer.consume(this.bufferNow, legal);
  }

  hit(tierName, { target, x = 0, y = 0, dirX = 1, primary = true } = {}) {
    const r = TIERS[tierName];
    if (!r) throw new Error(`unknown tier ${tierName}`);

    this.flash(target, r.flashMs);

    // 顿帧只给主目标；结束后才击退
    const stopped = primary && r.stopMs > 0 ? this.hitStop.freeze(r.stopMs) : 0;
    const knock = () => target?.body?.setVelocityX?.(dirX * r.knock);
    if (r.knock > 0) { if (stopped > 0) setTimeout(knock, stopped); else knock(); }

    this.shake.add(r.trauma);

    if (this.sparkTexture && r.sparks > 0 && this.scene.add?.particles) {
      const em = this.scene.add.particles(x, y, this.sparkTexture, { speed: { min: 80, max: 260 }, lifespan: 260, scale: { start: 1, end: 0 }, emitting: false });
      em.explode(r.sparks);
      setTimeout(() => em.destroy(), 600);
    }

    for (const key of this.sounds[tierName] ?? []) this.scene.sound?.play?.(key);
    return { stopped };
  }

  // 闪白：真实时间计时 + 每个目标单独的重入 id；任意 1 秒最多 3 次（减闪模式 2 次、最长 1 帧）
  // 填充色走 applyFillTint：Phaser 4 用 setTint + setTintMode；拿不到 FILL 则失败。3.60+ 且没有 setTintMode 才用 setTintFill。清除仍是 clearTint。
  flash(target, ms) {
    if (!target || ms <= 0) return false;
    const now = Date.now();
    this._flashTimes = this._flashTimes.filter((t) => now - t < 1000);
    if (this._flashTimes.length >= (this.reduceFlash ? 2 : 3)) return false;
    if (!applyFillTint(target, this.tintFillMode)) return false;
    this._flashTimes.push(now);
    const id = (this._flashId.get(target) ?? 0) + 1;
    this._flashId.set(target, id);
    setTimeout(() => { if (this._flashId.get(target) === id) target.clearTint?.(); }, this.reduceFlash ? Math.min(ms, 17) : ms);
    return true;
  }
}
