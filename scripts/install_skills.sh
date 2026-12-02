#!/usr/bin/env bash
set -euo pipefail

# 将 game-hit-feel-{brief,add,eval} 三个自包含 Skill 以物理副本安装到本机 AI 编程工具
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SRC_ROOT="${REPO_ROOT}/skills"
SKILLS=("game-hit-feel-brief" "game-hit-feel-add" "game-hit-feel-eval")

TARGETS=(
  "${HOME}/.claude/skills"
  "${HOME}/.codex/skills"
  "${HOME}/.agents/skills"
  "${HOME}/.gemini/config/skills"
  "${HOME}/.kimi-code/skills"
  "${HOME}/.kimi/skills"
)

for target in "${TARGETS[@]}"; do
  mkdir -p "${target}"
  for skill in "${SKILLS[@]}"; do
    rm -rf "${target:?}/${skill}"
    cp -R "${SRC_ROOT}/${skill}" "${target}/${skill}"
  done
  echo "[OK] Installed 3 skills -> ${target}"
done

echo ""
echo "Done! Restart your CLI / IDE session to load the updated skills."
