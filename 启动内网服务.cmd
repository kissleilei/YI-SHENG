@echo off
chcp 65001 >nul
title 翼声 IAM 文化 OS - 内网服务 (端口 3000)
cd /d "%~dp0"

rem ============================================================
rem  翼声 IAM 文化 OS 内网服务启动入口
rem
rem  双击本文件即可启动（服务会脱离本窗口运行，窗口可关）。
rem  访问地址：http://10.6.197.78:3000/
rem
rem  机制：内网服务守护.cjs 以 detached 方式拉起真正的守护进程，
rem        守护进程每 15 秒巡检一次，端口掉了自动重拉。
rem        同时已注册登录自启（HKCU\...\Run\YishengIAMIntranet），
rem        开机登录后无需手动运行本文件。
rem ============================================================

set NODE_EXE=C:\Users\HYNN\.workbuddy\binaries\node\versions\24.14.0\node.exe
if not exist "%NODE_EXE%" set NODE_EXE=node

rem 生产模式必须有 dist；缺失时先构建一次
if not exist "dist\index.html" (
  echo 首次运行，正在构建前端产物，请稍候...
  call npm run build
)

rem 清理 vite 缓存，避免旧模块导致改动不生效
if exist "node_modules\.vite" rmdir /s /q "node_modules\.vite" 2>nul
if exist "node_modules\.vite-temp" rmdir /s /q "node_modules\.vite-temp" 2>nul

rem 启动守护（--daemon 会派生独立进程后立即退出）
"%NODE_EXE%" "%~dp0内网服务守护.cjs" --daemon

rem 等待端口就绪
set /a WAIT=0
:WAIT_LOOP
netstat -ano | findstr ":3000" | findstr "LISTENING" >nul
if not errorlevel 1 goto READY
set /a WAIT+=1
if %WAIT% geq 30 goto TIMEOUT
ping -n 2 127.0.0.1 >nul
goto WAIT_LOOP

:READY
echo.
echo ============================================
echo   服务已启动
echo   访问地址： http://10.6.197.78:3000/
echo   本窗口可安全关闭，服务会继续运行
echo ============================================
echo.
timeout /t 6 >nul
exit /b 0

:TIMEOUT
echo.
echo 启动超时，请查看 server.log 中的错误信息。
pause
exit /b 1
