<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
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
  Clock
} from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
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
import { findTaskByTrigger } from '@/utils/taskUtils';

const route = useRoute();
const router = useRouter();
const message = useMessage();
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
  return feedStore.praiseCards.filter(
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
  const fresh = feedStore.praiseCards.find(c => c.id === activeCardDetail.value?.id);
  if (fresh) activeCardDetail.value = { ...fresh };
  message.success(res?.isLiked ? '为这份真诚致谢点赞！' : '已取消点赞');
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
const hotTagsList = computed(() => {
  const baseCounts: Record<string, number> = {
    极致创新: 141,
    坦诚有爱: 85,
    客户第一: 63,
    组织协同: 50
  };
  const counts = new Map<string, number>(Object.entries(baseCounts));
  for (const post of feedStore.posts) {
    for (const tag of post.tags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, posts]) => ({
      tag,
      posts,
      isHot: posts >= 80 || (feedStore.posts.some(p => p.tags.includes(tag) && p.createdAt === '刚刚'))
    }))
    .sort((a, b) => b.posts - a.posts)
    .slice(0, 6);
});

// 文化之星榜单（基于组织成员目录与实时感谢卡数据聚合）
const culturalStars = computed(() => {
  const basePraises: Record<string, number> = {
    usr_001: 42,
    usr_002: 38,
    usr_003: 46,
    usr_004: 31,
    usr_005: 64,
    usr_006: 4
  };
  const extraFromCards = new Map<string, number>();
  for (const card of feedStore.praiseCards) {
    if (card.createdAt === '刚刚') {
      extraFromCards.set(
        card.recipient.name,
        (extraFromCards.get(card.recipient.name) || 0) + 1
      );
    }
  }
  return iamStore.members
    .map(m => {
      const isSelf = userStore.user?.id === m.id;
      const base = isSelf
        ? userStore.user?.praiseCount ?? basePraises[m.id] ?? 0
        : (basePraises[m.id] ?? 10) + (extraFromCards.get(m.name) || 0);
      return {
        name: m.name,
        dept: m.department,
        praises: base,
        avatar: m.avatar || getAvatarForName(m.name)
      };
    })
    .sort((a, b) => b.praises - a.praises)
    .slice(0, 4);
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

    await feedStore.createPost({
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
    message.success('动态发表成功！已获得 +30 EXP 与 +15 积分');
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
            <NButton
              secondary
              type="default"
              size="medium"
              class="bg-white font-bold text-amber-900 shrink-0"
              @click="isPraiseModalOpen = true"
            >
              立即写感谢卡
            </NButton>
          </div>

          <!-- 夸夸卡瀑布流网格 -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <PraiseCardItem
              v-for="card in feedStore.praiseCards"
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
              <span class="text-[11px] text-slate-600 font-normal">获赠致谢排序</span>
            </div>
          </template>

          <div class="space-y-3">
            <div
              v-for="(star, index) in culturalStars"
              :key="star.name"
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
                <span class="text-[10px] text-slate-600 block">次致谢</span>
              </div>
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
          </div>
        </NCard>

        <!-- 2.5 翼声价值观卡片 -->
        <div class="bg-gradient-to-br from-blue-900 to-indigo-950 text-white rounded-xl p-5 shadow-xs space-y-3">
          <div class="flex items-center gap-2 text-amber-300 text-xs font-bold">
            <Sparkles class="w-4 h-4" />
            <span>翼声六大核心价值观</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 rounded bg-white/10 backdrop-blur-xs">
              <div class="font-bold text-white">客户第一</div>
              <div class="text-[10px] text-slate-300 mt-0.5">创造真实长远价值</div>
            </div>
            <div class="p-2 rounded bg-white/10 backdrop-blur-xs">
              <div class="font-bold text-white">极致创新</div>
              <div class="text-[10px] text-slate-300 mt-0.5">突破边界追求卓越</div>
            </div>
            <div class="p-2 rounded bg-white/10 backdrop-blur-xs">
              <div class="font-bold text-white">坦诚有爱</div>
              <div class="text-[10px] text-slate-300 mt-0.5">真诚沟通同侪互助</div>
            </div>
            <div class="p-2 rounded bg-white/10 backdrop-blur-xs">
              <div class="font-bold text-white">敏捷协同</div>
              <div class="text-[10px] text-slate-300 mt-0.5">打破壁垒高效交付</div>
            </div>
          </div>
          <router-link to="/culture" class="inline-flex items-center gap-1 text-[11px] text-blue-200 hover:text-white pt-1">
            <span>了解价值观详细行为规范</span>
            <span>&rarr;</span>
          </router-link>
        </div>

      </div>

    </div>

    <!-- 2.5 夸夸卡详情弹窗（UI精修：蓝白科技感 / 正文独立滚动 / 交互完整） -->
    <Teleport to="body">
      <div
        v-if="isCardDetailOpen && activeCardDetail"
        class="fixed inset-0 z-[2000] flex items-center justify-center p-4"
        @click.self="isCardDetailOpen = false"
      >
        <!-- 蓝灰半透明遮罩 + 轻微模糊 -->
        <div class="absolute inset-0 bg-slate-700/45 backdrop-blur-[3px]" @click="isCardDetailOpen = false" />

        <div class="relative z-10 w-full max-w-[820px] max-h-[92vh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-[0_20px_70px_rgba(30,58,138,0.22)]">
          <!-- 顶部渐变头：压缩至约120px -->
          <div class="relative h-[120px] shrink-0 overflow-hidden rounded-t-3xl"
            style="background: linear-gradient(115deg, #eaf2ff 0%, #dbe8ff 50%, #f0f5ff 100%)">
            <svg class="absolute top-0 right-0 w-[60%] h-full opacity-60" viewBox="0 0 400 120" preserveAspectRatio="none">
              <path d="M0,85 C90,45 160,95 250,55 C320,25 370,50 400,32 L400,0 L0,0 Z" fill="#ffffff" opacity="0.5" />
              <path d="M0,105 C100,70 180,115 270,75 C340,48 380,70 400,58 L400,0 L0,0 Z" fill="#c7dcff" opacity="0.35" />
            </svg>
            <!-- 蓝色立体 3D 点赞装饰 -->
            <div class="absolute right-[72px] top-4 w-14 h-14 rounded-2xl flex items-center justify-center text-[34px] leading-none select-none shadow-[0_8px_16px_rgba(37,99,235,0.28)]"
              style="background: linear-gradient(140deg,#60a5fa,#2563eb); transform: rotate(8deg)">👍</div>
            <button type="button" @click="isCardDetailOpen = false" aria-label="关闭"
              class="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/70 hover:bg-white flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors cursor-pointer z-10">
              <X class="w-4 h-4" />
            </button>
            <!-- 标签：更精致 -->
            <div class="absolute left-7 bottom-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/95 text-white text-[11px] font-semibold tracking-wide shadow-sm">
              <Sparkles class="w-3.5 h-3.5 text-amber-200" />
              夸夸卡 · 被夸啦
            </div>
          </div>

          <!-- 人物信息区（固定） -->
          <div class="shrink-0 px-8 pt-5 pb-4">
            <div class="flex items-center justify-between gap-4">
              <div class="flex items-center gap-3.5">
                <div class="flex items-center -space-x-3">
                  <div class="w-[52px] h-[52px] rounded-full bg-gradient-to-br from-fuchsia-500 to-purple-600 border-[3px] border-white shadow-md flex items-center justify-center text-white text-[11px] font-bold">被夸</div>
                  <div class="w-[52px] h-[52px] rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 border-[3px] border-white shadow-md flex items-center justify-center text-white text-[11px] font-bold">语澄</div>
                </div>
                <div>
                  <div class="text-[18px] tracking-tight">
                    <span class="font-medium text-slate-600">{{ activeCardDetail.sender.name }}</span>
                    <span class="text-slate-400 text-sm px-1.5">致谢</span>
                    <span class="font-extrabold text-slate-900">{{ activeCardDetail.recipient.name }}</span>
                  </div>
                  <div class="text-xs text-slate-400 mt-1">{{ activeCardDetail.recipient.department }}</div>
                </div>
              </div>
              <span class="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap self-start pt-1">
                <Clock class="w-3.5 h-3.5" /> {{ activeCardDetail.createdAt }}
              </span>
            </div>
          </div>

          <!-- 正文区：极浅蓝灰背景，长文本独立滚动，不截断 -->
          <div class="flex-1 min-h-0 px-8">
            <div class="relative rounded-2xl bg-[#f5f8ff] border border-slate-100/90 px-8 py-9 max-h-[42vh] overflow-y-auto">
              <span class="absolute top-0 left-5 text-[64px] text-blue-300/45 font-serif leading-none select-none">“</span>
              <p class="relative z-10 text-[17px] leading-[1.8] text-slate-700 font-medium italic whitespace-pre-wrap break-words">
                {{ activeCardDetail.message }}
              </p>
              <span class="absolute bottom-0 right-5 text-[64px] text-blue-300/45 font-serif leading-none select-none">”</span>
            </div>
          </div>

          <!-- 底部操作区（固定） -->
          <div class="shrink-0 px-8 pt-5 pb-6 mt-5 border-t border-slate-100">
            <div class="flex items-center justify-between gap-4">
              <span class="inline-flex items-baseline gap-1.5 text-amber-600">
                <Coins class="w-5 h-5 self-center" />
                <span class="text-xs font-medium">心意赠礼</span>
                <span class="text-lg font-extrabold tabular-nums">+{{ activeCardDetail.pointGift }}</span>
                <span class="text-xs font-medium">积分</span>
              </span>
              <div class="flex items-center gap-4">
                <button type="button" @click="handleOpenShare(activeCardDetail)"
                  class="inline-flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-blue-700 transition-colors cursor-pointer">
                  <Share2 class="w-[17px] h-[17px]" /> 分享
                </button>
                <span class="w-px h-4 bg-slate-200" />
                <button type="button" @click="toggleDetailLike"
                  class="inline-flex items-center gap-1.5 text-[13px] transition-colors cursor-pointer"
                  :class="activeCardDetail.isLiked ? 'text-rose-600 font-semibold' : 'text-slate-500 hover:text-slate-700'">
                  <Heart class="w-[17px] h-[17px]" :class="activeCardDetail.isLiked ? 'fill-rose-500 text-rose-500' : 'text-slate-400'" />
                  <span class="tabular-nums">{{ activeCardDetail.likesCount }}</span>
                </button>
              </div>
            </div>

            <div class="mt-5 flex justify-center">
              <button type="button" @click="isCardDetailOpen = false"
                class="w-[150px] h-[44px] shrink-0 rounded-full text-white text-sm font-semibold shadow-md shadow-blue-500/25 hover:shadow-lg transition-all cursor-pointer"
                style="background: linear-gradient(100deg,#3b82f6,#2563eb)">知道了</button>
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
