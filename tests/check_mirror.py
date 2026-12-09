"""Byte-compare code/<engine>/ with skills/game-hit-feel-add/examples/<engine>/."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CODE = ROOT / "code"
SKILL = ROOT / "skills" / "game-hit-feel-add" / "examples"
REQUIRED = ("godot", "phaser", "unity")


def files(root: Path) -> dict:
    found = {}
    if not root.is_dir():
        return found
    for path in root.rglob("*"):
        if path.is_file():
            found[path.relative_to(root).as_posix()] = path
    return found


def main() -> int:
    problems = []
    if not CODE.is_dir() or not SKILL.is_dir():
        problems.append("no engine directories found")
    for eng in REQUIRED:
        left_dir = CODE / eng
        right_dir = SKILL / eng
        if not left_dir.is_dir() and not right_dir.is_dir():
            problems.append("missing engine on both sides: %s" % eng)
            continue
        if not left_dir.is_dir():
            problems.append("missing code/%s" % eng)
            continue
        if not right_dir.is_dir():
            problems.append("missing skills examples/%s" % eng)
            continue
        left = files(left_dir)
        right = files(right_dir)
        if not left and not right:
            problems.append("empty engine on both sides: %s" % eng)
            continue
        if not left:
            problems.append("empty code/%s" % eng)
            continue
        if not right:
            problems.append("empty skills examples/%s" % eng)
            continue
        for name in sorted(set(left) | set(right)):
            if name not in left:
                problems.append("missing in code/%s: %s" % (eng, name))
            elif name not in right:
                problems.append("missing in skills examples/%s: %s" % (eng, name))
            elif left[name].read_bytes() != right[name].read_bytes():
                problems.append("differ: %s/%s" % (eng, name))
    if problems:
        print("\n".join(problems))
        return 1
    print("mirror ok (%d engines)" % len(REQUIRED))
    return 0


if __name__ == "__main__":
    sys.exit(main())
