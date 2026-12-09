// 输入缓冲：press / consume / clear。
// 过期按玩家模拟时钟（游戏时间毫秒，或同单位的整数 tick）判，不用墙钟。
// 全局 time_scale 顿帧时 now 就是游戏时间；只冻参战对象时 now 是玩家本地时钟（顿帧期间不前进）。
// 出招即消费。死亡、暂停、过场、切场景时 clear()。
// 同一 tick 多个合法动作按 priority 取（下标越小越优先）。legal 省略表示全部合法。
// 窗口起步 100–150（与 now 同单位）。Node 下测过；未在真实 Phaser 画面里跑过。

export class InputBuffer {
  constructor({ windowMs = 120, priority = ['attack', 'dodge', 'jump'] } = {}) {
    this.windowMs = windowMs;
    this.priority = priority;
    this._queue = [];
  }

  press(action, now) {
    this._queue.push({ action, at: now });
  }

  consume(now, legal = null) {
    this._queue = this._queue.filter((e) => now >= e.at && now - e.at <= this.windowMs);
    let best = -1;
    let bestRank = Infinity;
    for (let i = 0; i < this._queue.length; i++) {
      const action = this._queue[i].action;
      if (legal != null && !legal.includes(action)) continue;
      const rank = this.priority.indexOf(action);
      const scored = rank < 0 ? this.priority.length : rank;
      if (scored < bestRank) {
        bestRank = scored;
        best = i;
      }
    }
    if (best < 0) return null;
    return this._queue.splice(best, 1)[0].action;
  }

  clear() {
    this._queue.length = 0;
  }
}
