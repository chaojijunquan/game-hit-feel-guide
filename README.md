# 游戏打击感指南 · Game Hit Feel Guide

<p align="center"><img src="images/gif00-hero-combo.gif" alt="像素骑士对绿色巨兽打出轻、轻、重、终结技四段连招，七个反馈通道全开" width="100%"></p>

一份给独立游戏开发者和 AI 编程助手用的打击感手册：怎么给命中加**闪白、顿帧、击退、震屏、分层音效、输入缓冲**，怎么逐帧评测，怎么把「做爽一点」翻译成带数值的施工单。

A hands-on hit-feel handbook (Chinese): a playable pixel lab, side-by-side GIFs, light/dark diagrams, Godot 4 / Phaser / Unity snippets, and three agent skills for briefing, implementing and evaluating hit feedback.

> 文中数值都是**起步值**，不是标准答案。格斗游戏顿帧常在 9–15 帧，动作 / 肉鸽 1–6 帧，割草更短。改完一定要真人试玩。

## 先玩再看

**[`demo/hit-feel-lab.html`](demo/hit-feel-lab.html)** —— 双击用浏览器打开，不用装任何东西。

- `J` 轻击　`K` 重击　`L` 终结技　`H` 让巨兽反击（骑士挨打，同样有完整受击反馈）　`M` 静音
- 上下两个画面同步出招：上面「无反馈」，下面是你的配置
- 右侧逐个开关通道、拖动顿帧 / 震屏 / 闪白 / 缓冲参数；声音全部实时合成

## 一眼看懂

| | |
|---|---|
| **同一刀重击：无反馈 vs 七通道**<br><img src="images/gif01-hit-sequence-demo.gif" width="100%"> | **分级顿帧：轻 2f · 重 6f · 终结 10f**<br><img src="images/gif03-tiered-hitstop-demo.gif" width="100%"> |
| **震屏：每帧随机 vs trauma² 平滑噪声**<br><img src="images/gif02-trauma-shake-demo.gif" width="100%"> | **输入缓冲：提前按的键别丢**<br><img src="images/gif05-input-buffer-demo.gif" width="100%"> |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig01-channels.png">
  <img alt="一次命中等于七个通道同时响应" src="images/diagrams/light/fig01-channels.png" width="100%">
</picture>

完整图文正文：**[打击感指南.md](打击感指南.md)**（顿帧、震屏、视觉与物理、音频、输入、分档配方、架构、常见错误、评测、参考资料）。示意图自动跟随 GitHub 的浅色 / 深色主题。

## 三个 Agent Skill

| Skill | 什么时候用 | 带了什么 |
|---|---|---|
| [`game-hit-feel-brief`](skills/game-hit-feel-brief/SKILL.md) | 动手前：把「打击感弱、手感不跟手」变成带数值、能验收的任务卡 | 形容词 → 施工词对照表、按品类的起步值 |
| [`game-hit-feel-add`](skills/game-hit-feel-add/SKILL.md) | 写代码：搭 FeedbackDirector，按四档接入七个通道 | 分档表、常见坑、Godot / Phaser / Unity 参考实现 |
| [`game-hit-feel-eval`](skills/game-hit-feel-eval/SKILL.md) | 验收：60fps 录屏逐帧取证，E1–E8 打分，出 P0 / P1 / P2 清单 | 评分细则、`frame_probe.py` 取证脚本 |

每个 skill 目录都是自包含的（参考资料和代码都在里面），复制到任意 agent 的 skills 目录即可。请复制文件夹，不要只建软链接（有的工具会跳过链接）。

```bash
# 一键装到 Claude Code / Codex / Antigravity / Antigravity CLI / Kimi Code
bash scripts/install_skills.sh          # macOS / Linux
pwsh -File scripts/install_skills.ps1   # Windows

# 或者手动
cp -R skills/game-hit-feel-* ~/.claude/skills/
cp -R skills/game-hit-feel-* ~/.codex/skills/
cp -R skills/game-hit-feel-* ~/.agents/skills/
```

装好后直接说：「用 game-hit-feel-brief 给近战写一张任务卡」「给这场战斗加打击感」「按 E1–E8 评测这段录屏」。

## 目录

```text
打击感指南.md              图文正文
demo/
  hit-feel-lab.html        交互实验室
  engine/hitfeel.js        像素引擎（实验室和所有 GIF 共用，60Hz 确定性模拟）
code/                      Godot 4 / Phaser / Unity 参考实现
images/
  gif00 ~ gif05            动态演示
  diagrams/{light,dark}/   14 张示意图，浅色 / 深色各一套
skills/                    三个 agent skill
scripts/                   skill 一键安装脚本
source-notes/              重新生成 GIF 和示意图的脚本
```

重新生成全部图片：

```bash
pip install playwright pillow numpy imageio-ffmpeg && playwright install chromium
python source-notes/record_gifs.py        # 6 个 GIF（逐帧驱动像素引擎录制）
python source-notes/render_diagrams.py    # 14 张示意图 × 浅色 / 深色
```

## 内容来源与授权

核心术语和若干起步数值概括自 [@noahduck283](https://x.com/noahduck283) 的[帖子](https://x.com/noahduck283/status/2127948342420492335)，原帖配图是作者的作品，本仓库**不收录**。另外整合了 GDC 演讲、樱井政博专栏、GCORES / GameRes 等公开资料，完整出处见正文第 13 节。

本仓库的正文、示意图、动图、实验室、像素引擎、示例代码和 skill 使用 [MIT License](LICENSE)。引用的第三方文章、演讲、帖子仍归原作者所有，不在 MIT 授权范围内。

致谢：@noahduck283 提出「别对 AI 说做爽一点，把术语和数值给它」；回帖里 @willing_ye 提醒顿帧不要冻住输入；以及 Squirrel Eiserloh、樱井政博、Vlambeer、Celia Wagar、GCORES、GameRes、PlumePHP、sharik.fr、FeelFrames 等公开资料。
