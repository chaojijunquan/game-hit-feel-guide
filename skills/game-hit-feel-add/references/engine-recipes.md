# 三个引擎怎么接

所有示例都在同目录的 `examples/` 里，按引擎复制即可。数值写在各文件顶部的配方表里，改那里就行。

## Godot 4（`examples/godot/`）

| 文件 | 放哪 | 作用 |
|---|---|---|
| `hit_stop.gd` | Autoload，名字 `HitStop` | 分级顿帧：真实时间、重叠只最新恢复、1 秒预算 |
| `feedback_director.gd` | Autoload，名字 `Feedback` | 反馈导演：`Feedback.hit(Feedback.Tier.HEAVY, info)` |
| `shake_camera.gd` | 挂在 Camera2D 上，节点加入组 `shake_camera` | trauma² 震屏，`strength` 接设置菜单 |
| `hit_flash.gd` + `hit_flash.gdshader` | 挂在敌人 Sprite2D 上，material 用这个 shader | 闪白（重入保护、WCAG 上限） |
| `input_buffer.gd` | 与 Feedback 同目录，由导演 preload | `press` / `consume` / `clear`。过期用玩家模拟时钟或 tick，不用墙钟。未在真实 Godot 里跑过 |

战斗层调用：

```gdscript
func _on_hurtbox_area_entered(area: Area2D) -> void:
    var tier := Feedback.Tier.HEAVY if area.is_heavy else Feedback.Tier.MEDIUM
    Feedback.hit(tier, { "target": self, "point": global_position, "dir": (global_position - area.global_position).normalized(), "is_primary": true })
```

敌人需要实现 `apply_knockback(impulse: Vector2)`（例如加到 velocity 上）。

时钟：`Feedback.sim_now` 由导演在 `_process` 里累加已被 `Engine.time_scale` 缩放的 delta，顿帧期间跟着变慢。不要用 `Time.get_ticks_msec()`，那是墙钟。

```gdscript
func _unhandled_input(event: InputEvent) -> void:
    if event.is_action_pressed("attack"):
        Feedback.press("attack")

func _process(_delta: float) -> void:
    if not can_act:
        return
    var action := Feedback.consume(["attack", "dodge"])
    if action == "attack":
        do_attack()
```

切场景时 Autoload 不会离开场景树，所以不要靠导演的 `_exit_tree`。导演会把 `clear()` 挂到当前场景的 `tree_exiting`；死亡、暂停、过场仍由战斗层调用 `Feedback.input_buffer.clear()`。用 tick 时调用 `input_buffer.use_ticks()`：60Hz 下 100–150ms 约 6–9 tick，不要把 120 当成 tick。

## Phaser 3.60+ 与 4.x（`examples/phaser/`，核对日期 2026-12-09）

| 文件 | 作用 |
|---|---|
| `feel.js` | `HitStop`（timeScale 四件套 + 预算 + shutdown 复位）、`TraumaShake` |
| `feedback-director.js` | `FeedbackDirector`：闪白、顿帧、击退、震屏、粒子、分层音效，以及缓冲的 `press` / `consume` |
| `input-buffer.js` | `InputBuffer`：`press` / `consume` / `clear`。过期用游戏时间或 tick，不用墙钟 |

闪白：目标有 `setTintMode` 时用 `setTint(0xffffff)` 再 `setTintMode(FILL)`。构造参数显式传入 `tintFillMode: Phaser.TintModes.FILL`（没有全局 `Phaser` 时尤其要传）。有 `setTintMode` 但拿不到 FILL 时警告一次并返回 `false`，不调用 `setTintFill`。没有 `setTintMode` 才用 `setTintFill`（Phaser 3.60+）。清除用 `clearTint()`。Phaser 4 的 `setTintFill` 是只打错误日志的空方法。

时钟：`director.simNow` 在 `update` 里按 `delta * scene.time.timeScale` 累加，顿帧把 timeScale 调低时它跟着变慢。`press()` / `consume(legal)` 默认用它。不要用 `update(time)` 的 `time`，那是墙钟。用 tick 时传 `bufferUnit: 'tick'`：60Hz 下 100–150ms 约 6–9 tick，默认 120ms 会换成约 7 tick，而不是 120 tick。

```js
import { FeedbackDirector } from './feedback-director.js';
// create()
this.feedback = new FeedbackDirector(this, {
  sounds: { heavy: ['hit_low', 'hit_crack'] },
  sparkTexture: 'spark',
  tintFillMode: Phaser.TintModes.FILL,
});
this.input.keyboard.on('keydown-J', () => this.feedback.press('attack'));
this.physics.add.overlap(this.sword, this.enemies, (sword, enemy) => {
  this.feedback.hit(sword.isHeavy ? 'heavy' : 'medium', { target: enemy, x: enemy.x, y: enemy.y, dirX: Math.sign(enemy.x - this.player.x) });
});
// update()：可操作帧（顿帧结束后的第一帧起）才消费并出招
update() {
  if (!this.canAct) return;
  if (this.feedback.consume(['attack', 'dodge']) === 'attack') this.doAttack();
}
```

注意：Arcade 物理 `physics.world.timeScale` 是「越大越慢」；Matter 物理需要改 `engine.timing.timeScale`（越小越慢）。

## Unity（`examples/unity/HitFeelDirector.cs`）

挂在场景常驻物体上，`cameraRig` 指向相机的父节点（震屏改它的 localPosition / localRotation，不碰相机本身的跟随逻辑）。

```csharp
void Update()
{
    if (Input.GetButtonDown("Fire1"))
        director.Press("attack"); // 默认 SimNow
    if (!canAct) return;
    if (director.Consume(new[] { "attack", "dodge" }) == "attack")
        DoAttack();
}
```

时钟：`director.SimNow` 在 `Update` 里累加 `Time.deltaTime`（已被 `timeScale` 缩放），顿帧期间跟着变慢。`Press()` / `Consume(legal)` 默认用它。不要用 `Time.unscaledTime` 或 `Time.realtimeSinceStartup`。Godot 的 `Time.get_ticks_msec()` 和 Phaser 的 `update(time)` 同样是墙钟，不能拿来判过期。用 tick 时调用 `inputBuffer.UseTicks()`：60Hz 下 100–150ms 约 6–9 tick。

同目录的 `InputBuffer.cs`：`Press` / `Consume` / `Clear`。先按按键时间，同一时间再比优先级。未在真实 Unity 里跑过。

切场景：`OnDisable` 只在物体被禁用或随场景销毁时发生。导演另听 `SceneManager.sceneUnloaded`，这样 DontDestroyOnLoad 的物体换场景也会 `Clear()`。死亡、暂停、过场仍由战斗层调用 `Clear()`。

注意：`Time.timeScale` 会影响 `Animator`（除非设为 Unscaled Time）、物理和协程里的 `WaitForSeconds`；UI 动画和输入轮询请用 unscaled time。Cinemachine 项目可以改用 Impulse Source，把 trauma 映射成 impulse 力度。

## 验证状态

- Phaser `feel.js` / `feedback-director.js` / `input-buffer.js`：在 Node 里用假对象测过分支（含 Phaser 4 闪白特性检测，以及 150ms 终结顿帧期间缓冲按模拟时钟不过期）。未在真实 Phaser 画面里跑过。
- Godot `input_buffer.gd`、Unity `InputBuffer.cs`：与 Phaser 同一套 `press` / `consume` / `clear` 逻辑。未在真实 Godot / Unity 里跑过。
- 其余 Godot / Unity 脚本：按官方 API 编写，接入后请先在空场景跑一遍。
- 仓库里的像素引擎 `demo/engine/hitfeel.js` 实现了同一套规则，可以在 `demo/hit-feel-lab.html` 里直接对照手感。
