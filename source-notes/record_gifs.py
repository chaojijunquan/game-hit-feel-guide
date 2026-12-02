#!/usr/bin/env python3
"""
Record pixel-engine scenes (source-notes/scenes.html) into GIFs.

Every frame is stepped deterministically inside headless Chromium, screenshotted,
then encoded with ffmpeg palettegen/paletteuse (no dithering -> crisp pixels, small files).

    python source-notes/record_gifs.py              # all scenes
    python source-notes/record_gifs.py hero compare # selected scenes

Needs: playwright (python) + a Chromium build, and ffmpeg (system or `pip install imageio-ffmpeg`).
"""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENES_HTML = ROOT / "source-notes" / "scenes.html"
OUT = ROOT / "images"

# scene name -> output gif
TARGETS = {
    "hero": "gif00-hero-combo.gif",
    "compare": "gif01-hit-sequence-demo.gif",
    "shake": "gif02-trauma-shake-demo.gif",
    "tiers": "gif03-tiered-hitstop-demo.gif",
    "coyote": "gif04-coyote-time-demo.gif",
    "buffer": "gif05-input-buffer-demo.gif",
}


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg  # type: ignore
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:  # pragma: no cover
        raise SystemExit("ffmpeg not found: install ffmpeg or `pip install imageio-ffmpeg`") from exc


def find_chromium() -> str | None:
    """Prefer Playwright's bundled browser; fall back to any downloaded ms-playwright build."""
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "ms-playwright"
    hits = sorted(glob.glob(str(base / "chromium-*" / "chrome-win*" / "chrome.exe")))
    hits += sorted(glob.glob(str(Path.home() / ".cache" / "ms-playwright" / "chromium-*" / "chrome-linux*" / "chrome")))
    return hits[-1] if hits else None


def encode_gif(ffmpeg: str, frames_dir: Path, fps: int, out: Path) -> None:
    graph = "split[a][b];[a]palettegen=max_colors=96:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none"
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(frames_dir / "f%04d.png"),
           "-filter_complex", graph, "-loop", "0", str(out)]
    subprocess.run(cmd, check=True)


def record(names: list[str]) -> None:
    ffmpeg = find_ffmpeg()
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception:
            exe = find_chromium()
            if not exe:
                raise
            browser = p.chromium.launch(executable_path=exe)
        page = browser.new_page(viewport={"width": 1400, "height": 1200}, device_scale_factor=1)
        for name in names:
            page.goto(SCENES_HTML.as_uri() + f"?scene={name}&record=1")
            page.wait_for_function("window.SCENE && window.SCENE.ready")
            frames = page.evaluate("SCENE.frames")
            fps = page.evaluate("SCENE.fps")
            stage = page.locator("#stage")
            with tempfile.TemporaryDirectory() as tmp:
                tmpd = Path(tmp)
                for i in range(frames):
                    page.evaluate("SCENE.step()")
                    stage.screenshot(path=str(tmpd / f"f{i:04d}.png"))
                out = OUT / TARGETS[name]
                encode_gif(ffmpeg, tmpd, fps, out)
                if os.environ.get("KEEP_FRAMES"):
                    keep = ROOT / "source-notes" / "_frames" / name
                    keep.mkdir(parents=True, exist_ok=True)
                    for f in tmpd.glob("*.png"):
                        shutil.copy(f, keep / f.name)
            print(f"  [OK] {out.name}: {frames} frames @ {fps}fps, {out.stat().st_size / 1024:.0f} KB")
        browser.close()


if __name__ == "__main__":
    selected = sys.argv[1:] or list(TARGETS)
    unknown = [n for n in selected if n not in TARGETS]
    if unknown:
        raise SystemExit(f"unknown scene(s): {unknown}; choose from {list(TARGETS)}")
    record(selected)
