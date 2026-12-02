# 游戏打击感指南 / Game Hit Feel Guide

一份面向独立游戏和 agent 工作流的**图文打击感指南**：怎么给命中加顿帧、闪白、击退、震屏和分层音效，怎么按 8 项 5 分制逐帧评测，以及怎么把「做爽一点」翻译成带数值的施工指令。

A practical hit-feel / game-feel handbook (Chinese, with a short English intro): starter numbers, diagrams, copy-paste Godot 4 and Phaser snippets, and three agent skills for adding, evaluating, and briefing hit feedback.

文中的数值都是**起步值**，不是业界标准，更不是及格线。不同品类差很多（格斗游戏顿帧常在 9–15 帧，动作 / 肉鸽可能只有 1–6 帧，割草更短）。改完一定要真人试玩再调。

## 内容从哪来

核心术语和若干起步数值，概括自 [@noahduck283](https://x.com/noahduck283) 的帖子：

<https://x.com/noahduck283/status/2127948342420492335>

原帖配图是作者的作品，本仓库**不收录**原图。文中用自己的话归纳了要点，数值保留并注明出处。另外补充了 GDC 演讲、GCORES / GameRes 等社区文章，以及可运行的示例代码和自绘示意图。完整出处见 [`打击感指南.md`](打击感指南.md) 第 10 节。

## 目录

```
打击感指南.md          正文（图文指南）
LICENSE                MIT License
code/godot/            Godot 4：顿帧、trauma 震屏、受击闪白
code/phaser/           Phaser：HitStop 与 TraumaShake
images/                16 张示意图 + 2 个演示动图（自行绘制）
skills/
  game-hit-feel-add/   按通道给战斗加打击感
  game-hit-feel-eval/  8 项 × 5 分制逐帧评测
  game-hit-feel-brief/ 把模糊形容词译成带数值的任务卡
source-notes/          生成示意图的脚本
```

## 怎么把 skills 装进各种 agent

把 `skills/` 下三个目录**复制**到对应的 skills 目录即可（不要只用符号链接，有的工具会跳过链接）。

**Claude Code**

```bash
# 当前项目
cp -R skills/game-hit-feel-* .claude/skills/

# 或装到用户级
cp -R skills/game-hit-feel-* ~/.claude/skills/
```

**Codex**

```bash
cp -R skills/game-hit-feel-* ~/.codex/skills/
```

**其他 agent**（Cursor、Gemini CLI / Antigravity、OpenCode 等）

把这三个文件夹拷进该工具文档所写的 skills 目录。需要物理副本时，不要用软链接。装好后，用「给这场战斗加打击感」「按 E1–E8 评测打击感」或「把『手感丝滑一点』写成任务卡」来触发。

三个 skill 可以单独用，也会互相引用。如果环境里已经有 `game-feel`、`pixelfx` 等通用 skill，可以把它们当作可选工具，没有也不影响使用本仓库。

## 授权

本仓库正文、自行绘制的示意图、示例代码和 skill 使用 [MIT License](LICENSE)。

引用的第三方文章、演讲、帖子及其配图仍归原作者所有，**不在本仓库的 MIT 授权范围内**。本仓库只保留简短引述和链接，未收录原帖图片。使用那些资料时请遵循原作者的授权。

## 致谢

- [@noahduck283](https://x.com/noahduck283) 的原帖，提供了「别对 AI 说做爽一点，把术语和数值给它」这一方法，以及分级顿帧等起步数值。
- 回帖里 [@willing_ye](https://x.com/willing_ye/status/2128028160319189044) 提醒：顿帧不要把输入一起冻住。
- Squirrel Eiserloh（GDC 2016 trauma 震屏）、樱井政博、Vlambeer、Celia Wagar、机核 GCORES、GameRes、PlumePHP、sharik.fr、FeelFrames 等公开资料，完整链接见指南第 10 节。
