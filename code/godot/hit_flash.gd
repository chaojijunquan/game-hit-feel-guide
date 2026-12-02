extends Sprite2D
## 受击闪白：自定义 shader 参数 flash (0..1)，闪 2 帧（60fps≈33ms）后还原。
func hit_flash(frames := 2) -> void:
	material.set_shader_parameter("flash", 1.0)
	for i in frames:
		await get_tree().process_frame
	material.set_shader_parameter("flash", 0.0)
