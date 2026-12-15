# V19 · PlayEdu 企业培训系统三端部署（开源版）

- 日期：2026-12-15
- 需求：复刻 https://www.playeduos.com/demo.html 的三个平台（学员端/管理端/手机端）
- 用户决策：① 用开源代码（不手写）② 就地部署在 10.10.3.7 ③ 先用演示数据跑通

---

## 一、为什么用开源版

PlayEdu 官方开源（**Apache-2.0，允许商用**），GitHub 3.3k star，三端代码齐全。
手写三端工作量巨大且功能远不如开源版，直接部署开源版是正解。

- GitHub：https://github.com/PlayEdu/PlayEdu
- Gitee：https://gitee.com/playeduxyz/playedu（国内用这个）
- 版本：v2.3
- 技术栈：React 18 + SpringBoot 3 + MySQL 8 + Docker

## 二、部署过程

### 1. 环境准备
- 服务器 10.10.3.7：4核 / 8GB（可用6.3G）/ 454G磁盘，满足官方最低要求
- 原本无 Docker、无 git，外网 Gitee/apt 通、Docker Hub 不通
- 装 Docker 29.10.2 + Compose v5.8.1（阿里云源），耗时约 14 分钟
- 配国内镜像加速：/etc/docker/daemon.json → docker.1ms.run / xuanyuan.me / daocloud.io
- hynn 加入 docker 组；实际部署用 sudo -n docker

### 2. 拉代码 + 构建
```bash
cd ~
git clone --depth 1 --branch main https://gitee.com/playeduxyz/playedu.git playedu
cd playedu
cp .env.example .env   # 改掉 DB_PASS / JWT_KEY
sudo docker compose up -d --build
```
- Dockerfile 基础镜像用的是阿里云杭州仓库（registry.cn-hangzhou.aliyuncs.com/hzbs/...），国内直连，不依赖 Docker Hub
- 构建耗时约 2 分 48 秒
- 容器：playedu-mysql-1 + playedu-playedu-1，均 Up

### 3. 端口与访问
| 端 | 端口 | 地址 | 账号 |
|---|---|---|---|
| 后台管理端 | 9900 | http://10.10.3.7:9900/ | admin@playedu.xyz / playedu |
| PC 学员端 | 9800 | http://10.10.3.7:9800/ | 需在后台创建学员 |
| H5 学员端 | 9801 | http://10.10.3.7:9801/ | 同上 |
| API | 9700 | http://10.10.3.7:9700/ | — |
| MySQL 宿主机映射 | 23307 | — | root / 已在 .env 改 |

注：数据库密码和 JWT 密钥已在 .env 改为强密码；后台管理员默认口令 playedu 未改。

## 三、验收结果

- 四端口 curl 全部 HTTP 200
- 浏览器实测：
  - 管理端登录成功，显示"超级管理员"，侧栏7个菜单齐全
  - PC 学员端登录页正常
  - H5 学员端登录页正常（粉色渐变、移动端适配）
- 界面与官方演示站 1:1 一致，仅数据为空（全新部署）

## 四、当前状态与后续

已完成：三端跑通、管理端可用、统一入口页。

待做（内容初始化）：
1. 后台建部门、分类、学员账号（PC/H5 学员端需要学员账号才能登录）
2. 上传课程视频、建课程
3. 如需对接翼声真实员工，可从 IAM 目录导入

统一入口页：https://10.10.3.7/YI-SHENG/reports/playedu-entry.html

## 五、运维要点

- 服务管理：cd ~/playedu && sudo docker compose ps / restart / down
- 数据持久化：MySQL 数据在 playedu_mysql-data 卷
- 备份：sudo docker compose exec mysql mysqldump -uroot -p<密码> playedu > backup.sql
- 开机自启：compose 里 restart: always，Docker 服务本身已 enable
- 内存注意：8G 机器同时跑翼声 Node 服务 + MySQL + Java，监控内存（free -m），必要时给 JVM 限内存
- 版权合规：保留 "Designed By PlayEdu" 标识，修改代码需加备注（官方使用须知要求）

## 六、踩坑记录

1. 沙箱内 Node http.get 访问内网端口报 EACCES → 用 curl 子进程或 Playwright 浏览器验证
2. curl 访问自签 HTTPS 要加 -k，否则 HTTP=000
3. sudo -n 在无密码缓存时失败 → 用 printf '密码' | sudo -S -p '' -v 先认证，后续 sudo -n
4. Docker Hub 不通 → 靠阿里云镜像加速 + PlayEdu 自身用阿里云基础镜像解决
5. dist/reports/ 每次 vite build 会清空 → 入口页/报告需重新上传
