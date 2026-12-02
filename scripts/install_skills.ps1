<#
.SYNOPSIS
  将 game-hit-feel-{brief,add,eval} 三个自包含 Skill 以物理副本方式安装到本机常用 AI 编程工具中。
.EXAMPLE
  pwsh -File scripts/install_skills.ps1
#>
[CmdletBinding()]
param(
  [string[]]$Targets = @(
    "$HOME\.claude\skills",
    "$HOME\.codex\skills",
    "$HOME\.agents\skills",
    "$HOME\.gemini\config\skills",
    "$HOME\.kimi-code\skills",
    "$HOME\.kimi\skills"
  )
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$SrcRoot = Join-Path $RepoRoot 'skills'
$SkillNames = @('game-hit-feel-brief', 'game-hit-feel-add', 'game-hit-feel-eval')

foreach ($target in $Targets) {
  if (-not (Test-Path $target)) {
    New-Item -ItemType Directory -Path $target -Force | Out-Null
  }
  foreach ($skill in $SkillNames) {
    $src = Join-Path $SrcRoot $skill
    $dst = Join-Path $target $skill
    if (Test-Path $dst) {
      Remove-Item -Path $dst -Recurse -Force
    }
    Copy-Item -Path $src -Destination $dst -Recurse -Force
  }
  Write-Host "[OK] Installed 3 skills -> $target" -ForegroundColor Green
}

Write-Host "`nDone! Restart your CLI / IDE session to load the updated skills." -ForegroundColor Cyan
