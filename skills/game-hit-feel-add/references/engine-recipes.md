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

输入：`Feedback.press("attack", sim_now)`，可出招时 `Feedback.consume(sim_now, ["attack"])`。`sim_now` 用玩家模拟时钟。死亡、暂停、过场、切场景时 `Feedback.input_buffer.clear()`（节点退出树时导演也会 clear）。

## Phaser 3.60+ 与 4.x（`examples/phaser/`，核对日期 2026-12-09）

| 文件 | 作用 |
|---|---|
| `feel.js` | `HitStop`（timeScale 四件套 + 预算 + shutdown 复位）、`TraumaShake` |
| `feedback-director.js` | `FeedbackDirector`：闪白、顿帧、击退、震屏、粒子、分层音效，以及缓冲的 `press` / `consume` |
| `input-buffer.js` | `InputBuffer`：`press` / `consume` / `clear`。过期用游戏时间或 tick，不用墙钟 |

闪白：目标有 `setTintMode` 时用 `setTint(0xffffff)` 再 `setTintMode(FILL)`。FILL 由构造参数 `tintFillMode` 传入，或取全局 `Phaser.TintModes.FILL`；两者都没有就退回 `setTintFill`（Phaser 3.60+）。没有 `setTintMode` 时直接 `setTintFill`。清除用 `clearTint()`。Phaser 4 的 `setTintFill` 是只打错误日志的空方法，不能再当闪白用。

```js
import { FeedbackDirector } from './feedback-director.js';
// create()
this.feedback = new FeedbackDirector(this, { sounds: { heavy: ['hit_low', 'hit_crack'] }, sparkTexture: 'spark' });
// 命中回调
this.physics.add.overlap(this.sword, this.enemies, (sword, enemy) => {
  this.feedback.hit(sword.isHeavy ? 'heavy' : 'medium', { target: enemy, x: enemy.x, y: enemy.y, dirX: Math.sign(enemy.x - this.player.x) });
});
// simMs 是玩家模拟时钟。顿帧期间照常 press；consume 不要改用 Date.now()。
this.feedback.press('attack', player.simMs);
const next = this.feedback.consume(player.simMs, ['attack', 'dodge']);
```

注意：Arcade 物理 `physics.world.timeScale` 是「越大越慢」；Matter 物理需要改 `engine.timing.timeScale`（越小越慢）。

## Unity（`examples/unity/HitFeelDirector.cs`）

挂在场景常驻物体上，`cameraRig` 指向相机的父节点（震屏改它的 localPosition / localRotation，不碰相机本身的跟随逻辑）。

```csharp
director.TriggerHit(HitFeelDirector.Tier.Heavy);
```

同目录的 `InputBuffer.cs`：`Press` / `Consume` / `Clear`，过期用玩家模拟时钟或 tick，不用墙钟。导演在 `OnDisable`（切场景 / 禁用）时 `Clear()`。死亡、暂停、过场由战斗层再调一次。未在真实 Unity 里跑过。

注意：`Time.timeScale` 会影响 `Animator`（除非设为 Unscaled Time）、物理和协程里的 `WaitForSeconds`；UI 动画和输入轮询请用 unscaled time。输入缓冲的过期不要用 `Time.unscaledTime` 或墙钟。Cinemachine 项目可以改用 Impulse Source，把 trauma 映射成 impulse 力度。

## 验证状态

- Phaser `feel.js` / `feedback-director.js` / `input-buffer.js`：在 Node 里用假对象测过分支（含 Phaser 4 闪白特性检测，以及 150ms 终结顿帧期间缓冲按模拟时钟不过期）。未在真实 Phaser 画面里跑过。
- Godot `input_buffer.gd`、Unity `InputBuffer.cs`：与 Phaser 同一套 `press` / `consume` / `clear` 逻辑。未在真实 Godot / Unity 里跑过。
- 其余 Godot / Unity 脚本：按官方 API 编写，接入后请先在空场景跑一遍。
- 仓库里的像素引擎 `demo/engine/hitfeel.js` 实现了同一套规则，可以在 `demo/hit-feel-lab.html` 里直接对照手感。
