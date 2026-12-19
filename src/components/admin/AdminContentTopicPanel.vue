<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRoute } from 'vue-router';
import {
  NButton,
  NInput,
  NInputNumber,
  NSelect,
  NModal,
  NDrawer,
  NDrawerContent,
  NSwitch,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useFeedStore } from '@/stores/feed';
import { useAdminOpsStore } from '@/stores/adminOps';
import { useConfigStore } from '@/stores/config';
import type { PostGovernanceStatus, TopicConfig } from '@/types/adminOps';
import type { Post, PraiseCard } from '@/types';
import {
  Search,
  Pin,
  Sparkles,
  ThumbsUp,
  ArrowDownCircle,
  MessageSquareText,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  PanelRightOpen,
  UserSearch,
  X,
  HeartHandshake,
  CheckCircle2,
  EyeOff
} from 'lucide-vue-next';

const route = useRoute();
const message = useMessage();
const { smartTime } = useTimeFormat();
const feedStore = useFeedStore();
const adminOps = useAdminOpsStore();
const configStore = useConfigStore();

// 独立入口：/admin/praise 直接进入夸夸墙审核台，隐藏另外两个栏目
const props = defineProps<{ praiseOnly?: boolean }>();

const activeTab = ref<'CONTENT' | 'TOPICS' | 'PRAISE'>(
  props.praiseOnly
    ? 'PRAISE'
    : route.query.tab === 'topics' ? 'TOPICS' : route.query.tab === 'praise' ? 'PRAISE' : 'CONTENT'
);

// 筛选状态（支持 URL 参数实时钻取）
const searchQuery = ref(typeof route.query.q === 'string' ? route.query.q : '');
const filterTopic = ref(typeof route.query.topic === 'string' ? route.query.topic : 'ALL');
const filterStatus = ref<'ALL' | PostGovernanceStatus>('ALL');
const filterEngagement = ref<'ALL' | 'HOT' | 'LOW'>('ALL');
const currentPage = ref(1);
const pageSize = 6;
const selectedPostIds = ref<string[]>([]);

watch(
  () => [route.query.q, route.query.tab, route.query.topic],
  ([nextQ, nextTab, nextTopic]) => {
    // 独立入口固定在夸夸墙审核台，忽略 URL 的 tab 钻取
    if (props.praiseOnly) return;
    if (typeof nextQ === 'string') searchQuery.value = nextQ;
    if (nextTab === 'topics') activeTab.value = 'TOPICS';
    else if (nextTab === 'praise') activeTab.value = 'PRAISE';
    else if (nextTab === 'content') activeTab.value = 'CONTENT';
    if (typeof nextTopic === 'string' && nextTopic) {
      filterTopic.value = nextTopic;
      activeTab.value = 'CONTENT';
    }
  }
);

// 高危批量操作二次确认弹窗
const isBatchModalOpen = ref(false);
const batchTargetStatus = ref<PostGovernanceStatus>('HIDDEN');
const batchReason = ref('');

// 右侧 480px 详情抽屉（集成了全文预览 + 调控开关 + 嵌套评论树）
const inspectPostId = ref<string | null>(null);
const isDetailDrawerOpen = computed({
  get: () => Boolean(inspectPostId.value),
  set: (v: boolean) => {
    if (!v) inspectPostId.value = null;
  }
});

const inspectPost = computed(() =>
  feedStore.posts.find(p => p.id === inspectPostId.value) || null
);

const inspectMeta = computed(() =>
  inspectPost.value ? adminOps.getPostMeta(inspectPost.value.id) : null
);

// 话题 CRUD 与删除确认
const isTopicModalOpen = ref(false);
const editingTopicId = ref<string | null>(null);
const topicForm = reactive({
  name: '',
  intro: '',
  coverGradient: 'from-slate-900 via-blue-950 to-indigo-900',
  synonymsText: '',
  weight: 80,
  status: 'ACTIVE' as 'ACTIVE' | 'ARCHIVED',
  postCount: 0,
  followersCount: 100
});
const topicToDelete = ref<TopicConfig | null>(null);
const topicDeleteReason = ref('');

const topicOptions = computed(() => [
  { label: '全部所属话题', value: 'ALL' },
  ...adminOps.topics.map(t => ({ label: t.name, value: t.name }))
]);

const filteredPosts = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return feedStore.posts.filter(p => {
    const meta = adminOps.getPostMeta(p.id);
    if (filterTopic.value !== 'ALL' && p.topic !== filterTopic.value) return false;
    if (filterStatus.value !== 'ALL' && meta.status !== filterStatus.value) return false;
    const engageTotal = p.likesCount + p.commentsCount + p.collectCount;
    if (filterEngagement.value === 'HOT' && engageTotal < 15) return false;
    if (filterEngagement.value === 'LOW' && engageTotal >= 15) return false;
    if (q) {
      return (
        p.content.toLowerCase().includes(q) ||
        p.author.name.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });
});

const totalPages = computed(() => Math.max(1, Math.ceil(filteredPosts.value.length / pageSize)));
const pagedPosts = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return filteredPosts.value.slice(start, start + pageSize);
});

watch([searchQuery, filterTopic, filterStatus, filterEngagement], () => {
  currentPage.value = 1;
});

function toggleSelectAllPage() {
  const pageIds = pagedPosts.value.map(p => p.id);
  const allSelected = pageIds.length > 0 && pageIds.every(id => selectedPostIds.value.includes(id));
  if (allSelected) {
    selectedPostIds.value = selectedPostIds.value.filter(id => !pageIds.includes(id));
  } else {
    selectedPostIds.value = Array.from(new Set([...selectedPostIds.value, ...pageIds]));
  }
}

function toggleSelectPost(id: string) {
  if (selectedPostIds.value.includes(id)) {
    selectedPostIds.value = selectedPostIds.value.filter(item => item !== id);
  } else {
    selectedPostIds.value.push(id);
  }
}

function openBatchConfirm(status: PostGovernanceStatus) {
  if (selectedPostIds.value.length === 0) {
    message.warning('请先勾选至少一条内容');
    return;
  }
  batchTargetStatus.value = status;
  batchReason.value = '';
  isBatchModalOpen.value = true;
}

async function handleExecuteBatch() {
  if (!batchReason.value.trim()) {
    message.warning('高危操作必须填写明确的操作原因');
    return;
  }
  const count = selectedPostIds.value.length;
  await adminOps.batchGovernPosts(selectedPostIds.value, batchTargetStatus.value, batchReason.value.trim());
  selectedPostIds.value = [];
  isBatchModalOpen.value = false;
  message.success(`已完成 ${count} 条内容的批量治理并写入审计快照`);
}

async function handleToggleTop(postId: string) {
  const res = await feedStore.toggleTopPost(postId);
  adminOps.recordAuditSnapshot({
    action: res.isTop ? '置顶帖子' : '取消置顶帖子',
    targetId: postId,
    targetLabel: `社区动态 ${postId}`,
    afterSnapshot: { isTop: res.isTop }
  });
  message.success(res.isTop ? '已置顶至社区顶部' : '已取消置顶');
}

function handleToggleMetaFlag(
  postId: string,
  field: 'isFeatured' | 'isRecommended' | 'isDownranked',
  label: string
) {
  const meta = adminOps.getPostMeta(postId);
  const nextVal = !meta[field];
  adminOps.updatePostGovernance(postId, { [field]: nextVal }, `${nextVal ? '启用' : '取消'}${label}`);
  message.success(`已${nextVal ? '设为' : '取消'}${label}`);
}

// ===== 夸夸墙审核通道（2026-12-10）=====
type PraiseStatus = 'NORMAL' | 'PENDING' | 'HIDDEN' | 'DELETED';
const praiseKeyword = ref('');
const praiseStatusFilter = ref<'ALL' | PraiseStatus>('ALL');
function setPraiseFilter(v: any) { praiseStatusFilter.value = v; }

const praiseStatusOf = (c: { status?: string }): PraiseStatus =>
  ((c.status as PraiseStatus) || 'NORMAL');

const filteredPraiseCards = computed(() => {
  const kw = praiseKeyword.value.trim().toLowerCase();
  return feedStore.praiseCards.filter(c => {
    if (praiseStatusFilter.value !== 'ALL' && praiseStatusOf(c) !== praiseStatusFilter.value) return false;
    if (!kw) return true;
    return (
      c.sender.name.toLowerCase().includes(kw) ||
      c.recipient.name.toLowerCase().includes(kw) ||
      (c.message || '').toLowerCase().includes(kw) ||
      c.valueTag.toLowerCase().includes(kw)
    );
  });
});

const praiseCounts = computed(() => {
  const counts: Record<string, number> = { ALL: 0, PENDING: 0, NORMAL: 0, HIDDEN: 0, DELETED: 0 };
  for (const c of feedStore.praiseCards) {
    const st = praiseStatusOf(c);
    counts.ALL += 1;
    counts[st] = (counts[st] || 0) + 1;
  }
  return counts;
});

const PRAISE_STATUS_META: Record<PraiseStatus, { label: string; cls: string }> = {
  NORMAL: { label: '已通过', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PENDING: { label: '待审核', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  HIDDEN: { label: '已隐藏', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  DELETED: { label: '已删除', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};

const moderateTarget = ref<PraiseCard | null>(null);
const moderateNextStatus = ref<PraiseStatus>('NORMAL');
const moderateReason = ref('');

function requestModerate(card: PraiseCard, next: PraiseStatus) {
  moderateTarget.value = card;
  moderateNextStatus.value = next;
  moderateReason.value = '';
}

async function confirmModeratePraise() {
  const card = moderateTarget.value;
  if (!card) return;
  const isDelete = moderateNextStatus.value === 'DELETED';
  if (isDelete && moderateReason.value.trim().length < 4) {
    message.warning('删除请填写不少于 4 个字的原因，便于审计追溯');
    return;
  }
  const note = moderateReason.value.trim() || (moderateNextStatus.value === 'NORMAL' ? '审核通过' : '内容治理');
  try {
    // 先审后发：待审卡「审核通过」必须走结算链路（审核通过才扣赠分/写流水/发经验），
    // 不能只改展示状态——否则积分/流水/经验永远不会到账，且重复审核会重复发分。
    const isPendingApproval = praiseStatusOf(card) === 'PENDING' && moderateNextStatus.value === 'NORMAL';
    if (isPendingApproval) {
      await feedStore.approvePraiseCard(card.id);
    } else {
      await feedStore.moderatePraiseCard(card.id, moderateNextStatus.value, note);
    }
    adminOps.recordAuditSnapshot({
      action: `${PRAISE_STATUS_META[moderateNextStatus.value].label}夸夸卡`,
      targetId: card.id,
      targetLabel: `${card.sender.name} → ${card.recipient.name}`,
      reason: note,
      beforeSnapshot: {
        status: praiseStatusOf(card),
        message: card.message,
        valueTag: card.valueTag,
        pointGift: card.pointGift
      },
      afterSnapshot: { status: moderateNextStatus.value }
    });
    message.success(`已${PRAISE_STATUS_META[moderateNextStatus.value].label}该夸夸卡`);
    moderateTarget.value = null;
  } catch (e: any) {
    message.error(e.message || '操作失败');
  }
}

// ===== 整帖删除（2026-12-10：超管/内容治理岗可直接删帖）=====
const postToDelete = ref<Post | null>(null);
const postDeleteReason = ref('');

function requestDeletePost(post: Post) {
  postToDelete.value = post;
  postDeleteReason.value = '';
}

async function confirmDeletePost() {
  const post = postToDelete.value;
  if (!post) return;
  if (postDeleteReason.value.trim().length < 4) {
    message.warning('请填写不少于 4 个字的删除原因，便于审计追溯');
    return;
  }
  try {
    await feedStore.deletePost(post.id);
    adminOps.recordAuditSnapshot({
      action: '删除社区动态',
      targetId: post.id,
      targetLabel: `${post.author.name} · ${post.content.slice(0, 24)}`,
      reason: postDeleteReason.value.trim(),
      beforeSnapshot: {
        author: post.author.name,
        authorId: post.author.id,
        topic: post.topic,
        content: post.content,
        createdAt: post.createdAt
      },
      afterSnapshot: null
    });
    message.success('动态已删除，并从社区列表中移除');
    postToDelete.value = null;
    isDetailDrawerOpen.value = false;
    inspectPostId.value = null;
  } catch (e: any) {
    message.error(e.message || '删除失败，请稍后重试');
  }
}

function handleModerateComment(commentId: string, status: 'NORMAL' | 'HIDDEN' | 'DELETED') {
  if (!inspectPostId.value) return;
  adminOps.moderateTreeComment(inspectPostId.value, commentId, status);
  message.success(`评论已更新为 ${status}`);
}

function openCreateTopicModal() {
  editingTopicId.value = null;
  Object.assign(topicForm, {
    name: '',
    intro: '',
    coverGradient: 'from-slate-900 via-blue-950 to-indigo-900',
    synonymsText: '',
    weight: 80,
    status: 'ACTIVE',
    postCount: 0,
    followersCount: 100
  });
  isTopicModalOpen.value = true;
}

function openEditTopicModal(topic: TopicConfig) {
  editingTopicId.value = topic.id;
  Object.assign(topicForm, {
    name: topic.name,
    intro: topic.intro,
    coverGradient: topic.coverGradient,
    synonymsText: topic.synonyms.join(', '),
    weight: topic.weight,
    status: topic.status,
    postCount: topic.postCount,
    followersCount: topic.followersCount
  });
  isTopicModalOpen.value = true;
}

function handleSaveTopic() {
  if (!topicForm.name.trim()) {
    message.warning('话题名称不能为空');
    return;
  }
  const synonyms = topicForm.synonymsText
    .split(/[,，、]+/)
    .map(s => s.trim())
    .filter(Boolean);
  adminOps.upsertTopic({
    id: editingTopicId.value || undefined,
    name: topicForm.name.trim(),
    intro: topicForm.intro.trim() || '社区开放话题交流区',
    coverGradient: topicForm.coverGradient,
    synonyms,
    weight: topicForm.weight,
    status: topicForm.status,
    postCount: topicForm.postCount,
    followersCount: topicForm.followersCount
  });
  isTopicModalOpen.value = false;
  message.success(editingTopicId.value ? '话题配置已更新' : '新话题板块已创建');
}

function confirmDeleteTopic() {
  if (!topicToDelete.value) return;
  if (!topicDeleteReason.value.trim()) {
    message.warning('删除话题必须填写操作原因');
    return;
  }
  adminOps.deleteTopic(topicToDelete.value.id, topicDeleteReason.value.trim());
  topicToDelete.value = null;
  topicDeleteReason.value = '';
  message.success('话题板块已删除并记录审计日志');
}
</script>

<template>
  <div class="space-y-5 relative pb-12 ops-panel">
    <!-- 顶部栏与视图切换 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-bold text-slate-900 tracking-tight">
          {{ praiseOnly ? '夸夸墙管理' : '内容与话题管理' }}
        </h1>
        <p class="text-xs text-slate-500 mt-0.5">
          {{ praiseOnly
            ? '审核文化感谢卡、控制先审后发开关、治理夸夸墙展示内容'
            : '管理社区动态、话题频道，以及文化感谢卡的审核与治理' }}
        </p>
      </div>

      <div
        v-if="!praiseOnly"
        class="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs self-start sm:self-auto"
      >
        <button
          type="button"
          @click="activeTab = 'CONTENT'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'CONTENT' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          动态内容 ({{ filteredPosts.length }})
        </button>
        <button
          type="button"
          @click="activeTab = 'TOPICS'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'TOPICS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          话题频道 ({{ adminOps.topics.length }})
        </button>
        <button
          type="button"
          @click="activeTab = 'PRAISE'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'PRAISE' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          夸夸墙 ({{ praiseCounts.PENDING }})
          <span
            v-if="praiseCounts.PENDING > 0"
            class="ml-0.5 w-1.5 h-1.5 rounded-full bg-rose-500 inline-block"
            title="有待审核的夸夸卡"
          />
        </button>
      </div>
    </div>

    <!-- Tab 1: 内容池管理 -->
    <template v-if="activeTab === 'CONTENT'">
      <!-- 紧凑筛选条（不再堆砌批量按钮） -->
      <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <NInput
            v-model:value="searchQuery"
            size="small"
            clearable
            placeholder="检索正文、作者、话题或标签..."
            style="width: 240px;"
          >
            <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
          </NInput>

          <NSelect v-model:value="filterTopic" :options="topicOptions" size="small" style="width: 150px;" />

          <NSelect
            v-model:value="filterStatus"
            size="small"
            style="width: 135px;"
            :options="[
              { label: '全部状态', value: 'ALL' },
              { label: '正常展示', value: 'NORMAL' },
              { label: '草稿态', value: 'DRAFT' },
              { label: '已隐藏限流', value: 'HIDDEN' },
              { label: '已删除', value: 'DELETED' }
            ]"
          />

          <NSelect
            v-model:value="filterEngagement"
            size="small"
            style="width: 140px;"
            :options="[
              { label: '全部互动热度', value: 'ALL' },
              { label: '高互动 (>=15)', value: 'HOT' },
              { label: '待冷启 (<15)', value: 'LOW' }
            ]"
          />
        </div>

        <span class="text-[11px] text-slate-400">
          提示：点击任意内容行打开右侧全文治理抽屉 · 勾选左侧多选框呼出吸底批量栏
        </span>
      </div>

      <!-- 空状态 -->
      <div v-if="pagedPosts.length === 0" class="bg-white rounded-xl border border-slate-200 py-14">
        <NEmpty description="当前筛选条件下暂无社区内容">
          <template #extra>
            <NButton
              size="small"
              @click="searchQuery = ''; filterTopic = 'ALL'; filterStatus = 'ALL'; filterEngagement = 'ALL';"
            >
              重置筛选条件
            </NButton>
          </template>
        </NEmpty>
      </div>

      <!-- 精简高密度内容表格（操作列减负为 2 个高频入口） -->
      <div v-else class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th class="px-4 py-2.5 w-10">
                  <input
                    type="checkbox"
                    :checked="pagedPosts.length > 0 && pagedPosts.every(p => selectedPostIds.includes(p.id))"
                    @change="toggleSelectAllPage"
                    class="rounded border-slate-300 cursor-pointer"
                  />
                </th>
                <th class="px-4 py-2.5 font-semibold min-w-[280px]">内容摘要与标签</th>
                <th class="px-4 py-2.5 font-semibold">所属话题</th>
                <th class="px-4 py-2.5 font-semibold">状态与运营标识</th>
                <th class="px-4 py-2.5 font-semibold text-right">赞 / 评 / 藏</th>
                <th class="px-4 py-2.5 font-semibold text-right whitespace-nowrap">快捷操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr
                v-for="post in pagedPosts"
                :key="post.id"
                class="hover:bg-slate-50/80 transition-colors"
                :class="inspectPostId === post.id ? 'bg-slate-900/[0.03]' : ''"
              >
                <td class="px-4 py-3 align-top">
                  <input
                    type="checkbox"
                    :checked="selectedPostIds.includes(post.id)"
                    @change="toggleSelectPost(post.id)"
                    class="rounded border-slate-300 cursor-pointer mt-0.5"
                  />
                </td>

                <td class="px-4 py-3 align-top max-w-md">
                  <div class="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                    <button
                      type="button"
                      @click="adminOps.openUserInspector(post.author.id)"
                      class="font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
                    >
                      {{ post.author.name }}
                    </button>
                    <span>·</span>
                    <span>{{ post.author.department }}</span>
                    <span>·</span>
                    <span>{{ smartTime(post.createdAt) }}</span>
                  </div>
                  <button
                    type="button"
                    @click="inspectPostId = post.id"
                    class="text-left text-slate-800 hover:text-blue-700 leading-relaxed line-clamp-2 cursor-pointer transition-colors"
                  >
                    {{ post.content }}
                  </button>
                  <div v-if="post.tags.length" class="mt-1 text-[11px] text-slate-500">
                    {{ post.tags.map(t => `#${t}`).join('  ') }}
                  </div>
                </td>

                <td class="px-4 py-3 align-top">
                  <select
                    :value="post.topic"
                    @change="e => adminOps.reassignPostTopic(post.id, (e.target as HTMLSelectElement).value)"
                    class="h-7 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-800 focus:border-blue-600 outline-none cursor-pointer"
                  >
                    <option v-for="t in adminOps.topics" :key="t.id" :value="t.name">{{ t.name }}</option>
                  </select>
                </td>

                <td class="px-4 py-3 align-top space-y-1">
                  <div>
                    <span
                      class="text-[11px] font-semibold"
                      :class="{
                        'text-emerald-700': adminOps.getPostMeta(post.id).status === 'NORMAL',
                        'text-amber-700': adminOps.getPostMeta(post.id).status === 'HIDDEN' || adminOps.getPostMeta(post.id).status === 'DRAFT',
                        'text-rose-600': adminOps.getPostMeta(post.id).status === 'DELETED'
                      }"
                    >
                      {{
                        adminOps.getPostMeta(post.id).status === 'NORMAL'
                          ? '正常展示'
                          : adminOps.getPostMeta(post.id).status === 'HIDDEN'
                            ? '已隐藏'
                            : adminOps.getPostMeta(post.id).status === 'DRAFT'
                              ? '草稿'
                              : '已删除'
                      }}
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-500 flex flex-wrap gap-1.5">
                    <span v-if="post.isTop" class="text-blue-700 font-semibold">置顶</span>
                    <span v-if="adminOps.getPostMeta(post.id).isFeatured" class="text-amber-700 font-semibold">加精</span>
                    <span v-if="adminOps.getPostMeta(post.id).isRecommended" class="text-emerald-700 font-semibold">推荐</span>
                    <span v-if="adminOps.getPostMeta(post.id).isDownranked" class="text-rose-600 font-semibold">限流</span>
                  </div>
                </td>

                <td class="px-4 py-3 align-top text-right tabular-nums text-slate-700 font-medium whitespace-nowrap">
                  {{ post.likesCount }} / {{ post.commentsCount }} / {{ post.collectCount }}
                </td>

                <td class="px-4 py-3 align-top text-right whitespace-nowrap">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      @click="handleToggleTop(post.id)"
                      class="px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                      :class="post.isTop ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'"
                    >
                      <Pin class="w-3 h-3" />
                      {{ post.isTop ? '取消置顶' : '置顶' }}
                    </button>

                    <button
                      type="button"
                      @click="inspectPostId = post.id"
                      class="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:border-slate-400 hover:text-slate-900 text-slate-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <PanelRightOpen class="w-3 h-3" />
                      <span>详情治理</span>
                    </button>
                    <button
                      type="button"
                      @click="requestDeletePost(post)"
                      class="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                      title="删除该动态"
                    >
                      <Trash2 class="w-3 h-3" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 分页栏 -->
        <div class="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span class="tabular-nums">共 {{ filteredPosts.length }} 条 · 第 {{ currentPage }} / {{ totalPages }} 页</span>
          <div class="flex items-center gap-2">
            <NButton size="tiny" :disabled="currentPage <= 1" @click="currentPage--">上一页</NButton>
            <NButton size="tiny" :disabled="currentPage >= totalPages" @click="currentPage++">下一页</NButton>
          </div>
        </div>
      </div>

      <!-- Sticky 吸底悬浮批量操作栏（仅选中时出现） -->
      <div
        v-if="selectedPostIds.length > 0"
        class="sticky bottom-4 z-30 mx-auto max-w-2xl bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs"
      >
        <div class="flex items-center gap-3">
          <span>
            已选中 <strong class="text-blue-300 tabular-nums">{{ selectedPostIds.length }}</strong> 条社区内容
          </span>
          <button
            type="button"
            @click="selectedPostIds = []"
            class="text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <X class="w-3.5 h-3.5" />
            <span>清空</span>
          </button>
        </div>

        <div class="flex items-center gap-2">
          <NButton size="tiny" type="warning" @click="openBatchConfirm('HIDDEN')">批量隐藏</NButton>
          <NButton size="tiny" type="primary" @click="openBatchConfirm('NORMAL')">批量恢复</NButton>
          <NButton size="tiny" type="error" @click="openBatchConfirm('DELETED')">批量彻底删除</NButton>
        </div>
      </div>
    </template>

    <!-- Tab 2: 话题与标签体系 -->
    <template v-else-if="activeTab === 'TOPICS'">
      <div class="flex justify-end">
        <NButton size="small" type="primary" @click="openCreateTopicModal">
          <template #icon><Plus class="w-4 h-4" /></template>
          新建社区话题
        </NButton>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div
          v-for="topic in adminOps.topics"
          :key="topic.id"
          class="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div :class="`h-20 bg-gradient-to-r ${topic.coverGradient} px-4 py-3 text-white flex flex-col justify-between`">
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-mono text-white/80 tabular-nums">权重 {{ topic.weight }}</span>
                <span class="font-semibold" :class="topic.status === 'ACTIVE' ? 'text-emerald-300' : 'text-slate-300'">
                  {{ topic.status === 'ACTIVE' ? '运营中' : '已归档' }}
                </span>
              </div>
              <div class="text-base font-bold">#{{ topic.name }}</div>
            </div>

            <div class="p-4 space-y-2.5 text-xs">
              <p class="text-slate-600 leading-relaxed line-clamp-2">{{ topic.intro }}</p>
              <div class="text-[11px] text-slate-500">
                <span class="font-semibold text-slate-700">关联同义词：</span>
                <span>{{ topic.synonyms.length ? topic.synonyms.join(' · ') : '暂无' }}</span>
              </div>
              <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>累计内容 {{ topic.postCount }} 篇</span>
                <span>关注 {{ topic.followersCount }} 人 · 更新 {{ topic.updatedAt }}</span>
              </div>
            </div>
          </div>

          <div class="px-4 pb-4 flex items-center justify-end gap-2">
            <NButton size="tiny" @click="openEditTopicModal(topic)">
              <template #icon><Edit3 class="w-3.5 h-3.5" /></template>
              编辑配置
            </NButton>
            <NButton size="tiny" type="error" secondary @click="topicToDelete = topic; topicDeleteReason = ''">
              <template #icon><Trash2 class="w-3.5 h-3.5" /></template>
              删除
            </NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 3: 夸夸墙审核与管理 -->
    <template v-else-if="activeTab === 'PRAISE'">
      <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 grid place-items-center">
              <HeartHandshake class="w-4 h-4" />
            </span>
            <div>
              <div class="text-sm font-bold text-slate-900">夸夸墙（文化感谢卡）</div>
              <div class="text-[11px] text-slate-500">
                社区动态与夸夸墙是两套内容，这里单独治理；隐藏后前台夸夸墙与首页感谢卡同时不再展示；删除卡会把赠予的积分退回赠与人
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-[11px] font-semibold text-slate-700">先审后发</span>
            <NSwitch
              :value="configStore.praiseReviewRequired"
              size="small"
              @update:value="(v: boolean) => {
                configStore.setPraiseReviewRequired(v);
                message.success(v ? '已开启先审后发：新卡进入待审队列' : '已关闭：发送后直接展示');
              }"
            />
            <span class="text-[10px] text-slate-400">
              {{ configStore.praiseReviewRequired ? '新卡需审核通过才展示' : '发送即展示' }}
            </span>
          </div>
        </div>

        <!-- 待审概览：一眼可见待审数量，直达待审筛选 -->
        <button
          type="button"
          @click="setPraiseFilter(praiseCounts.PENDING > 0 ? 'PENDING' : 'ALL')"
          class="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors"
          :class="praiseCounts.PENDING > 0
            ? 'bg-amber-50 border-amber-200 hover:bg-amber-100/70'
            : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'"
        >
          <div class="flex items-center gap-2.5">
            <span
              class="w-8 h-8 rounded-lg grid place-items-center"
              :class="praiseCounts.PENDING > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'"
            >
              <AlertTriangle v-if="praiseCounts.PENDING > 0" class="w-4 h-4" />
              <CheckCircle2 v-else class="w-4 h-4" />
            </span>
            <div>
              <div class="text-sm font-bold" :class="praiseCounts.PENDING > 0 ? 'text-amber-800' : 'text-emerald-800'">
                {{ praiseCounts.PENDING > 0 ? `有 ${praiseCounts.PENDING} 张夸夸卡待审核` : '暂无待审核的夸夸卡' }}
              </div>
              <div class="text-[11px]" :class="praiseCounts.PENDING > 0 ? 'text-amber-600' : 'text-emerald-600'">
                {{ praiseCounts.PENDING > 0 ? '点击直达待审列表进行审核' : '点击「审核通过」前，请先开启右上角「先审后发」开关' }}
              </div>
            </div>
          </div>
          <span class="text-[11px] font-semibold" :class="praiseCounts.PENDING > 0 ? 'text-amber-700' : 'text-emerald-700'">
            {{ praiseCounts.PENDING > 0 ? '去审核 →' : '查看全部 →' }}
          </span>
        </button>

        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <NInput
            v-model:value="praiseKeyword"
            size="small"
            clearable
            placeholder="检索发送人、接收人、内容或价值观标签..."
            style="width: 280px;"
          >
            <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
          </NInput>

          <div class="inline-flex p-0.5 rounded-lg bg-slate-100 text-[11px]">
            <button
              v-for="opt in [
                { key: 'ALL', label: '全部' },
                { key: 'PENDING', label: '待审核' },
                { key: 'NORMAL', label: '已通过' },
                { key: 'HIDDEN', label: '已隐藏' },
                { key: 'DELETED', label: '已删除' }
              ]"
              :key="opt.key"
              type="button"
              @click="setPraiseFilter(opt.key)"
              class="px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap"
              :class="praiseStatusFilter === opt.key ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'"
            >
              {{ opt.label }} ({{ praiseCounts[opt.key] || 0 }})
            </button>
          </div>
        </div>
      </div>

      <div v-if="filteredPraiseCards.length === 0" class="bg-white rounded-xl border border-slate-200 py-14">
        <NEmpty :description="praiseCounts.ALL === 0 ? '还没有任何夸夸卡' : '当前筛选条件下没有夸夸卡'" />
      </div>

      <div v-else class="space-y-2.5">
        <div
          v-for="card in filteredPraiseCards"
          :key="card.id"
          class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <span class="text-xs font-bold text-slate-900">{{ card.sender.name }}</span>
              <span class="text-[10px] text-slate-400">{{ card.sender.department }}</span>
              <span class="text-slate-300">→</span>
              <span class="text-xs font-bold text-slate-900">{{ card.recipient.name }}</span>
              <span class="text-[10px] text-slate-400">{{ card.recipient.department }}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                {{ card.valueTag }}
              </span>
              <span
                class="text-[10px] px-1.5 py-0.5 rounded border font-semibold"
                :class="PRAISE_STATUS_META[praiseStatusOf(card)].cls"
              >
                {{ PRAISE_STATUS_META[praiseStatusOf(card)].label }}
              </span>
            </div>
            <div class="flex items-center gap-2 text-[10px] text-slate-400 tabular-nums">
              <span>{{ card.pointGift }} 积分</span>
              <span>·</span>
              <span>{{ card.likesCount }} 赞</span>
              <span>·</span>
              <span>{{ smartTime(card.createdAt) }}</span>
            </div>
          </div>

          <p class="text-xs text-slate-700 leading-relaxed line-clamp-3">{{ card.message }}</p>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <NButton
              v-if="praiseStatusOf(card) !== 'NORMAL'"
              size="tiny"
              type="primary"
              secondary
              @click="requestModerate(card, 'NORMAL')"
            >
              <template #icon><CheckCircle2 class="w-3.5 h-3.5" /></template>
              {{ praiseStatusOf(card) === 'PENDING' ? '审核通过' : '恢复展示' }}
            </NButton>
            <NButton
              v-if="praiseStatusOf(card) === 'NORMAL' || praiseStatusOf(card) === 'PENDING'"
              size="tiny"
              type="warning"
              secondary
              @click="requestModerate(card, 'HIDDEN')"
            >
              <template #icon><EyeOff class="w-3.5 h-3.5" /></template>
              隐藏
            </NButton>
            <NButton
              v-if="praiseStatusOf(card) !== 'DELETED'"
              size="tiny"
              type="error"
              secondary
              @click="requestModerate(card, 'DELETED')"
            >
              <template #icon><Trash2 class="w-3.5 h-3.5" /></template>
              删除
            </NButton>
            <span v-else class="text-[10px] text-slate-400">
              已删除{{ card.moderateNote ? `：${card.moderateNote}` : '' }}
            </span>
          </div>
        </div>
      </div>
    </template>


    <!-- 右侧 480px 内容全文详情 + 调控 + 评论树抽屉 -->
    <NDrawer v-model:show="isDetailDrawerOpen" :width="480" placement="right">
      <NDrawerContent v-if="inspectPost && inspectMeta" title="内容全文研判与楼层治理" closable>
        <div class="space-y-5 text-xs">
          <!-- 作者摘要 & 360 下钻 -->
          <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <div class="font-bold text-slate-900">{{ inspectPost.author.name }}</div>
              <div class="text-[11px] text-slate-500">{{ inspectPost.author.department }} · {{ smartTime(inspectPost.createdAt) }}</div>
            </div>
            <button
              type="button"
              @click="adminOps.openUserInspector(inspectPost.author.id)"
              class="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:border-blue-500 text-blue-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <UserSearch class="w-3.5 h-3.5" />
              <span>作者 360°</span>
            </button>
          </div>

          <!-- 完整正文 -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-slate-900">完整动态正文</span>
              <span class="text-blue-700 font-semibold">#{{ inspectPost.topic }}</span>
            </div>
            <p class="p-3.5 rounded-xl bg-white border border-slate-200 text-slate-800 text-[13px] leading-relaxed whitespace-pre-wrap">
              {{ inspectPost.content }}
            </p>
          </div>

          <!-- 精细化运营调控开关 -->
          <div class="p-4 rounded-xl border border-slate-200 space-y-3">
            <div class="font-bold text-slate-900">精细化推荐与流量调控</div>

            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><Pin class="w-3.5 h-3.5 text-slate-400" />广场置顶展示</span>
              <NSwitch :value="inspectPost.isTop" size="small" @update:value="handleToggleTop(inspectPost.id)" />
            </div>
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><Sparkles class="w-3.5 h-3.5 text-slate-400" />设为精华内容 (加精)</span>
              <NSwitch
                :value="inspectMeta.isFeatured"
                size="small"
                @update:value="handleToggleMetaFlag(inspectPost.id, 'isFeatured', '加精')"
              />
            </div>
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><ThumbsUp class="w-3.5 h-3.5 text-slate-400" />工作台首页推荐</span>
              <NSwitch
                :value="inspectMeta.isRecommended"
                size="small"
                @update:value="handleToggleMetaFlag(inspectPost.id, 'isRecommended', '首页推荐')"
              />
            </div>
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-slate-700"><ArrowDownCircle class="w-3.5 h-3.5 text-slate-400" />低质下沉限流</span>
              <NSwitch
                :value="inspectMeta.isDownranked"
                size="small"
                @update:value="handleToggleMetaFlag(inspectPost.id, 'isDownranked', '下沉限流')"
              />
            </div>
          </div>

          <!-- 整帖删除（高危） -->
          <div class="p-4 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2">
            <div class="font-bold text-rose-900 flex items-center gap-1.5">
              <AlertTriangle class="w-3.5 h-3.5" />
              <span>删除该动态</span>
            </div>
            <p class="text-[11px] text-rose-700 leading-relaxed">
              删除后这条动态及其全部评论会从社区消失，不可恢复（系统会记录操作人与原因）。
              仅隐藏内容请用上方的「低质下沉限流」，需要保留原文请优先用下沉。
            </p>
            <NButton size="small" type="error" @click="requestDeletePost(inspectPost)">
              <template #icon><Trash2 class="w-3.5 h-3.5" /></template>
              删除该动态
            </NButton>
          </div>

          <!-- 内嵌楼中楼评论树治理 -->
          <div class="space-y-2.5">
            <div class="font-bold text-slate-900 flex items-center gap-1.5">
              <MessageSquareText class="w-4 h-4 text-slate-500" />
              <span>楼中楼评论树 ({{ inspectMeta.commentTree.length }})</span>
            </div>

            <div v-if="inspectMeta.commentTree.length === 0" class="py-6">
              <NEmpty description="该帖子暂无嵌套评论" />
            </div>

            <div
              v-for="node in inspectMeta.commentTree"
              :key="node.id"
              class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-0.5">
                  <div class="flex items-center gap-1.5">
                    <span class="font-bold text-slate-900">{{ node.authorName }}</span>
                    <span class="text-[10px] text-slate-400">{{ smartTime(node.createdAt) }}</span>
                    <span
                      class="text-[10px] font-semibold"
                      :class="node.status === 'NORMAL' ? 'text-emerald-700' : 'text-rose-600'"
                    >
                      {{ node.status }}
                    </span>
                  </div>
                  <p class="text-slate-700 leading-relaxed">{{ node.content }}</p>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <NButton size="tiny" v-if="node.status !== 'HIDDEN'" @click="handleModerateComment(node.id, 'HIDDEN')">隐藏</NButton>
                  <NButton size="tiny" v-if="node.status !== 'NORMAL'" type="primary" secondary @click="handleModerateComment(node.id, 'NORMAL')">恢复</NButton>
                  <NButton size="tiny" type="error" secondary @click="handleModerateComment(node.id, 'DELETED')">删</NButton>
                </div>
              </div>

              <div v-if="node.replies?.length" class="pl-4 border-l border-slate-300 space-y-1.5">
                <div
                  v-for="rep in node.replies"
                  :key="rep.id"
                  class="p-2 rounded-lg bg-white border border-slate-200 flex items-start justify-between gap-2"
                >
                  <div>
                    <span class="font-semibold text-slate-800">{{ rep.authorName }}</span>
                    <span class="text-[10px] text-slate-400 ml-1.5">({{ rep.status }})</span>
                    <p class="text-slate-600 mt-0.5">{{ rep.content }}</p>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <NButton size="tiny" v-if="rep.status !== 'HIDDEN'" @click="handleModerateComment(rep.id, 'HIDDEN')">隐藏</NButton>
                    <NButton size="tiny" type="error" secondary @click="handleModerateComment(rep.id, 'DELETED')">删</NButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 高危批量操作二次确认 Modal -->
    <NModal v-model:show="isBatchModalOpen" preset="card" title="高危批量治理二次确认" style="width: 460px; max-width: 95vw;">
      <div class="space-y-4 text-xs">
        <div class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-800">
          <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            即将对 <strong>{{ selectedPostIds.length }}</strong> 条社区内容执行
            <strong>「{{ batchTargetStatus === 'DELETED' ? '彻底删除' : batchTargetStatus === 'HIDDEN' ? '隐藏下架' : '恢复正常' }}」</strong>
            操作，操作前后状态快照将写入系统安全审计日志。
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">
            操作原因 <span class="text-rose-600">*（必填）</span>
          </label>
          <NInput
            v-model:value="batchReason"
            type="textarea"
            :rows="3"
            placeholder="请填写本次批量治理的合规依据或运营原因..."
          />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <NButton size="small" @click="isBatchModalOpen = false">取消</NButton>
          <NButton
            size="small"
            :type="batchTargetStatus === 'NORMAL' ? 'primary' : 'error'"
            @click="handleExecuteBatch"
          >
            确认执行并留痕
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- 新建/编辑话题弹窗 -->
    <NModal
      v-model:show="isTopicModalOpen"
      preset="card"
      :title="editingTopicId ? '编辑社区话题板块' : '新建社区话题板块'"
      style="width: 480px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">话题名称</label>
          <NInput v-model:value="topicForm.name" size="small" placeholder="例如：AI 工程实践" />
        </div>
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">导语简介</label>
          <NInput v-model:value="topicForm.intro" type="textarea" :rows="2" size="small" placeholder="话题引导语与发帖规范" />
        </div>
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">关联同义词标签（逗号分隔）</label>
          <NInput v-model:value="topicForm.synonymsText" size="small" placeholder="例如：AI实践, Copilot, 自动化提效" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="font-semibold text-slate-800 block">展示权重 (1-100)</label>
            <NInputNumber v-model:value="topicForm.weight" size="small" :min="1" :max="100" class="w-full" />
          </div>
          <div class="space-y-1">
            <label class="font-semibold text-slate-800 block">话题状态</label>
            <NSelect
              v-model:value="topicForm.status"
              size="small"
              :options="[
                { label: '运营展示中', value: 'ACTIVE' },
                { label: '已归档隐藏', value: 'ARCHIVED' }
              ]"
            />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <NButton size="small" @click="isTopicModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleSaveTopic">保存话题配置</NButton>
        </div>
      </div>
    </NModal>

    <!-- 删除话题二次确认弹窗 -->
    <NModal :show="Boolean(topicToDelete)" @update:show="v => { if (!v) topicToDelete = null; }" preset="card" title="确认删除话题板块" style="width: 440px; max-width: 95vw;">
      <div v-if="topicToDelete" class="space-y-3.5 text-xs">
        <p class="text-slate-700">
          确认删除话题「<strong>#{{ topicToDelete.name }}</strong>」？该操作不可撤销并记入操作审计日志。
        </p>
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">删除原因 <span class="text-rose-600">*（必填）</span></label>
          <NInput v-model:value="topicDeleteReason" size="small" placeholder="请输入合并或下线该话题的理由" />
        </div>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="topicToDelete = null">取消</NButton>
          <NButton size="small" type="error" @click="confirmDeleteTopic">确认删除</NButton>
        </div>
      </div>
    </NModal>

    <!-- 删除动态二次确认弹窗 -->
    <NModal
      :show="Boolean(postToDelete)"
      @update:show="v => { if (!v) postToDelete = null; }"
      preset="card"
      title="确认删除该动态"
      style="width: 460px; max-width: 95vw;"
    >
      <div v-if="postToDelete" class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
          <div class="font-bold">{{ postToDelete.author.name }} · {{ postToDelete.author.department }}</div>
          <div class="text-[11px] line-clamp-3">{{ postToDelete.content }}</div>
        </div>
        <p class="text-slate-700">
          删除后该动态与全部评论将从社区移除，<strong>不可恢复</strong>，操作会记入审计日志。
        </p>
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">删除原因 <span class="text-rose-600">*（必填）</span></label>
          <NInput v-model:value="postDeleteReason" size="small" placeholder="如：违规内容 / 测试数据 / 重复发布" />
        </div>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="postToDelete = null">取消</NButton>
          <NButton size="small" type="error" @click="confirmDeletePost">确认删除</NButton>
        </div>
      </div>
    </NModal>
  </div>

    <!-- 夸夸卡审核/治理确认 -->
    <NModal
      :show="Boolean(moderateTarget)"
      @update:show="v => { if (!v) moderateTarget = null; }"
      preset="card"
      :title="`确认${PRAISE_STATUS_META[moderateNextStatus].label}该夸夸卡`"
      style="width: 460px; max-width: 95vw;"
    >
      <div v-if="moderateTarget" class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
          <div class="font-bold text-slate-900">
            {{ moderateTarget.sender.name }} → {{ moderateTarget.recipient.name }}
            <span class="text-[10px] font-normal text-slate-400">{{ moderateTarget.valueTag }} · {{ moderateTarget.pointGift }} 积分</span>
          </div>
          <div class="text-[11px] text-slate-600 line-clamp-3">{{ moderateTarget.message }}</div>
        </div>
        <div v-if="moderateNextStatus === 'DELETED'" class="space-y-1 text-rose-700 leading-relaxed">
          <p>删除后该卡从夸夸墙彻底移除，<strong>不可恢复</strong>。</p>
          <p>
            赠予的 <strong>{{ moderateTarget.pointGift }} 积分将退回赠与人</strong>，接收人相应扣减；
            双方积分明细各记一笔「夸夸卡删除·赠分回退」，操作也会记入审计。
          </p>
        </div>
        <p v-else-if="moderateNextStatus === 'HIDDEN'" class="leading-relaxed text-slate-700">
          隐藏后前台不再展示，记录保留在后台，可随时恢复；<strong>积分不变</strong>（从隐藏恢复为删除时才会退分）。
        </p>
        <p v-else class="leading-relaxed text-slate-700">
          通过后该卡在夸夸墙公开展示（若原本被隐藏，恢复为正常展示）。
        </p>
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">
            处理原因 <span v-if="moderateNextStatus === 'DELETED'" class="text-rose-600">*（必填）</span>
            <span v-else class="text-slate-400 font-normal">（选填）</span>
          </label>
          <NInput
            v-model:value="moderateReason"
            size="small"
            placeholder="如：内容合规通过 / 含敏感信息 / 测试数据"
          />
        </div>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="moderateTarget = null">取消</NButton>
          <NButton
            size="small"
            :type="moderateNextStatus === 'DELETED' ? 'error' : moderateNextStatus === 'HIDDEN' ? 'warning' : 'primary'"
            @click="confirmModeratePraise"
          >
            确认{{ PRAISE_STATUS_META[moderateNextStatus].label }}
          </NButton>
        </div>
      </div>
    </NModal>
</template>
