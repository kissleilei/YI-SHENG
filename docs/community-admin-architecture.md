# 翼声社区运营管理后台（Community Operations Admin）系统架构与设计规范

---

## 一、系统总体架构（Target Output #1）

### 1.1 分层架构设计

```mermaid
flowchart TB
  subgraph Client["B 端管理台前端层 (Vue 3 + TypeScript + Tailwind CSS + Naive UI)"]
    AdminShell["AdminLayout 壳层 (可折叠导航 + ⌘K 全局指令检索 + 安全上下文)"]
    Mod1["1. 数据驾驶舱 (指标卡/健康度SLA/双轴趋势/话题分布/作者榜)"]
    Mod2["2. 内容与话题管理 (多维筛选/批量治理/加精置顶/评论树/同义词)"]
    Mod3["3. 安全风控审核台 (三队列隔离/敏感词标红/快捷键A·D·B/词库防刷)"]
    Mod4["4. 用户与创作者体系 (360全貌/设备IP指纹/分群认证/阶梯处罚与申诉)"]
    Mod5["5. 运营位与活动配置 (资源位定向排期/模板触达预览/挑战赛CSV导出)"]
    Mod6["6. 权限与系统审计 (按钮级+行级RBAC/ABAC仿真/不可变快照Diff)"]
  end

  subgraph Gateway["统一身份与零信任网关 (SSO + RBAC + ABAC)"]
    SSO["OAuth2 / OIDC 统一身份认证中心"]
    PolicyEngine["Policy Decision Point (PDP): 角色权限码 + 密级L1-L4 + MFA + 内网域"]
    AuditHook["AOP 审计切片: Before / After 状态快照自动采集"]
  end

  subgraph DomainServices["核心领域微服务层"]
    AnalyticsSvc["数仓聚合服务 (ClickHouse / 离线 + 实时流计算)"]
    ContentSvc["内容与话题治理服务"]
    RiskEngine["风控规则引擎 (AC 自动机敏感词 + AI 语义初筛 + 防刷限频)"]
    UserGovSvc["用户信用分、分层标签与处罚申诉服务"]
    ReachSvc["运营排期与 Push / 站内信触达调度器"]
  end

  subgraph Storage["持久化存储层"]
    PG[("PostgreSQL 主库 (内容/审核/用户/RBAC/审计快照)")]
    Redis[("Redis Cluster (防刷滑动窗口计数/审核队列抢占锁/热点排期缓存)")]
    CH[("ClickHouse (DAU/MAU、留存率、双轴时序指标分析)")]
  end

  Client --> Gateway --> DomainServices --> Storage
```

---

### 1.2 核心数据库表结构与 ER 逻辑

#### 核心 ER 关系图

```mermaid
erDiagram
  ORG_MEMBERS ||--o{ COMMUNITY_POSTS : "authors (user_id)"
  ORG_MEMBERS ||--|| USER_GOVERNANCE_PROFILES : "has risk & credit profile"
  ORG_MEMBERS ||--o{ USER_PENALTY_RECORDS : "receives penalties"
  USER_PENALTY_RECORDS ||--o{ USER_APPEAL_RECORDS : "appeals against"

  TOPICS ||--o{ COMMUNITY_POSTS : "categorizes (topic_id)"
  COMMUNITY_POSTS ||--o{ POST_COMMENTS : "contains comment tree"
  COMMUNITY_POSTS ||--o{ MODERATION_TASKS : "triggers pre/post review"

  SENSITIVE_WORDS ||--o{ MODERATION_TASKS : "matches keywords"
  OPERATION_SLOTS }o--|| AUDIENCE_SEGMENTS : "targets segment"
  OFFICIAL_CAMPAIGNS }o--|| TOPICS : "linked topic"

  RBAC_ROLES ||--o{ RBAC_ROLE_PERMISSIONS : "grants button & row scope"
  ORG_MEMBERS }o--|| RBAC_ROLES : "assigned primary_role"
  ORG_MEMBERS ||--o{ ADMIN_AUDIT_SNAPSHOTS : "executes immutable diff logs"
```

#### 核心表字段设计（关键字段与索引规范）

| 核心表名 | 关键字段（PK / FK / 核心业务字段） | 索引与设计要点 |
| :--- | :--- | :--- |
| **`community_posts`**<br>(社区内容池表) | `id` (PK), `author_id` (FK), `topic_id` (FK), `title`, `content`, `status` (`NORMAL`/`DRAFT`/`HIDDEN`/`DELETED`), `is_top`, `is_featured`, `is_recommended`, `is_downranked`, `likes_count`, `comments_count`, `shares_count`, `created_at` | 联合索引 `(topic_id, status, is_top, created_at DESC)` 支撑前台信息流与后台多维筛选 |
| **`post_comments`**<br>(嵌套评论树表) | `id` (PK), `post_id` (FK), `parent_id` (FK self), `root_id`, `author_id`, `content`, `status` (`NORMAL`/`HIDDEN`/`DELETED`), `likes_count`, `created_at` | 通过 `root_id` + `parent_id` 一次拉取完整楼中楼评论树，支持单层精准隐藏/删除 |
| **`topics`**<br>(话题与同义词表) | `id` (PK), `name` (UK), `intro`, `cover_url`, `synonyms_json` (JSONB), `weight`, `status` (`ACTIVE`/`ARCHIVED`), `post_count`, `followers_count` | `weight DESC` 控制前端话题频道展示顺序；`synonyms_json` 支持同义词检索与聚合 |
| **`moderation_tasks`**<br>(风控审核任务表) | `id` (PK), `queue_type` (`PRE_REVIEW`/`AI_SUSPECTED`/`USER_REPORT`), `target_type` (`POST`/`COMMENT`), `target_id`, `author_id`, `matched_keywords` (JSONB), `ai_risk_score`, `report_count`, `sla_deadline`, `status` (`PENDING`/`APPROVED`/`DELETED`/`BANNED`), `violation_reason`, `credit_deducted`, `handled_by`, `handled_at` | 联合索引 `(queue_type, status, sla_deadline ASC)` 保证高优先 SLA 队列不积压；结合 Redis 分布式锁防止多人重复审同一单 |
| **`sensitive_words`**<br>(敏感词库表) | `id` (PK), `word` (UK), `category`, `severity` (`BLOCK`/`MASK`/`MANUAL`), `hit_count`, `enabled`, `updated_at` | 内存构建 Trie / AC 自动机词树，变更后发布 Redis Pub/Sub 毫秒级热更新 |
| **`user_governance_profiles`**<br>(用户全貌风控画像表) | `user_id` (PK/FK), `account_status` (`ACTIVE`/`MUTED`/`BANNED`), `mute_until`, `credit_score` (0-100), `tags_json`, `certification` (`NONE`/`QUALITY_CREATOR`/`MODERATOR`/`OFFICIAL_OPS`), `device_fingerprint`, `last_login_ip`, `risk_score` | `device_fingerprint` 建普通索引，用于同设备多开小号与羊毛党团伙识别 |
| **`user_penalty_records`** & **`user_appeal_records`**<br>(阶梯处罚与申诉表) | 处罚表: `id` (PK), `user_id` (FK), `penalty_type` (`MUTE_1D`/`MUTE_7D`/`MUTE_PERM`/`LIMIT_POST`/`BAN_DEVICE`), `reason`, `credit_deducted`, `expires_at`, `active`<br>申诉表: `id` (PK), `user_id`, `penalty_id` (FK), `appeal_reason`, `status`, `reviewed_by`, `review_note` | 处罚到期由定时任务扫描 `active=1 AND expires_at <= NOW()` 自动恢复账号状态 |
| **`operation_resource_slots`**<br>(运营资源位排期表) | `id` (PK), `slot_type` (`APP_SPLASH`/`HOME_BANNER`/`FEED_CARD`/`POPUP_NOTICE`), `title`, `jump_url`, `start_at`, `end_at`, `target_segment` (`ALL`/`KOL`/`HIGH_ACTIVE`/`NEWCOMER`/`LOW_CREDIT`), `priority`, `status` | 联合索引 `(slot_type, status, start_at, end_at)` 实现全自动定时上下线与分群曝光 |
| **`rbac_role_permissions`** & **`abac_policies`**<br>(细粒度权限表) | 角色表: `role_code`, `permission_code`, `row_scope` (`ALL_ORG`/`DEPT_SCOPED`/`MASKED_READONLY`)<br>ABAC 表: `policy_id`, `target_action`, `min_security_level`, `require_mfa`, `allowed_network_zones` | 按钮级权限码与数据行级作用域解耦存储，支持运行时动态策略评估 |
| **`admin_audit_snapshots`**<br>(不可变审计快照表) | `id` (PK), `operator_id`, `operator_role`, `ip_address`, `action`, `target_id`, `reason`, `before_snapshot` (JSONB), `after_snapshot` (JSONB), `created_at` | **Append-Only（仅追加禁止 DELETE/UPDATE）**；保留完整状态变更前后 JSON 快照用于 Diff 溯源 |

---

## 二、B 端核心功能清单（Target Output #3 - Part 1）

| 业务模块 | 子功能域 | 核心能力与工程风控设计 |
| :--- | :--- | :--- |
| **1. 数据驾驶舱** | 核心指标卡 / 健康度 SLA / 可视化 | DAU/MAU 粘性、新增注册、日发帖、互动率、次日/7日留存率（含环比 MoM / 同比 YoY）；待审核积压、平均 SLA 时长、违规率阈值预警；30天双轴互动折线图、话题流量环图、高潜创作者榜；支持骨架屏 Loading 与错误重试。 |
| **2. 内容与话题管理** | 内容池治理 / 评论树 / 话题配置 | 按话题、发布时间、状态（正常/草稿/隐藏/已删除）与互动热度筛选及分页；批量隐藏/恢复/删除（强制二次确认+填写原因）；置顶、加精、推荐、转移话题、下沉限流、楼中楼评论树审核；话题封面、导语、同义词关联与展示权重维护。 |
| **3. 安全风控与审核台** | 队列隔离 / 快捷人审 / 词库与防刷 | 严格分离「先审后发」「AI 初筛疑似违规」「用户举报池」三队列；命中敏感词安全高亮标红、发帖人信用分与历史违规 trace；键盘快捷键 `A`(通过) / `D`(删除) / `B`(封禁) / `J`·`K`(上下条)；删帖封号强制选定标准违规原因并联动站内信通知与扣信用分；敏感词三级分级（拦截/打码/转人工）与批量导入；发帖限频与新号冷却防刷配置。 |
| **4. 用户与创作者体系** | 360全貌 / 分群认证 / 阶梯处罚 | 账号状态、信用分、设备硬件指纹与登录 IP 风险分；分群标签（KOL/高活跃/羊毛党）与官方认证（优质创作者/版主/官方运营）；EXP 等级规则配置；禁言1天/7天/永久、限流及封禁设备号的阶梯处罚（强制原因校验）与用户解封申诉审批闭环。 |
| **5. 运营位与活动配置** | 资源位排期 / 消息触达 / 挑战赛 | App 开屏、首页 Banner、信息流插卡、弹窗公告的 DeepLink 路由、定时上下线排期及人群包定向；全员公告/定向 Push/站内信 `{{变量}}` 实时预览与高危推送二次审批；官方征文挑战赛配置与发奖名单 CSV 一键导出。 |
| **6. 权限与系统审计** | 按钮/行级 RBAC / ABAC / 快照 Diff | 超级管理员、内容审核员、社区运营、数据分析师的按钮级权限矩阵 + 行级数据范围（全站/本部门/脱敏）；统一组织树授权（二次确认+必填事由）；ABAC 动态策略引擎与仿真器；不可变操作审计日志及 Before/After JSON 状态对比视图。 |

---

## 三、机审 + 人审双轨协同核心业务流程图（Target Output #3 - Part 2）

```mermaid
flowchart TD
  Start(["员工发布动态 / 评论"]) --> AntiSpam{"防刷策略引擎校验\n(小时发帖频率 / 文本相似度 / 新人冷却)"}
  AntiSpam -- "超出阈值拦截" --> RejectSpam["拦截发布并提示频率限制\n写入风控日志"]
  AntiSpam -- "通过防刷校验" --> Lexicon{"AC 自动机敏感词匹配"}

  Lexicon -- "命中【BLOCK 拦截词】" --> DirectBlock["直接拦截禁止上屏\n自动扣除信用分 + 站内信告知"]
  Lexicon -- "命中【MASK 替换词】" --> MaskPass["自动替换为 *** 后先发后审\n同时推入【AI初筛疑似】队列"]
  Lexicon -- "命中【MANUAL 转人工词】或 AI 高风险评分 >= 60" --> PreOrPost{"新入职观察期 / 先审后发开关?"}

  PreOrPost -- "是 (需先审后发)" --> Q_Pre["进入【先审后发】高优队列\n前台暂不可见 (SLA 15m)"]
  PreOrPost -- "否 (先发后审)" --> Q_AI["内容先展示 + 推入【AI 初筛疑似队列】"]
  Lexicon -- "未命中敏感词且低风险" --> Published["正常上屏展示"]
  Published -- "收到用户举报 (>= 阈值自动折叠)" --> Q_Report["进入【用户举报池】(按举报数与SLA紧急度排序)"]

  Q_Pre --> Workbench["人工审核工作台\n(敏感词标红 + 作者信用溯源 + 快捷键 A/D/B)"]
  Q_AI --> Workbench
  Q_Report --> Workbench

  Workbench -- "快捷键 A: 人工复核通过" --> ActionApprove["置为 NORMAL 正常展示\n清除折叠标记 + 记录审计快照"]
  Workbench -- "快捷键 D: 违规删除 (必选标准原因)" --> ActionDelete["下架内容 + 扣除信用分\n下发站内信合规通知 + 记录快照"]
  Workbench -- "快捷键 B: 严重违规封禁 (二次确认+原因)" --> ActionBan["下架内容 + 账号封禁/设备拉黑\n写入处罚台账(支持用户申诉) + 审计快照"]
```
