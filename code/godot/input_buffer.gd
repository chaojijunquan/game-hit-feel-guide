extends RefCounted
## press / consume / clear。过期按玩家模拟时钟判，不用墙钟。window 与 now 同单位：
## now 是毫秒就填毫秒（默认 120），now 是 tick 就填 tick（60Hz 下 100–150ms 约 6–9 tick，默认 7）。
## 不要把 120 直接当成 tick，那是约 2 秒。经 Feedback 用时由导演的 use_tick_clock() 一起设，不要单独改 window。
## 先按按键时间（先到先出）；同一时间戳再按 priority。legal 为 null 表示全部合法。
## 未在真实 Godot 里跑过；逻辑与 Phaser input-buffer.js 相同。

var window := 120
var priority := ["attack", "dodge", "jump"]
var _queue: Array = []

func press(action: String, now: int) -> void:
	_queue.append({"action": action, "at": now})

func _rank(action: String) -> int:
	var rank := priority.find(action)
	return priority.size() if rank < 0 else rank

func consume(now: int, legal = null) -> String:
	var kept: Array = []
	var best_i := -1
	var filtering := legal is Array
	for entry in _queue:
		var at := int(entry["at"])
		if now < at or now - at > window:
			continue
		var action := str(entry["action"])
		kept.append(entry)
		if filtering and action not in legal:
			continue
		var i := kept.size() - 1
		if best_i < 0:
			best_i = i
			continue
		var best_at := int(kept[best_i]["at"])
		if at < best_at or (at == best_at and _rank(action) < _rank(str(kept[best_i]["action"]))):
			best_i = i
	_queue = kept
	if best_i < 0:
		return ""
	var picked := str(kept[best_i]["action"])
	_queue.remove_at(best_i)
	return picked

func clear() -> void:
	_queue.clear()
