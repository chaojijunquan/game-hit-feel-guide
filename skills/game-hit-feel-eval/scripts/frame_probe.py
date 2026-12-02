#!/usr/bin/env python3
"""
frame_probe.py —— 打击感评测取证工具（配合 game-hit-feel-eval）

把一段录屏（mp4 / mov / webm / gif）拆成逐帧数据，帮你数顿帧、找闪白、量震屏：

  1. timeline.csv   每帧：画面变化量、亮像素占比、估计的整屏位移（震屏）
  2. events.md      自动标出的候选事件：闪白帧、静止段（疑似顿帧）、大位移段（疑似震屏）
  3. sheet_*.png    指定时间点前后的逐帧拼图（带帧号），用来人工 / 让多模态模型逐帧确认

用法：
  python frame_probe.py rec.mp4                         # 全片扫描，输出到 rec_probe/
  python frame_probe.py rec.mp4 --around 3.20 --span 24  # 额外输出 3.20s 附近 24 帧的拼图
  python frame_probe.py rec.mp4 --roi 0,300,960,280      # 只看画面某块区域（x,y,w,h）
  python frame_probe.py rec.gif --fps 60                 # GIF/图片序列按 60fps 计帧

依赖：numpy、Pillow；读视频需要 imageio + imageio-ffmpeg（pip install imageio imageio-ffmpeg）。
结论只是「候选」：顿帧期间火花、受击抖动、震屏都会让画面不完全静止，最终以拼图人工核对为准。
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def load_frames(path: Path, fps_override: float | None, max_w: int = 480):
    """Yield (index, RGB uint8 array downscaled) and return fps."""
    suffix = path.suffix.lower()
    frames, fps = [], fps_override
    if suffix == ".gif":
        im = Image.open(path)
        durations = []
        i = 0
        while True:
            try:
                im.seek(i)
            except EOFError:
                break
            durations.append(im.info.get("duration", 16) or 16)
            frames.append(np.asarray(im.convert("RGB")))
            i += 1
        if fps is None:
            fps = 1000.0 / float(np.median(durations))
    else:
        import imageio.v3 as iio  # type: ignore
        meta = iio.immeta(path)
        if fps is None:
            fps = float(meta.get("fps", 60.0))
        for fr in iio.imiter(path):
            frames.append(np.asarray(fr)[..., :3])
    out = []
    scale = 1.0
    for fr in frames:
        h, w = fr.shape[:2]
        if w > max_w:
            scale = max_w / w
            fr = np.asarray(Image.fromarray(fr).resize((max_w, int(h * scale)), Image.BILINEAR))
        out.append(fr)
    return out, float(fps), scale


def phase_shift(a: np.ndarray, b: np.ndarray) -> tuple[int, int]:
    """Integer global translation from a to b via phase correlation (grayscale float arrays)."""
    fa, fb = np.fft.fft2(a), np.fft.fft2(b)
    r = fa * np.conj(fb)
    r /= np.abs(r) + 1e-9
    c = np.abs(np.fft.ifft2(r))
    y, x = np.unravel_index(np.argmax(c), c.shape)
    h, w = a.shape
    if y > h // 2:
        y -= h
    if x > w // 2:
        x -= w
    return int(x), int(y)


def analyse(frames, roi):
    rows = []
    prev = None
    for i, fr in enumerate(frames):
        if roi:
            x, y, w, h = roi
            fr = fr[y:y + h, x:x + w]
        g = fr.astype(np.float32).mean(axis=2)
        bright = float((g > 235).mean())
        if prev is None:
            rows.append({"frame": i, "diff": 0.0, "changed": 0.0, "bright": bright, "dx": 0, "dy": 0})
        else:
            dx, dy = phase_shift(prev, g)
            aligned = np.roll(np.roll(g, dy, axis=0), dx, axis=1)
            d = np.abs(aligned - prev)
            rows.append({"frame": i, "diff": float(d.mean()), "changed": float((d > 18).mean()), "bright": bright, "dx": dx, "dy": dy})
        prev = g
    return rows


def find_events(rows, fps):
    ev = []
    changed = np.array([r["changed"] for r in rows])
    bright = np.array([r["bright"] for r in rows])
    motion = np.median(changed[changed > 0]) if (changed > 0).any() else 0
    # flash: bright-pixel share jumps vs the previous frame
    for i in range(1, len(rows)):
        if bright[i] - bright[i - 1] > max(0.004, bright[i - 1] * 0.5):
            ev.append({"type": "flash?", "frame": i, "t": i / fps, "note": f"亮像素 {bright[i - 1]:.3f} → {bright[i]:.3f}"})
    # low-motion run right after a high-change frame: a *hint* for hitstop (sparks, jitter and shake keep frames from being identical)
    thr = motion * 0.35
    i = 1
    while i < len(rows):
        if changed[i] <= thr and changed[i - 1] > motion:
            j = i
            while j < len(rows) and changed[j] <= thr:
                j += 1
            n = j - i
            if 1 <= n <= 30:
                ev.append({"type": "low-motion?", "frame": i, "t": i / fps, "note": f"{n} 帧低运动（可能是顿帧的一部分，以拼图为准）"})
            i = j
        else:
            i += 1
    # shake: global shift magnitude
    shifts = [abs(r["dx"]) + abs(r["dy"]) for r in rows]
    i = 0
    while i < len(rows):
        if shifts[i] >= 2:
            j = i
            peak = 0
            while j < len(rows) and (shifts[j] >= 1 or (j + 1 < len(rows) and shifts[j + 1] >= 1)):
                peak = max(peak, shifts[j]); j += 1
            ev.append({"type": "shake?", "frame": i, "t": i / fps, "note": f"持续 {j - i} 帧，峰值位移 {peak}px（缩放后画面）"})
            i = j
        else:
            i += 1
    return sorted(ev, key=lambda e: e["frame"])


def contact_sheet(frames, start, span, out: Path, cols=6):
    sel = list(range(max(0, start), min(len(frames), start + span)))
    if not sel:
        return None
    h, w = frames[0].shape[:2]
    scale = min(1.0, 260 / w)
    tw, th = int(w * scale), int(h * scale)
    rows = (len(sel) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + 6) + 6, rows * (th + 26) + 6), (20, 22, 32))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("arial.ttf", 14)
    except Exception:
        font = ImageFont.load_default()
    for k, idx in enumerate(sel):
        x, y = 6 + (k % cols) * (tw + 6), 6 + (k // cols) * (th + 26)
        sheet.paste(Image.fromarray(frames[idx]).resize((tw, th), Image.NEAREST), (x, y + 20))
        d.text((x, y + 2), f"#{idx}", fill=(255, 205, 117), font=font)
    sheet.save(out)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video", type=Path)
    ap.add_argument("--fps", type=float, default=None, help="覆盖帧率（GIF 或元数据不准时）")
    ap.add_argument("--roi", type=str, default=None, help="只分析这块区域：x,y,w,h（原始视频像素坐标）")
    ap.add_argument("--around", type=float, action="append", default=[], help="输出该秒数附近的逐帧拼图，可重复")
    ap.add_argument("--span", type=int, default=24, help="拼图帧数")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    frames, fps, scale = load_frames(args.video, args.fps)
    roi = tuple(int(int(v) * scale) for v in args.roi.split(",")) if args.roi else None
    out = args.out or args.video.with_name(args.video.stem + "_probe")
    out.mkdir(parents=True, exist_ok=True)

    rows = analyse(frames, roi)
    with open(out / "timeline.csv", "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=list(rows[0].keys()) + ["t"])
        wr.writeheader()
        for r in rows:
            wr.writerow({**r, "t": round(r["frame"] / fps, 4)})
    events = find_events(rows, fps)
    (out / "events.json").write_text(json.dumps({"fps": fps, "frames": len(frames), "events": events}, ensure_ascii=False, indent=2), encoding="utf-8")
    lines = [f"# frame_probe：{args.video.name}", "", f"- 帧数 {len(frames)}，按 {fps:.2f} fps 计（1 帧 ≈ {1000 / fps:.1f}ms）", "- 以下均为**候选**，请对照拼图逐帧确认后再写进评测报告", "",
             "| 类型 | 帧号 | 时间 | 说明 |", "|---|---|---|---|"]
    lines += [f"| {e['type']} | {e['frame']} | {e['t']:.3f}s | {e['note']} |" for e in events]
    (out / "events.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    sheets = []
    for t in args.around:
        start = int(round(t * fps)) - args.span // 3
        p = contact_sheet(frames, start, args.span, out / f"sheet_{t:.2f}s.png")
        if p:
            sheets.append(p.name)
    if not args.around:
        # 闪白几乎总是落在命中帧上：围绕前几次闪白各出一张拼图，从拼图里数「画面定住了几帧」
        anchors = [e for e in events if e["type"] == "flash?"] or [e for e in events if e["type"] == "low-motion?"]
        for e in anchors[:4]:
            p = contact_sheet(frames, e["frame"] - 4, args.span, out / f"sheet_f{e['frame']}.png")
            if p:
                sheets.append(p.name)
    print(f"{len(frames)} frames @ {fps:.2f}fps -> {out}")
    print(f"events: {len(events)}  sheets: {', '.join(sheets) or '-'}")


if __name__ == "__main__":
    main()
