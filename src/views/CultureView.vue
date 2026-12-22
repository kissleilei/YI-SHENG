<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { 
  NTag, 
  NButton, 
  NAvatar, 
  NDrawer, 
  NDrawerContent,
  NModal,
  NInput,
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
  BarChart3,
  PenLine,
  Sparkles,
  Send,
  ImagePlus,
  Clock,
  X
} from 'lucide-vue-next';
import valuesBannerImg from '@/assets/images/文化价值观横幅.png';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { getStored, setStored, cultureApi } from '@/services/api';
import { loadCultureContent, CULTURE_SECTION_LABELS } from '@/data/cultureContent';
import { mediaUrl, loadAllMedia } from '@/services/mediaStore';
import { PERSON_AVATARS } from '@/utils/avatars';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.webp';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.webp';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.webp';
import { findTaskByTrigger } from '@/utils/taskUtils';
import { whenPointsReady } from '@/services/pointsSync';

const message = useMessage();
const userStore = useUserStore();
const growthStore = useGrowthStore();

const activeTab = ref('stories');

onMounted(() => {
  loadAllMedia();
  void loadPublishedStories();
  void loadMySubmissions(true);
  void loadServerVideos();
});

/** 拉取服务端视频列表（管理员上传的全员可见），覆盖本地快照；无后端/离线时静默保留本地 */
async function loadServerVideos() {
  try {
    const res = await fetch('/api/culture/videos');
    if (!res.ok) return;
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    if (items.length) culture.value.videos = items;
  } catch { /* 离线/演示站无后端时保留本地默认视频 */ }
  // 2026-12-22：时长显示 00:00 的视频，用真实元数据回填（上传时抽帧可能没拿到时长）
  void probeVideoDurations();
}

/**
 * 探测卡片时长为 00:00 的视频真实时长，回填到 culture.videos。
 * 用 <video preload=metadata> 走同源 HTTP Range，读到 duration 后写回；失败保留 00:00。
 */
function probeVideoDurations() {
  const list = culture.value.videos || [];
  list.forEach((vid: any) => {
    const url = resolveMedia(vid?.videoUrl || '');
    if (!url || (vid.duration && vid.duration !== '00:00' && vid.duration !== '0:00')) return;
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    let done = false;
    const finish = () => { done = true; probe.src = ''; };
    const timer = window.setTimeout(finish, 12000);
    probe.onloadedmetadata = () => {
      if (done) return;
      const d = probe.duration;
      if (Number.isFinite(d) && d > 0) {
        const m = Math.floor(d / 60);
        const s = Math.floor(d % 60);
        const label = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const target = (culture.value.videos || []).find((v: any) => v.id === vid.id);
        if (target) target.duration = label;
      }
      window.clearTimeout(timer);
      finish();
    };
    probe.onerror = () => { window.clearTimeout(timer); finish(); };
    probe.src = url;
  });
}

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
// 演示视频真实时长（秒），由 <video> 元数据加载后回填，避免显示卡片上写死的时长
const activeVideoRealDuration = ref<number | null>(null);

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

// ===== 企业故事投稿（2026-12-18 新增：员工投稿 → 审核 → 发布上架 → 作者奖励）=====
const showStorySubmitModal = ref(false);
const showMySubmissionsModal = ref(false);
const submittingStory = ref(false);
const storyForm = ref({ title: '', summary: '', content: '' });
const storyCoverDataUrl = ref('');
const storyCoverError = ref('');
const mySubmissions = ref<any[]>([]);
const mySubmissionsLoading = ref(false);

const pendingSubmissionCount = computed(() => mySubmissions.value.filter((s: any) => s.status === 'PENDING').length);
const canSubmitStory = computed(() => {
  const f = storyForm.value;
  const t = f.title.trim();
  const c = f.content.trim();
  return t.length >= 4 && t.length <= 40 && c.length >= 80 && c.length <= 8000
    && f.summary.trim().length <= 100 && !submittingStory.value;
});

const SUBMISSION_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待审核', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: '已通过', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: '已驳回', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};
function submissionStatusMeta(status: string) {
  return SUBMISSION_STATUS_META[status] || { label: status, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
}
function formatStoryTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 并入服务端已发布（投稿审核通过）的故事：按 id 去重，新故事排在最前 */
async function loadPublishedStories() {
  try {
    const res = await fetch('/api/culture/stories');
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const remote: any[] = Array.isArray(data?.items) ? data.items : [];
    if (!remote.length) return;
    const existing = new Set(stories.value.map((s: any) => s.id));
    const incoming = remote
      .filter(r => r && r.id && !existing.has(r.id))
      .map(r => ({
        ...r,
        cover: r.cover || sceneCultureCollabImg,
        summary: r.summary || String(r.content || '').replace(/\s+/g, ' ').slice(0, 70),
        likes: Number(r.likes) || 0,
        reads: Number(r.reads) || 0,
        isLiked: false,
        isCollected: false,
        ...(savedStoryStates[r.id] || {})
      }));
    if (!incoming.length) return;
    stories.value = [...incoming, ...stories.value];
    storyPage.value = 0;
  } catch { /* 公开演示站无后端时静默降级 */ }
}

/** 拉取我的投稿；claimRewards=true 时对已通过的投稿补发作者奖励（账本 refId 幂等） */
async function loadMySubmissions(claimRewards = false) {
  const token = userStore.accessToken || '';
  if (!token) return;
  mySubmissionsLoading.value = true;
  try {
    const res = await fetch('/api/culture/stories/submissions/mine', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    mySubmissions.value = Array.isArray(data?.items) ? data.items : [];
    if (claimRewards) await settleApprovedRewards();
  } catch { /* 无后端时静默降级 */ } finally {
    mySubmissionsLoading.value = false;
  }
}

/** 投稿审核通过 → 作者 +120 EXP / +50 积分（与「故事入库」同一规则、同一 refId 幂等） */
async function settleApprovedRewards() {
  // 等启动时服务端快照同步完成再发奖，避免刚写入本地的奖励被远端旧快照覆盖
  await whenPointsReady();
  const approved = mySubmissions.value.filter((s: any) => s.status === 'APPROVED' && s.publishedStoryId);
  for (const s of approved) {
    try {
      const r = await cultureApi.awardStoryExp(userStore.user?.id || s.authorId, s.publishedStoryId, s.title);
      const gainedExp = r.grantedExp || 0;
      const gainedPoints = r.grantedPoints || 0;
      // 注意：故事 +120 经验仍受经验日上限约束，实际到账以账本为准，提示按实际值显示
      if (gainedExp > 0 || gainedPoints > 0) {
        message.success(`投稿《${s.title}》已通过审核，+${gainedExp} 经验 / +${gainedPoints} 积分已到账`);
        await growthStore.loadGrowthData();
      }
    } catch { /* 忽略单条失败 */ }
  }
}

function openStorySubmit() {
  storyForm.value = { title: '', summary: '', content: '' };
  storyCoverDataUrl.value = '';
  storyCoverError.value = '';
  showStorySubmitModal.value = true;
}

function openMySubmissions() {
  showMySubmissionsModal.value = true;
  void loadMySubmissions(true);
}

function resubmitStory(sub: any) {
  storyForm.value = {
    title: String(sub.title || ''),
    summary: String(sub.summary || ''),
    content: String(sub.content || '')
  };
  storyCoverDataUrl.value = '';
  storyCoverError.value = '';
  showMySubmissionsModal.value = false;
  showStorySubmitModal.value = true;
}

function onPickStoryCover(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  storyCoverError.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
    storyCoverError.value = '仅支持 PNG / JPG / WEBP 图片';
    input.value = '';
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    storyCoverError.value = '封面图片不能超过 2MB';
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { storyCoverDataUrl.value = String(reader.result || ''); };
  reader.readAsDataURL(file);
  input.value = '';
}

async function submitStory() {
  if (!canSubmitStory.value) return;
  submittingStory.value = true;
  try {
    const res = await fetch('/api/culture/stories/submissions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userStore.accessToken || ''}`
      },
      body: JSON.stringify({
        title: storyForm.value.title.trim(),
        summary: storyForm.value.summary.trim(),
        content: storyForm.value.content.trim(),
        coverDataUrl: storyCoverDataUrl.value || ''
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('登录状态已失效，请重新登录后再投稿');
    if (!res.ok) throw new Error(data?.error || '投稿提交失败，请稍后重试');
    showStorySubmitModal.value = false;
    message.success('投稿已提交，等待文化委员会审核');
    await loadMySubmissions();
    showMySubmissionsModal.value = true;
  } catch (e: any) {
    message.error(e?.message || '投稿提交失败，请稍后重试');
  } finally {
    submittingStory.value = false;
  }
}

// 3. 公司历程


// 4. CEO 专栏


// 5. 企业制度（可点击查看完整条款并签阅）


// 6. 文化视频


// 7. 新员工专区智能推荐（依据当前登录员工入职时间与发卡行为动态推算）
const newcomerGuides = computed(() => {
  // 2026-12-19：全部按当前登录员工的真实数据推算，不再写死入职日期、假用户 id 或假完成状态。
  const praiseSent = userStore.user?.praiseSentCount ?? 0;
  const joinedStr = userStore.user?.joinedAt || '';
  const joinedDate = joinedStr ? new Date(`${joinedStr}T00:00:00`) : new Date(NaN);
  const refDate = new Date();
  const tenureDays = Number.isNaN(joinedDate.getTime())
    ? 0
    : Math.max(0, Math.floor((refDate.getTime() - joinedDate.getTime()) / (1000 * 60 * 60 * 24)));

  // 导师碰头会没有埋点数据，不能凭空标记「已达成」。
  const weekDone = praiseSent >= 3;
  const monthDone = tenureDays >= 30;

  return [
    {
      phase: '入职第 1 天',
      title: '专属文化导师（Buddy）碰头会',
      desc: '你的导师将带你走遍园区、领取办公设备并共进第一顿午餐。',
      // 平台未采集碰头会签到数据，保持「待开启」，不伪造完成状态。
      status: 'UPCOMING'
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
      status: monthDone ? 'COMPLETED' : tenureDays >= 7 ? 'IN_PROGRESS' : 'UPCOMING'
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
  activeVideoRealDuration.value = null;
  isVideoModalOpen.value = true;
}

/** 视频元数据加载后回填真实时长 */
function onVideoLoadedMeta(e: Event) {
  const d = (e.target as HTMLVideoElement)?.duration;
  if (Number.isFinite(d) && d > 0) activeVideoRealDuration.value = d;
}

/** 秒 → mm:ss */
function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
        @click="activeTab = t.key; if (t.key === 'videos') probeVideoDurations()"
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
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-[11px] text-slate-400 tabular-nums whitespace-nowrap mr-1">共 {{ stories.length }} 篇 · {{ storyPage + 1 }} / {{ storyPageCount }}</span>
          <button
            type="button"
            @click="openMySubmissions"
            class="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/40 transition-all cursor-pointer"
          >
            <FileText class="w-3.5 h-3.5" />
            <span>我的投稿</span>
            <span
              v-if="pendingSubmissionCount > 0"
              class="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center"
            >{{ pendingSubmissionCount }}</span>
          </button>
          <button
            type="button"
            @click="openStorySubmit"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-500 text-white text-xs font-bold shadow-md shadow-blue-600/20 hover:from-blue-700 hover:to-indigo-600 transition-all cursor-pointer"
          >
            <PenLine class="w-3.5 h-3.5" />
            <span>我要投稿</span>
          </button>
        </div>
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

      <!-- 投稿引导条 -->
      <div class="mt-4 rounded-xl border border-dashed border-blue-200 bg-blue-50/50 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div class="flex items-center gap-2 text-xs text-slate-600 min-w-0">
          <Sparkles class="w-4 h-4 text-blue-500 shrink-0" />
          <span>你身边也有值得被看见的伙伴？投稿入选官方故事库，作者可得 <b class="text-blue-700">+120 经验 / +50 积分</b></span>
        </div>
        <button
          type="button"
          @click="openStorySubmit"
          class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-colors cursor-pointer"
        >
          <PenLine class="w-3.5 h-3.5" />
          <span>写一篇故事</span>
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
          <img v-if="resolveMedia(vid.cover)" :src="resolveMedia(vid.cover)" :alt="vid.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300" />
          <!-- 2026-12-22 兜底：有视频无封面时，用视频首帧(#t=0.2)当缩略图，不再只有深色占位 -->
          <video
            v-else-if="vid.videoUrl && resolveMedia(vid.videoUrl)"
            :src="resolveMedia(vid.videoUrl) + '#t=0.2'"
            preload="metadata" muted playsinline
            class="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300 pointer-events-none"
          ></video>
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
            :poster="resolveMedia(activeVideo.cover)"
            controls autoplay
            class="w-full h-full object-contain"
            @loadedmetadata="onVideoLoadedMeta"
          />
          <template v-else>
            <img v-if="resolveMedia(activeVideo?.cover)" :src="resolveMedia(activeVideo?.cover)" :alt="activeVideo?.title" referrerPolicy="no-referrer" class="w-full h-full object-cover opacity-60" />
            <div class="absolute text-center text-white space-y-2">
              <div class="w-16 h-16 mx-auto rounded-full bg-blue-600/90 flex items-center justify-center shadow-lg">
                <Play class="w-8 h-8 fill-white translate-x-0.5" />
              </div>
              <p class="text-xs">视频演示占位（可在后台上传视频）</p>
            </div>
          </template>
        </div>
        <div class="flex items-center justify-between text-xs text-slate-600">
          <span>视频时长: {{ activeVideoRealDuration ? formatDuration(activeVideoRealDuration) : '加载中…' }}</span>
          <span v-if="activeVideo?.videoUrl && resolveMedia(activeVideo.videoUrl)" class="text-[11px] text-slate-400">
            演示样片 · 正式视频可在运营后台「文化视频」上传替换
          </span>
          <span v-else>播放热度: {{ activeVideo?.views }} 次</span>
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

    <!-- 企业故事投稿弹窗 -->
    <NModal
      v-model:show="showStorySubmitModal"
      preset="card"
      title="投稿企业故事"
      style="width: 620px; max-width: 94vw;"
      :bordered="false"
    >
      <div class="space-y-4">
        <p class="text-xs text-slate-500 leading-relaxed -mt-1">
          记录身边真实的协作、担当与温暖瞬间。审核通过后故事将发布到「企业故事 · 贡献者联盟」，作者获得
          <b class="text-blue-700">+120 经验 / +50 积分</b>。
        </p>

        <div>
          <label class="block text-xs font-bold text-slate-800 mb-1.5">故事标题 <span class="text-rose-500">*</span></label>
          <NInput v-model:value="storyForm.title" placeholder="一句话概括这件事，4–40 字" size="small" maxlength="40" show-count />
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-800 mb-1.5">封面图（选填，建议横图，不超过 2MB）</label>
          <div class="flex items-center gap-3">
            <div v-if="storyCoverDataUrl" class="relative w-32 h-20 rounded-lg overflow-hidden border border-slate-200 shrink-0">
              <img :src="storyCoverDataUrl" alt="封面预览" class="w-full h-full object-cover" />
              <button
                type="button"
                class="absolute top-0 right-0 bg-slate-900/70 text-white rounded-bl cursor-pointer p-0.5"
                aria-label="移除封面"
                @click="storyCoverDataUrl = ''"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
            <label
              v-else
              class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 text-[11px] font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-700 transition-colors"
            >
              <ImagePlus class="w-4 h-4" />
              <span>上传封面</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="onPickStoryCover" />
            </label>
            <span class="text-[11px] text-slate-400">不传则使用默认插画封面</span>
          </div>
          <p v-if="storyCoverError" class="text-[11px] text-rose-600 mt-1">{{ storyCoverError }}</p>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-800 mb-1.5">摘要（选填，展示在卡片上）</label>
          <NInput v-model:value="storyForm.summary" placeholder="一句话讲清故事看点，不超过 100 字" size="small" maxlength="100" show-count />
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-800 mb-1.5">故事正文 <span class="text-rose-500">*</span></label>
          <NInput
            v-model:value="storyForm.content"
            type="textarea"
            placeholder="写下事情经过、你看到的行动与感受，80–8000 字。真实、具体的故事最打动人。"
            :autosize="{ minRows: 8, maxRows: 14 }"
            maxlength="8000"
          />
          <p class="text-right text-[10px] text-slate-400 mt-1">{{ storyForm.content.length }} / 8000（至少 80 字）</p>
        </div>

        <div class="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div class="text-[11px] text-slate-500">
            投稿人：<span class="font-semibold text-slate-700">{{ userStore.user?.name || '当前账号' }}</span>
            <span v-if="userStore.user?.department" class="text-slate-400"> · {{ userStore.user?.department }}</span>
          </div>
          <div class="flex items-center gap-2">
            <NButton size="small" @click="showStorySubmitModal = false">取消</NButton>
            <NButton type="primary" size="small" :loading="submittingStory" :disabled="!canSubmitStory" @click="submitStory">
              <template #icon><Send class="w-3.5 h-3.5" /></template>
              {{ submittingStory ? '提交中' : '提交投稿' }}
            </NButton>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 我的投稿记录弹窗 -->
    <NModal
      v-model:show="showMySubmissionsModal"
      preset="card"
      title="我的投稿"
      style="width: 560px; max-width: 94vw; max-height: 86vh; overflow-y: auto;"
      :bordered="false"
    >
      <div class="space-y-3">
        <div v-if="mySubmissionsLoading" class="py-10 text-center text-xs text-slate-400">正在加载投稿记录…</div>
        <template v-else>
          <div v-if="!mySubmissions.length" class="py-8 text-center space-y-3">
            <PenLine class="w-10 h-10 text-slate-300 mx-auto" />
            <p class="text-xs text-slate-500">还没有投稿记录，写下你身边的第一篇企业故事吧</p>
            <NButton size="small" type="primary" @click="showMySubmissionsModal = false; openStorySubmit()">我要投稿</NButton>
          </div>
          <div
            v-for="sub in mySubmissions"
            :key="sub.id"
            class="rounded-xl border border-slate-200 p-3.5 space-y-2"
          >
            <div class="flex items-start justify-between gap-2">
              <h4 class="text-xs font-bold text-slate-900 leading-snug">{{ sub.title }}</h4>
              <span class="shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold" :class="submissionStatusMeta(sub.status).cls">
                {{ submissionStatusMeta(sub.status).label }}
              </span>
            </div>
            <p class="text-[11px] text-slate-500 leading-relaxed line-clamp-2">{{ sub.summary || sub.content }}</p>
            <div class="flex items-center justify-between gap-2 text-[11px] flex-wrap">
              <span class="text-slate-400 inline-flex items-center gap-1">
                <Clock class="w-3 h-3" />
                {{ formatStoryTime(sub.createdAt) }}
              </span>
              <span v-if="sub.status === 'APPROVED'" class="text-emerald-600 font-semibold">已发布 · 奖励已到账</span>
              <span v-else-if="sub.status === 'PENDING'" class="text-amber-600">审核中 · 通过后 +120 经验 / +50 积分</span>
            </div>
            <div
              v-if="sub.status === 'REJECTED' && sub.reviewRemark"
              class="text-[11px] text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-2.5 py-1.5 leading-relaxed"
            >
              驳回原因：{{ sub.reviewRemark }}
            </div>
            <div v-if="sub.status === 'REJECTED'" class="flex justify-end">
              <button
                type="button"
                class="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                @click="resubmitStory(sub)"
              >修改后重新投稿</button>
            </div>
          </div>
        </template>
      </div>
    </NModal>

  </div>
</template>
