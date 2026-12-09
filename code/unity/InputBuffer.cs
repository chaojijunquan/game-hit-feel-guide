using System.Collections.Generic;

/// <summary>
/// Press / Consume / Clear。过期按玩家模拟时钟判，不用墙钟。毫秒窗口默认 120。
/// UseTicks() 把毫秒换成 tick：60Hz 下 100–150ms 约 6–9 tick，默认 120ms 约 7 tick。
/// 不要把 120 直接当成 tick，那是约 2 秒。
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

    public void UseTicks(int windowMs = 120)
    {
        Window = System.Math.Max(1, (int)System.Math.Round(windowMs * 60.0 / 1000.0));
    }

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
