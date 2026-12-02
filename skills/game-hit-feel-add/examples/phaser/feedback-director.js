// Phaser 3 反馈导演：战斗层只调用 director.hit('heavy', { target, x, y, dirX })
// 依赖同目录 feel.js（HitStop / TraumaShake）。Node 下用假 scene 测过分支逻辑；接入真实项目前请在你的 Phaser 版本里跑一遍。
import { HitStop, TraumaShake } from './feel.js';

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
   * @param {{ camera?: any, sounds?: Record<string, string[]>, sparkTexture?: string, reduceFlash?: boolean, shakeStrength?: number }} opts
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.hitStop = new HitStop(scene);
    this.shake = new TraumaShake(opts.camera ?? scene.cameras?.main, { strength: opts.shakeStrength ?? 1 });
    this.sounds = opts.sounds ?? {};        // { heavy: ['hit_low', 'hit_crack'] } —— 多个 key 同时播 = 分层
    this.sparkTexture = opts.sparkTexture;  // 可选粒子贴图
    this.reduceFlash = !!opts.reduceFlash;
    this._flashTimes = [];
    this._flashId = new WeakMap();
    // 震屏用真实时间衰减：game.loop.delta 不受 scene.time.timeScale 影响
    scene.events?.on?.('postupdate', () => this.shake.update((scene.game?.loop?.delta ?? 16.7) / 1000));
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
  flash(target, ms) {
    if (!target || ms <= 0 || !target.setTintFill) return false;
    const now = Date.now();
    this._flashTimes = this._flashTimes.filter((t) => now - t < 1000);
    if (this._flashTimes.length >= (this.reduceFlash ? 2 : 3)) return false;
    this._flashTimes.push(now);
    const id = (this._flashId.get(target) ?? 0) + 1;
    this._flashId.set(target, id);
    target.setTintFill(0xffffff);
    setTimeout(() => { if (this._flashId.get(target) === id) target.clearTint?.(); }, this.reduceFlash ? Math.min(ms, 17) : ms);
    return true;
  }
}
