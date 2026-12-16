# SEC-LEDGER · 翼声平台安全风险台账

> 维护人：罗德 · 创建：2026-12-16 · 流程依据：《安全合规审计与整改流程 V1.0》（reports/security-audit-process.html）
> 状态流转：`待整改 → 修复中 → 已验证 → 已闭环`。每行一个 SEC 编号，状态变更必须附验证方式与日期。

## 首批登记（2026-12-16 基线核查）

| 编号 | 级别 | 风险描述 | 整改方向 | 状态 | 验证方式 | 期限 |
|---|---|---|---|---|---|---|
| SEC-20261216-01 | Medium | 项目无 package-lock.json：依赖无法漏洞审计、构建不可复现 | 生成 lockfile 入库；每月 npm audit 进层2扫描 | **已闭环**（2026-12-16：沙箱拦截 npm fetch→改在服务器生成 lockfile 入库；npm audit **0 vulnerabilities**。衍生 Low 项 SEC-08） | lockfile 在 git + npm audit 退出码 | 2 周 |
| SEC-20261216-02 | Medium | 无安全响应头（CSP / XFO / nosniff / HSTS） | server.ts 加统一响应头中间件（CSP 按站点资源定制） | **已验证**（2026-12-16：curl 各接口均返回 6 项头） | curl -I 检查响应头 + 巡检回归 | 2 周 |
| SEC-20261216-03 | Medium | 关键操作无审计留痕（改 IAM 授权/改密码/兑换/删除无 who/when/what 日志） | 服务端追加 append-only 审计日志 + 后台可查 | **已闭环**（2026-12-16：auditFromReq 埋 8 类关键操作[IAM授权/管理员账号4操作/改密2分支/积分消耗]；验证：真实消耗3分→auditLog.json 落盘；管理端 /admin/logs 新增「服务端安全审计日志」卡片；员工读接口 403 门控正确） | 触发操作后 auditLog.json 新增记录 | 2 周 |
| SEC-20261216-04 | Medium | 写接口无通用限流（仅登录有失败锁定） | 按 IP 滑动窗口，写方法每分钟 40 次，超限 429 | **已验证**（2026-12-16：41 连发第 41 次得 429） | 脚本连发验证 429 + 巡检回归 | 2 周 |
| SEC-20261216-05 | Low | 内网自签 HTTPS 证书告警驯化风险 | 内网 CA 签发或 IT 统一下发信任（需 IT 配合）；短期公告说明 | 待整改（与 IT 商定） | 员工浏览器无告警 | 季度 |
| SEC-20261216-06 | Low | JSON 文件存储无自动备份，单点损坏即丢数据 | 每日定时快照 src/data/*.json 到备份目录保留 14 天 | 待整改（下迭代） | 恢复演练一次 | 下迭代 |
| SEC-20261216-07 | Low | claim-passcode 初始化窗口期无认证保护 | 当前已初始化、接口自动关闭（409）；新部署时初始化后立即改密 | **已闭环**（2026-12-16 升级修复：claimedCredentialHash 持久化到 .credential-claim.json——原纯内存，重启后初始化窗口会重开；现重启不再重开） | 重启后 /api/auth/passcode-status 仍 requiresFirstRunSetup=false | — |
| SEC-20261216-08 | Low | esbuild 0.25 与 vite 8 的 peer 版本偏好冲突（eresolve 警告，不阻塞） | 升级 esbuild 至 ^0.28 消除警告（下一次依赖维护时） | 待整改（低优先） | 升级后 npm i 无 eresolve 警告 | 下迭代 |
| SEC-20261216-09 | Medium | 部署环境变量未固化：2026-12-16 重启丢失 ENABLE_TEST_LOGIN/DINGTALK_* 等，服务端手动重启必须带 env | 已建 ~/yisheng/start-server.sh 固化 NODE_ENV/ENABLE_TEST_LOGIN；**DingTalk 三项（APP_KEY/SECRET/REDIRECT_URI）值丢失，需罗德从钉钉开放平台找回补入脚本** | 整改中（钉钉值待补） | credential-login 登录成功（已验证） | 本周 |

## 已达标基线（审计通过项，2026-12-16 实测）

- ✅ 接口鉴权全覆盖（31 路由：公开接口仅登录/SSO/状态类）
- ✅ 登录防爆破（账号+IP 失败锁定）
- ✅ 口令安全存储（随机盐+不可逆哈希；返回剥离 salt/hash）
- ✅ 超管保护（不可删/不可停用；角色服务端白名单）
- ✅ 授权以服务端为准（resolveOpsRole 账号库+IAM 授权表）
- ✅ 社区并发写乐观锁（baseVersion）
- ✅ 目录双轨脱敏（公开站零真实数据）
- ✅ 运行时健康（全路由×双视口巡检 0 错误，2026-12-16）

## 审计节奏执行记录

| 日期 | 层级 | 结果 | 风险项 |
|---|---|---|---|
| 2026-12-16 | 层2 静态扫描 + 层3 越权抽查 | 首批基线核查，产出本台账 | SEC-01~07 |
