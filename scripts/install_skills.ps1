<#
.SYNOPSIS
  一键将 game-hit-feel-{brief,add,eval} 三个自包含 Skill 以物理副本方式安装到本机常用 AI 编程工具。
  同时支持本地运行与远程一行命令安装（无需 git clone、无需 Node.js）。
.EXAMPLE
  # 远程一行安装（推荐）
  irm https://raw.githubusercontent.com/chaojijunquan/game-hit-feel-guide/main/scripts/install_skills.ps1 | iex

  # 已克隆仓库本地运行
  pwsh -File scripts/install_skills.ps1
#>
param(
  [string[]]$Targets = @(
    (Join-Path $HOME '.claude\skills'),
    (Join-Path $HOME '.codex\skills'),
    (Join-Path $HOME '.agents\skills'),
    (Join-Path $HOME '.gemini\config\skills'),
    (Join-Path $HOME '.kimi-code\skills'),
    (Join-Path $HOME '.kimi\skills')
  ),
  [string]$Repo = $(if ($env:HIT_FEEL_REPO) { $env:HIT_FEEL_REPO } else { 'chaojijunquan/game-hit-feel-guide' }),
  [string]$Ref = $(if ($env:HIT_FEEL_REF) { $env:HIT_FEEL_REF } else { 'main' })
)

$ErrorActionPreference = 'Stop'
$SkillNames = @('game-hit-feel-brief', 'game-hit-feel-add', 'game-hit-feel-eval')

$LocalSrc = $null
if ($PSScriptRoot) {
  $candidate = Join-Path (Split-Path -Parent $PSScriptRoot) 'skills'
  if (Test-Path (Join-Path $candidate 'game-hit-feel-brief\SKILL.md')) {
    $LocalSrc = $candidate
  }
}

$TmpDir = $null
try {
  if ($LocalSrc) {
    $SrcRoot = $LocalSrc
    Write-Host "[INFO] Local mode: $SrcRoot" -ForegroundColor Cyan
  } else {
    $TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("hit-feel-skills-" + [System.Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $TmpDir -Force | Out-Null
    $ZipPath = Join-Path $TmpDir 'repo.zip'
    $ZipUrl = "https://github.com/$Repo/archive/refs/heads/$Ref.zip"
    Write-Host "[INFO] Downloading $ZipUrl ..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipPath -UseBasicParsing
    Expand-Archive -Path $ZipPath -DestinationPath $TmpDir -Force
    $Extracted = Get-ChildItem -Path $TmpDir -Directory | Select-Object -First 1
    if (-not $Extracted) { throw "Archive extraction failed: no root directory found." }
    $SrcRoot = Join-Path $Extracted.FullName 'skills'
    if (-not (Test-Path (Join-Path $SrcRoot 'game-hit-feel-brief\SKILL.md'))) {
      throw "skills/ directory not found in downloaded archive."
    }
  }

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
}
finally {
  if ($TmpDir -and (Test-Path $TmpDir)) {
    Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
