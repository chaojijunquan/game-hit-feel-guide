// 输入缓冲：press / consume / clear。
// 过期按玩家模拟时钟判，不用墙钟。毫秒窗口默认 120（100–150 的中间）。
// 若 now 是整数 tick：传 unit:'tick' 或 windowTicks。60Hz 下 100–150ms 约 6–9 tick；
// unit:'tick' 会把默认 120ms 换成约 7 tick。不要把 120 直接当成 tick，那是约 2 秒。
// 全局 time_scale 顿帧时 now 是被放慢的游戏时间；只冻参战对象时 now 是玩家本地时钟。
// 出招即消费。死亡、暂停、过场，以及切场景入口，调用 clear()。
// 先按按键时间（先到先出）；同一时间戳再按 priority（下标越小越优先）。legal 省略表示全部合法。
// Node 下测过；未在真实 Phaser 画面里跑过。

export function msToTicks(ms, hz = 60) {
  return Math.max(1, Math.round((ms * hz) / 1000));
}

export class InputBuffer {
  constructor({ windowMs = 120, unit = 'ms', windowTicks = null, priority = ['attack', 'dodge', 'jump'] } = {}) {
    this.priority = priority;
    this._queue = [];
    if (windowTicks != null) this.window = windowTicks;
    else if (unit === 'tick') this.window = msToTicks(windowMs);
    else this.window = windowMs;
  }

  press(action, now) {
    this._queue.push({ action, at: now });
  }

  _rank(action) {
    const rank = this.priority.indexOf(action);
    return rank < 0 ? this.priority.length : rank;
  }

  consume(now, legal = null) {
    this._queue = this._queue.filter((e) => now >= e.at && now - e.at <= this.window);
    let best = -1;
    for (let i = 0; i < this._queue.length; i++) {
      const entry = this._queue[i];
      if (legal != null && !legal.includes(entry.action)) continue;
      if (best < 0) {
        best = i;
        continue;
      }
      const prev = this._queue[best];
      const earlier = entry.at < prev.at;
      const tie = entry.at === prev.at && this._rank(entry.action) < this._rank(prev.action);
      if (earlier || tie) best = i;
    }
    if (best < 0) return null;
    return this._queue.splice(best, 1)[0].action;
  }

  clear() {
    this._queue.length = 0;
  }
}
