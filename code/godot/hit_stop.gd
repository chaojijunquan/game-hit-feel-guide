extends Node
## Autoload "HitStop"。只有最新一次调用负责恢复；定时器用真实时间（第4参数 ignore_time_scale=true）。
var _id := 0
func freeze(duration := 0.07, slow := 0.05) -> void:
	_id += 1
	var my_id := _id
	Engine.time_scale = maxf(slow, 0.02)          # 不要降到 0：物理会出问题
	await get_tree().create_timer(duration, true, false, true).timeout
	if my_id == _id:
		Engine.time_scale = 1.0
