---
name: game-hit-feel-add
description: >-
  给已有战斗加打击感或修「打空气、没重量、吞键、震得晕」：搭一个 FeedbackDirector，按小 / 中 / 重 / 终结四档接入
  闪白、顿帧、击退、trauma 震屏、分层命中音、输入缓冲、伤害数字。自带 Godot 4 / Phaser / Unity 参考实现。
  只要方案不写代码用 game-hit-feel-brief；要录屏打分用 game-hit-feel-eval。
  three.js 3D 粒子、拖尾、shader、后处理特效归 game-vfx-add。
---

# 给战斗加打击感

目标：每次命中由一个入口统一调度 7 个通道，力度分档、有上限、可关闭，并且**顿了但不卡、震了但不晕、爽了但不吞键**。

参考资料（按需读）：
- 分档数值、通道细节、常见坑：[`references/tiers-and-channels.md`](references/tiers-and-channels.md)
- 三个引擎怎么接：[`references/engine-recipes.md`](references/engine-recipes.md)
- 可复制代码：[`examples/godot/`](examples/godot/)、[`examples/phaser/`](examples/phaser/)、[`examples/unity/`](examples/unity/)

环境里已有 `game-feel`、`pixelfx`、`audio-design`、`camera-systems`、`input-systems` 等 skill 时，可以复用它们的底层实现；本 skill 负责入口、分档和落地顺序。

## 步骤

1. **找到命中点，建入口**
   让判定 / 伤害代码只发一个语义事件（含 target、point、dir、damage、isCrit、attackType），由 `FeedbackDirector.hit(tier, event)` 统一处理。武器、子弹、敌人脚本里不再直接调相机、音效、time_scale。
   完成标准：项目里所有命中都经过这一个入口；搜索 `time_scale` / `timeScale` / 相机抖动调用，只剩 director 和 hitstop 模块里有。

2. **记录基线**
   能运行就先录 30–60 秒 60fps 带声画面（没条件就记下当前每种攻击的表现），后面做前后对比。

3. **按收益从高到低逐个通道接入**，每接一个就跑一次游戏确认：
   1. 闪白 1–2 帧 + 命中点火花（闪白带重入保护）
   2. 分级顿帧：真实时间计时、最新一次负责恢复、time_scale 不低于 0.02、1 秒累计 ≤ 300ms、AOE 只停主目标
   3. 顿帧**结束后**顺向击退 + 按招式分档的受击硬直；只动视觉，受击框不跟着抖
   4. 分层命中音（低频 + 高频 + 可选材质层），重击前半拍压 BGM；声画偏差 ≤ 1 帧
   5. trauma 震屏：`shake = trauma² × 强度`，平滑噪声；2D 平移 + 小角度旋转，3D 只旋转；HUD 不动
   6. 输入缓冲 100–150 ms（游戏时间；60Hz 约 6–9 tick）：每种动作的按键回调都入队，可操作帧消费并按取出的动作分别出招；过期用导演按缩放后 delta 累加的 simNow，不用墙钟；窗口单位跟着时钟走（tick 时钟配 tick 窗口）
   7. 池化伤害数字、连击数、方向性受击提示
   完成标准：轻 / 中 / 重 / 终结在录屏里一眼能分开；每个通道都能单独关掉。

4. **护栏和设置**
   顿帧预算、闪光频率上限（任意 1 秒 ≤ 3 次）、场景切换时强制恢复 time_scale、设置菜单里的「减少震屏」「减少闪光」。
   完成标准：连续高频命中、切场景、暂停菜单都不会留下慢动作或卡住。

5. **交付**
   在改动说明里列出每档实际用的数值（顿帧帧数、闪白帧数、trauma、击退距离、对象池上限），没经过试玩的标「起步值」。然后调用 `game-hit-feel-eval` 打分，按它的 P0 / P1 清单继续迭代。
