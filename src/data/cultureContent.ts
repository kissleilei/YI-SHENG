/**
 * 企业文化内容数据层（2026-12-02）
 * 默认内容内置于代码；运营后台编辑后存 localStorage 覆盖默认值。
 * 这样前台 CultureView 与后台 AdminCulturePanel 共用同一数据源。
 */
import { getStored, setStored } from '@/services/api';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.jpg';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.jpg';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.jpg';

const STORAGE_KEY = 'yisheng_culture_content_v1';

// ============ 默认内容（内置） ============
export const DEFAULT_VALUES = [
  {
    title: '客户第一 (Customer First)',
    tagline: '客户成功是我们存在的唯一理由',
    desc: '从客户视角出发审视产品与服务，不为短期利益牺牲长期信任；不仅解决眼前问题，更为客户创造超预期的战略价值。',
    rules: [
      '倾听不反驳，第一时间响应客户真实痛点',
      '在安全与合规红线内，全力以赴保障业务连续性',
      '把客户赞扬当作鞭策，把客户批评当作最重要的创新源泉'
    ],
    color: 'border-blue-200 bg-blue-50/40 text-blue-900'
  },
  {
    title: '极致创新 (Radical Innovation)',
    tagline: '突破边界，敢于重塑规则',
    desc: '不盲从既有惯性，用第一性原理思考。在未知领域敢于下注，包容探索过程中的沉没成本，鼓励用更具智慧的方式解决复杂难题。',
    rules: [
      '每周自问：手头的工作是否有 10x 更优的解法',
      '鼓励做实验、快速原型试错，容忍诚实试错的失败',
      '杜绝机械重复，用自动化与智能化重构业务流程'
    ],
    color: 'border-indigo-200 bg-indigo-50/40 text-indigo-900'
  },
  {
    title: '坦诚有爱 (Candor & Empathy)',
    tagline: '真实、温情、对事不对人',
    desc: '营造安全透明的信息场域，敢于表达不同意见；在同侪面临挑战时施以援手，用认可与赞美激活组织内在温暖。',
    rules: [
      '当面讲真话，背后不说闲话；建设性批评并附带解法',
      '善于发现身边同事的闪光点，不吝惜你的赞誉感谢卡',
      '主动分享踩坑教训，让组织避免在同一处跌倒'
    ],
    color: 'border-amber-200 bg-amber-50/40 text-amber-900'
  },
  {
    title: '敏捷协同 (Agile Synergy)',
    tagline: '打破部门墙，以目标为唯一导向',
    desc: '没有旁观者，只有同行者。跨越职能边界快速自组织，以最高效的决策链条交付高质量成果。',
    rules: [
      '不推诿跨界灰色地带，首问负责到底',
      '文档清晰，沟通同频，避免信息孤岛',
      '大局为重，局部利益永远服从全公司核心目标'
    ],
    color: 'border-emerald-200 bg-emerald-50/40 text-emerald-900'
  },
  {
    title: '追求卓越 (Excellence)',
    tagline: '自我超越，向最高标准看齐',
    desc: '拒绝平庸，以匠心对待每一个像素与每一行逻辑；不断复盘总结，在各自的专业领域精益求精。',
    rules: [
      '每次交付前完成全面的自测与代码重构',
      '积极参与技术与专业分享，输出行业影响力',
      '保持持续学习敏锐度，拥抱前沿工具与变革'
    ],
    color: 'border-purple-200 bg-purple-50/40 text-purple-900'
  },
  {
    title: '担当共赢 (Accountability & Win-Win)',
    tagline: '主人翁精神，让组织与个体共同繁荣',
    desc: '把企业的事当成自己的事。在面对困难时不找借口，用担当赢得信任，用共赢实现长期价值。',
    rules: [
      '承诺必达，遇到阻碍及时预警并主动寻找替代方案',
      '尊重合作伙伴，实现利益互惠互信',
      '赋能团队新人，让每个人都有施展才华的土壤'
    ],
    color: 'border-rose-200 bg-rose-50/40 text-rose-900'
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
