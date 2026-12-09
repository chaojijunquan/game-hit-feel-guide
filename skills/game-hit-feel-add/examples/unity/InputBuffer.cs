using System.Collections.Generic;

/// <summary>
/// Press / Consume / Clear。过期按玩家模拟时钟判，不用墙钟。Window 与 now 同单位：
/// now 是毫秒就填毫秒（默认 120），now 是 tick 就填 tick（60Hz 下 100–150ms 约 6–9 tick，默认 7）。
/// 不要把 120 直接当成 tick，那是约 2 秒。经 HitFeelDirector 用时由导演的 UseTickClock 一起设，不要单独改 Window。
/// 先按按键时间（先到先出）；同一时间戳再按 Priority。legal 为 null 表示全部合法。
/// 未在真实 Unity 里跑过。逻辑与 Phaser input-buffer.js 相同。
/// </summary>
public class InputBuffer
{
    public int Window = 120;
    public List<string> Priority = new List<string> { "attack", "dodge", "jump" };

    private struct Stamp
    {
        public string Action;
        public int At;
    }

    private readonly List<Stamp> _queue = new List<Stamp>();

    public void Press(string action, int now)
    {
        _queue.Add(new Stamp { Action = action, At = now });
    }

    public string Consume(int now, IList<string> legal = null)
    {
        _queue.RemoveAll(entry => now < entry.At || now - entry.At > Window);
        int best = -1;
        for (int i = 0; i < _queue.Count; i++)
        {
            string action = _queue[i].Action;
            if (legal != null && !legal.Contains(action)) continue;
            if (best < 0)
            {
                best = i;
                continue;
            }
            int at = _queue[i].At;
            int bestAt = _queue[best].At;
            if (at < bestAt || (at == bestAt && Rank(action) < Rank(_queue[best].Action)))
                best = i;
        }
        if (best < 0) return null;
        string picked = _queue[best].Action;
        _queue.RemoveAt(best);
        return picked;
    }

    public void Clear()
    {
        _queue.Clear();
    }

    private int Rank(string action)
    {
        int rank = Priority.IndexOf(action);
        return rank < 0 ? Priority.Count : rank;
    }
}
