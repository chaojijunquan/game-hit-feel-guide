<div align="center">

# 游戏打击感指南

**Game Hit Feel Guide** · 让每一次命中「顿了，但不卡」

[![License: MIT](https://img.shields.io/badge/License-MIT-a7f070?style=flat-square)](LICENSE)
[![Godot 4](https://img.shields.io/badge/Godot-4.x-478cbf?style=flat-square&logo=godotengine&logoColor=white)](code/godot)
[![Phaser 3](https://img.shields.io/badge/Phaser-3-8f5cf7?style=flat-square)](code/phaser)
[![Unity](https://img.shields.io/badge/Unity-C%23-222c37?style=flat-square&logo=unity&logoColor=white)](code/unity)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-3-ffcd75?style=flat-square)](skills)

[**▶ 在线试玩**](https://chaojijunquan.github.io/game-hit-feel-guide/) · [**🖌️ 鬼谷水墨·修仙**](https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=ink) · [**⚔️ 鬼谷水墨·武侠**](https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=wuxia) · [源码](demo/hit-feel-lab.html) · [**📖 图文指南**](打击感指南.md) · [**🧩 Agent Skills**](#三个-agent-skill) · [**🎬 动图演示**](#动图演示)

<img src="images/gif00-hero-combo.gif" alt="像素骑士对绿色巨兽打出轻、轻、重、终结技四段连招：闪白、顿帧、刀光、火花、击退、震屏、伤害数字、终结技黑边与放射线全部开启" width="100%">

<sub>轻 → 轻 → 重 → 终结技，七个反馈通道全开。画面由仓库内像素引擎逐帧渲染，不是商业游戏录屏。</sub>

</div>

---

一份给独立游戏开发者和 AI 编程助手用的**打击感实战手册**：

- **怎么做**：闪白、顿帧、击退、trauma 震屏、分层命中音、输入缓冲、伤害数字 —— 七个通道、四档力度的起步数值和避坑清单
- **怎么验**：60fps 带声录屏逐帧取证，E1–E8 八项五分制，附取证脚本
- **怎么说**：把「做爽一点」「手感丝滑点」翻译成带数值、能验收的施工单，直接丢给 Claude Code / Codex / Antigravity

> [!NOTE]
> 文中数值都是**起步值**，不是标准答案。格斗游戏顿帧常在 9–15 帧，动作 / 肉鸽 1–6 帧，割草更短。改完一定要真人试玩。

## 动图演示

<table>
  <tr>
    <td width="50%" valign="top">
      <b>① 同一刀重击：无反馈 vs 七通道</b><br>
      <sub>上排只扣血；下排闪白 → 定格 → 击退 → 碎块</sub><br><br>
      <img src="images/gif01-hit-sequence-demo.gif" alt="同一刀重击的无反馈与七通道全开对比" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>② 分级顿帧：轻 2f · 重 6f · 终结 10f</b><br>
      <sub>三条命中对齐同一帧，层次一眼可分</sub><br><br>
      <img src="images/gif03-tiered-hitstop-demo.gif" alt="轻击、重击、终结技三档顿帧同帧对比" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>③ 震屏：每帧随机 vs trauma² 平滑噪声</b><br>
      <sub>同样的 trauma，只换偏移的生成方式</sub><br><br>
      <img src="images/gif02-trauma-shake-demo.gif" alt="每帧随机震屏与 trauma 平方平滑噪声震屏对比" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>④ 输入缓冲：提前按的键别丢</b><br>
      <sub>K → J → L：无缓冲 2 HIT，有缓冲 3 HIT</sub><br><br>
      <img src="images/gif05-input-buffer-demo.gif" alt="无输入缓冲吞键与有缓冲连招顺出对比" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>⑤ 土狼时间：离开平台后仍可起跳</b><br>
      <sub>冲出边缘 4 帧后才按跳，照样跳过去</sub><br><br>
      <img src="images/gif04-coyote-time-demo.gif" alt="无土狼时间坠落与有土狼时间成功起跳对比" width="100%">
    </td>
    <td width="50%" valign="top">
      <b>⑥ 交互实验室：三视角同屏按键对比</b><br>
      <sub>横版 / 上帝俯视 90° / 斜 45° 同步响应，实时调参</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html"><img src="images/lab-screenshot.png" alt="打击感实验室界面：同屏展示无反馈对照与横版侧视、上帝俯视 90°、斜 45° 三个像素视角，右侧是通道开关和参数" width="100%"></a>
    </td>
  </tr>
</table>

## 图解

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig01-channels.png">
  <img alt="一次命中等于七个通道同时响应：视觉、时间、镜头、物理、音频、输入、UI" src="images/diagrams/light/fig01-channels.png" width="100%">
</picture>

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="打击感指南.md#2-时间顿帧hitstop">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig02-hitstop-timeline.png">
          <img alt="顿帧时间轴" src="images/diagrams/light/fig02-hitstop-timeline.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="50%" valign="top">
      <a href="打击感指南.md#3-镜头trauma-震屏">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig03-trauma-shake.png">
          <img alt="trauma 震屏模型" src="images/diagrams/light/fig03-trauma-shake.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="打击感指南.md#7-分档配方与架构">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig07-tier-recipe.png">
          <img alt="四档反馈配方" src="images/diagrams/light/fig07-tier-recipe.png" width="100%">
        </picture>
      </a>
    </td>
    <td width="50%" valign="top">
      <a href="打击感指南.md#7-分档配方与架构">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/dark/fig09-feedback-director.png">
          <img alt="反馈导演架构" src="images/diagrams/light/fig09-feedback-director.png" width="100%">
        </picture>
      </a>
    </td>
  </tr>
</table>

<p align="center"><sub>14 张示意图都有浅色 / 深色两套，自动跟随 GitHub 主题。完整图文见 <a href="打击感指南.md"><b>打击感指南.md</b></a>：顿帧、震屏、视觉与物理、音频、输入、分档配方、架构、常见错误、评测、参考资料。</sub></p>

姊妹仓：[游戏 3D 特效指南 `game-vfx-guide`](https://github.com/chaojijunquan/game-vfx-guide)——three.js 3D 粒子、拖尾、shader、后处理特效的施工、预算与评测；本仓只管命中反馈（顿帧、震屏等），hit 事件里的特效建议值由本仓 game-hit-feel-add 执行。

## 三个 Agent Skill

| Skill | 什么时候用 | 带了什么 |
|:--|:--|:--|
| [**brief**](skills/game-hit-feel-brief/SKILL.md)<br><sub>game-hit-feel-brief</sub> | 动手前：把「打击感弱、手感不跟手」变成带数值、能验收的任务卡 | 形容词 → 施工词对照表、按品类的起步值 |
| [**add**](skills/game-hit-feel-add/SKILL.md)<br><sub>game-hit-feel-add</sub> | 写代码：搭 FeedbackDirector，按四档接入七个通道 | 分档表、常见坑、Godot / Phaser / Unity 参考实现 |
| [**eval**](skills/game-hit-feel-eval/SKILL.md)<br><sub>game-hit-feel-eval</sub> | 验收：60fps 录屏逐帧取证，E1–E8 打分，出 P0 / P1 / P2 清单 | 评分细则、`frame_probe.py` 取证脚本 |

每个 skill 目录都是自包含的（参考资料和代码都在里面）。推荐用物理复制安装，不要只建软链接（有的工具会跳过链接）。

**方式一：`npx skills` 一行安装**（无需 clone，自动装到 Claude Code / Codex / Antigravity）：

```bash
npx skills add chaojijunquan/game-hit-feel-guide --skill '*' -a claude-code codex antigravity -g --copy -y
```

**方式二：零依赖远程脚本一键安装**（无需 clone、无需 Node，同时覆盖 Claude Code / Codex / Antigravity / Antigravity CLI / Kimi Code）：

```bash
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/chaojijunquan/game-hit-feel-guide/main/scripts/install_skills.sh | bash
```

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/chaojijunquan/game-hit-feel-guide/main/scripts/install_skills.ps1 | iex
```

<details>
<summary>已克隆仓库后的本地安装 / 手动复制</summary>

```bash
bash scripts/install_skills.sh          # macOS / Linux
pwsh -File scripts/install_skills.ps1   # Windows

# 或手动复制
cp -R skills/game-hit-feel-* ~/.claude/skills/
cp -R skills/game-hit-feel-* ~/.codex/skills/
cp -R skills/game-hit-feel-* ~/.agents/skills/
```

</details>

装好后直接说：「用 game-hit-feel-brief 给近战写一张任务卡」「给这场战斗加打击感」「按 E1–E8 评测这段录屏」。

## 快速开始

1. **先玩**：直接 [**▶ 在线试玩（经典像素）**](https://chaojijunquan.github.io/game-hit-feel-guide/) · [**🖌️ 鬼谷水墨·修仙**](https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=ink) · [**⚔️ 鬼谷水墨·武侠（单手剑法）**](https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=wuxia)，也可以下载仓库后双击 [`demo/hit-feel-lab.html`](demo/hit-feel-lab.html)，不用装任何东西。页面支持**三套独立美术与动作模式**一键切换（**经典像素骑士** / **鬼谷水墨·修仙御剑** / **鬼谷水墨·武侠单手中国剑法**），同屏同步演示**横版侧视 / 上帝俯视 90° / 斜 45°（2.5D）**三视角与左上角无反馈对照，`J` 轻击、`K` 重击、`L` 终结技、`H` 强敌反击（主角挨打也有完整受击与格挡反馈）、`M` 静音。

<table>
  <tr>
    <td width="33%" valign="top">
      <b>👾 经典像素 · 骑士战巨兽</b><br>
      <sub>Sweetie-16 软件像素帧缓冲，三视角同步对比</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html"><img src="images/lab-screenshot.png" alt="经典像素风打击感实验室界面" width="100%"></a>
    </td>
    <td width="33%" valign="top">
      <b>🖌️ 鬼谷水墨 · 修仙御剑</b><br>
      <sub>白衣剑修斩《山海经》饕餮 · 13 件 WebP（777 KB），护体四灵剑、飞白剑罡与「万剑归宗」60fps 特效，零抖动回位</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=ink"><img src="images/lab-ink-screenshot.png" alt="鬼谷水墨修仙风打击感实验室界面：白衣剑修凌空剑指前方施展万剑归宗将山海经饕餮击飞浮空" width="100%"></a>
    </td>
    <td width="34%" valign="top">
      <b>⚔️ 鬼谷水墨 · 武侠单手剑</b><br>
      <sub>青锋剑客战玄铁重刀统领 · 13 件 WebP 仅 720.6 KB（Seedance 2.5 真待机与零抖动移动步态 + 全套单手青锋剑法与重刀反击，0.343 ms/帧）</sub><br><br>
      <a href="https://chaojijunquan.github.io/game-hit-feel-guide/demo/hit-feel-lab.html?style=wuxia"><img src="images/lab-wuxia-screenshot.png" alt="鬼谷水墨武侠单手中国剑法打击感实验室界面：竹林青崖间剑客施展白虹贯日单手斜劈重刀统领，焦墨飞白剑气与冷银锋芒三视角同步呈现" width="100%"></a>
    </td>
  </tr>
</table>

2. **再读**：[打击感指南.md](打击感指南.md) 第 0 节是一页速览，第 12 节是可以直接复制给 AI 的指令模板。
3. **接进项目**：[`code/`](code/) 里有 Godot 4 / Phaser 3 / Unity 的顿帧、震屏、闪白和反馈导演参考实现。

## 目录

```text
打击感指南.md              图文正文
demo/
  hit-feel-lab.html        交互实验室（经典像素 / 鬼谷水墨·修仙 / 鬼谷水墨·武侠 三模式 × 三视角同屏同步）
  engine/hitfeel.js        像素引擎（实验室和所有 GIF 共用，60Hz 确定性模拟）
  engine/inkfeel.js        鬼谷水墨·修仙渲染器（全招式状态机 / 零抖动回位 / 护体四灵剑 / 飞白剑罡 / 万剑归宗）
  engine/wuxiafeel.js      鬼谷水墨·武侠单手剑渲染器（纯正单手青锋剑法 / 青竹点水 / 白虹贯日 / 一剑惊鸿 / 玄铁霸刀格挡 / 零抖动回位）
  assets/ink/              13 件修仙水墨 WebP（三视角底图、Seedance 2.5 待机/战斗/移动步态图集与 90° 俯视动作，共 777 KB）
  assets/wuxia/            13 件武侠水墨 WebP（竹林三视角底图、Seedance 2.5 真待机/零抖动移动步态、12 帧单手剑法与重刀动作图集，共 720.6 KB）
code/                      Godot 4 / Phaser / Unity 参考实现
images/
  gif00 ~ gif05            动态演示
  diagrams/{light,dark}/   14 张示意图，浅色 / 深色各一套
skills/                    三个 agent skill
scripts/                   skill 一键安装脚本
source-notes/              重新生成 GIF 和示意图的脚本
```

<details>
<summary>重新生成全部图片</summary>

```bash
pip install playwright pillow numpy imageio-ffmpeg && playwright install chromium
python source-notes/record_gifs.py        # 6 个 GIF（逐帧驱动像素引擎录制）
python source-notes/render_diagrams.py    # 14 张示意图 × 浅色 / 深色
```

</details>

## 内容来源与授权

核心术语和若干起步数值概括自 [@noahduck283](https://x.com/noahduck283) 的[帖子](https://x.com/noahduck283/status/2127948342420492335)，原帖配图是作者的作品，本仓库**不收录**。另外整合了 GDC 演讲、樱井政博专栏、GCORES / GameRes 等公开资料，完整出处见正文第 13 节。

本仓库的正文、示意图、动图、实验室、像素引擎、示例代码和 skill 使用 [MIT License](LICENSE)。引用的第三方文章、演讲、帖子仍归原作者所有，不在 MIT 授权范围内。

致谢：@noahduck283 提出「别对 AI 说做爽一点，把术语和数值给它」；回帖里 @willing_ye 提醒顿帧不要冻住输入；以及 Squirrel Eiserloh、樱井政博、Vlambeer、Celia Wagar、GCORES、GameRes、PlumePHP、sharik.fr、FeelFrames 等公开资料。
