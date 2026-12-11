@echo off
chcp 65001 >nul
title Yisheng IAM Intranet Service
cd /d "%~dp0"

rem ============================================================
rem  翼声 IAM 文化 OS 内网服务 —— 手动启动入口
rem
rem  访问地址：http://10.6.197.78:3000/
rem
rem  注意：本文件请用「双击」运行，不要从命令行/沙箱里跑。
rem  沙箱会在命令结束时清理它派生的进程树，双击启动则由
rem  Explorer 拉起，服务能长期驻留。
rem
rem  已配置登录自启（HKCU\...\Run\YishengIAMIntranet），
rem  开机登录后会自动启动，无需手动运行本文件。
rem ============================================================

call "%~dp0intranet-guard.cmd"
