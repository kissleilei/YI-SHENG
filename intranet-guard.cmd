@echo off
chcp 65001 >nul
title Yisheng IAM Intranet Guard
cd /d "%~dp0"

rem ============================================================
rem  Yisheng IAM intranet service guard
rem  Launched by Windows (logon autostart / manual double-click).
rem
rem  WHY launched by Windows instead of a sandboxed process:
rem    WorkBuddy sandbox manages children via Job Object and wipes
rem    the process tree when a command ends. A service spawned from
rem    the sandbox dies with it -> users see ERR_CONNECTION_REFUSED.
rem    Launched by Explorer/logon it lives outside the sandbox.
rem ============================================================

set NODE_EXE=C:\Users\HYNN\.workbuddy\binaries\node\versions\24.14.0\node.exe
if not exist "%NODE_EXE%" set NODE_EXE=node

rem production build required
if not exist "dist\index.html" (
  echo First run: building frontend, please wait...
  call npm run build
)

rem bundle server into single file (removes tsx parent/child process chain)
if not exist "server.bundle.mjs" (
  echo Bundling server code...
  call node_modules\.bin\esbuild.cmd server.ts --bundle --platform=node --format=esm --target=node20 --outfile=server.bundle.mjs --banner:js="import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" --external:express --external:vite --external:fs --external:path --external:http --external:https --external:crypto --external:url --external:util --external:stream --external:events --external:buffer --external:zlib --external:net --external:tls --external:querystring --external:child_process --external:os --external:assert --external:readline --external:worker_threads --external:module
)

rem start the long-running guard
"%NODE_EXE%" "%~dp0intranet-guard.cjs"

echo.
echo   Intranet service guard started
echo   URL: http://10.6.197.78:3000/
echo   You may close this window; the service keeps running.
echo.
timeout /t 5 >nul
