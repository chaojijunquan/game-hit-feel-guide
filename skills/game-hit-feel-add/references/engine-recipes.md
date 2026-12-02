# 三个引擎怎么接

所有示例都在同目录的 `examples/` 里，按引擎复制即可。数值写在各文件顶部的配方表里，改那里就行。

## Godot 4（`examples/godot/`）

| 文件 | 放哪 | 作用 |
|---|---|---|
| `hit_stop.gd` | Autoload，名字 `HitStop` | 分级顿帧：真实时间、重叠只最新恢复、1 秒预算 |
| `feedback_director.gd` | Autoload，名字 `Feedback` | 反馈导演：`Feedback.hit(Feedback.Tier.HEAVY, info)` |
| `shake_camera.gd` | 挂在 Camera2D 上，节点加入组 `shake_camera` | trauma² 震屏，`strength` 接设置菜单 |
| `hit_flash.gd` + `hit_flash.gdshader` | 挂在敌人 Sprite2D 上，material 用这个 shader | 闪白（重入保护、WCAG 上限） |

战斗层调用：

```gdscript
func _on_hurtbox_area_entered(area: Area2D) -> void:
    var tier := Feedback.Tier.HEAVY if area.is_heavy else Feedback.Tier.MEDIUM
    Feedback.hit(tier, { "target": self, "point": global_position, "dir": (global_position - area.global_position).normalized(), "is_primary": true })
```

敌人需要实现 `apply_knockback(impulse: Vector2)`（例如加到 velocity 上）。

## Phaser 3（`examples/phaser/`）

| 文件 | 作用 |
|---|---|
| `feel.js` | `HitStop`（timeScale 四件套 + 预算 + shutdown 复位）、`TraumaShake` |
| `feedback-director.js` | `FeedbackDirector`：闪白、顿帧、击退、震屏、粒子、分层音效 |

```js
import { FeedbackDirector } from './feedback-director.js';
// create()
this.feedback = new FeedbackDirector(this, { sounds: { heavy: ['hit_low', 'hit_crack'] }, sparkTexture: 'spark' });
// 命中回调
this.physics.add.overlap(this.sword, this.enemies, (sword, enemy) => {
  this.feedback.hit(sword.isHeavy ? 'heavy' : 'medium', { target: enemy, x: enemy.x, y: enemy.y, dirX: Math.sign(enemy.x - this.player.x) });
});
```

注意：Arcade 物理 `physics.world.timeScale` 是「越大越慢」；Matter 物理需要改 `engine.timing.timeScale`（越小越慢）。

## Unity（`examples/unity/HitFeelDirector.cs`）

挂在场景常驻物体上，`cameraRig` 指向相机的父节点（震屏改它的 localPosition / localRotation，不碰相机本身的跟随逻辑）。

```csharp
director.TriggerHit(HitFeelDirector.Tier.Heavy);
```

注意：`Time.timeScale` 会影响 `Animator`（除非设为 Unscaled Time）、物理和协程里的 `WaitForSeconds`；UI 动画和输入轮询请用 unscaled time。Cinemachine 项目可以改用 Impulse Source，把 trauma 映射成 impulse 力度。

## 验证状态

- Phaser `feel.js` / `feedback-director.js`：在 Node 里用假 scene 测过分支逻辑，未在真实 Phaser 画面里跑过。
- Godot / Unity 脚本：按官方 API 编写，接入后请先在空场景跑一遍。
- 仓库里的像素引擎 `demo/engine/hitfeel.js` 实现了同一套规则，可以在 `demo/hit-feel-lab.html` 里直接对照手感。
