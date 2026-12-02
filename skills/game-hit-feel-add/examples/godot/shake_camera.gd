extends Camera2D
## trauma 屏幕震动。只写 offset/rotation（视觉），不动碰撞体。
@export var decay := 1.2            # 每真实秒衰减的 trauma
@export var max_offset := Vector2(12, 8)
@export var max_roll := 0.1         # 弧度，约 5.7 度
@export var strength := 1.0         # 玩家设置 0..1（可访问性）
var trauma := 0.0
var _t := 0.0
func _ready() -> void:
	ignore_rotation = false          # 默认 true，不关掉 roll 无效
func add_trauma(amount: float) -> void:
	trauma = clampf(trauma + amount, 0.0, 1.0)
func _process(dt: float) -> void:
	if trauma <= 0.0:
		return
	var real_dt := dt / maxf(Engine.time_scale, 0.0001)
	trauma = maxf(trauma - decay * real_dt, 0.0)
	var s := trauma * trauma * strength
	_t += real_dt * 30.0
	offset = Vector2(max_offset.x * s * sin(_t * 1.7), max_offset.y * s * sin(_t * 2.3))
	rotation = max_roll * s * sin(_t * 1.1)
	if trauma == 0.0:
		offset = Vector2.ZERO
		rotation = 0.0
