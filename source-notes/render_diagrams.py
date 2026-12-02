#!/usr/bin/env python3
"""
Render the 14 static figures (source-notes/diagrams.html) in light and dark themes.

    python source-notes/render_diagrams.py            # all figures, both themes
    python source-notes/render_diagrams.py fig04      # one figure

Output: images/diagrams/{light,dark}/figNN-*.png  (2x device pixel ratio)
"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from record_gifs import find_chromium  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "source-notes" / "diagrams.html"
OUT = ROOT / "images" / "diagrams"

FIGS = {
    "fig01": "fig01-channels",
    "fig02": "fig02-hitstop-timeline",
    "fig03": "fig03-trauma-shake",
    "fig04": "fig04-frame-by-frame",
    "fig05": "fig05-hitstop-by-genre",
    "fig06": "fig06-layered-audio",
    "fig07": "fig07-tier-recipe",
    "fig08": "fig08-input-buffer",
    "fig09": "fig09-feedback-director",
    "fig10": "fig10-eval-radar",
    "fig11": "fig11-pickup-pitch",
    "fig12": "fig12-player-bias",
    "fig13": "fig13-frame-budget",
    "fig14": "fig14-danger-feedback",
}


def main(selected: list[str]) -> None:
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception:
            exe = find_chromium()
            if not exe:
                raise
            browser = p.chromium.launch(executable_path=exe)
        page = browser.new_page(viewport={"width": 1100, "height": 900}, device_scale_factor=2)
        for theme in ("light", "dark"):
            (OUT / theme).mkdir(parents=True, exist_ok=True)
            for fig in selected:
                page.goto(HTML.as_uri() + f"?fig={fig}&theme={theme}")
                page.wait_for_function("window.FIG_READY === true")
                page.wait_for_timeout(120)
                out = OUT / theme / f"{FIGS[fig]}.png"
                page.locator("#fig").screenshot(path=str(out))
                print(f"  [OK] {theme}/{out.name}")
        browser.close()


if __name__ == "__main__":
    sel = sys.argv[1:] or list(FIGS)
    bad = [f for f in sel if f not in FIGS]
    if bad:
        raise SystemExit(f"unknown figure(s): {bad}")
    main(sel)
