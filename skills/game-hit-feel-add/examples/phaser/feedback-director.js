// Phaser 3.60+ / 4.x 反馈导演（核对日期 2026-12-09）：战斗层只调用 director.hit('heavy', { target, x, y, dirX })
// 闪白：有 setTintMode 时 setTint(0xffffff) + setTintMode(FILL)；取不到 FILL 常量就退回 setTintFill。Phaser 4 的 setTintFill 是空方法。
// 依赖同目录 feel.js（HitStop / TraumaShake）与 input-buffer.js。Node 下用假对象测过；未在真实 Phaser 画面里跑过。
import { HitStop, TraumaShake } from './feel.js';
import { InputBuffer } from './input-buffer.js';

function resolveFillMode(explicit) {
  if (explicit !== undefined && explicit !== null) return explicit;
  const fill = globalThis.Phaser?.TintModes?.FILL;
  return fill === undefined ? undefined : fill;
}

// 有 setTintMode 走填充色模式；没有，或调用方和 Phaser.TintModes 都没给 FILL 常量，则 setTintFill（3.60+）。
function applyFillTint(target, explicit) {
  if (typeof target.setTintMode === 'function' && typeof target.setTint === 'function') {
    const mode = resolveFillMode(explicit);
    if (mode !== undefined) {
      target.setTint(0xffffff);
      target.setTintMode(mode);
      return true;
    }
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
   * @param {{ camera?: any, sounds?: Record<string, string[]>, sparkTexture?: string, reduceFlash?: boolean, shakeStrength?: number, tintFillMode?: *, bufferWindowMs?: number, bufferPriority?: string[] }} opts
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.hitStop = new HitStop(scene);
    this.shake = new TraumaShake(opts.camera ?? scene.cameras?.main, { strength: opts.shakeStrength ?? 1 });
    this.sounds = opts.sounds ?? {};        // { heavy: ['hit_low', 'hit_crack'] } —— 多个 key 同时播 = 分层
    this.sparkTexture = opts.sparkTexture;  // 可选粒子贴图
    this.reduceFlash = !!opts.reduceFlash;
    this.tintFillMode = opts.tintFillMode;  // Phaser 4 的 TintModes.FILL；不传则读全局 Phaser.TintModes.FILL
    this.inputBuffer = new InputBuffer({
      windowMs: opts.bufferWindowMs ?? 120,
      priority: opts.bufferPriority,
    });
    this._flashTimes = [];
    this._flashId = new WeakMap();
    const clearBuffer = () => this.inputBuffer.clear(); // 切场景。死亡 / 暂停 / 过场由战斗层再 clear()
    scene.events?.once?.('shutdown', clearBuffer);
    scene.events?.once?.('destroy', clearBuffer);
    // 震屏用真实时间衰减：game.loop.delta 不受 scene.time.timeScale 影响
    scene.events?.on?.('postupdate', () => this.shake.update((scene.game?.loop?.delta ?? 16.7) / 1000));
  }

  // simNow：玩家模拟时钟（游戏时间毫秒或 tick），不要传墙钟
  press(action, simNow) {
    this.inputBuffer.press(action, simNow);
  }

  consume(simNow, legal) {
    return this.inputBuffer.consume(simNow, legal);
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
  // 填充色走 applyFillTint：Phaser 4 用 setTint + setTintMode，3.60+ 用 setTintFill。清除仍是 clearTint。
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
