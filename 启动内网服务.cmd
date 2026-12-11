@echo off
chcp 65001 >nul
title 翼声 IAM 文化 OS - 内网服务 (端口 3000)
cd /d "%~dp0"

set PORT=3000
rem 生产模式：直接服务 dist 静态产物，加载快、多人访问稳定（改代码后需重新 build）
set NODE_ENV=production
set ENABLE_FAKE_SSO=true
set ENABLE_TEST_LOGIN=true

rem 优先用 WorkBuddy 自带的 node，没有则用系统 PATH 里的 node
set NODE_EXE=C:\Users\HYNN\.workbuddy\binaries\node\versions\24.14.0\node.exe
if not exist "%NODE_EXE%" set NODE_EXE=node

rem 端口已被占用 → 说明服务已在运行，不重复启动（避免抢端口）
netstat -ano | findstr ":3000" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo 服务已在运行，直接访问： http://10.6.197.78:3000/
  echo 本窗口可关闭。
  timeout /t 5 >nul
  exit /b 0
)

echo ============================================
echo   启动翼声 IAM 文化 OS 内网服务
echo   访问地址： http://10.6.197.78:3000/
echo   关闭此窗口 = 停止服务
echo ============================================
echo.

rem 生产模式必须有 dist；缺失时先构建一次
if not exist "dist\index.html" (
  echo 首次运行，正在构建前端产物，请稍候...
  call npm run build
)

rem 清理 vite 缓存，避免旧模块导致改动不生效
if exist "node_modules\.vite" rmdir /s /q "node_modules\.vite" 2>nul
if exist "node_modules\.vite-temp" rmdir /s /q "node_modules\.vite-temp" 2>nul

"%NODE_EXE%" "node_modules\tsx\dist\cli.mjs" server.ts

echo.
echo 服务已退出。按任意键关闭窗口。
pause >nul
