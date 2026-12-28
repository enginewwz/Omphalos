#requires -Version 5.1
<#
.SYNOPSIS
    在 Vibe Map 的 v1 (0.1.3) 与 v2 (latest main) 之间切换。

.DESCRIPTION
    切换时会：
      1. 同步 origin/main（v2 默认拉取最新；v1 固定到 0.1.3 的提交）。
      2. 检出目标版本并应用本地 Windows 路径修复。
      3. 按版本保存/恢复会话地图状态，避免 v1 无法读取 v2 状态。
      4. 通过更新 profile 中的一行注释触发 DSH HMR 重新加载插件。

.PARAMETER Version
    目标版本：v1 或 v2（也可写 1 / 2 / 0.1.3 / 0.2.0）。省略时交互式询问。

.PARAMETER DshProfile
    DSH profile 名称，默认 desktop。

.PARAMETER NoSync
    切换 v2 时不执行 git fetch，直接使用本地现有的 origin/main。

.PARAMETER NoReload
    不触发 DSH 热重载；下次启动 DSH 时生效。
#>
[CmdletBinding()]
param(
    [string]$Version,
    [Alias('Profile')]
    [string]$DshProfile = 'desktop',
    [switch]$NoSync,
    [switch]$NoReload
)

$ErrorActionPreference = 'Stop'

# 仓库根目录：脚本位于 <repo>/scripts 时取其上一级；也兼容把脚本放在仓库旁边的用法。
$Repo = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $Repo 'plugin\package.json'))) {
    $Repo = Join-Path $PSScriptRoot 'vibe-map'
}
if (-not (Test-Path -LiteralPath (Join-Path $Repo 'plugin\package.json'))) {
    throw "找不到 Vibe Map 仓库：$Repo"
}

$DshHome = if ($env:DSH_HOME) {
    $env:DSH_HOME
}
elseif ($env:USERPROFILE) {
    Join-Path $env:USERPROFILE '.dsh'
}
else {
    Join-Path $HOME '.dsh'
}
$ProfileDir = Join-Path $DshHome "profiles\$DshProfile"
$ProfilePatch = Join-Path $ProfileDir 'cordis.patch.yml'
if (-not (Test-Path -LiteralPath $ProfilePatch)) {
    throw "找不到 DSH profile 配置文件：$ProfilePatch"
}

$StateRoot = Join-Path $DshHome 'vibe-map'
$ActiveStatesDir = Join-Path $StateRoot 'sessions'
$SwitchRoot = Join-Path $StateRoot 'version-switch'
$StashV1Dir = Join-Path $SwitchRoot 'v1'
$StashV2Dir = Join-Path $SwitchRoot 'v2'
$CurrentVersionFile = Join-Path $SwitchRoot 'current.txt'

$V1Commit = '24331c7'
$V2Ref = 'origin/main'

function Write-Step {
    param([string]$Message)
    Write-Host $Message
}

function Invoke-Git {
    param(
        [Parameter(Mandatory = $true)]
        [string[]]$GitArgs
    )
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & git -C $Repo @GitArgs 2>&1
        $code = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) {
        $text = (($output | ForEach-Object { "$_" }) -join [Environment]::NewLine).Trim()
        throw "git $($GitArgs -join ' ') 失败（退出码 $code）`n$text"
    }
    return @($output | ForEach-Object { "$_" })
}

function Resolve-GitCommit {
    param([string]$Ref)
    return (((Invoke-Git -GitArgs @('rev-parse', '--verify', "${Ref}^{commit}")) -join '').Trim())
}

function Get-StateFiles {
    param([string]$Directory)
    if (-not (Test-Path -LiteralPath $Directory)) {
        return @()
    }
    return @(Get-ChildItem -LiteralPath $Directory -Filter '*.json' -File -ErrorAction SilentlyContinue | Sort-Object Name)
}

function Read-StateVersion {
    param([System.IO.FileInfo]$File)
    try {
        $json = Get-Content -LiteralPath $File.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($null -eq $json.version) {
            throw '缺少 version 字段'
        }
        return [int]$json.version
    }
    catch {
        throw "无法读取状态文件 $($File.FullName)：$($_.Exception.Message)"
    }
}

function Ensure-Directory {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -ItemType Directory -Force -Path $Path | Out-Null
    }
}

function Backup-SwitchState {
    $backupRoot = Join-Path $SwitchRoot 'backups'
    Ensure-Directory $backupRoot
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = Join-Path $backupRoot $stamp
    $suffix = 1
    while (Test-Path -LiteralPath $backupPath) {
        $backupPath = Join-Path $backupRoot ("$stamp-$suffix")
        $suffix += 1
    }
    New-Item -ItemType Directory -Force -Path $backupPath | Out-Null

    $parts = @(
        @{ Source = $ActiveStatesDir; Name = 'sessions' },
        @{ Source = $StashV1Dir; Name = 'v1' },
        @{ Source = $StashV2Dir; Name = 'v2' }
    )
    foreach ($part in $parts) {
        if (Test-Path -LiteralPath $part.Source) {
            Copy-Item -LiteralPath $part.Source -Destination (Join-Path $backupPath $part.Name) -Recurse -Force
        }
    }

    $oldBackups = @(Get-ChildItem -LiteralPath $backupRoot -Directory | Sort-Object Name -Descending | Select-Object -Skip 5)
    foreach ($oldBackup in $oldBackups) {
        Remove-Item -LiteralPath $oldBackup.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }
    return $backupPath
}

function Sync-VersionStates {
    param([string]$TargetLabel)

    Ensure-Directory $ActiveStatesDir
    Ensure-Directory $StashV1Dir
    Ensure-Directory $StashV2Dir

    $activeFiles = @(Get-StateFiles $ActiveStatesDir)

    if ($TargetLabel -eq 'v1') {
        $moveToV2 = @()
        $activeV1Names = @{}
        foreach ($file in $activeFiles) {
            if ((Read-StateVersion $file) -eq 1) {
                $activeV1Names[$file.Name] = $true
            }
            else {
                $moveToV2 += $file
            }
        }

        $v1StashFiles = @(Get-StateFiles $StashV1Dir)
        foreach ($file in $v1StashFiles) {
            if ($activeV1Names.ContainsKey($file.Name)) {
                throw "状态冲突：$($file.Name) 同时存在活动 v1 状态和 v1 暂存状态，已停止且未修改状态。"
            }
        }

        foreach ($file in $moveToV2) {
            Move-Item -LiteralPath $file.FullName -Destination (Join-Path $StashV2Dir $file.Name) -Force
        }
        foreach ($file in $v1StashFiles) {
            Move-Item -LiteralPath $file.FullName -Destination (Join-Path $ActiveStatesDir $file.Name) -Force
        }
    }
    else {
        $activeByName = @{}
        foreach ($file in $activeFiles) {
            $activeByName[$file.Name] = $file
        }

        $v2StashFiles = @(Get-StateFiles $StashV2Dir)
        foreach ($file in $v2StashFiles) {
            if ($activeByName.ContainsKey($file.Name)) {
                $activeFile = $activeByName[$file.Name]
                if ((Read-StateVersion $activeFile) -ne 1) {
                    throw "状态冲突：$($file.Name) 同时存在活动 v2+ 状态和 v2 暂存状态，已停止且未修改状态。"
                }
            }
        }

        foreach ($file in $v2StashFiles) {
            if ($activeByName.ContainsKey($file.Name)) {
                $activeFile = $activeByName[$file.Name]
                Move-Item -LiteralPath $activeFile.FullName -Destination (Join-Path $StashV1Dir $file.Name) -Force
            }
            Move-Item -LiteralPath $file.FullName -Destination (Join-Path $ActiveStatesDir $file.Name) -Force
        }
    }
}

function Remove-StaleActiveStates {
    param([string]$TargetLabel)

    if ($TargetLabel -ne 'v1') {
        return
    }

    $staleFiles = @()
    foreach ($file in @(Get-StateFiles $ActiveStatesDir)) {
        if ((Read-StateVersion $file) -ne 1) {
            $staleFiles += $file
        }
    }
    if ($staleFiles.Count -eq 0) {
        return
    }

    $staleDir = Join-Path $SwitchRoot 'stale'
    Ensure-Directory $staleDir
    foreach ($file in $staleFiles) {
        $dest = Join-Path $staleDir ((Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + $file.Name)
        Move-Item -LiteralPath $file.FullName -Destination $dest -Force
    }
    Write-Host "检测到旧版本插件在重载期间写入的残留状态，已隔离 $($staleFiles.Count) 个文件到：$staleDir" -ForegroundColor Yellow
}

function Ensure-WindowsPathFix {
    $utilPath = Join-Path $Repo 'plugin\host\util.js'
    if (-not (Test-Path -LiteralPath $utilPath)) {
        throw "找不到 $utilPath"
    }

    $bytes = [System.IO.File]::ReadAllBytes($utilPath)
    $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
    $text = [System.Text.Encoding]::UTF8.GetString($bytes)
    if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) {
        $text = $text.Substring(1)
    }

    if ($text.Contains('normalizedParent')) {
        return
    }

    $newline = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
    $oldBlock = (@(
        'export function isChildPath(parent, candidate) {'
        '  return candidate === parent || candidate.startsWith(`${parent}/`)'
        '}'
    ) -join $newline)
    $newBlock = (@(
        'export function isChildPath(parent, candidate) {'
        '  const normalizedParent = toPosix(parent).replace(/\/+$/, "")'
        '  const normalizedCandidate = toPosix(candidate).replace(/\/+$/, "")'
        '  return normalizedCandidate === normalizedParent || normalizedCandidate.startsWith(`${normalizedParent}/`)'
        '}'
    ) -join $newline)

    if (-not $text.Contains($oldBlock)) {
        Write-Host '警告：没有找到预期的 isChildPath 实现，可能上游已重构代码；未应用 Windows 路径修复。' -ForegroundColor Yellow
        return
    }

    $text = $text.Replace($oldBlock, $newBlock)
    $encoding = New-Object System.Text.UTF8Encoding($hasBom)
    [System.IO.File]::WriteAllText($utilPath, $text, $encoding)
    Write-Step '已应用本地 Windows 路径修复。'
}

function Update-ProfileReloadMarker {
    param([string]$TargetLabel)

    $bytes = [System.IO.File]::ReadAllBytes($ProfilePatch)
    $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
    $text = [System.Text.Encoding]::UTF8.GetString($bytes)
    if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) {
        $text = $text.Substring(1)
    }

    $text = [regex]::Replace($text, '(?m)^#[ \t]*\[vibe-map-switch\][^\r\n]*(?:\r?\n)?', '')
    $newline = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
    if ($text.Length -gt 0 -and -not $text.EndsWith("`n")) {
        $text += $newline
    }
    $text += "# [vibe-map-switch] reload $TargetLabel $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff')" + $newline

    $encoding = New-Object System.Text.UTF8Encoding($hasBom)
    [System.IO.File]::WriteAllText($ProfilePatch, $text, $encoding)
}

function Test-DshRunning {
    return $null -ne (Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)
}

try {
    if ([string]::IsNullOrWhiteSpace($Version)) {
        Write-Host ''
        Write-Host '请选择要切换到的 Vibe Map 版本：'
        Write-Host '  1) v1 = 0.1.3（旧版）'
        Write-Host '  2) v2 = main（新版/最新）'
        Write-Host ''
        $Version = Read-Host '输入 1 或 2'
    }

    $choice = $Version.Trim().ToLowerInvariant()
    if ($choice -in @('v1', '1', '1.0', '0.1.3')) {
        $targetLabel = 'v1'
    }
    elseif ($choice -in @('v2', '2', '2.0', '0.2.0', 'main')) {
        $targetLabel = 'v2'
    }
    else {
        throw "未知版本 '$Version'，可选 v1 或 v2。"
    }

    $currentManifest = Get-Content -LiteralPath (Join-Path $Repo 'plugin\package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $currentHead = ((Invoke-Git -GitArgs @('log', '-1', '--oneline')) -join ' ').Trim()
    $marker = if (Test-Path -LiteralPath $CurrentVersionFile) {
        (Get-Content -LiteralPath $CurrentVersionFile -Raw -Encoding UTF8).Trim()
    }
    else {
        '(未记录)'
    }
    Write-Step "当前工作区：$($currentManifest.version) @ $currentHead（切换记录：$marker）"

    if ($targetLabel -eq 'v1') {
        try {
            $targetSha = Resolve-GitCommit $V1Commit
        }
        catch {
            Write-Step '本地没有 v1 提交，尝试从 origin 获取...'
            Invoke-Git -GitArgs @('-c', 'http.sslBackend=openssl', 'fetch', 'origin', 'main') | Out-Null
            $targetSha = Resolve-GitCommit $V1Commit
        }
    }
    else {
        if (-not $NoSync) {
            Write-Step '正在同步 origin/main ...'
            try {
                Invoke-Git -GitArgs @('-c', 'http.sslBackend=openssl', 'fetch', 'origin', 'main') | Out-Null
            }
            catch {
                Write-Step 'OpenSSL 拉取失败，改用 Git 默认 TLS 配置重试...'
                Invoke-Git -GitArgs @('fetch', 'origin', 'main') | Out-Null
            }
        }
        $targetSha = Resolve-GitCommit $V2Ref
    }

    $targetVersion = (((Invoke-Git -GitArgs @('show', "${targetSha}:plugin/package.json")) -join "`n") | ConvertFrom-Json).version
    Write-Step "目标版本：$targetLabel = $targetVersion @ $($targetSha.Substring(0, 7))"

    # 只允许本脚本管理的 util.js 修复处于未提交状态。
    $staged = @(Invoke-Git -GitArgs @('diff', '--cached', '--name-only') | Where-Object { $_.Trim() -ne '' })
    if ($staged.Count -gt 0) {
        throw "仓库有已暂存的修改，请先提交或撤销后再切换：`n$($staged -join "`n")"
    }

    $statusLines = @(Invoke-Git -GitArgs @('status', '--porcelain', '--untracked-files=no') | Where-Object { $_.Trim() -ne '' })
    $utilModified = $false
    $otherChanges = @()
    foreach ($line in $statusLines) {
        $pathText = $line.Substring(3).Trim('"')
        if ($pathText -eq 'plugin/host/util.js') {
            $utilModified = $true
        }
        else {
            $otherChanges += $line
        }
    }
    if ($otherChanges.Count -gt 0) {
        throw "仓库有未提交修改，请先提交或暂存后再切换：`n$($otherChanges -join "`n")"
    }

    if ($utilModified) {
        $numstat = @(Invoke-Git -GitArgs @('diff', '--numstat', '--', 'plugin/host/util.js'))
        $parts = if ($numstat.Count -gt 0) { $numstat[0] -split '\s+' } else { @() }
        if ($numstat.Count -ne 1 -or $parts.Length -lt 3 -or $parts[0] -ne '3' -or $parts[1] -ne '1') {
            throw 'plugin/host/util.js 有额外修改，脚本不会覆盖它。请先提交或暂存后再运行。'
        }
        Invoke-Git -GitArgs @('checkout', 'HEAD', '--', 'plugin/host/util.js') | Out-Null
    }

    Write-Step '正在切换插件代码...'
    Invoke-Git -GitArgs @('switch', '--detach', $targetSha) | Out-Null
    Ensure-WindowsPathFix

    $stateBackup = Backup-SwitchState
    Write-Step "地图状态已备份：$stateBackup"
    Sync-VersionStates -TargetLabel $targetLabel

    Ensure-Directory $SwitchRoot
    [System.IO.File]::WriteAllText($CurrentVersionFile, $targetLabel, (New-Object System.Text.UTF8Encoding($false)))

    if ($NoReload) {
        Write-Step '已跳过热重载（-NoReload）；下次启动 DSH 时生效。'
    }
    elseif (Test-DshRunning) {
        Update-ProfileReloadMarker -TargetLabel $targetLabel
        Write-Step '已通知 DSH 重新加载插件，正在等待重载...'
        Start-Sleep -Seconds 8
        Remove-StaleActiveStates -TargetLabel $targetLabel
        Write-Step '重载请求已发出。如果地图界面没有更新，请刷新页面；仍不生效时可在插件页关闭再打开 Vibe Map。'
    }
    else {
        Write-Step 'DSH 当前未运行；下次启动时会直接加载所选版本。'
    }

    Write-Host ''
    Write-Host "切换完成：$targetLabel（$targetVersion）" -ForegroundColor Green
    Write-Host "提交：$targetSha" -ForegroundColor DarkGray
    Write-Host '每个版本的地图状态分开保存，切回另一版本时会恢复对应状态。' -ForegroundColor DarkGray
}
catch {
    Write-Host ''
    Write-Host ("切换失败：" + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
