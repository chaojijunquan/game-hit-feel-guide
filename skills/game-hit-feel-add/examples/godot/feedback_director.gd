extends Node
## Autoload "Feedback" —— 反馈导演。
## 战斗层只调用：Feedback.hit(Feedback.Tier.HEAVY, { "target": enemy, "point": pos, "dir": dir, "is_primary": true })
## 其余通道（闪白 / 顿帧 / 击退 / 震屏 / 粒子 / 音效 / UI 信号）都在这里按档位分配，上限和开关也集中在这里。
## 依赖：Autoload "HitStop"（hit_stop.gd）；相机挂 shake_camera.gd 并加入 "shake_camera" 组；
##       敌人挂 hit_flash.gd（可选）并实现 apply_knockback(impulse: Vector2)（可选）。
## 输入缓冲见 input_buffer.gd。sim_now 由 _process 累加已被 time_scale 缩放的 delta。
## 缓冲的时钟与窗口单位绑在一起：默认 sim_now（毫秒）+ 120ms 窗口；use_tick_clock() 才一起换成 tick + tick 窗口。
## 不要用 Time.get_ticks_msec()（墙钟）。切场景清缓冲靠当前场景的 tree_exiting，不靠 Autoload 的 _exit_tree。
## 未在真实 Godot 里跑过。

enum Tier { SMALL, MEDIUM, HEAVY, FINISHER }

# 起步值，试玩后再调（见 references/tiers-and-channels.md）
const RECIPE := {
	Tier.SMALL:    { "stop": 0.0,  "trauma": 0.15, "flash": 0, "knock": 0.0,   "sparks": 4 },
	Tier.MEDIUM:   { "stop": 0.05, "trauma": 0.35, "flash": 2, "knock": 120.0, "sparks": 10 },
	Tier.HEAVY:    { "stop": 0.10, "trauma": 0.70, "flash": 2, "knock": 260.0, "sparks": 24 },
	Tier.FINISHER: { "stop": 0.15, "trauma": 0.95, "flash": 3, "knock": 420.0, "sparks": 40 },
}

@export var shake_strength := 1.0       # 设置菜单里的「震屏强度」0..1
@export var reduce_flash := false       # 设置菜单里的「减少闪光」
@export var spark_scene: PackedScene    # 可选：一次性命中粒子（GPUParticles2D one_shot）
@export var sfx := {}                   # 可选：Tier -> AudioStream（建议用 AudioStreamRandomizer 叠低频+高频层）

signal hit_feedback(tier: int, info: Dictionary)   # UI 飘字、手柄震动等订阅这个信号

const _InputBuffer := preload("input_buffer.gd")
var input_buffer = _InputBuffer.new()   # window 默认 120，与 sim_now 同为毫秒

var sim_now := 0
var _sim_accum := 0.0
var _tick_clock := Callable()
var _using_ticks := false
var _ms_window := 120   # 毫秒模式的窗口，tick 时钟失效时恢复它
var _watched_scene: Node = null

func _ready() -> void:
	var tree := get_tree()
	if tree != null and not tree.tree_changed.is_connected(_bind_scene_clear):
		tree.tree_changed.connect(_bind_scene_clear)
	_bind_scene_clear()

func _process(delta: float) -> void:
	# delta 已乘 Engine.time_scale。顿帧期间模拟时钟变慢。
	_sim_accum += delta * 1000.0
	sim_now = int(_sim_accum)

## 把缓冲换成 tick 时钟，并同时把窗口换成 tick（60Hz 下 6–9，默认 7）。时钟和单位只在这里一起改。
## clock 返回整数 tick，且只随玩家模拟前进（例如玩家自己的固定步计数）；
## Engine.get_process_frames() 这类渲染帧计数在顿帧期间照常增长，不能用。
## 传玩家节点上的方法（如 player.get_sim_tick），节点被释放后 Callable 失效，导演才能检测到并退回毫秒时钟。
func use_tick_clock(clock: Callable, window_ticks := 7) -> void:
	if not _using_ticks:
		_ms_window = input_buffer.window
	_using_ticks = true
	_tick_clock = clock
	input_buffer.clear()   # 旧时间戳是另一种单位
	input_buffer.window = window_ticks

## 缓冲用的当前时间戳：默认 sim_now（毫秒）；调过 use_tick_clock() 就是 tick 时钟的返回值。
## tick 时钟的目标被释放（is_valid() 为假）时先退回毫秒时钟。未在真实 Godot 里验证。
func buffer_now() -> int:
	if _using_ticks and not _tick_clock.is_valid():
		_drop_tick_clock()
	return int(_tick_clock.call()) if _using_ticks else sim_now

## tick 时钟失效：tick 时间戳和 tick 窗口一起作废，换回毫秒时钟 + 毫秒窗口。
func _drop_tick_clock() -> void:
	_using_ticks = false
	_tick_clock = Callable()
	input_buffer.clear()
	input_buffer.window = _ms_window
	push_warning("Input buffer: tick clock target was freed; cleared the buffer and fell back to sim_now with the ms window.")

## 时间戳一律取 buffer_now()，与窗口同单位；调用方不另传时间。
func press(action: String) -> void:
	input_buffer.press(action, buffer_now())

func consume(legal = null) -> String:
	return input_buffer.consume(buffer_now(), legal)

func _bind_scene_clear() -> void:
	var tree := get_tree()
	if tree == null:
		return
	var scene := tree.current_scene
	if scene == null or scene == _watched_scene:
		return
	if _watched_scene != null and is_instance_valid(_watched_scene) and _watched_scene.tree_exiting.is_connected(_clear_buffer):
		_watched_scene.tree_exiting.disconnect(_clear_buffer)
	_watched_scene = scene
	if not scene.tree_exiting.is_connected(_clear_buffer):
		scene.tree_exiting.connect(_clear_buffer)

func _clear_buffer() -> void:
	input_buffer.clear()

func _exit_tree() -> void:
	# Autoload 切场景不会离开树。这里只在导演被移出树时清缓冲。
	input_buffer.clear()

func hit(tier: int, info: Dictionary) -> void:
	var r: Dictionary = RECIPE[tier]
	var target = info.get("target")
	var point: Vector2 = info.get("point", Vector2.ZERO)

	# 视觉：闪白
	if r["flash"] > 0 and target != null and target.has_method("hit_flash"):
		target.set("reduce_flash", reduce_flash)
		target.hit_flash(r["flash"])

	# 时间 + 物理：顿帧结束后才击退；AOE 只让主目标触发顿帧
	if r["stop"] > 0.0 and info.get("is_primary", true):
		_freeze_then_knock(r, info)
	else:
		_knock(r, info)

	# 镜头：trauma 叠加，强度由玩家设置缩放
	for cam in get_tree().get_nodes_in_group("shake_camera"):
		cam.strength = shake_strength
		cam.add_trauma(r["trauma"])

	# 粒子
	if spark_scene != null and r["sparks"] > 0:
		var p := spark_scene.instantiate() as Node2D
		if p != null:
			p.global_position = point
			get_tree().current_scene.add_child(p)

	# 音频
	if sfx.has(tier):
		var a := AudioStreamPlayer2D.new()
		a.stream = sfx[tier]
		a.global_position = point
		get_tree().current_scene.add_child(a)
		a.play()
		a.finished.connect(a.queue_free)

	hit_feedback.emit(tier, info)

func _freeze_then_knock(r: Dictionary, info: Dictionary) -> void:
	await HitStop.freeze(r["stop"])
	_knock(r, info)

func _knock(r: Dictionary, info: Dictionary) -> void:
	var target = info.get("target")
	if r["knock"] > 0.0 and target != null and target.has_method("apply_knockback"):
		target.apply_knockback(info.get("dir", Vector2.RIGHT) * r["knock"])
