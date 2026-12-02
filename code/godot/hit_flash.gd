extends Sprite2D
## 受击闪白。配合同目录 hit_flash.gdshader（material 里需要 uniform float flash）。
## - 递增 id：连续命中时，旧的 await 不会提前把新一次闪白关掉
## - 1 秒内最多 3 次闪光（WCAG 2.3.1）；reduce_flash 打开时最多 1 帧、每秒 2 次

@export var reduce_flash := false

var _id := 0
var _recent: Array = []   # 最近 1 秒内的闪光时间戳（毫秒）

func hit_flash(frames := 2) -> void:
	if material == null:
		return
	var now := Time.get_ticks_msec()
	_recent = _recent.filter(func(t): return now - t < 1000)
	if _recent.size() >= (2 if reduce_flash else 3):
		return
	_recent.append(now)
	_id += 1
	var my_id := _id
	material.set_shader_parameter("flash", 1.0)
	for _i in (mini(frames, 1) if reduce_flash else frames):
		await get_tree().process_frame
	if my_id == _id:
		material.set_shader_parameter("flash", 0.0)
