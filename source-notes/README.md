# source-notes

重新生成仓库里所有图片的脚本。两类素材都由浏览器渲染，所以在 Windows / macOS / Linux 上结果一致。

| 脚本 | 输入 | 输出 |
|---|---|---|
| `record_gifs.py` | `scenes.html`（用 `demo/engine/hitfeel.js` 编排 6 个场景） | `images/gif00 ~ gif05` |
| `render_diagrams.py` | `diagrams.html`（SVG + 像素引擎画面） | `images/diagrams/{light,dark}/fig01 ~ fig14` |

```bash
pip install playwright pillow numpy imageio-ffmpeg
playwright install chromium
python source-notes/record_gifs.py              # 全部 GIF；也可以只录某几个：hero compare shake tiers coyote buffer
python source-notes/render_diagrams.py          # 全部示意图；也可以只渲染某几张：fig04 fig12
```

- GIF 是逐帧驱动引擎（`SCENE.step()`）后截图，再用 ffmpeg `palettegen` / `paletteuse`（不抖动）编码，像素边缘保持锐利。设置 `KEEP_FRAMES=1` 会把 PNG 帧留在 `source-notes/_frames/` 里方便检查。
- 想预览场景，直接在浏览器打开 `scenes.html?scene=hero`（或 compare / shake / tiers / coyote / buffer）；示意图打开 `diagrams.html?fig=fig01&theme=dark`。
- 字体用 Noto Sans SC，系统没有时回退到微软雅黑 / 苹方。
