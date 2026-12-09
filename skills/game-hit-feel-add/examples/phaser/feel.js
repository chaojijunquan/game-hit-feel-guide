// Phaser / Web 2D 打击感核心组件：HitStop（含全局上限与场景清理）+ TraumaShake（平滑噪声 + 可访问性开关）

export class HitStop {
  constructor(scene, { maxFreezePerSecMs = 300, enabled = true } = {}) {
    this.scene = scene;
    this.maxFreezePerSecMs = maxFreezePerSecMs;
    this.enabled = enabled;
    this.id = 0;
    this._timer = null;
    this._budgetLog = [];

    // 场景销毁/切换时自动复位 timeScale，防止切屏后全局慢放残留；两个监听一起摘掉，重启时不叠加
    this._onShutdown = () => {
      this.reset();
      scene.events?.off?.('shutdown', this._onShutdown);
      scene.events?.off?.('destroy', this._onShutdown);
    };
    scene.events?.once?.('shutdown', this._onShutdown);
    scene.events?.once?.('destroy', this._onShutdown);
  }

  freeze(ms = 70, slow = 0.05) {
    if (!this.enabled || ms <= 0) return 0;
    const now = Date.now();
    this._budgetLog = this._budgetLog.filter((e) => now - e.t < 1000);
    const used = this._budgetLog.reduce((sum, e) => sum + e.ms, 0);
    const allowed = Math.max(0, Math.min(ms, this.maxFreezePerSecMs - used));
    if (allowed < 8) return 0;
    this._budgetLog.push({ t: now, ms: allowed });

    const my = ++this.id;
    const safeSlow = Math.max(slow, 0.02);
    const s = this.scene;
    if (s.time) s.time.timeScale = safeSlow;
    if (s.tweens) s.tweens.timeScale = safeSlow;
    if (s.anims) s.anims.globalTimeScale = safeSlow;
    if (s.physics?.world) s.physics.world.timeScale = 1 / safeSlow; // Arcade：值越大越慢

    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      if (my !== this.id) return; // 已被更新的顿帧接管
      this._restoreScale();
      this._timer = null;
    }, allowed);
    return allowed;
  }

  _restoreScale() {
    const s = this.scene;
    if (!s) return;
    if (s.time) s.time.timeScale = 1;
    if (s.tweens) s.tweens.timeScale = 1;
    if (s.anims) s.anims.globalTimeScale = 1;
    if (s.physics?.world) s.physics.world.timeScale = 1;
  }

  reset() {
    this.id++;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this._restoreScale();
  }
}

export class TraumaShake {
  constructor(cam, { decay = 1.2, maxOffset = 12, maxRoll = 0.1, strength = 1.0 } = {}) {
    Object.assign(this, { cam, decay, maxOffset, maxRoll, strength, trauma: 0, t: 0 });
  }

  add(amount) {
    if (this.strength <= 0) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  // realDt：必须传真实秒数（不要使用被 timeScale 缩放过的 delta）
  update(realDt) {
    if (this.trauma <= 0) return;
    this.trauma = Math.max(0, this.trauma - this.decay * realDt);
    const s = this.trauma * this.trauma * this.strength;
    this.t += realDt * 30;
    const ox = this.maxOffset * s * (0.65 * Math.sin(this.t * 1.7) + 0.35 * Math.sin(this.t * 2.9));
    const oy = this.maxOffset * s * (0.65 * Math.sin(this.t * 2.3) + 0.35 * Math.sin(this.t * 3.7));
    const rot = this.maxRoll * s * Math.sin(this.t * 1.1);
    this.cam?.setFollowOffset?.(ox, oy); // 跟随相机用 followOffset；否则写入 scrollX/Y
    this.cam?.setRotation?.(rot);
    if (this.trauma === 0) {
      this.cam?.setFollowOffset?.(0, 0);
      this.cam?.setRotation?.(0);
    }
  }

  reset() {
    this.trauma = 0;
    this.cam?.setFollowOffset?.(0, 0);
    this.cam?.setRotation?.(0);
  }
}
