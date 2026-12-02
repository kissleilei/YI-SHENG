#!/bin/bash
# 一键发布：本地构建 -> 推源码到 main -> 推构建产物到 gh-pages
# 用法：bash 发布到GitHubPages.sh "本次改动说明"
# 前提：GitHub Pages 源已设为 gh-pages 分支（只需设置一次）

set -e
ROOT="C:/Users/HYNN/WorkBuddy/HYNN 项目册（2.0）/【平台】翼声IAM文化OS运行（2026-12-01）"
MSG="${1:-chore: 更新发布}"

echo "== 1/4 构建 =="
cd "$ROOT"
env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy ./node_modules/.bin/vite build

echo "== 2/4 推源码到 main =="
git add -A
git commit -m "$MSG" 2>/dev/null || echo "（无源码改动）"
git push origin main

echo "== 3/4 推构建产物到 gh-pages =="
TMP=/tmp/ghpages-deploy
rm -rf "$TMP" && mkdir -p "$TMP"
cp -r "$ROOT/dist/." "$TMP/"
cd "$TMP"
git init -q
git remote add origin git@github.com:kissleilei/YI-SHENG.git
git add -A
git -c user.name="WorkBuddy" -c user.email="assistant@workbuddy.cn" commit -qm "deploy: $MSG"
git branch -M gh-pages
git push -f origin gh-pages

echo "== 4/4 完成 =="
echo "等 1-2 分钟，公开链接自动更新："
echo "https://kissleilei.github.io/YI-SHENG/"
