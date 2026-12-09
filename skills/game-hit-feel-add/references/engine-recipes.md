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

时钟：`Feedback.sim_now` 由导演在 `_process` 里累加已被 `Engine.time_scale` 缩放的 delta，顿帧期间跟着变慢。`press()` / `consume(legal)` 只用导演的时钟，不另传时间。不要用 `Time.get_ticks_msec()`，那是墙钟。

```gdscript
func _unhandled_input(event: InputEvent) -> void:
    if event.is_action_pressed("attack"):
        Feedback.press("attack")
    if event.is_action_pressed("dodge"):
        Feedback.press("dodge")

func _process(_delta: float) -> void:
    if not can_act:
        return
    match Feedback.consume(["attack", "dodge"]):
        "attack":
            do_attack()
        "dodge":
            do_dodge()
```

每帧最多出一招，没出的动作留在缓冲里，下一个可操作帧再取，过期才丢。

单位跟着时钟走：默认是毫秒时钟配毫秒窗口（120，建议 100–150）。要按 tick 计时，调用 `Feedback.use_tick_clock(player.get_sim_tick)`，窗口同时换成 tick（默认 7，60Hz 下 6–9）。传节点上的方法：节点被释放后 Callable 失效，导演会清空缓冲并退回毫秒时钟 + 毫秒窗口。tick 时钟要只随玩家模拟前进；`Engine.get_process_frames()` 这类渲染帧计数顿帧期间照常增长，不能用。不要单独改 `input_buffer.window`。

切场景时 Autoload 不会离开场景树，所以不要靠导演的 `_exit_tree`。导演会把 `clear()` 挂到当前场景的 `tree_exiting`；死亡、暂停、过场仍由战斗层调用 `Feedback.input_buffer.clear()`。

## Phaser 3.60+ 与 4.x（`examples/phaser/`，核对日期 2026-12-09）

| 文件 | 作用 |
|---|---|
| `feel.js` | `HitStop`（timeScale 四件套 + 预算 + shutdown 复位）、`TraumaShake` |
| `feedback-director.js` | `FeedbackDirector`：闪白、顿帧、击退、震屏、粒子、分层音效，以及缓冲的 `press` / `consume` |
| `input-buffer.js` | `InputBuffer`：`press` / `consume` / `clear`。过期用游戏时间或 tick，不用墙钟 |

闪白：目标有 `setTintMode` 时用 `setTint(0xffffff)` 再 `setTintMode(FILL)`。构造参数传入 `tintFillMode: Phaser.TintModes?.FILL`：Phaser 3 没有 `TintModes`，必须用 `?.`，否则直接抛错；在 3.x 上它得到 `undefined`，导演改走 `setTintFill`。有 `setTintMode` 但拿不到 FILL 时警告一次并返回 `false`，不调用 `setTintFill`。没有 `setTintMode` 才用 `setTintFill`（Phaser 3.60+）。清除用 `clearTint()`。Phaser 4 的 `setTintFill` 是只打错误日志的空方法。

时钟：`director.simNow` 在 `update` 里按 `delta * scene.time.timeScale` 累加，顿帧把 timeScale 调低时它跟着变慢。`press()` / `consume(legal)` 只用导演的时钟，不另传时间。不要用 `update(time)` 的 `time`，那是墙钟。

单位跟着时钟走：默认是 `simNow`（毫秒）配 `bufferWindowMs`（默认 120，建议 100–150）。要按 tick 计时，构造时传 `bufferTickClock: () => this.simTick`，窗口同时换成 `bufferWindowTicks`（默认 7，60Hz 下 6–9）。时钟返回的不是有限数时（来源对象没了），导演警告一次，清空缓冲并退回 `simNow` + `bufferWindowMs`。tick 时钟要只随玩家模拟前进；`game.loop.frame` 这类渲染帧计数顿帧期间照常增长，不能用。

在 `create()` 里建导演。场景 shutdown（含 `scene.restart()`）或 destroy 时，导演清空缓冲并摘掉自己挂的 `update` / `postupdate` 等监听，重启后新建的导演不会叠加监听。

```js
import { FeedbackDirector } from './feedback-director.js';
// create()
this.feedback = new FeedbackDirector(this, {
  sounds: { heavy: ['hit_low', 'hit_crack'] },
  sparkTexture: 'spark',
  tintFillMode: Phaser.TintModes?.FILL, // 3.x 上是 undefined，导演改用 setTintFill
});
this.input.keyboard.on('keydown-J', () => this.feedback.press('attack'));
this.input.keyboard.on('keydown-K', () => this.feedback.press('dodge'));
this.physics.add.overlap(this.sword, this.enemies, (sword, enemy) => {
  this.feedback.hit(sword.isHeavy ? 'heavy' : 'medium', { target: enemy, x: enemy.x, y: enemy.y, dirX: Math.sign(enemy.x - this.player.x) });
});
// update()：可操作帧（顿帧结束后的第一帧起）才消费并出招
update() {
  if (!this.canAct) return;
  const action = this.feedback.consume(['attack', 'dodge']);
  if (action === 'attack') this.doAttack();
  else if (action === 'dodge') this.doDodge();
}
```

每帧最多出一招，没出的动作留在缓冲里，下一个可操作帧再取，过期才丢。

注意：Arcade 物理 `physics.world.timeScale` 是「越大越慢」；Matter 物理需要改 `engine.timing.timeScale`（越小越慢）。

## Unity（`examples/unity/HitFeelDirector.cs`）

挂在场景常驻物体上，`cameraRig` 指向相机的父节点（震屏改它的 localPosition / localRotation，不碰相机本身的跟随逻辑）。

```csharp
void Update()
{
    if (Input.GetButtonDown("Fire1"))
        director.Press("attack");
    if (Input.GetButtonDown("Fire2"))
        director.Press("dodge");
    if (!canAct) return;
    switch (director.Consume(new[] { "attack", "dodge" }))
    {
        case "attack": DoAttack(); break;
        case "dodge": DoDodge(); break;
    }
}
```

每帧最多出一招，没出的动作留在缓冲里，下一个可操作帧再取，过期才丢。

时钟：`director.SimNow` 在 `Update` 里累加 `Time.deltaTime`（已被 `timeScale` 缩放），顿帧期间跟着变慢。`Press(action)` / `Consume(legal)` 只用导演的时钟，不另传时间。不要用 `Time.unscaledTime` 或 `Time.realtimeSinceStartup`。Godot 的 `Time.get_ticks_msec()` 和 Phaser 的 `update(time)` 同样是墙钟，不能拿来判过期。

单位跟着时钟走：默认是 `SimNow`（毫秒）配 120ms 窗口。要按 tick 计时，调用 `director.UseTickClock(player.GetFixedTick)`（组件上返回 `FixedUpdate` 里自增计数的方法），窗口同时换成 tick（默认 7，60Hz 下 6–9）。传组件上的方法：组件被 Destroy 后导演会清空缓冲并退回 `SimNow` + 毫秒窗口。不要用 `Time.frameCount`，顿帧期间它照常增长。不要单独改 `inputBuffer.Window`。

同目录的 `InputBuffer.cs`：`Press` / `Consume` / `Clear`。先按按键时间，同一时间再比优先级。未在真实 Unity 里跑过。

切场景：`OnDisable` 只在物体被禁用或随场景销毁时发生。导演另听 `SceneManager.sceneUnloaded`，这样 DontDestroyOnLoad 的物体换场景也会 `Clear()`。死亡、暂停、过场仍由战斗层调用 `Clear()`。

注意：`Time.timeScale` 会影响 `Animator`（除非设为 Unscaled Time）、物理和协程里的 `WaitForSeconds`；UI 动画和输入轮询请用 unscaled time。Cinemachine 项目可以改用 Impulse Source，把 trauma 映射成 impulse 力度。

## 验证状态

- Phaser `feel.js` / `feedback-director.js` / `input-buffer.js`：在 Node 里用假对象测过分支（含 Phaser 4 闪白特性检测；150ms 终结顿帧开头按键，在毫秒与 tick 两种时钟下都在顿帧后第一个可操作帧出招；场景重启不叠加监听）。未在真实 Phaser 画面里跑过。
- Godot `input_buffer.gd`、Unity `InputBuffer.cs`：与 Phaser 同一套 `press` / `consume` / `clear` 逻辑；导演的 `use_tick_clock` / `UseTickClock` 与 Phaser 的 `bufferTickClock` 同一套「时钟带单位」规则。只逐行对过签名，未在真实 Godot / Unity 里编译或运行。
- 其余 Godot / Unity 脚本：按官方 API 编写，接入后请先在空场景跑一遍。
- 仓库里的像素引擎 `demo/engine/hitfeel.js` 实现了同一套规则，可以在 `demo/hit-feel-lab.html` 里直接对照手感。
