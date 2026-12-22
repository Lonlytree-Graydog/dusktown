@echo off
title 晚风小城 · DUSKTOWN
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有找到 npm，请先安装 Node.js：https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 首次运行，正在安装依赖……
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

rem 启动前先关闭本项目的测试服务器，避免旧实例占用端口或残留后台进程。
call :stop_test_server

echo 正在启动晚风小城，浏览器会自动打开……
echo 关闭本窗口即可停止服务。
echo.
call npm run dev -- --open
pause
exit /b 0

:stop_test_server
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$root = (Get-Location).Path.TrimEnd('\') + '\';" ^
  "$bat = '%~nx0';" ^
  "$procs = Get-CimInstance Win32_Process;" ^
  "$ancestors = @{}; $p = $PID;" ^
  "while ($p) { $ancestors[[int]$p] = $true; $parent = ($procs | Where-Object { $_.ProcessId -eq $p } | Select-Object -First 1).ParentProcessId; if (-not $parent) { break }; $p = $parent };" ^
  "$found = 0; $killed = 0;" ^
  "foreach ($proc in $procs) {" ^
  "  $cmdLine = $proc.CommandLine;" ^
  "  if (-not $cmdLine) { continue };" ^
  "  $isServer = ($proc.Name -eq 'node.exe' -and $cmdLine.IndexOf('vite', [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $cmdLine.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0);" ^
  "  $isLauncher = ($proc.Name -eq 'cmd.exe' -and $cmdLine.IndexOf($bat, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and -not $ancestors.ContainsKey([int]$proc.ProcessId));" ^
  "  if ($isServer -or $isLauncher) { $found++; $null = & taskkill.exe /PID $proc.ProcessId /T /F 2>&1; if ($LASTEXITCODE -eq 0) { $killed++ } }" ^
  "};" ^
  "if ($found -eq 0) { Write-Host '未检测到运行中的测试服务器。' } elseif ($killed -gt 0) { Write-Host '检测到运行中的测试服务器，已自动关闭。' } else { Write-Host '检测到测试服务器，但自动关闭失败，请手动结束。' }"
exit /b 0
