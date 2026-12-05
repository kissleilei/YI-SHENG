/**
 * 企业文化内容数据层（2026-12-02）
 * 默认内容内置于代码；运营后台编辑后存 localStorage 覆盖默认值。
 * 这样前台 CultureView 与后台 AdminCulturePanel 共用同一数据源。
 */
import { getStored, setStored } from '@/services/api';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.webp';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.webp';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.webp';

const STORAGE_KEY = 'yisheng_culture_content_v4';

// ============ 默认内容（内置） ============
export const DEFAULT_VALUES = [
  {
    title: '1. 少计较、多担当、艰苦奋斗',
    tagline: '遇事向前一步',
    desc: '面对任务不推诿、不斤斤计较，主动担当、踏实奋斗，把问题向前推进。',
    rules: [
      '倡导 · 任务到手先接住，先想怎么推进而不是先讲条件',
      '倡导 · 遇到模糊地带主动补位，不等指令、不看热闹',
      '禁止 · 推诿扯皮、讨价还价、把“这不是我的事”挂在嘴边'
    ],
    color: 'border-blue-200 bg-blue-50/40 text-slate-900'
  },
  {
    title: '2. 充分协作与互信',
    tagline: '拆掉部门墙',
    desc: '跨部门之间充分信任、开放协作，以共同目标为导向打破职能边界。',
    rules: [
      '倡导 · 跨部门协作先默认对方是伙伴，信息主动同步、资源共享',
      '倡导 · 出现分歧时对事不对人，以共同目标收敛方案',
      '禁止 · 筑部门墙、藏信息、出了问题先甩锅给兄弟部门'
    ],
    color: 'border-indigo-200 bg-indigo-50/40 text-slate-900'
  },
  {
    title: '3. 允许犯错，拒绝不作为',
    tagline: '敢试错，不躺平',
    desc: '鼓励探索中的合理试错，但绝不容忍消极观望、敷衍了事。',
    rules: [
      '倡导 · 鼓励快速试错，重要探索先小范围验证再复盘沉淀',
      '倡导 · 失败后坦诚复盘、公开教训，让组织少踩同样的坑',
      '禁止 · 拿“创新”当挡箭牌的鲁莽决策，或消极观望、躺平不作为'
    ],
    color: 'border-amber-200 bg-amber-50/40 text-slate-900'
  },
  {
    title: '4. 要有战略意识，敢于授权',
    tagline: '看方向，给空间',
    desc: '既要有全局视野和战略判断，也要敢于放手授权，让团队在空间中成长。',
    rules: [
      '倡导 · 先讲清方向与目标，再把决策权交给离问题最近的人',
      '倡导 · 授权后给资源、给容错、给时间，不中途微操',
      '禁止 · 只给任务不给权限，或事事审批、把团队养成执行机器'
    ],
    color: 'border-emerald-200 bg-emerald-50/40 text-slate-900'
  },
  {
    title: '5. 坚韧、正向、胜利导向',
    tagline: '敢于面对困难，积极争取最终业务成功',
    desc: '保持韧性与正面心态，直面困难，以结果为导向争取最终业务成功。',
    rules: [
      '倡导 · 困难面前保持正面心态，主动找路径、找资源、找同盟',
      '倡导 · 以最终业务成功为判定标准，过程再漂亮没结果不算赢',
      '禁止 · 报喜不报忧、遇难就退、用“已经很努力了”代替结果'
    ],
    color: 'border-rose-200 bg-rose-50/40 text-slate-900'
  },
  {
    title: '6. 不拘一格选拔人才，晋升干部，树立标杆',
    tagline: '让能者被看见',
    desc: '以能力和贡献为标准选拔人才，让优秀者获得晋升与认可，树立组织标杆。',
    rules: [
      '倡导 · 晋升与评优以能力和实际贡献为标准，不唯资历、不搞平衡',
      '倡导 · 主动发现并公开认可身边的标杆，让优秀被看见',
      '禁止 · 论资排辈、任人唯亲、把荣誉当福利分'
    ],
    color: 'border-violet-200 bg-violet-50/40 text-slate-900'
  },
  {
    title: '7. 拒绝表演式工作',
    tagline: '结果见真章',
    desc: '不做表面文章、不搞形式主义，用真实结果和工作成效说话。',
    rules: [
      '倡导 · 把时间花在解决真实问题上，用结果和产出说话',
      '倡导 · 汇报讲事实和数据，问题摆上台面、不粉饰',
      '禁止 · 做表面文章、刷存在感、PPT 精美但事情没落地'
    ],
    color: 'border-cyan-200 bg-cyan-50/40 text-slate-900'
  }
];

export const DEFAULT_STORIES = [
  {
    id: 'sty_1',
    title: '暴雨夜里的 20 分钟异地双活奇迹',
    author: '黄展博 (客户成功部)',
    date: '2026-10-18',
    readTime: '5分钟',
    reads: 1420,
    likes: 312,
    isLiked: false,
    isCollected: false,
    cover: sceneHackathonImg,
    summary: '记某核心标杆客户突遇不可抗力光纤中断，跨部门技术特工队如何顶住压力，在20分钟内平稳完成双活切换。',
    content: `2026年盛夏的一个凌晨，华南某特大暴雨导致某市主骨干通信机房发生水浸，光纤线路瞬时中断。
该客户正在开展千万级年度大促活动，瞬时并发激增，一旦服务中断，不仅直接造成数千万元直接损失，更会造成巨大的品牌信任危机。

接到客户紧急电话时是凌晨 2 点 14 分。
此时，由基础设施架构组、业务中台以及现场技术专家组成的攻坚群在 3 分钟内全员响应。
没有一个人推诿“这是运营商机房问题”，大家立刻启动了备选的异地双活灾备方案。
由于平时严苛的演练与自动化预案，自动化脚本在 18 分钟时完成全量流量导流，核心订单交易成功率 100%。

客户副总裁在事后专程打来电话：“和翼声合作，不仅是买了一套系统，更是在关键时刻多了一群并肩作战的战友！”
这就是我们对“客户第一”与“担当共赢”最真实的践行。`
  },
  {
    id: 'sty_2',
    title: '茶水间好书漂流角的诞生故事',
    author: '苏曼宁 (HR文化部)',
    date: '2026-09-22',
    readTime: '3分钟',
    reads: 980,
    likes: 188,
    isLiked: true,
    isCollected: true,
    cover: sceneVolunteerReadingImg,
    summary: '一个小小的书架，如何从3本书变成60本，连接起不同楼层工程师与设计师的心灵。',
    content: `最初只是一位前端工程师把自己读完的《代码整洁之道》留在茶水间桌上，贴了一张便签：“已读完，欢迎有缘人借阅，留下你的心得。”
没想到第二天，便签上多了三个人的手写笔记，旁边还多了一本《设计心理学》。

看到这个场景，文化运营小组决定不设任何“借书登记流程”，不装任何“防盗借记卡”，完全基于大家对同侪的坦诚与信任，购置了实木漂流书架。
如今，这里已经漂流了超过 300 本书籍，成为翼声最具温度的学习角落。`
  }
];

export const DEFAULT_MILESTONES = [
  { year: '2026', title: '全员文化数字化平台「翼声」正式上线', desc: '以同侪认可、双轨成长体系赋能数万名员工，开启组织活力新篇章。' },
  { year: '2025', title: '全球研发中心建立，突破核心分布式架构', desc: '海外技术实验室落成，自研高并发网关支撑千万级业务洪峰。' },
  { year: '2023', title: '完成 C 轮战略融资，跃升行业独角兽', desc: '平台客户突破 5,000 家标杆企业，全面构建敏捷型文化生态。' },
  { year: '2020', title: '翼声初创团队在车库写下第一行代码', desc: '以“用科技连接人与组织温情”为使命，五位创始人开启创业征途。' }
];

export const DEFAULT_CEO_ARTICLES = [
  {
    title: '从“要我做”到“我要做”：企业文化的数字化进化',
    date: '2026-10-15',
    reads: 3200,
    quote: '真正的企业文化，必须变成有反馈、有乐趣、有认可的日常习惯。',
    body: '各位翼声的同行者：当公司从五十人发展到五千人，很多管理者常常焦虑规章制度与大企业病。把规章制度印成厚厚的手册、强制全员考试，往往只能换来表面的服从。真正的企业文化，必须变成有反馈、有乐趣、有认可的日常习惯。我们上线‘翼声’文化社区平台，就是希望把舞台还给每个人。当你向一位深夜帮你的同事发出一张感谢卡时，文化的种子就已经发芽。'
  }
];

export const DEFAULT_REGULATIONS = [
  {
    id: 'reg_01',
    title: '翼声日常行为守则与反舞弊准则 (V4.0)',
    category: '合规与红线',
    updated: '2026-09-01',
    summary: '严禁任何形式的商业贿赂、利益冲突未申报、数据越权导出与内部敏感信息外传，全员遵循 L1–L4 数据安全密级制度。'
  },
  {
    id: 'reg_02',
    title: '弹性工作制与居家协同指南',
    category: '组织运作',
    updated: '2026-08-15',
    summary: '支持研发与职能序列弹性错峰上下班；核心协同窗口 10:30–17:30 保持企业通讯在线响应，跨部门协同首问负责到底。'
  },
  {
    id: 'reg_03',
    title: '同侪认可感谢卡与积分发放规范',
    category: '文化激励',
    updated: '2026-10-10',
    summary: '鼓励围绕六大价值观真实事迹向同事赠礼感谢卡；严禁互刷积分或虚假交易，成长 EXP 与可消费积分严格双轨分离。'
  },
  {
    id: 'reg_04',
    title: '技术创新专利与特别贡献奖评选细则',
    category: '荣誉奖励',
    updated: '2026-07-20',
    summary: '每季度由文化委员会与技术委员会联合评审创新先锋、年度风云人物与名人堂功勋成员，电子证书永久上链存证。'
  }
];

export const DEFAULT_VIDEOS = [
  { 
    id: 'v1', 
    title: '2026 翼声企业文化宣传片：凡人微光，星火汇聚', 
    duration: '03:45', 
    views: '4.8k', 
    cover: sceneCultureCollabImg 
  },
  { 
    id: 'v2', 
    title: 'Hackathon 48小时极限冲刺纪实：极客的精神底色', 
    duration: '06:12', 
    views: '2.6k', 
    cover: sceneHackathonImg 
  }
];

export const DEFAULT_CULTURE_CONTENT = {
  values: DEFAULT_VALUES,
  stories: DEFAULT_STORIES,
  milestones: DEFAULT_MILESTONES,
  ceoArticles: DEFAULT_CEO_ARTICLES,
  regulations: DEFAULT_REGULATIONS,
  videos: DEFAULT_VIDEOS,
};

export type CultureContentKey = keyof typeof DEFAULT_CULTURE_CONTENT;
export type CultureContent = typeof DEFAULT_CULTURE_CONTENT;

/** 读取内容：后台改过的覆盖默认值 */
export function loadCultureContent(): CultureContent {
  const saved = getStored<Partial<CultureContent>>(STORAGE_KEY, {});
  return { ...DEFAULT_CULTURE_CONTENT, ...saved };
}

/** 保存整份内容（后台用） */
export function saveCultureContent(content: CultureContent): void {
  setStored(STORAGE_KEY, content);
}

/** 保存某一类内容（后台用） */
export function saveCultureSection<K extends CultureContentKey>(key: K, value: CultureContent[K]): void {
  const cur = loadCultureContent();
  setStored(STORAGE_KEY, { ...cur, [key]: value });
}

/** 恢复默认内容 */
export function resetCultureContent(): void {
  setStored(STORAGE_KEY, {});
}
