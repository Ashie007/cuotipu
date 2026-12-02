<#
  Register-Autostart.ps1
  重建「桃花岛-逍遥错题铺」登录自启计划任务（无需管理员权限）

  背景
  ----
  服务由 node 承载，监听 127.0.0.1:8899。计划任务在用户登录时调用 autostart.js，
  由它判断端口是否已占用：未占用则派生隐藏窗口的 server.js，已占用则直接退出。
  这样重复登录、多次触发都不会起第二个实例。

  用法
  ----
    powershell -ExecutionPolicy Bypass -File scripts\Register-Autostart.ps1
    powershell -ExecutionPolicy Bypass -File scripts\Register-Autostart.ps1 -Unregister
    powershell -ExecutionPolicy Bypass -File scripts\Register-Autostart.ps1 -Restart   # 改完代码后重启服务

  说明
  ----
  - 使用 AtLogOn 而非 AtStartup：node 为用户级进程，开机时无用户会话，AtStartup 会失败。
  - RunLevel Limited（普通权限）：不需要管理员，避免 UAC 弹窗。
  - 任务名与 autostart.js 头部注释保持一致，便于日后对照。
#>

param(
    [switch]$Unregister,
    [switch]$Restart,
    [string]$NodeExe = "",
    [string]$TaskName = "TaohuadaoCuotipuAutostart"
)

$ErrorActionPreference = "Stop"
$RepoDir = Split-Path -Parent $PSScriptRoot
$AutostartJs = Join-Path $RepoDir "autostart.js"

# -Restart：只重启服务，不改动任务注册。改完代码后用，避免手工找进程。
if ($Restart) {
    $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
             Where-Object { $_.CommandLine -like "*$RepoDir*server.js*" }
    foreach ($p in $procs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Output ("Stopped pid=" + $p.ProcessId)
    }
    if (-not $procs) { Write-Output "No running server found" }
    Start-Sleep -Seconds 2

    $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if (-not $t) { Write-Output "ERROR: task '$TaskName' not registered. Run without -Restart first."; exit 1 }
    Start-ScheduledTask -TaskName $TaskName
    Start-Sleep -Seconds 4

    $l = Get-NetTCPConnection -State Listen -LocalPort 8899 -ErrorAction SilentlyContinue
    if ($l) { Write-Output ("OK: listening on 8899, pid=" + (($l | Select-Object -ExpandProperty OwningProcess) -join ",")) }
    else { Write-Output "WARN: 8899 not listening, check logs\autostart.log" }
    exit 0
}

if ($Unregister) {
    $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($t) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false; Write-Output "Removed task: $TaskName" }
    else { Write-Output "Task not found: $TaskName" }
    exit 0
}

if (-not (Test-Path $AutostartJs)) { Write-Output "ERROR: autostart.js not found at $AutostartJs"; exit 1 }

if ([string]::IsNullOrWhiteSpace($NodeExe)) {
    $cand = Get-ChildItem "$env:USERPROFILE\.workbuddy\binaries\node\versions" -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending | Select-Object -First 1
    if ($cand) { $NodeExe = Join-Path $cand.FullName "node.exe" }
    if ([string]::IsNullOrWhiteSpace($NodeExe) -or -not (Test-Path $NodeExe)) {
        $cmd = Get-Command node -ErrorAction SilentlyContinue
        if ($cmd) { $NodeExe = $cmd.Source }
    }
}
if ([string]::IsNullOrWhiteSpace($NodeExe) -or -not (Test-Path $NodeExe)) {
    Write-Output "ERROR: node.exe not found. Pass -NodeExe explicitly."; exit 1
}

$user = "$env:COMPUTERNAME\$env:USERNAME"
Write-Output "Repo:  $RepoDir"
Write-Output "Node:  $NodeExe"
Write-Output "User:  $user"

$old = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($old) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false; Write-Output "Removed existing task" }

$action = New-ScheduledTaskAction -Execute $NodeExe -Argument "autostart.js" -WorkingDirectory $RepoDir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
    -Settings $settings -Principal $principal `
    -Description "Taohuadao Cuotipu autostart (localhost:8899)" | Out-Null

Write-Output "Registered: $TaskName"
Write-Output "Verify with: Get-ScheduledTask -TaskName $TaskName | Select-Object State"
