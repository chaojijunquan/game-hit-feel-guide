extends RefCounted
## press / consume / clear。过期按玩家模拟时钟（游戏时间毫秒或整数 tick）判，不用墙钟。
## 全局 time_scale 顿帧时 now 即游戏时间；只冻参战对象时 now 是玩家本地时钟（顿帧期间不前进）。
## 出招即消费。死亡、暂停、过场、切场景时 clear()。同 tick 多个合法动作按 priority 取（越靠前越优先）。
## legal 为 null 表示全部合法。未在真实 Godot 里跑过；逻辑与 Phaser input-buffer.js 相同。

var window_ms := 120
var priority := ["attack", "dodge", "jump"]
var _queue: Array = []

func press(action: String, now: int) -> void:
	_queue.append({"action": action, "at": now})

func consume(now: int, legal = null) -> String:
	var kept: Array = []
	var best_i := -1
	var best_rank := 1 << 30
	var filtering := legal is Array
	for entry in _queue:
		var at := int(entry["at"])
		if now < at or now - at > window_ms:
			continue
		var action := str(entry["action"])
		kept.append(entry)
		if filtering and action not in legal:
			continue
		var rank := priority.find(action)
		if rank < 0:
			rank = priority.size()
		if rank < best_rank:
			best_rank = rank
			best_i = kept.size() - 1
	_queue = kept
	if best_i < 0:
		return ""
	var picked := str(kept[best_i]["action"])
	_queue.remove_at(best_i)
	return picked

func clear() -> void:
	_queue.clear()
