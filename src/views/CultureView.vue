<script setup lang="ts">
import { ref, computed } from 'vue';
import { 
  NTag, 
  NButton, 
  NAvatar, 
  NDrawer, 
  NDrawerContent,
  NModal,
  useMessage 
} from 'naive-ui';
import { 
  Compass, 
  TrendingUp, 
  CheckCircle2, 
  Heart, 
  Share2, 
  Bookmark,
  Play,
  FileText,
  Eye
} from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { getStored, setStored } from '@/services/api';
import { PERSON_AVATARS } from '@/utils/avatars';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.jpg';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.jpg';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.jpg';

const message = useMessage();
const userStore = useUserStore();
const growthStore = useGrowthStore();

const activeTab = ref('values');

const STORY_STATE_KEY = 'yisheng_culture_stories_state_v1';

function regReadKey(): string {
  return `yisheng_read_regulations_v1:${userStore.user?.id || 'usr_001'}`;
}

const readRegulations = ref<string[]>(getStored<string[]>(regReadKey(), []));
const activeRegulation = ref<any | null>(null);
const isRegModalOpen = ref(false);

// 故事/文章详情抽屉
const activeArticle = ref<any | null>(null);
const isDrawerOpen = ref(false);

// 视频模态
const activeVideo = ref<any | null>(null);
const isVideoModalOpen = ref(false);

// 1. 六大价值观
const valuesList = [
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

// 2. 企业故事（支持持久化点赞与收藏）
const initialStories = [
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

const savedStoryStates = getStored<Record<string, { likes: number; isLiked: boolean; isCollected: boolean }>>(
  STORY_STATE_KEY,
  {}
);

const stories = ref(
  initialStories.map(s => ({
    ...s,
    ...(savedStoryStates[s.id] || {})
  }))
);

function persistStoriesState() {
  const next: Record<string, { likes: number; isLiked: boolean; isCollected: boolean }> = {};
  for (const s of stories.value) {
    next[s.id] = { likes: s.likes, isLiked: s.isLiked, isCollected: s.isCollected };
  }
  setStored(STORY_STATE_KEY, next);
}

// 3. 公司历程
const milestones = [
  { year: '2026', title: '全员文化数字化平台「翼声」正式上线', desc: '以同侪认可、双轨成长体系赋能数万名员工，开启组织活力新篇章。' },
  { year: '2025', title: '全球研发中心建立，突破核心分布式架构', desc: '海外技术实验室落成，自研高并发网关支撑千万级业务洪峰。' },
  { year: '2023', title: '完成 C 轮战略融资，跃升行业独角兽', desc: '平台客户突破 5,000 家标杆企业，全面构建敏捷型文化生态。' },
  { year: '2020', title: '翼声初创团队在车库写下第一行代码', desc: '以“用科技连接人与组织温情”为使命，五位创始人开启创业征途。' }
];

// 4. CEO 专栏
const ceoArticles = [
  {
    title: '从“要我做”到“我要做”：企业文化的数字化进化',
    date: '2026-10-15',
    reads: 3200,
    quote: '真正的企业文化，必须变成有反馈、有乐趣、有认可的日常习惯。',
    body: '各位翼声的同行者：当公司从五十人发展到五千人，很多管理者常常焦虑规章制度与大企业病。把规章制度印成厚厚的手册、强制全员考试，往往只能换来表面的服从。真正的企业文化，必须变成有反馈、有乐趣、有认可的日常习惯。我们上线‘翼声’文化社区平台，就是希望把舞台还给每个人。当你向一位深夜帮你的同事发出一张感谢卡时，文化的种子就已经发芽。'
  }
];

// 5. 企业制度（可点击查看完整条款并签阅）
const regulations = [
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

// 6. 文化视频
const videos = [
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

// 7. 新员工专区智能推荐（依据当前登录员工入职时间与发卡行为动态推算）
const newcomerGuides = computed(() => {
  const uid = userStore.user?.id || 'usr_001';
  const praiseSent = userStore.user?.praiseSentCount ?? 0;
  const joinedStr = userStore.user?.joinedAt || '2023-04-12';
  const joinedDate = new Date(`${joinedStr}T00:00:00`);
  const refDate = new Date('2026-11-25T00:00:00');
  const tenureDays = Number.isNaN(joinedDate.getTime())
    ? 365
    : Math.max(0, Math.floor((refDate.getTime() - joinedDate.getTime()) / (1000 * 60 * 60 * 24)));

  const weekDone = uid !== 'usr_006' || praiseSent >= 3;
  const monthDone = uid !== 'usr_006' && tenureDays >= 180;

  return [
    {
      phase: '入职第 1 天',
      title: '专属文化导师（Buddy）碰头会',
      desc: '你的导师将带你走遍园区、领取办公设备并共进第一顿午餐。',
      status: 'COMPLETED'
    },
    {
      phase: '入职第 1 周',
      title: '送出你的文化破冰感谢卡',
      desc: '在夸夸墙向帮助你的带教伙伴送出心意感谢，解锁破冰新星勋章。',
      status: weekDone ? 'COMPLETED' : 'IN_PROGRESS'
    },
    {
      phase: '入职第 1 个月',
      title: 'CEO 面对面迎新午餐交流会',
      desc: '与同期新人共话初心，倾听创始人讲述公司创业故事与文化实践。',
      status: monthDone ? 'COMPLETED' : tenureDays >= 90 ? 'IN_PROGRESS' : 'UPCOMING'
    }
  ];
});

const morningTaskStatus = computed(() => {
  return growthStore.tasks.find(t => t.id === 'tsk_01')?.status || 'TODO';
});

async function openArticle(art: any) {
  activeArticle.value = art;
  isDrawerOpen.value = true;
  await growthStore.markTaskClaimable('tsk_01');
}

async function handleCompleteMorningRead() {
  await growthStore.markTaskClaimable('tsk_01');
  message.success('已完成「每日阅读企业文化早报/故事」打卡，可前往任务中心领取奖励！');
}

function toggleLikeArticle() {
  if (!activeArticle.value) return;
  activeArticle.value.isLiked = !activeArticle.value.isLiked;
  activeArticle.value.likes += activeArticle.value.isLiked ? 1 : -1;
  persistStoriesState();
  message.success(activeArticle.value.isLiked ? '感谢点赞！' : '已取消点赞');
}

function toggleCollectArticle() {
  if (!activeArticle.value) return;
  activeArticle.value.isCollected = !activeArticle.value.isCollected;
  persistStoriesState();
  message.success(activeArticle.value.isCollected ? '已收藏文章' : '已取消收藏');
}

function shareArticle() {
  message.info('文章链接已复制到剪贴板');
}

function openRegulationModal(reg: any) {
  activeRegulation.value = reg;
  isRegModalOpen.value = true;
}

function acknowledgeRegulation(regId: string) {
  if (!readRegulations.value.includes(regId)) {
    readRegulations.value = [...readRegulations.value, regId];
    setStored(regReadKey(), readRegulations.value);
  }
  isRegModalOpen.value = false;
  message.success('已签阅该企业制度条款并记录存档');
}

function playVideo(video: any) {
  activeVideo.value = video;
  isVideoModalOpen.value = true;
}
</script>

<template>
  <div class="space-y-6">

    <!-- 顶部文化中心 Hero Banner -->
    <div class="rounded-2xl bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-6 sm:p-8 shadow-sm">
      <div class="max-w-2xl space-y-2">
        <div class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded bg-white/10 text-amber-300">
          <Compass class="w-3.5 h-3.5" />
          <span>企业文化中心 · Culture Hub</span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-bold tracking-tight">
          将使命写在代码里，将温度刻在组织中
        </h2>
        <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
          翼声的企业文化不是挂在墙上的标语，而是每一位伙伴在每一次评审、每一行提交、每一句问候里的真实选择。
        </p>
      </div>
    </div>

    <!-- 7 大分类导航 (灵动现代胶囊导航，摒弃生硬边框与分割线) -->
    <div class="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-1.5 overflow-x-auto">
      <button
        v-for="t in [
          { key: 'values', label: '企业价值观' },
          { key: 'stories', label: '企业故事' },
          { key: 'milestones', label: '公司历程' },
          { key: 'ceo', label: 'CEO专栏' },
          { key: 'regulations', label: '企业制度' },
          { key: 'videos', label: '文化视频' },
          { key: 'newcomer', label: '新员工专区' }
        ]"
        :key="t.key"
        @click="activeTab = t.key"
        class="px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer"
        :class="activeTab === t.key
          ? 'bg-blue-600 text-white shadow-xs shadow-blue-500/20'
          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'"
      >
        {{ t.label }}
      </button>
    </div>

    <!-- Tab 1: 企业价值观 (卡片展示：口号 + 阐释 + 红黑线规范) -->
    <div v-if="activeTab === 'values'" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <div
        v-for="val in valuesList"
        :key="val.title"
        class="rounded-xl border p-5 shadow-xs space-y-3.5 flex flex-col justify-between"
        :class="val.color"
      >
        <div class="space-y-2">
          <h3 class="text-base font-bold text-slate-900">{{ val.title }}</h3>
          <p class="text-xs font-semibold text-blue-700">“{{ val.tagline }}”</p>
          <p class="text-xs text-slate-700 leading-relaxed pt-1">
            {{ val.desc }}
          </p>
        </div>

        <div class="pt-3 border-t border-slate-200/60 space-y-1.5">
          <div class="text-[11px] font-bold text-slate-800">行为践行红黑线：</div>
          <div
            v-for="(rule, idx) in val.rules"
            :key="idx"
            class="text-[11px] text-slate-600 flex items-start gap-1.5"
          >
            <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>{{ rule }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 2: 企业故事 (支持阅读全文、点赞、收藏、分享) -->
    <div v-else-if="activeTab === 'stories'" class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div
        v-for="story in stories"
        :key="story.id"
        class="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs hover:border-blue-300 transition-all flex flex-col justify-between cursor-pointer group"
        @click="openArticle(story)"
      >
        <div>
          <div class="h-44 w-full overflow-hidden">
            <img :src="story.cover" :alt="story.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          </div>
          <div class="p-4 space-y-2">
            <h3 class="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
              {{ story.title }}
            </h3>
            <p class="text-xs text-slate-600 leading-relaxed line-clamp-2">
              {{ story.summary }}
            </p>
            <div class="flex items-center gap-3 text-[11px] text-slate-600 pt-1">
              <span>{{ story.author }}</span>
              <span>·</span>
              <span>{{ story.date }}</span>
              <span>·</span>
              <span>{{ story.readTime }}阅读</span>
            </div>
          </div>
        </div>

        <div class="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span class="flex items-center gap-1">
            <Eye class="w-3.5 h-3.5" />
            <span>{{ story.reads }} 次浏览</span>
          </span>
          <NButton size="tiny" type="primary" secondary>
            阅读全文
          </NButton>
        </div>
      </div>
    </div>

    <!-- Tab 3: 公司历程时间轴 -->
    <div v-else-if="activeTab === 'milestones'" class="bg-white rounded-xl border border-slate-200 p-6 shadow-xs max-w-3xl">
      <h3 class="text-sm font-bold text-slate-900 mb-6 flex items-center gap-2">
        <TrendingUp class="w-4 h-4 text-blue-600" />
        <span>我们的奋斗之路 (Milestones)</span>
      </h3>
      <div class="relative border-l-2 border-blue-200 ml-4 space-y-8 pb-4">
        <div
          v-for="ms in milestones"
          :key="ms.year"
          class="relative pl-6"
        >
          <div class="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-xs" />
          <div class="text-xs font-bold text-blue-600 font-mono">{{ ms.year }}</div>
          <h4 class="text-sm font-bold text-slate-900 mt-0.5">{{ ms.title }}</h4>
          <p class="text-xs text-slate-600 mt-1 leading-relaxed">{{ ms.desc }}</p>
        </div>
      </div>
    </div>

    <!-- Tab 4: CEO 专栏 -->
    <div v-else-if="activeTab === 'ceo'" class="bg-white rounded-xl border border-slate-200 p-6 shadow-xs max-w-3xl space-y-5">
      <div class="flex items-center gap-4 pb-4 border-b border-slate-100">
        <NAvatar
          round
          size="large"
          :src="PERSON_AVATARS.zhangJingyuan"
          class="border border-slate-200"
        />
        <div>
          <h3 class="text-base font-bold text-slate-900">张敬远 · 创始人 & CEO</h3>
          <div class="text-xs text-slate-600 mt-0.5">企业文化专栏 · 季刊</div>
        </div>
      </div>

      <div
        v-for="ceoArt in ceoArticles"
        :key="ceoArt.title"
        class="space-y-3 text-xs text-slate-700 leading-relaxed"
      >
        <h4 class="text-sm font-bold text-slate-900">{{ ceoArt.title }}</h4>
        <div class="p-3 bg-blue-50 border-l-2 border-blue-600 text-blue-900 rounded font-medium italic">
          “{{ ceoArt.quote }}”
        </div>
        <p class="leading-relaxed">{{ ceoArt.body }}</p>
        <div class="pt-2 flex items-center justify-between border-t border-slate-100">
          <span class="text-[11px] text-slate-500">发布日期：{{ ceoArt.date }} · {{ ceoArt.reads }} 次阅读</span>
          <NButton
            size="small"
            :type="morningTaskStatus === 'TODO' ? 'primary' : 'success'"
            :secondary="morningTaskStatus !== 'TODO'"
            @click="handleCompleteMorningRead"
          >
            {{ morningTaskStatus === 'DONE' ? '今日文化阅读已领奖' : morningTaskStatus === 'CLAIMABLE' ? '已打卡·去领奖励' : '完成阅读打卡 (+20 EXP)' }}
          </NButton>
        </div>
      </div>
    </div>

    <!-- Tab 5: 企业制度 -->
    <div v-else-if="activeTab === 'regulations'" class="bg-white rounded-xl border border-slate-200 p-6 shadow-xs max-w-3xl space-y-4">
      <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
        <FileText class="w-4 h-4 text-indigo-600" />
        <span>企业制度与员工守则规范</span>
      </h3>
      <div class="divide-y divide-slate-100">
        <button
          v-for="reg in regulations"
          :key="reg.id"
          type="button"
          @click="openRegulationModal(reg)"
          class="w-full text-left py-3 flex items-center justify-between text-xs hover:bg-slate-50 transition-colors px-2 rounded-lg cursor-pointer"
        >
          <div class="flex items-center gap-2 min-w-0">
            <NTag size="small" type="info" :bordered="false">{{ reg.category }}</NTag>
            <span class="font-bold text-slate-800 truncate">{{ reg.title }}</span>
            <NTag
              v-if="readRegulations.includes(reg.id)"
              size="tiny"
              type="success"
              :bordered="false"
            >
              已签阅
            </NTag>
          </div>
          <span class="text-[11px] text-slate-600 shrink-0 ml-3">更新于 {{ reg.updated }} · 查看</span>
        </button>
      </div>
    </div>

    <!-- Tab 6: 文化视频 -->
    <div v-else-if="activeTab === 'videos'" class="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div
        v-for="vid in videos"
        :key="vid.id"
        class="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs hover:border-blue-300 transition-all flex flex-col justify-between group cursor-pointer"
        @click="playVideo(vid)"
      >
        <div class="h-44 w-full relative overflow-hidden bg-slate-900">
          <img :src="vid.cover" :alt="vid.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300" />
          <div class="absolute inset-0 flex items-center justify-center">
            <div class="w-12 h-12 rounded-full bg-white/90 text-blue-600 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
              <Play class="w-5 h-5 fill-blue-600 translate-x-0.5" />
            </div>
          </div>
          <span class="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
            {{ vid.duration }}
          </span>
        </div>
        <div class="p-3.5 space-y-1">
          <h4 class="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
            {{ vid.title }}
          </h4>
          <span class="text-[11px] text-slate-600">{{ vid.views }} 次播放</span>
        </div>
      </div>
    </div>

    <!-- Tab 7: 新员工专区 -->
    <div v-else class="bg-white rounded-xl border border-slate-200 p-6 shadow-xs max-w-3xl space-y-5">
      <div class="flex items-center justify-between pb-4 border-b border-slate-100">
        <div>
          <h3 class="text-sm font-bold text-slate-900">{{ userStore.user?.name || '伙伴' }}，初入翼声？这份文化锦囊送给你</h3>
          <p class="text-xs text-slate-600 mt-0.5">根据入职周期（第1天 / 第1周 / 第1个月）智能推荐文化成长步骤</p>
        </div>
        <NTag type="success" size="small">入职阶段推荐</NTag>
      </div>

      <div class="space-y-4">
        <div
          v-for="guide in newcomerGuides"
          :key="guide.phase"
          class="p-4 rounded-xl border transition-all flex items-start justify-between gap-4"
          :class="guide.status === 'COMPLETED' ? 'bg-slate-50 border-slate-200' : 'bg-blue-50/40 border-blue-200'"
        >
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-blue-600 font-mono">{{ guide.phase }}</span>
              <span class="text-xs font-bold text-slate-900">{{ guide.title }}</span>
            </div>
            <p class="text-xs text-slate-600 leading-relaxed">{{ guide.desc }}</p>
          </div>

          <NTag
            size="small"
            :type="guide.status === 'COMPLETED' ? 'default' : guide.status === 'IN_PROGRESS' ? 'warning' : 'info'"
          >
            {{ guide.status === 'COMPLETED' ? '已达成' : guide.status === 'IN_PROGRESS' ? '进行中' : '待开启' }}
          </NTag>
        </div>
      </div>
    </div>

    <!-- 文章详情抽屉 (支持阅读、点赞、收藏、分享) -->
    <NDrawer v-model:show="isDrawerOpen" width="560px" placement="right">
      <NDrawerContent v-if="activeArticle" :title="activeArticle.title" closable>
        <div class="space-y-4 text-xs text-slate-800">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100 text-slate-600">
            <span>作者: {{ activeArticle.author }}</span>
            <span>{{ activeArticle.date }} · {{ activeArticle.readTime }}阅读</span>
          </div>

          <div class="h-52 w-full rounded-xl overflow-hidden">
            <img :src="activeArticle.cover" :alt="activeArticle.title" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
          </div>

          <div class="whitespace-pre-line leading-relaxed text-slate-700 py-2">
            {{ activeArticle.content }}
          </div>

          <!-- 底部互动操作 -->
          <div class="pt-4 border-t border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-4">
              <NButton
                size="small"
                :type="activeArticle.isLiked ? 'error' : 'default'"
                @click="toggleLikeArticle"
              >
                <template #icon>
                  <Heart class="w-3.5 h-3.5" :class="activeArticle.isLiked ? 'fill-rose-500' : ''" />
                </template>
                点赞 ({{ activeArticle.likes }})
              </NButton>

              <NButton
                size="small"
                :type="activeArticle.isCollected ? 'warning' : 'default'"
                @click="toggleCollectArticle"
              >
                <template #icon>
                  <Bookmark class="w-3.5 h-3.5" :class="activeArticle.isCollected ? 'fill-amber-500' : ''" />
                </template>
                {{ activeArticle.isCollected ? '已收藏' : '收藏' }}
              </NButton>
            </div>

            <NButton size="small" text @click="shareArticle">
              <template #icon><Share2 class="w-3.5 h-3.5" /></template>
              分享文章
            </NButton>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 视频播放模态框 -->
    <NModal
      v-model:show="isVideoModalOpen"
      preset="card"
      :title="activeVideo?.title || '企业文化短片'"
      style="width: 640px; max-width: 95vw;"
    >
      <div class="space-y-3">
        <div class="h-72 w-full bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center relative">
          <img :src="activeVideo?.cover" :alt="activeVideo?.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-60" />
          <div class="absolute text-center text-white space-y-2">
            <div class="w-16 h-16 mx-auto rounded-full bg-blue-600/90 flex items-center justify-center shadow-lg">
              <Play class="w-8 h-8 fill-white translate-x-0.5" />
            </div>
            <p class="text-xs">企业内网全高清视频源已加载</p>
          </div>
        </div>
        <div class="flex items-center justify-between text-xs text-slate-600">
          <span>视频时长: {{ activeVideo?.duration }}</span>
          <span>播放热度: {{ activeVideo?.views }} 次</span>
        </div>
      </div>
    </NModal>

    <!-- 企业制度详情与签阅弹窗 -->
    <NModal
      v-model:show="isRegModalOpen"
      preset="card"
      :title="activeRegulation?.title || '企业制度规范'"
      style="width: 520px; max-width: 95vw;"
    >
      <div v-if="activeRegulation" class="space-y-4 text-xs text-slate-700">
        <div class="flex items-center justify-between text-[11px] text-slate-500 pb-2 border-b border-slate-100">
          <span>分类：{{ activeRegulation.category }}</span>
          <span>最新修订日期：{{ activeRegulation.updated }}</span>
        </div>
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 leading-relaxed text-slate-800">
          {{ activeRegulation.summary }}
        </div>
        <div class="flex items-center justify-end gap-2.5 pt-2">
          <NButton size="small" @click="isRegModalOpen = false">关闭</NButton>
          <NButton
            size="small"
            type="primary"
            :disabled="readRegulations.includes(activeRegulation.id)"
            @click="acknowledgeRegulation(activeRegulation.id)"
          >
            {{ readRegulations.includes(activeRegulation.id) ? '已签阅存档' : '我已阅读并遵守' }}
          </NButton>
        </div>
      </div>
    </NModal>

  </div>
</template>
