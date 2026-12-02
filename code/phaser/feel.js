// HitStop：只有最新一次调用负责恢复；用真实时间(setTimeout)计时，不受 scene.time.timeScale 影响
export class HitStop {
  constructor(scene) { this.scene = scene; this.id = 0; }
  freeze(ms = 70, slow = 0.05) {
    const my = ++this.id, s = this.scene;
    s.time.timeScale = slow;            // Phaser 定时器
    s.tweens.timeScale = slow;          // 补间
    s.anims.globalTimeScale = slow;     // 动画
    s.physics.world.timeScale = 1 / slow; // Arcade：数值越大越慢（2=半速）
    setTimeout(() => {
      if (my !== this.id) return;       // 被新的顿帧接管
      s.time.timeScale = s.tweens.timeScale = s.anims.globalTimeScale = 1;
      s.physics.world.timeScale = 1;
    }, ms);
  }
}
// TraumaShake：每次命中 add，shake = trauma^2，平滑噪声(求和正弦)驱动 scroll 偏移/旋转
export class TraumaShake {
  constructor(cam, { decay = 1.2, maxOffset = 12, maxRoll = 0.1 } = {}) {
    Object.assign(this, { cam, decay, maxOffset, maxRoll, trauma: 0, t: 0, strength: 1 });
  }
  add(a) { this.trauma = Math.min(1, this.trauma + a); }
  // realDt：真实秒（不要用被 timeScale 缩放过的 delta）
  update(realDt) {
    if (this.trauma <= 0) return;
    this.trauma = Math.max(0, this.trauma - this.decay * realDt);
    const s = this.trauma * this.trauma * this.strength;
    this.t += realDt * 30;
    const ox = this.maxOffset * s * Math.sin(this.t * 1.7);
    const oy = this.maxOffset * s * Math.sin(this.t * 2.3);
    const rot = this.maxRoll * s * Math.sin(this.t * 1.1);
    this.cam.setFollowOffset?.(ox, oy);   // 有跟随相机时用 followOffset；否则改 scrollX/Y
    this.cam.setRotation?.(rot);
    if (this.trauma === 0) { this.cam.setFollowOffset?.(0, 0); this.cam.setRotation?.(0); }
  }
}
