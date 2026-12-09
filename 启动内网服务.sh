#!/bin/bash
# 稳定启动内网完整版（3000），解决 Vite 缓存删除超时导致服务崩溃的问题。
# 用法：bash 启动内网服务.sh

ROOT="C:/Users/HYNN/WorkBuddy/HYNN 项目册（2.0）/【平台】翼声IAM文化OS运行（2026-12-01）"

# 关键：启动前清掉 Vite 缓存，避免 WorkBuddy 安全删除机制(genie-trash)超时
rm -rf "$ROOT/node_modules/.vite" "$ROOT/node_modules/.vite-temp" 2>/dev/null

cd "$ROOT"
# DISABLE_HMR=true 关闭热更新，避免缓存反复重建
# ENABLE_FAKE_SSO=true：内网演示环境保留 mock SSO（正式环境禁止设置）
# ENABLE_TEST_LOGIN=true：内部测试员工工号+123456登录（正式环境禁止设置）
PORT=3000 DISABLE_HMR=true ENABLE_FAKE_SSO=true ENABLE_TEST_LOGIN=true ./node_modules/.bin/tsx server.ts
