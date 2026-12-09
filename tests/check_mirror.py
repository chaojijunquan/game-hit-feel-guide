"""Byte-compare every engine directory under code/ with skills/game-hit-feel-add/examples/.

Both sides must hold the same set of engine directories, and each pair must match file by file.
godot / phaser / unity must exist and be non-empty. Optional argument: repo root (tests use fixtures).
"""
import sys
from pathlib import Path

REQUIRED = ("godot", "phaser", "unity")


def files(root: Path) -> dict:
    found = {}
    if not root.is_dir():
        return found
    for path in root.rglob("*"):
        if path.is_file():
            found[path.relative_to(root).as_posix()] = path
    return found


def engines(root: Path) -> set:
    if not root.is_dir():
        return set()
    return {p.name for p in root.iterdir() if p.is_dir()}


def check(root: Path) -> list:
    code = root / "code"
    skill = root / "skills" / "game-hit-feel-add" / "examples"
    problems = []
    if not code.is_dir() or not skill.is_dir():
        problems.append("no engine directories found")
    left_set = engines(code)
    right_set = engines(skill)
    for eng in sorted(left_set - right_set):
        problems.append("missing skills examples/%s" % eng)
    for eng in sorted(right_set - left_set):
        problems.append("missing code/%s" % eng)
    for eng in REQUIRED:
        if eng not in left_set and eng not in right_set:
            problems.append("missing engine on both sides: %s" % eng)
    for eng in sorted((left_set & right_set) | set(REQUIRED)):
        if eng not in left_set or eng not in right_set:
            continue
        left = files(code / eng)
        right = files(skill / eng)
        if not left and not right:
            if eng in REQUIRED:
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
    return problems


def main(argv: list) -> int:
    root = Path(argv[1]).resolve() if len(argv) > 1 else Path(__file__).resolve().parents[1]
    problems = check(root)
    if problems:
        print("\n".join(problems))
        return 1
    count = len(engines(root / "code"))
    print("mirror ok (%d engines)" % count)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
