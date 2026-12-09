"""Byte-compare code/<engine>/ with skills/game-hit-feel-add/examples/<engine>/."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CODE = ROOT / "code"
SKILL = ROOT / "skills" / "game-hit-feel-add" / "examples"


def files(root: Path) -> dict:
    if not root.is_dir():
        return {}
    found = {}
    for path in root.rglob("*"):
        if path.is_file():
            found[path.relative_to(root).as_posix()] = path
    return found


def main() -> int:
    code_engines = {p.name for p in CODE.iterdir() if p.is_dir()} if CODE.is_dir() else set()
    skill_engines = {p.name for p in SKILL.iterdir() if p.is_dir()} if SKILL.is_dir() else set()
    problems = []
    for eng in sorted(code_engines | skill_engines):
        left = files(CODE / eng)
        right = files(SKILL / eng)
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
    print("mirror ok (%d engines)" % len(code_engines | skill_engines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
