using System.Collections.Generic;

/// <summary>
/// Press / Consume / Clear。过期按玩家模拟时钟（游戏时间毫秒或整数 tick）判，不用墙钟。
/// 全局 time_scale 顿帧时 now 即游戏时间；只冻参战对象时 now 是玩家本地时钟（顿帧期间不前进）。
/// 出招即消费。死亡、暂停、过场、切场景时 Clear()。
/// 同一 tick 多个合法动作按 Priority 取（下标越小越优先）。legal 为 null 表示全部合法。
/// 未在真实 Unity 里跑过。逻辑与 Phaser input-buffer.js 相同。
/// </summary>
public class InputBuffer
{
    public int WindowMs = 120;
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
        _queue.RemoveAll(entry => now < entry.At || now - entry.At > WindowMs);
        int best = -1;
        int bestRank = int.MaxValue;
        for (int i = 0; i < _queue.Count; i++)
        {
            string action = _queue[i].Action;
            if (legal != null && !legal.Contains(action)) continue;
            int rank = Priority.IndexOf(action);
            if (rank < 0) rank = Priority.Count;
            if (rank < bestRank)
            {
                bestRank = rank;
                best = i;
            }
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
}
