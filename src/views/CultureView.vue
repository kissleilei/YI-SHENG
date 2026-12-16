<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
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
,
  CircleX,
  ChevronLeft,
  ChevronRight,
  Users,
  Lightbulb,
  Target,
  Trophy,
  Award,
  BarChart3
} from 'lucide-vue-next';
import valuesBannerImg from '@/assets/images/文化价值观横幅.png';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { getStored, setStored } from '@/services/api';
import { loadCultureContent, CULTURE_SECTION_LABELS } from '@/data/cultureContent';
import { mediaUrl, loadAllMedia } from '@/services/mediaStore';
import { PERSON_AVATARS } from '@/utils/avatars';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.webp';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.webp';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.webp';
import { findTaskByTrigger } from '@/utils/taskUtils';

const message = useMessage();
const userStore = useUserStore();
const growthStore = useGrowthStore();

const activeTab = ref('stories');

onMounted(() => { loadAllMedia(); });

const STORY_STATE_KEY = 'yisheng_culture_stories_state_v1';

// 企业文化内容：从数据层加载（后台编辑后 localStorage 覆盖默认值）
const culture = ref(loadCultureContent());
const valuesList = computed(() => culture.value.values);
// 价值观卡片右上图标（对应 7 条价值观）
const VALUE_ICONS = [TrendingUp, Users, Lightbulb, Target, Trophy, Award, BarChart3];
const milestones = computed(() => culture.value.milestones);
const ceoArticles = computed(() => culture.value.ceoArticles);
const regulations = computed(() => culture.value.regulations);
const videos = computed(() => culture.value.videos);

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


// 2. 企业故事（支持持久化点赞与收藏）


const savedStoryStates = getStored<Record<string, { likes: number; isLiked: boolean; isCollected: boolean }>>(
  STORY_STATE_KEY,
  {}
);

const stories = ref(
  culture.value.stories.map(s => ({
    ...s,
    ...(savedStoryStates[s.id] || {})
  }))
);

// 企业故事轮播：一页 2 篇，左右箭头切换（2026-12-16 用户要求）
const STORY_PAGE_SIZE = 2;
const storyPage = ref(0);
const storyPageCount = computed(() => Math.max(1, Math.ceil(stories.value.length / STORY_PAGE_SIZE)));
const visibleStories = computed(() => stories.value.slice(storyPage.value * STORY_PAGE_SIZE, storyPage.value * STORY_PAGE_SIZE + STORY_PAGE_SIZE));

function persistStoriesState() {
  const next: Record<string, { likes: number; isLiked: boolean; isCollected: boolean }> = {};
  for (const s of stories.value) {
    next[s.id] = { likes: s.likes, isLiked: s.isLiked, isCollected: s.isCollected };
  }
  setStored(STORY_STATE_KEY, next);
}

// 3. 公司历程


// 4. CEO 专栏


// 5. 企业制度（可点击查看完整条款并签阅）


// 6. 文化视频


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


async function openArticle(art: any) {
  activeArticle.value = art;
  isDrawerOpen.value = true;
  const t = findTaskByTrigger(growthStore.tasks, 'READ');
  if (t && t.status !== 'DONE') await growthStore.markTaskClaimable(t.id);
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

/** 解析 media:// 协议为 objectURL，其他地址原样返回 */
function resolveMedia(val: string): string {
  if (!val) return '';
  if (val.startsWith('media://')) return mediaUrl(val.slice(8)) || '';
  return val;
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

    <!-- 7 大分类导航（企业故事为独立栏目） (灵动现代胶囊导航，摒弃生硬边框与分割线) -->
    <div class="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-1.5 overflow-x-auto">
      <button
        v-for="t in [
          { key: 'stories', label: CULTURE_SECTION_LABELS.stories },
          { key: 'values', label: CULTURE_SECTION_LABELS.values },
          { key: 'milestones', label: CULTURE_SECTION_LABELS.milestones },
          { key: 'ceo', label: CULTURE_SECTION_LABELS.ceo },
          { key: 'regulations', label: CULTURE_SECTION_LABELS.regulations },
          { key: 'videos', label: CULTURE_SECTION_LABELS.videos },
          { key: 'newcomer', label: CULTURE_SECTION_LABELS.newcomer }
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

    <!-- Tab 0: 企业故事（独立栏目 · 一页两篇轮播） -->
    <div v-if="activeTab === 'stories'" class="space-y-4">
      <div class="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <span class="w-1 h-4 rounded-full bg-blue-600" />
            企业故事 · 贡献者联盟
          </h3>
          <p class="text-xs text-slate-500 mt-1">每一期，记录一位值得被看见的贡献者。点击封面阅读完整故事</p>
        </div>
        <span class="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">共 {{ stories.length }} 篇 · {{ storyPage + 1 }} / {{ storyPageCount }}</span>
      </div>
      <div class="relative">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
<div
        v-for="story in visibleStories"
        :key="story.id"
        class="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs hover:border-blue-300 transition-all flex flex-col h-full cursor-pointer group"
        @click="openArticle(story)"
      >
        <div class="flex flex-col flex-1">
          <div class="h-44 w-full overflow-hidden shrink-0">
            <img :src="resolveMedia(story.cover)" :alt="story.title" loading="lazy" decoding="async" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
          </div>
          <div class="p-4 space-y-2 flex-1">
            <h3 class="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-2 min-h-[40px]">
              {{ story.title }}
            </h3>
            <p class="text-xs text-slate-600 leading-relaxed line-clamp-2 min-h-[36px]">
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

        <div class="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 shrink-0">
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
      <!-- 两侧滑动按钮（桌面悬出卡片边缘，手机贴卡片内沿） -->
      <button
        type="button"
        @click="storyPage = (storyPage - 1 + storyPageCount) % storyPageCount"
        class="absolute left-1 md:-left-5 top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 backdrop-blur-md bg-white/85 text-blue-600 shadow-lg shadow-slate-900/10 ring-1 ring-slate-900/5 hover:bg-blue-600 hover:text-white hover:scale-105 cursor-pointer"
        aria-label="上一批故事"
      >
        <ChevronLeft class="w-6 h-6" />
      </button>
      <button
        type="button"
        @click="storyPage = (storyPage + 1) % storyPageCount"
        class="absolute right-1 md:-right-5 top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 backdrop-blur-md bg-white/85 text-blue-600 shadow-lg shadow-slate-900/10 ring-1 ring-slate-900/5 hover:bg-blue-600 hover:text-white hover:scale-105 cursor-pointer"
        aria-label="下一批故事"
      >
        <ChevronRight class="w-6 h-6" />
      </button>
      </div>
    </div>

    <!-- Tab 1: 企业价值观（建筑横幅 + 编号卡片 + 行为指引） -->
    <div v-else-if="activeTab === 'values'" class="space-y-5">
      <div class="relative rounded-2xl overflow-hidden border border-blue-100 bg-gradient-to-r from-white via-blue-50/60 to-blue-100 min-h-[180px] flex items-center">
        <img :src="resolveMedia(valuesBannerImg)" alt="办公大楼" referrerPolicy="no-referrer" class="absolute inset-0 w-full h-full object-cover object-right" />
        <div class="absolute inset-0 bg-gradient-to-r from-white/95 via-white/75 to-transparent"></div>
        <div class="relative px-7 py-7 max-w-lg">
          <div class="text-[11px] font-bold tracking-[0.2em] text-blue-600 mb-2.5">HYNN CULTURE —</div>
          <h2 class="text-3xl font-extrabold tracking-tight text-blue-700">我们的价值观</h2>
          <p class="text-sm text-slate-600 mt-2">以价值观统一思想，以行为准则推动行动。</p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div
          v-for="(val, idx) in valuesList"
          :key="val.title"
          class="relative bg-white rounded-xl border border-slate-200/80 shadow-sm p-5 flex flex-col"
          :class="idx === valuesList.length - 1 ? 'lg:col-span-3' : ''"
        >
          <component :is="VALUE_ICONS[idx % VALUE_ICONS.length]" class="absolute right-4 top-4 w-10 h-10 text-blue-400/70" aria-hidden="true" />
          <div class="flex items-baseline gap-2 pr-12">
            <span class="text-2xl font-extrabold text-blue-600 tabular-nums">{{ String(idx + 1).padStart(2, '0') }}</span>
            <span class="text-slate-300">/</span>
            <h3 class="text-sm font-bold text-slate-900">{{ val.title.replace(/^\d+\.\s*/, '') }}</h3>
          </div>
          <p class="text-xs font-bold text-blue-700 mt-2">「{{ val.tagline }}」</p>
          <p class="text-[11px] text-slate-600 leading-relaxed mt-2">{{ val.desc }}</p>
          <div class="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
            <div class="text-[11px] font-bold text-slate-800">行为指引：</div>
            <div
              v-for="(rule, i) in val.rules"
              :key="i"
              class="text-[11px] flex items-start gap-1.5"
              :class="rule.startsWith('禁止') ? 'text-rose-700' : 'text-slate-600'"
            >
              <CircleX v-if="rule.startsWith('禁止')" class="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
              <CheckCircle2 v-else class="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>{{ rule }}</span>
            </div>
          </div>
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
          :src="PERSON_AVATARS.wangShoumo"
          class="border border-slate-200"
        />
        <div>
          <h3 class="text-base font-bold text-slate-900">王守模 · 创始人 & CEO</h3>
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
        <div class="pt-2 border-t border-slate-100">
          <span class="text-[11px] text-slate-500">发布日期：{{ ceoArt.date }} · {{ ceoArt.reads }} 次阅读</span>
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
          <img :src="resolveMedia(vid.cover)" :alt="vid.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300" />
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
            <img :src="resolveMedia(activeArticle.cover)" :alt="activeArticle.title" referrerPolicy="no-referrer" class="w-full h-full object-cover" />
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
          <!-- 有上传视频则真播放，否则显示封面占位 -->
          <video
            v-if="activeVideo?.videoUrl && resolveMedia(activeVideo.videoUrl)"
            :src="resolveMedia(activeVideo.videoUrl)"
            controls autoplay
            class="w-full h-full object-contain"
          />
          <template v-else>
            <img :src="resolveMedia(activeVideo?.cover)" :alt="activeVideo?.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-60" />
            <div class="absolute text-center text-white space-y-2">
              <div class="w-16 h-16 mx-auto rounded-full bg-blue-600/90 flex items-center justify-center shadow-lg">
                <Play class="w-8 h-8 fill-white translate-x-0.5" />
              </div>
              <p class="text-xs">视频演示占位（可在后台上传视频）</p>
            </div>
          </template>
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
