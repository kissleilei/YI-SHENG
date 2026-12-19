<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRoute, useRouter } from 'vue-router';
import {
  NButton,
  NTag,
  NAvatar,
  NInput,
  NSelect,
  NCard,
  NEmpty,
  useMessage
} from 'naive-ui';
import {
  HeartHandshake,
  MessageSquare,
  Send,
  Hash,
  Award,
  Flame,
  Filter,
  Image as ImageIcon,
  Sparkles,
  Search,
  X,
  Compass,
  Coins,
  Share2,
  Clock,
Trophy,
Star,
ThumbsUp,
ShieldCheck,
Smile
} from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { EMOJI_GROUPS, DEFAULT_EMOJI_GROUP } from '@/data/emojiData';
import { FLUENT_EMOJI_MAP } from '@/data/fluentEmojiMap';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useMessageStore } from '@/stores/message';
import { useIamStore } from '@/stores/iam';
import FeedCard from '@/components/community/FeedCard.vue';
import PraiseCardItem from '@/components/community/PraiseCardItem.vue';
import PraiseCardModal from '@/components/common/PraiseCardModal.vue';
import LetterOpenModal from '@/components/common/LetterOpenModal.vue';
import PraiseShareModal from '@/components/common/PraiseShareModal.vue';
import type { PraiseCard } from '@/types';
import { getAvatarForName } from '@/utils/avatars';
import { isDemoContent } from '@/data/demoContent';
import { isServerDirectory } from '@/services/directory';
import { findTaskByTrigger } from '@/utils/taskUtils';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const { smartTime } = useTimeFormat();
const feedStore = useFeedStore();
const userStore = useUserStore();
const growthStore = useGrowthStore();
const messageStore = useMessageStore();
const iamStore = useIamStore();

// 标签切换：'feed' (动态广场) | 'praise' (夸夸墙)
const activeTab = ref<'feed' | 'praise'>('feed');

// 仪式升级模态框状态
const isLetterModalOpen = ref(false);
const activeLetterCard = ref<PraiseCard | null>(null);
const isShareModalOpen = ref(false);
const activeShareCard = ref<PraiseCard | null>(null);

const unopenedPraiseCards = computed(() => {
  const uid = userStore.user?.id;
  const uname = userStore.user?.name;
  return feedStore.visiblePraiseCards.filter(
    c => !c.isOpened && (c.recipient.id === uid || c.recipient.name === uname)
  );
});

function handleOpenShare(card: PraiseCard) {
  activeShareCard.value = card;
  isShareModalOpen.value = true;
}

function handleOpenUnopenedLetter() {
  const nextCard = unopenedPraiseCards.value[0];
  if (!nextCard) {
    message.info('当前暂无待拆封的文化感谢信');
    return;
  }
  activeLetterCard.value = nextCard;
  isLetterModalOpen.value = true;
}

async function handleLetterOpened() {
  if (activeLetterCard.value) {
    await feedStore.markPraiseCardOpened(activeLetterCard.value.id);
  }
}

function handleLetterModalVisibleChange(val: boolean) {
  isLetterModalOpen.value = val;
  if (!val) {
    activeLetterCard.value = null;
  }
}

async function handlePraiseSuccess() {
  await Promise.all([feedStore.loadPraiseCards(), messageStore.loadNotices()]);
  const t = findTaskByTrigger(growthStore.tasks, 'PRAISE');
  if (t && t.status !== 'DONE') await growthStore.markTaskClaimable(t.id);
}

// 发动态表单状态（频道 + 正文末尾 #标签自动识别 + 本地图片上传）
const newPostContent = ref('');
const newPostChannel = ref('综合广场');
const uploadedImages = ref<string[]>([]);
const isSubmittingPost = ref(false);
const isDraggingImages = ref(false);
const imageInputRef = ref<HTMLInputElement | null>(null);
const postInputRef = ref<any>(null);

// #号标签实时识别状态
const activeHashQuery = ref<string | null>(null);
const MAX_IMAGES = 6;

const presetHashTags = [
  '极致创新',
  '敏捷协同',
  '客户第一',
  '坦诚有爱',
  '团队日常',
  '2026黑客松极客冲刺',
  '茶水间好书漂流角',
  '架构攻坚'
];

// 发夸夸卡 Modal
const isPraiseModalOpen = ref(false);

// 夸夸卡详情弹窗（点击卡片打开）
const isCardDetailOpen = ref(false);
const activeCardDetail = ref<PraiseCard | null>(null);
function openCardDetail(card: PraiseCard) {
  activeCardDetail.value = card;
  isCardDetailOpen.value = true;
}

/** 弹窗内点赞：复用原有点赞逻辑，实时同步计数与状态 */
async function toggleDetailLike() {
  if (!activeCardDetail.value) return;
  const res = await feedStore.toggleLikePraise(activeCardDetail.value.id);
  // store 更新后同步到弹窗引用
  const fresh = feedStore.visiblePraiseCards.find(c => c.id === activeCardDetail.value?.id);
  if (fresh) activeCardDetail.value = { ...fresh };
  // 不弹全局 toast（连点会堆叠）；按钮双态变化本身就是反馈
}

/** ESC 关闭弹窗 */
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isCardDetailOpen.value) isCardDetailOpen.value = false;
}
onMounted(() => window.addEventListener('keydown', handleKeydown));
onUnmounted(() => window.removeEventListener('keydown', handleKeydown));

const channelOptions = computed(() =>
  feedStore.postingChannels.map(ch => ({ label: ch, value: ch }))
);

// 从正文中识别所有 #标签
function extractHashTags(text: string): string[] {
  const matches = text.match(/#([^\s#@,，。！？!?;；\n]+)/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of matches) {
    const clean = raw.slice(1).trim().slice(0, 20);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
      if (result.length >= 6) break;
    }
  }
  return result;
}

// 剥离末尾成块的 #标签 尾缀（保留正文内容整洁）
function stripTrailingHashTags(text: string): string {
  const cleaned = text.replace(/(?:\s+#[^\s#@,，。！？!?;；\n]+)+\s*$/, '').trim();
  return cleaned || text.trim();
}

const recognizedTags = computed(() => extractHashTags(newPostContent.value));

const suggestedHashTags = computed(() => {
  if (activeHashQuery.value === null) return [];
  const q = activeHashQuery.value.toLowerCase();
  return presetHashTags
    .filter(t => !recognizedTags.value.includes(t))
    .filter(t => !q || t.toLowerCase().includes(q))
    .slice(0, 6);
});

function getNativeTextarea(): HTMLTextAreaElement | null {
  const comp = postInputRef.value;
  if (!comp) return null;
  const el = comp.$el as HTMLElement | undefined;
  return el?.querySelector('textarea') || null;
}

function updateHashTriggerState() {
  const textarea = getNativeTextarea();
  const cursor = textarea ? textarea.selectionStart : newPostContent.value.length;
  const beforeCursor = newPostContent.value.slice(0, cursor);
  const match = beforeCursor.match(/(?:^|\s)#([^\s#@,，。！？!?;；\n]*)$/);
  activeHashQuery.value = match ? match[1] : null;
}

function handleApplyHashSuggestion(tag: string) {
  const textarea = getNativeTextarea();
  const cursor = textarea ? textarea.selectionStart : newPostContent.value.length;
  const before = newPostContent.value.slice(0, cursor);
  const after = newPostContent.value.slice(cursor);
  const replacedBefore = before.replace(/#([^\s#@,，。！？!?;；\n]*)$/, `#${tag} `);
  newPostContent.value = replacedBefore + after;
  activeHashQuery.value = null;
  nextTick(() => {
    const el = getNativeTextarea();
    if (el) {
      el.focus();
      const pos = replacedBefore.length;
      el.setSelectionRange(pos, pos);
    }
  });
}

// emoji 表情面板（开源 Unicode emoji，按分组）
const isEmojiPanelOpen = ref(false);
const emojiPanelRef = ref<HTMLElement | null>(null);
const activeEmojiGroup = ref<string>(DEFAULT_EMOJI_GROUP);
const currentEmojis = computed(() => EMOJI_GROUPS.find(g => g.key === activeEmojiGroup.value)?.emojis || []);

// 点击面板外部自动收起表情面板
function onEmojiOutsideClick(e: MouseEvent) {
  if (!isEmojiPanelOpen.value) return;
  const el = emojiPanelRef.value;
  if (el && !el.contains(e.target as Node)) isEmojiPanelOpen.value = false;
}
watch(isEmojiPanelOpen, (open) => {
  if (open) document.addEventListener('mousedown', onEmojiOutsideClick);
  else document.removeEventListener('mousedown', onEmojiOutsideClick);
});
onUnmounted(() => document.removeEventListener('mousedown', onEmojiOutsideClick));

/** 插入 emoji 到正文光标处（复用 textarea 光标定位） */
function insertEmoji(emoji: string) {
  const textarea = getNativeTextarea();
  const cursor = textarea ? textarea.selectionStart : newPostContent.value.length;
  const before = newPostContent.value.slice(0, cursor);
  const after = newPostContent.value.slice(cursor);
  newPostContent.value = before + emoji + after;
  nextTick(() => {
    const el = getNativeTextarea();
    if (el) {
      el.focus();
      const pos = cursor + emoji.length;
      el.setSelectionRange(pos, pos);
    }
    updateHashTriggerState();
  });
}

function handleInsertHashKey() {
  const needsSpace =
    newPostContent.value.length > 0 && !/[\s\n]$/.test(newPostContent.value);
  newPostContent.value += `${needsSpace ? ' ' : ''}#`;
  nextTick(() => {
    const el = getNativeTextarea();
    if (el) {
      el.focus();
      const len = newPostContent.value.length;
      el.setSelectionRange(len, len);
    }
    updateHashTriggerState();
  });
}

function removeRecognizedTag(tag: string) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  newPostContent.value = newPostContent.value
    .replace(new RegExp(`\\s*#${escaped}(?=\\s|$)`, 'g'), '')
    .trimStart();
  updateHashTriggerState();
}

// 热门 #标签 动态聚合统计
// 2026-12-11：去掉写死的基线数字（极致创新 141 / 坦诚有爱 85 …），
// 改为完全按真实动态里出现的标签计数，统计不到就不展示，绝不编造热度。
const hotTagsList = computed(() => {
  const counts = new Map<string, number>();
  for (const post of feedStore.posts) {
    for (const tag of post.tags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, posts]) => ({
      tag,
      posts,
      isHot: posts >= 3
    }))
    .sort((a, b) => b.posts - a.posts)
    .slice(0, 6);
});

/**
 * 本周文化榜样（2026-12-11 改为真实数据）
 *
 * 之前是写死的假榜单：人数取自打包内的演示目录（显示「演示员工01」），
 * 致谢次数取自硬编码 basePraises，命中不到就一律兜底成「10 次致谢」。
 * 现在完全基于真实数据计算：
 *   人员 = 运行时人员目录（内网为服务端真实钉钉目录）
 *   次数 = 实际收到的感谢卡张数（服务端社区快照同步而来，非写死）
 *   窗口 = 本周（周一 00:00 起），用卡片的 createdAtIso 判定
 * 平台内置的演示内容（虚构人物）不计入真实榜单。
 */
function startOfThisWeek(): number {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // 周一=0
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, 0, 0, 0, 0);
  return monday.getTime();
}

const culturalStars = computed(() => {
  const roster = iamStore.members;
  const byId = new Map(roster.map(m => [m.id, m]));
  const byName = new Map(roster.map(m => [m.name, m]));
  // 公开静态站没有后端，跑的是打包内置的脱敏演示目录 → 允许展示演示内容；
  // 内网（真实目录）只认真人收到的卡，平台内置演示内容不计入。
  const demoMode = !isServerDirectory();
  const weekStart = startOfThisWeek();
  const acc = new Map<string, {
    id: string;
    name: string;
    dept: string;
    avatar: string;
    week: number;
    total: number;
    lastAt: number;
  }>();

  for (const card of feedStore.visiblePraiseCards) {
    if ((card.status || 'NORMAL') !== 'NORMAL') continue;
    if (!demoMode && isDemoContent(card.id)) continue;

    const member = byId.get(card.recipient?.id || '') || byName.get(card.recipient?.name || '');
    if (!member && !demoMode) continue; // 真实目录模式下，目录外的人不进榜

    const key = member
      ? member.id
      : `demo:${card.recipient?.id || card.recipient?.name || card.id}`;

    const at = card.createdAtIso ? Date.parse(card.createdAtIso) : NaN;
    const inWeek = Number.isFinite(at) && at >= weekStart;
    const cur = acc.get(key) || {
      id: key,
      name: member?.name || card.recipient?.name || '同事',
      dept: member?.department || member?.deptPath || card.recipient?.department || '',
      avatar: member?.avatar || card.recipient?.avatar || getAvatarForName(member?.name || card.recipient?.name || ''),
      week: 0,
      total: 0,
      lastAt: 0
    };
    cur.total += 1;
    if (inWeek) cur.week += 1;
    if (Number.isFinite(at)) cur.lastAt = Math.max(cur.lastAt, at);
    acc.set(key, cur);
  }

  return [...acc.values()]
    .sort((a, b) => b.week - a.week || b.total - a.total || b.lastAt - a.lastAt)
    .slice(0, 5)
    .map(x => ({
      ...x,
      // 主数字优先给本周次数；本周为 0 时退回累计，并在标签上标明
      praises: x.week || x.total,
      scopeLabel: x.week ? '次致谢' : '次致谢·累计'
    }));
});

// 本地图片读取与画布压缩（适配 localStorage 存储配额并保障秒开）
function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error(`文件「${file.name}」不是有效图片格式`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`读取「${file.name}」失败`));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (file.type === 'image/gif' || file.size <= 180 * 1024) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function processLocalImageFiles(files: FileList | File[]) {
  const list = Array.from(files);
  if (!list.length) return;
  const remaining = MAX_IMAGES - uploadedImages.value.length;
  if (remaining <= 0) {
    message.warning(`单条动态最多上传 ${MAX_IMAGES} 张本地图片`);
    return;
  }
  const toProcess = list.slice(0, remaining);
  let added = 0;
  for (const file of toProcess) {
    try {
      const encoded = await compressImageFile(file);
      uploadedImages.value.push(encoded);
      added += 1;
    } catch (err: any) {
      message.error(err?.message || '图片处理失败');
    }
  }
  if (added > 0) {
    message.success(`已添加 ${added} 张本地配图`);
  }
  if (list.length > remaining) {
    message.warning(`已超出上限，仅导入前 ${remaining} 张图片`);
  }
}

function triggerLocalImagePicker() {
  imageInputRef.value?.click();
}

async function handleLocalFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files && input.files.length > 0) {
    await processLocalImageFiles(input.files);
    input.value = '';
  }
}

async function handleComposerPaste(event: ClipboardEvent) {
  const items = event.clipboardData?.items;
  if (!items) return;
  const imageFiles: File[] = [];
  for (const item of Array.from(items)) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) imageFiles.push(file);
    }
  }
  if (imageFiles.length > 0) {
    await processLocalImageFiles(imageFiles);
  }
}

async function handleComposerDrop(event: DragEvent) {
  isDraggingImages.value = false;
  if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
    await processLocalImageFiles(event.dataTransfer.files);
  }
}

function removeUploadedImage(idx: number) {
  uploadedImages.value.splice(idx, 1);
}

/** 页面内切换板块时同步 URL，保持与侧边栏高亮一致 */
function switchTab(tab: 'feed' | 'praise') {
  activeTab.value = tab;
  router.push({ path: '/community', query: { tab } });
}

// 侧边栏「社区广场 / 夸夸墙」切换时 query.tab 变化，实时联动板块内容
watch(
  () => route.query.tab,
  (tab) => {
    activeTab.value = tab === 'praise' ? 'praise' : 'feed';
  }
);

onMounted(() => {
  if (route.query.tab === 'praise') {
    activeTab.value = 'praise';
  }

  const queryChannel = route.query.channel ? String(route.query.channel) : undefined;
  const queryTopic = route.query.topic ? String(route.query.topic) : undefined;
  const incomingChannel = queryChannel || queryTopic;
  if (incomingChannel && feedStore.postingChannels.includes(incomingChannel)) {
    newPostChannel.value = incomingChannel;
  }

  if (route.query.tag) {
    const t = String(route.query.tag);
    if (!newPostContent.value.includes(`#${t}`)) {
      newPostContent.value = ` #${t}`;
    }
  }

  void Promise.all([feedStore.loadPosts(), feedStore.loadPraiseCards()]).then(() => {
    if (route.query.letter === 'open' && unopenedPraiseCards.value.length > 0) {
      handleOpenUnopenedLetter();
    }
  });

  if (route.query.action === 'praise') {
    isPraiseModalOpen.value = true;
  }
  if (route.query.autoFocus === 'true') {
    nextTick(() => {
      const el = getNativeTextarea();
      if (el) {
        el.focus();
        el.setSelectionRange(0, 0);
      }
    });
  }
});

// 发布新动态
async function handlePublishPost() {
  if (!newPostContent.value.trim() && uploadedImages.value.length === 0) return;
  isSubmittingPost.value = true;
  try {
    const tagsArray = extractHashTags(newPostContent.value);
    const bodyContent = stripTrailingHashTags(newPostContent.value);

    const postRes = await feedStore.createPost({
      content: bodyContent,
      topic: newPostChannel.value || '综合广场',
      tags: tagsArray,
      images: [...uploadedImages.value]
    });

    newPostContent.value = '';
    uploadedImages.value = [];
    activeHashQuery.value = null;
    feedStore.selectChannel('全部');
    feedStore.selectedTag = '';
    if (postRes.pendingReview) {
      // 先审后发：内容触及规则，已提交后台，不直接展示
      message.warning(postRes.reviewReason || '内容触及社区规则，已提交后台审核，通过后才会公开展示', { duration: 6000 });
    } else {
      const award = postRes.award || { exp: 0, points: 0, capped: false };
      message.success(
        award.points > 0
          ? `动态发表成功！已获得 +${award.exp} EXP 与 +${award.points} 积分${award.capped ? '（今日额度已用尽，本次按剩余额度发放）' : ''}`
          : '动态发表成功！今日积分额度已用完，本条不再计分'
      );
    }
  } finally {
    isSubmittingPost.value = false;
  }
}
</script>

<template>
  <div class="space-y-6">

    <!-- 1. 顶部 Tab 控制条 (Segmented Tabs + 夸夸卡入口) -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs">
      <!-- 模式切换：动态广场 vs 夸夸墙 -->
      <div class="inline-flex p-1 bg-slate-100 rounded-lg shrink-0">
        <button
          @click="switchTab('feed')"
          class="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer"
          :class="activeTab === 'feed' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        >
          <MessageSquare class="w-3.5 h-3.5" />
          <span>动态广场 (Feed)</span>
        </button>
        <button
          @click="switchTab('praise')"
          class="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer"
          :class="activeTab === 'praise' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        >
          <HeartHandshake class="w-3.5 h-3.5 text-amber-500" />
          <span>夸夸墙 (文化感谢卡)</span>
          <span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-bold">Hot</span>
        </button>
      </div>

      <!-- 右侧快捷 CTA：发感谢卡 -->
      <NButton
        type="warning"
        size="small"
        @click="isPraiseModalOpen = true"
      >
        <template #icon>
          <HeartHandshake class="w-4 h-4" />
        </template>
        送文化感谢卡
      </NButton>
    </div>

    <!-- 社区文明公约提醒（动态广场） -->
    <div
      v-if="activeTab === 'feed'"
      class="flex items-start gap-2.5 px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600"
    >
      <ShieldCheck class="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
      <div class="leading-relaxed">
        <span class="font-bold text-slate-800">社区文明公约：</span>
        动态广场不是法外之地，请大家文明交流。违规信息将按
        <span class="font-semibold text-amber-700">首次警告 · 再次禁言 · 三次封禁</span>
        逐级处置；也欢迎大家互相监督、共同维护社区秩序，
        <span class="font-semibold text-emerald-700">有效举报有奖</span>。
      </div>
    </div>

    <!-- 2. 主体区：左侧内容流 (68%) + 右侧榜单与频道/标签运营区 (32%) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 左侧内容流 -->
      <div class="lg:col-span-8 space-y-6">

        <!-- 2.1 Tab A: 动态广场 (Feed Plaza) -->
        <div v-if="activeTab === 'feed'" class="space-y-5">

          <!-- 发帖输入框 (Composer：支持选择频道 + 本地图片上传/粘贴/拖拽 + 末尾 #号识别标签) -->
          <NCard
            size="small"
            :bordered="true"
            class="shadow-xs transition-colors"
            :class="isDraggingImages ? 'border-blue-500 ring-2 ring-blue-100' : ''"
            @dragover.prevent="isDraggingImages = true"
            @dragleave.prevent="isDraggingImages = false"
            @drop.prevent="handleComposerDrop"
          >
            <div class="flex items-start gap-3">
              <NAvatar
                round
                size="medium"
                :src="userStore.user?.avatar"
                class="border border-slate-200 shrink-0"
              />
              <div class="flex-1 space-y-3 min-w-0">
                <div class="relative">
                  <NInput
                    ref="postInputRef"
                    v-model:value="newPostContent"
                    type="textarea"
                    :autosize="{ minRows: 3, maxRows: 7 }"
                    placeholder="分享你的工作日常、攻坚心得，或用 # 添加标签（如 #极致创新 #工作日常），支持拖拽或粘贴截图..."
                    @input="updateHashTriggerState"
                    @keyup="updateHashTriggerState"
                    @click="updateHashTriggerState"
                    @paste="handleComposerPaste"
                  />

                  <!-- 输入 # 号键时实时弹出的标签联想面板 -->
                  <div
                    v-if="suggestedHashTags.length > 0"
                    class="mt-1.5 p-2 rounded-lg bg-white border border-blue-200 shadow-sm flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <span class="text-[11px] text-slate-500 font-medium px-1">选择或继续输入 #标签：</span>
                    <button
                      v-for="sug in suggestedHashTags"
                      :key="sug"
                      type="button"
                      @click="handleApplyHashSuggestion(sug)"
                      class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white font-medium transition-colors cursor-pointer"
                    >
                      <Hash class="w-3 h-3" />
                      <span>{{ sug }}</span>
                    </button>
                  </div>
                </div>

                <!-- 实时识别到的 #标签 预览条 -->
                <div v-if="recognizedTags.length > 0" class="flex flex-wrap items-center gap-1.5 text-xs">
                  <span class="text-[11px] text-slate-500">已识别标签:</span>
                  <span
                    v-for="tg in recognizedTags"
                    :key="tg"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/70 text-[11px] font-medium"
                  >
                    <span>#{{ tg }}</span>
                    <button
                      type="button"
                      @click="removeRecognizedTag(tg)"
                      class="hover:text-rose-600 cursor-pointer"
                      title="移除标签"
                    >
                      <X class="w-3 h-3" />
                    </button>
                  </span>
                </div>

                <!-- 本地多图上传预览网格 -->
                <div v-if="uploadedImages.length > 0" class="space-y-2">
                  <div class="flex flex-wrap gap-2.5">
                    <div
                      v-for="(imgSrc, idx) in uploadedImages"
                      :key="idx"
                      class="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 group"
                    >
                      <img :src="imgSrc" alt="本地配图预览" class="w-full h-full object-cover" />
                      <button
                        type="button"
                        @click="removeUploadedImage(idx)"
                        class="absolute top-1 right-1 w-5 h-5 bg-slate-900/80 hover:bg-rose-600 text-white rounded-full text-xs flex items-center justify-center cursor-pointer transition-colors"
                        title="移除图片"
                      >
                        <X class="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>

                <!-- 隐藏的本地图片文件选择器 -->
                <input
                  ref="imageInputRef"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  class="hidden"
                  @change="handleLocalFileSelect"
                />

                <!-- 工具栏：频道选择 + 本地添加配图 + #插入标签 + 发布按钮 -->
                <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div class="flex flex-wrap items-center gap-2.5 text-xs">
                    <div class="flex items-center gap-1.5 text-slate-600">
                      <Compass class="w-3.5 h-3.5 text-blue-600" />
                      <span>频道:</span>
                      <NSelect
                        v-model:value="newPostChannel"
                        :options="channelOptions"
                        size="small"
                        style="width: 120px;"
                      />
                    </div>

                    <NButton size="small" secondary @click="triggerLocalImagePicker">
                      <template #icon><ImageIcon class="w-3.5 h-3.5 text-slate-600" /></template>
                      添加配图{{ uploadedImages.length ? ` (${uploadedImages.length}/${MAX_IMAGES})` : '' }}
                    </NButton>

                    <!-- 表情面板 -->
                    <div class="relative" ref="emojiPanelRef">
                      <NButton size="small" secondary @click="isEmojiPanelOpen = !isEmojiPanelOpen">
                        <template #icon><Smile class="w-3.5 h-3.5 text-amber-500" /></template>
                        表情
                      </NButton>
                      <div
                        v-if="isEmojiPanelOpen"
                        class="absolute bottom-full left-0 mb-2 z-20 w-72 bg-white rounded-xl border border-slate-200 shadow-lg p-2.5"
                      >
                        <div class="flex items-center justify-between mb-2">
                          <div class="flex flex-wrap gap-1">
                            <button
                              v-for="g in EMOJI_GROUPS" :key="g.key" type="button"
                              @click="activeEmojiGroup = g.key"
                              class="px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors"
                              :class="activeEmojiGroup === g.key ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'"
                            >{{ g.label }}</button>
                          </div>
                          <button type="button" @click="isEmojiPanelOpen = false" class="text-slate-400 hover:text-slate-700 cursor-pointer text-xs px-1">✕</button>
                        </div>
                        <div class="grid grid-cols-8 gap-0.5 max-h-40 overflow-y-auto">
                          <button
                            v-for="(e, i) in currentEmojis" :key="i" type="button"
                            @click="insertEmoji(e)"
                            class="h-8 rounded hover:bg-slate-100 cursor-pointer transition-colors flex items-center justify-center"
                            :title="e"
                          ><img :src="FLUENT_EMOJI_MAP[e]" :alt="e" class="w-6 h-6" /></button>
                        </div>
                      </div>
                    </div>

                    <NButton size="small" secondary @click="handleInsertHashKey">
                      <template #icon><Hash class="w-3.5 h-3.5 text-blue-600" /></template>
                      添加标签
                    </NButton>
                  </div>

                  <NButton
                    type="primary"
                    size="small"
                    :disabled="!newPostContent.trim() && uploadedImages.length === 0"
                    :loading="isSubmittingPost"
                    @click="handlePublishPost"
                  >
                    <template #icon>
                      <Send class="w-3.5 h-3.5" />
                    </template>
                    发布动态
                  </NButton>
                </div>
              </div>
            </div>
          </NCard>

          <!-- 频道筛选与关键词搜索条 -->
          <div class="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div class="flex items-center gap-2 overflow-x-auto pb-0.5">
                <span class="text-slate-600 shrink-0 font-medium flex items-center gap-1">
                  <Filter class="w-3.5 h-3.5" />
                  <span>频道:</span>
                </span>
                <div class="flex items-center gap-1 shrink-0">
                  <button
                    v-for="ch in feedStore.channels"
                    :key="ch"
                    @click="feedStore.selectChannel(ch)"
                    class="px-2.5 py-1 rounded-md transition-colors cursor-pointer text-xs whitespace-nowrap"
                    :class="feedStore.selectedChannel === ch
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'"
                  >
                    {{ ch }}
                  </button>
                </div>
              </div>

              <NInput
                v-model:value="feedStore.searchQuery"
                size="small"
                clearable
                placeholder="搜索内容、作者或 #标签..."
                class="sm:w-48 shrink-0"
              >
                <template #prefix>
                  <Search class="w-3.5 h-3.5 text-slate-400" />
                </template>
              </NInput>
            </div>

            <!-- 当前激活的 #标签 筛选提示 -->
            <div v-if="feedStore.selectedTag" class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <div class="flex items-center gap-2 text-slate-600">
                <span>正在按标签筛选：</span>
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold">
                  #{{ feedStore.selectedTag }}
                </span>
              </div>
              <button
                type="button"
                @click="feedStore.selectedTag = ''"
                class="text-slate-500 hover:text-blue-700 text-xs cursor-pointer"
              >
                清除标签筛选
              </button>
            </div>
          </div>

          <!-- Feed 动态列表 -->
          <div v-if="feedStore.filteredPosts.length === 0" class="bg-white rounded-xl border border-slate-200 py-12">
            <NEmpty description="当前筛选条件下暂无动态，快来发布第一条分享吧">
              <template #extra>
                <NButton size="small" @click="feedStore.resetFilters()">
                  查看全部频道动态
                </NButton>
              </template>
            </NEmpty>
          </div>

          <div v-else class="space-y-4">
            <FeedCard
              v-for="post in feedStore.filteredPosts"
              :key="post.id"
              :post="post"
            />
          </div>

        </div>

        <!-- 2.2 Tab B: 夸夸墙 (文化感谢卡专区) -->
        <div v-else class="space-y-6">

          <!-- 待拆封专属感谢信 · 火漆印章破印仪式入口 -->
          <div
            v-if="unopenedPraiseCards.length > 0"
            class="p-4 rounded-xl bg-gradient-to-r from-amber-950 via-stone-900 to-amber-950 text-amber-100 flex items-center justify-between shadow-md border border-amber-800/60"
          >
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-amber-600/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shadow-inner shrink-0">
                💌
              </div>
              <div>
                <div class="font-bold text-white text-xs flex items-center gap-2">
                  <span>你有 {{ unopenedPraiseCards.length }} 封专属文化感谢信待拆封</span>
                  <span class="px-1.5 py-0.2 rounded text-[10px] bg-red-800 text-red-100 font-mono border border-red-600/50">火漆印章封缄</span>
                </div>
                <div class="text-[11px] text-amber-200/80 mt-0.5">
                  来自「{{ unopenedPraiseCards[0]?.sender.name }}」的同侪认可 · 体验专属开信仪式动画
                </div>
              </div>
            </div>
            <NButton
              size="small"
              type="warning"
              class="font-bold shrink-0"
              @click="handleOpenUnopenedLetter"
            >
              破印拆信
            </NButton>
          </div>

          <!-- 夸夸墙介绍 Banner -->
          <div class="p-5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div class="space-y-1 text-center sm:text-left">
              <div class="inline-flex items-center gap-1.5 text-xs font-bold text-amber-100 bg-black/15 px-2 py-0.5 rounded">
                <HeartHandshake class="w-3.5 h-3.5" />
                <span>同侪认可计划 · Peer Recognition</span>
              </div>
              <h3 class="text-lg font-bold">送出一张感谢卡，让身边的伙伴被看见</h3>
              <p class="text-xs text-amber-100 max-w-lg">
                发现同事在践行“客户第一、极致创新、坦诚有爱”时的闪光时刻，附赠心意积分与勋章。
              </p>
            </div>
            <button
              type="button"
              class="bg-white text-orange-700 font-bold text-[13px] px-5 h-9 rounded-lg border border-white/70 shadow-sm hover:bg-orange-50 hover:shadow-md transition-all cursor-pointer shrink-0"
              @click="isPraiseModalOpen = true"
            >
              立即写感谢卡
            </button>
          </div>

          <!-- 夸夸卡瀑布流网格 -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <PraiseCardItem
              v-for="card in feedStore.visiblePraiseCards"
              :key="card.id"
              :card="card"
              @share="handleOpenShare"
              @open="openCardDetail"
            />
          </div>

        </div>

      </div>

      <!-- 右侧运营区 (32%)：企业文化之星榜单 + 热门标签 + 文化准则宣导 -->
      <div class="lg:col-span-4 space-y-6">

        <!-- 2.3 本周文化之星榜单 -->
        <NCard size="small" :bordered="true" class="shadow-xs">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Award class="w-4 h-4 text-amber-500" />
                <span>本周文化榜样</span>
              </span>
              <span class="text-[11px] text-slate-600 font-normal">按实际收到的感谢卡排序</span>
            </div>
          </template>

          <div class="space-y-3">
            <div
              v-for="(star, index) in culturalStars"
              :key="star.id"
              class="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <div class="flex items-center gap-3">
                <span
                  class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                  :class="[
                    index === 0 ? 'bg-amber-500 text-white' :
                    index === 1 ? 'bg-slate-300 text-slate-800' :
                    index === 2 ? 'bg-amber-700 text-white' :
                    'text-slate-600'
                  ]"
                >
                  {{ index + 1 }}
                </span>
                <NAvatar round size="small" :src="star.avatar" class="border border-slate-200" />
                <div>
                  <div class="text-xs font-bold text-slate-800">{{ star.name }}</div>
                  <div class="text-[10px] text-slate-600 truncate max-w-[120px]">{{ star.dept }}</div>
                </div>
              </div>

              <div class="text-right">
                <span class="text-xs font-bold text-amber-600 tabular-nums">{{ star.praises }}</span>
                <span class="text-[10px] text-slate-600 block">{{ star.scopeLabel }}</span>
              </div>
            </div>

            <!-- 没有真实致谢记录时如实说明，不编造榜单 -->
            <div
              v-if="!culturalStars.length"
              class="py-5 px-3 text-center rounded-lg bg-slate-50 border border-dashed border-slate-200"
            >
              <div class="text-xs font-bold text-slate-700">本周还没有人收到致谢</div>
              <div class="text-[11px] text-slate-500 mt-1 leading-relaxed">
                榜单只统计同事之间真实互发的感谢卡，<br />送出第一张卡就能让 TA 上榜。
              </div>
              <button
                type="button"
                class="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-orange-700 hover:underline cursor-pointer"
                @click="isPraiseModalOpen = true"
              >
                <HeartHandshake class="w-3.5 h-3.5" />
                去送一张感谢卡
              </button>
            </div>
          </div>
        </NCard>

        <!-- 2.4 热门标签聚集地 -->
        <NCard size="small" :bordered="true" class="shadow-xs">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Flame class="w-4 h-4 text-orange-500" />
                <span>热门 #标签 聚集地</span>
              </span>
              <span
                @click="feedStore.resetFilters()"
                class="text-xs text-blue-600 hover:underline cursor-pointer font-normal"
              >
                查看全部
              </span>
            </div>
          </template>

          <div class="space-y-2">
            <div
              v-for="(item, idx) in hotTagsList"
              :key="item.tag"
              @click="activeTab = 'feed'; feedStore.selectTag(item.tag)"
              class="flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-xs"
              :class="feedStore.selectedTag === item.tag ? 'bg-blue-50 text-blue-700' : 'hover:bg-blue-50/50'"
            >
              <div class="flex items-center gap-2">
                <span class="text-slate-600 font-mono text-[11px]">{{ idx + 1 }}</span>
                <span class="font-medium">#{{ item.tag }}</span>
                <NTag v-if="item.isHot" size="tiny" type="error" :bordered="false" round>爆</NTag>
              </div>
              <span class="text-[11px] text-slate-600 tabular-nums">{{ item.posts }} 讨论</span>
            </div>

            <!-- 没有真实动态时如实说明 -->
            <div v-if="!hotTagsList.length" class="py-4 text-center text-[11px] text-slate-500">
              还没有动态使用标签，发布动态后这里会显示真实热度
            </div>
          </div>
        </NCard>

        <!-- 2.5 翼声价值观卡片 -->
        <div class="bg-gradient-to-br from-blue-900 to-indigo-950 text-white rounded-xl p-5 shadow-xs space-y-3">
          <div class="flex items-center gap-2 text-amber-300 text-xs font-bold">
            <Sparkles class="w-4 h-4" />
            <span>翼声文化行为准则</span>
          </div>
          <div class="space-y-1.5">
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">1</span>
              <span class="text-slate-200 truncate">少计较、多担当、艰苦奋斗</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">遇事向前一步</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">2</span>
              <span class="text-slate-200 truncate">充分协作与互信</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">拆掉部门墙</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">3</span>
              <span class="text-slate-200 truncate">允许犯错，拒绝不作为</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">敢试错，不躺平</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">4</span>
              <span class="text-slate-200 truncate">要有战略意识，敢于授权</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">看方向，给空间</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">5</span>
              <span class="text-slate-200 truncate">坚韧、正向、胜利导向</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">敢面对困难，争最终成功</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">6</span>
              <span class="text-slate-200 truncate">不拘一格选拔人才，树立标杆</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">让能者被看见</span>
            </div>
            <div class="flex items-center gap-1.5 text-[10px]">
              <span class="w-4 h-4 shrink-0 rounded-full bg-white/20 flex items-center justify-center text-[9px] font-bold">7</span>
              <span class="text-slate-200 truncate">拒绝表演式工作</span>
              <span class="text-blue-300 shrink-0">&rarr;</span>
              <span class="text-amber-200 font-semibold truncate">结果见真章</span>
            </div>
          </div>
          <router-link to="/culture" class="inline-flex items-center gap-1 text-[11px] text-blue-200 hover:text-white pt-1">
            <span>了解准则详细行为规范</span>
            <span>&rarr;</span>
          </router-link>
        </div>

      </div>

    </div>

    <!-- 2.5 夸夸卡详情弹窗（参考表彰公示详情：暖橙头 + 两栏信息卡 + 底部操作栏） -->
    <Teleport to="body">
      <div
        v-if="isCardDetailOpen && activeCardDetail"
        class="fixed inset-0 z-[2000] flex items-center justify-center p-4"
        @click.self="isCardDetailOpen = false"
      >
        <div class="absolute inset-0 bg-slate-900/45 backdrop-blur-[3px]" @click="isCardDetailOpen = false" />

        <div class="relative z-10 w-full max-w-[780px] max-h-[92vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_70px_rgba(15,23,42,0.28)]">
          <!-- 顶部：深绿渐变横幅（主角=谁致谢谁） -->
          <div class="relative shrink-0 px-7 py-5 overflow-hidden"
            style="background: linear-gradient(110deg,#c2410c 0%,#ea580c 55%,#f97316 100%)">
            <div class="absolute inset-0 opacity-20" style="background:radial-gradient(ellipse at 80% 0%,#fff 0%,transparent 55%)" />

            <!-- 顶部细线：公示标签 + 时间 + 关闭 -->
            <div class="relative flex items-center justify-between gap-3">
              <div class="text-[11px] font-medium text-orange-100 tracking-wide">
                正向认可公示 · {{ smartTime(activeCardDetail.createdAt) }}
              </div>
              <button type="button" @click="isCardDetailOpen = false" aria-label="关闭"
                class="w-8 h-8 rounded-full bg-white/15 hover:bg-white/30 flex items-center justify-center text-white transition-colors cursor-pointer">
                <X class="w-4 h-4" />
              </button>
            </div>

            <!-- 核心：谁 → 谁 -->
            <div class="relative mt-4 flex items-center justify-between gap-4">
              <div class="flex items-center gap-4 min-w-0">
                <!-- 双头像重叠 + 方向箭头 -->
                <div class="flex items-center shrink-0">
                  <img :src="activeCardDetail.sender.avatar" :alt="activeCardDetail.sender.name"
                    class="w-14 h-14 rounded-full object-cover border-[3px] border-white shadow-md" />
                  <span class="relative z-10 -mx-2 w-6 h-6 rounded-full bg-amber-400 border-2 border-white flex items-center justify-center shadow">
                    <ArrowRight class="w-3 h-3 text-white" stroke-width="3" />
                  </span>
                  <img :src="activeCardDetail.recipient.avatar" :alt="activeCardDetail.recipient.name"
                    class="w-14 h-14 rounded-full object-cover border-[3px] border-white shadow-md" />
                </div>
                <div class="min-w-0">
                  <h3 class="text-[20px] font-extrabold text-white tracking-tight leading-tight">
                    <span class="text-orange-50">{{ activeCardDetail.sender.name }}</span>
                    <span class="text-amber-200 px-1.5 font-semibold text-[17px]">致谢</span>
                    <span>{{ activeCardDetail.recipient.name }}</span>
                  </h3>
                  <div class="mt-1.5 text-[11px] text-orange-50/85">
                    {{ activeCardDetail.sender.department }} <span class="px-1 opacity-60">·</span> 致谢 {{ activeCardDetail.recipient.department }}
                  </div>
                </div>
              </div>

              <!-- 认可分量徽章 -->
              <div class="shrink-0 flex items-center gap-2">
                <span class="px-3 py-1.5 rounded-full bg-white/15 border border-white/25 text-[12px] font-semibold text-white">
                  {{ activeCardDetail.valueTag }}
                </span>
                <span class="px-3 py-1.5 rounded-full bg-amber-400 text-[13px] font-extrabold text-amber-950 inline-flex items-center gap-1 shadow-sm">
                  <Star class="w-3.5 h-3.5 fill-current" /> +{{ activeCardDetail.pointGift }}
                </span>
              </div>
            </div>
          </div>
          <!-- 主体：两栏信息卡 -->
          <div class="flex-1 min-h-0 overflow-y-auto bg-white px-6 py-5">
            <div class="grid grid-cols-1 md:grid-cols-[1fr_240px] gap-4">
              <!-- 左栏 -->
              <div class="space-y-4">
                <!-- 致谢内容 -->
                <div class="rounded-xl border border-orange-200 bg-orange-50/30 p-4">
                  <div class="flex items-center gap-2 pb-3 mb-3 border-b border-orange-100">
                    <MessageSquare class="w-4 h-4 text-orange-600" />
                    <span class="text-[13px] font-bold text-slate-800">致谢内容</span>
                  </div>
                  <p class="text-[15px] leading-[1.85] text-slate-700 font-medium whitespace-pre-wrap break-words">
                    {{ activeCardDetail.message }}
                  </p>
                </div>

                <!-- 认可理由 -->
                <div class="rounded-xl border border-orange-200 bg-orange-50/30 p-4">
                  <div class="flex items-center gap-2 pb-3 mb-3 border-b border-orange-100">
                    <Sparkles class="w-4 h-4 text-orange-600" />
                    <span class="text-[13px] font-bold text-slate-800">认可理由与价值观亮点</span>
                  </div>
                  <p class="text-[13px] leading-7 text-slate-600">
                    践行 <b class="text-orange-700">{{ activeCardDetail.valueTag }}</b> 价值观 ·
                    由 <b class="text-slate-800">{{ activeCardDetail.sender.name }}</b> 主动致谢认可
                  </p>
                </div>

                <!-- 心意积分 -->
                <div class="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50/30 px-4 py-3.5">
                  <span class="text-[13px] font-bold text-slate-800">心意赠礼 <span class="text-[11px] font-normal text-slate-500">（价值观践行）</span></span>
                  <span class="inline-flex items-center gap-1.5 text-orange-700 font-extrabold">
                    <Star class="w-4 h-4 fill-amber-400 text-amber-400" />
                    +{{ activeCardDetail.pointGift }} <span class="text-[12px] font-medium">分</span>
                  </span>
                </div>
              </div>

              <!-- 右栏：相关数据 -->
              <div class="rounded-xl bg-orange-50/60 p-4 h-fit space-y-3">
                <div class="text-[13px] font-bold text-slate-800 pb-1">相关数据</div>
                <div class="rounded-lg bg-white px-3 py-2.5 flex items-center justify-between">
                  <span class="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
                    <ThumbsUp class="w-3.5 h-3.5" /> 点赞支持
                  </span>
                  <b class="text-[13px] text-orange-700 tabular-nums">{{ activeCardDetail.likesCount }} 次</b>
                </div>
                <div class="rounded-lg bg-white px-3 py-2.5 flex items-center justify-between">
                  <span class="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
                    <Award class="w-3.5 h-3.5" /> 价值观标签
                  </span>
                  <b class="text-[13px] text-orange-700">{{ activeCardDetail.valueTag }}</b>
                </div>
                <div class="rounded-lg bg-white px-3 py-2.5 flex items-center justify-between">
                  <span class="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
                    <Clock class="w-3.5 h-3.5" /> 致谢时间
                  </span>
                  <b class="text-[12px] text-slate-700">{{ smartTime(activeCardDetail.createdAt) }}</b>
                </div>
              </div>
            </div>
          </div>

          <!-- 底部：浅绿操作栏 -->
          <div class="shrink-0 flex items-center justify-between gap-4 px-6 py-3.5 bg-orange-50/70 border-t border-orange-100">
            <p class="text-[11px] text-orange-800/80 flex items-center gap-1.5">
              <Sparkles class="w-3.5 h-3.5 text-amber-500 shrink-0" />
              请先阅览上方内容，再点击右侧「点赞致敬」完成交互
            </p>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" @click="handleOpenShare(activeCardDetail)"
                class="px-3 h-9 rounded-lg border border-orange-200 bg-white text-[12px] text-orange-700 hover:bg-orange-100/70 transition-colors cursor-pointer inline-flex items-center gap-1.5">
                <Share2 class="w-3.5 h-3.5" /> 分享
              </button>
              <button type="button" @click="toggleDetailLike"
                class="px-4 h-9 rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5 text-[12px] font-semibold"
                :class="activeCardDetail.isLiked
                  ? 'bg-orange-600 border-orange-600 text-white hover:bg-orange-700'
                  : 'bg-white border-orange-300 text-orange-700 hover:bg-orange-50'">
                <ThumbsUp class="w-3.5 h-3.5" /> 点赞致敬（{{ activeCardDetail.likesCount }}）
              </button>
              <button type="button" @click="isCardDetailOpen = false"
                class="px-4 h-9 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer">
                关闭
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 3. 发送文化感谢卡 Modal -->
    <PraiseCardModal
      v-model:show="isPraiseModalOpen"
      @success="handlePraiseSuccess"
    />

    <!-- 4. 火漆印章开信仪式 Modal -->
    <LetterOpenModal
      :show="isLetterModalOpen"
      :card="activeLetterCard"
      @update:show="handleLetterModalVisibleChange"
      @opened="handleLetterOpened"
    />

    <!-- 5. 企微/飞书分享卡片 Modal -->
    <PraiseShareModal
      v-model:show="isShareModalOpen"
      :card="activeShareCard"
    />

  </div>
</template>
