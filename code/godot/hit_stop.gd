extends Node
## Autoload "HitStop" —— 分级顿帧。
## 1) 用真实时间计时（create_timer 第 4 个参数 ignore_time_scale = true）
## 2) 多次顿帧重叠时，只有最新一次负责恢复 time_scale
## 3) 1 秒内累计顿帧有上限，连击不会被拖成卡顿
## 注意：Engine.time_scale 会让 _process 的 delta 变小，但不会放慢 AudioStreamPlayer，长顿帧要自己处理音频。

@export var max_freeze_per_sec := 0.30   # 秒
@export var enabled := true

var _id := 0
var _log: Array = []   # [{ "t": 秒, "d": 秒 }]

func freeze(duration := 0.07, slow := 0.05) -> float:
	if not enabled or duration <= 0.0:
		return 0.0
	var now := Time.get_ticks_msec() / 1000.0
	_log = _log.filter(func(e): return now - e["t"] < 1.0)
	var used := 0.0
	for e in _log:
		used += e["d"]
	var allowed := minf(duration, maxf(0.0, max_freeze_per_sec - used))
	if allowed < 0.008:
		return 0.0
	_log.append({ "t": now, "d": allowed })
	_id += 1
	var my_id := _id
	Engine.time_scale = maxf(slow, 0.02)          # 不要设成 0
	await get_tree().create_timer(allowed, true, false, true).timeout
	if my_id == _id:
		Engine.time_scale = 1.0
	return allowed

func reset() -> void:
	_id += 1
	Engine.time_scale = 1.0
