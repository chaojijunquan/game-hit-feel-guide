#!/usr/bin/env bash
set -euo pipefail

# 一键将 game-hit-feel-{brief,add,eval} 三个自包含 Skill 以物理副本安装到本机 AI 编程工具
# 支持两种用法：
#   1) 远程一行安装（无需 git clone、无需 Node）：
#      curl -fsSL https://raw.githubusercontent.com/chaojijunquan/game-hit-feel-guide/main/scripts/install_skills.sh | bash
#   2) 已克隆仓库本地运行：
#      bash scripts/install_skills.sh

REPO="${HIT_FEEL_REPO:-chaojijunquan/game-hit-feel-guide}"
REF="${HIT_FEEL_REF:-main}"
SKILLS=("game-hit-feel-brief" "game-hit-feel-add" "game-hit-feel-eval")

TARGETS=(
  "${HOME}/.claude/skills"
  "${HOME}/.codex/skills"
  "${HOME}/.agents/skills"
  "${HOME}/.gemini/config/skills"
  "${HOME}/.kimi-code/skills"
  "${HOME}/.kimi/skills"
)

SRC_ROOT=""
TMP_DIR=""

cleanup() {
  if [[ -n "${TMP_DIR}" && -d "${TMP_DIR}" ]]; then
    rm -rf "${TMP_DIR}"
  fi
}
trap cleanup EXIT

if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  CANDIDATE="$(cd "${SCRIPT_DIR}/.." && pwd)/skills"
  if [[ -f "${CANDIDATE}/game-hit-feel-brief/SKILL.md" ]]; then
    SRC_ROOT="${CANDIDATE}"
    echo "[INFO] Local mode: ${SRC_ROOT}"
  fi
fi

if [[ -z "${SRC_ROOT}" ]]; then
  TMP_DIR="$(mktemp -d)"
  TAR_URL="https://github.com/${REPO}/archive/refs/heads/${REF}.tar.gz"
  echo "[INFO] Downloading ${TAR_URL} ..."
  curl -fsSL "${TAR_URL}" | tar -xz -C "${TMP_DIR}"
  EXTRACTED="$(find "${TMP_DIR}" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  if [[ -z "${EXTRACTED}" || ! -f "${EXTRACTED}/skills/game-hit-feel-brief/SKILL.md" ]]; then
    echo "[ERROR] skills/ directory not found in downloaded archive." >&2
    exit 1
  fi
  SRC_ROOT="${EXTRACTED}/skills"
fi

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
