/**
 * @license
 * 翼声 (Yisheng) - 社区中心与夸夸墙 Store
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { Post, PraiseCard } from '@/types';
import { cultureApi } from '@/services/api';
import {
  onCommunityRemoteChange,
  scheduleCommunityPush,
  startCommunityPolling,
  syncCommunityOnStart,
  resetCommunitySync
} from '@/services/communitySync';
import { useGrowthStore } from './growth';
import { useUserStore } from './user';

export const useFeedStore = defineStore('feed', () => {
  const posts = ref<Post[]>([]);
  const praiseCards = ref<PraiseCard[]>([]);
  /** 前台可见的夸夸卡：隐藏/删除的不展示（后台审核用全量 praiseCards） */
  const visiblePraiseCards = computed(() =>
    praiseCards.value.filter(c => (c.status || 'NORMAL') === 'NORMAL')
  );
  const selectedChannel = ref('全部');
  const selectedTag = ref('');
  const searchQuery = ref('');
  const loading = ref(false);

  // ===== 服务端社区同步（2026-12-11）=====
  let syncReady = false;
  async function ensureSynced(): Promise<void> {
    if (syncReady) return;
    syncReady = true;
    onCommunityRemoteChange(() => {
      void loadPosts();
      void loadPraiseCards();
    });
    const result = await syncCommunityOnStart();
    // 服务端快照可能已覆盖本地缓存，必须重新读一次，否则界面还停留在旧数据
    // （syncReady 已置 true，这里重载不会递归触发同步）
    if (result !== 'offline') {
      void loadPosts();
      void loadPraiseCards();
    }
    startCommunityPolling();
  }

  // 频道列表（开放多元社区频道，避免窄话题限制）
  const channels = [
    '全部',
    '综合广场',
    '技术突破',
    '暖心日常',
    '客户声音',
    '读书分享',
    '职场生活'
  ];

  const postingChannels = channels.filter(c => c !== '全部');

  const filteredPosts = computed(() => {
    const q = searchQuery.value.trim().toLowerCase();
    return posts.value.filter(post => {
      if (selectedChannel.value !== '全部' && post.topic !== selectedChannel.value) {
        return false;
      }
      if (selectedTag.value && !post.tags.includes(selectedTag.value)) {
        return false;
      }
      if (q) {
        const hitContent = post.content.toLowerCase().includes(q);
        const hitAuthor = post.author.name.toLowerCase().includes(q);
        const hitChannel = post.topic.toLowerCase().includes(q);
        const hitTag = post.tags.some(t => t.toLowerCase().includes(q));
        if (!hitContent && !hitAuthor && !hitChannel && !hitTag) {
          return false;
        }
      }
      return true;
    });
  });

  /** 账号切换后重载社区：强制重新拉服务端快照（社区全公司共享） */
  async function reloadAfterAccountSwitch() {
    syncReady = false;
    posts.value = [];
    praiseCards.value = [];
    await resetCommunitySync();
    await loadPosts();
    await loadPraiseCards();
  }

  async function loadPosts(channel?: string) {
    await ensureSynced();
    if (posts.value.length === 0) {
      loading.value = true;
    }
    try {
      if (channel !== undefined) {
        selectedChannel.value = channel;
      }
      posts.value = await cultureApi.getPosts('全部');
      // 评论数校正（2026-12-05）：显示值必须等于真实评论列表条数，不用 mock 写死数字
      await Promise.all(posts.value.map(async (post) => {
        try {
          const real = await cultureApi.getComments(post.id);
          post.commentsCount = real.length;
        } catch { /* 单条校正失败不影响列表 */ }
      }));
    } finally {
      loading.value = false;
    }
  }

  function selectChannel(channel: string) {
    selectedChannel.value = channel;
  }

  function selectTag(tag: string) {
    selectedTag.value = selectedTag.value === tag ? '' : tag;
  }

  function resetFilters() {
    selectedChannel.value = '全部';
    selectedTag.value = '';
    searchQuery.value = '';
  }

  async function loadPraiseCards() {
    await ensureSynced();
    try {
      praiseCards.value = await cultureApi.getPraiseCards();
    } catch (e) {
      console.error(e);
    }
  }

  async function createPost(payload: {
    content: string;
    topic: string;
    tags: string[];
    images?: string[];
  }) {
    const userStore = useUserStore();
    const growthStore = useGrowthStore();
    const activeUser = userStore.user;

    const author = activeUser
      ? {
          id: activeUser.id,
          name: activeUser.name,
          avatar: activeUser.avatar,
          department: activeUser.department,
          jobTitle: activeUser.jobTitle,
          level: growthStore.growth?.level || 1
        }
      : undefined;

    const res = await cultureApi.createPost({
      ...payload,
      author
    });

    // 先审后发：待审内容不进社区列表、不推送服务端，等后台审核通过再发布
    if (!(res as any).pendingReview) {
      posts.value.unshift(res.post);
      scheduleCommunityPush();
    }
    growthStore.growth = res.growth;
    growthStore.point = res.point;
    growthStore.tasks = res.tasks;
    growthStore.flows = res.flows;
    growthStore.growthRecords = res.records;

    return res;
  }

  async function toggleLikePost(postId: string) {
    const res = await cultureApi.toggleLikePost(postId);
    const post = posts.value.find(p => p.id === postId);
    if (post) {
      post.isLiked = res.isLiked;
      post.likesCount = res.likesCount;
    }
    scheduleCommunityPush();
    return res;
  }

  async function toggleCollectPost(postId: string) {
    const res = await cultureApi.toggleCollectPost(postId);
    const post = posts.value.find(p => p.id === postId);
    if (post) {
      post.isCollected = res.isCollected;
      post.collectCount += res.isCollected ? 1 : -1;
    }
    scheduleCommunityPush();
    return res;
  }

  async function toggleTopPost(postId: string) {
    const res = await cultureApi.toggleTopPost(postId);
    const post = posts.value.find(p => p.id === postId);
    if (post) {
      post.isTop = res.isTop;
    }
    scheduleCommunityPush();
    return res;
  }

  async function deletePost(postId: string) {
    await cultureApi.deletePost(postId);
    posts.value = posts.value.filter(p => p.id !== postId);
    scheduleCommunityPush(0);
  }

  async function markPraiseCardOpened(cardId: string) {
    praiseCards.value = await cultureApi.markPraiseCardOpened(cardId);
    scheduleCommunityPush();
    return praiseCards.value;
  }

  async function sendPraiseCard(payload: {
    recipientName: string;
    recipientDept: string;
    valueTag: PraiseCard['valueTag'];
    message: string;
    pointGift: number;
    cardTheme: PraiseCard['cardTheme'];
  }) {
    const userStore = useUserStore();
    const growthStore = useGrowthStore();
    const activeUser = userStore.user;

    const res = await cultureApi.sendPraiseCard({
      ...payload,
      sender: activeUser
        ? {
            id: activeUser.id,
            name: activeUser.name,
            avatar: activeUser.avatar,
            department: activeUser.department
          }
        : undefined
    });
    praiseCards.value.unshift(res.card);
    scheduleCommunityPush();

    growthStore.point = res.point;
    growthStore.tasks = res.tasks;
    if (userStore.user) {
      userStore.user.praiseSentCount = res.praiseSentCount;
    }
    growthStore.flows = await cultureApi.getPointFlows();

    return res.card;
  }

  async function toggleLikePraise(cardId: string) {
    const res = await cultureApi.likePraiseCard(cardId);
    const card = praiseCards.value.find(c => c.id === cardId);
    if (card) {
      card.isLiked = res.isLiked;
      card.likesCount = res.likesCount;
    }
    scheduleCommunityPush();
    return res;
  }

  /** 审核夸夸卡：隐藏 / 恢复 / 删除 */
  async function moderatePraiseCard(
    cardId: string,
    status: 'NORMAL' | 'HIDDEN' | 'DELETED',
    note = ''
  ): Promise<PraiseCard[]> {
    praiseCards.value = await cultureApi.moderatePraiseCard(cardId, status, note);
    scheduleCommunityPush(0);
    return praiseCards.value;
  }

  /**
   * 先审后发：审核通过待审卡，此时才真正结算赠分/流水/经验（幂等）。
   * 与 moderatePraiseCard 的区别：后者只改展示状态、不结算；本方法会走完整结算链路。
   */
  async function approvePraiseCard(cardId: string): Promise<PraiseCard[]> {
    praiseCards.value = await cultureApi.approvePraiseCard(cardId);
    scheduleCommunityPush(0);
    return praiseCards.value;
  }

  return {
    posts,
    filteredPosts,
    praiseCards,
    visiblePraiseCards,
    moderatePraiseCard,
    approvePraiseCard,
    selectedChannel,
    selectedTag,
    searchQuery,
    channels,
    postingChannels,
    loading,
    ensureSynced,
    reloadAfterAccountSwitch,
    loadPosts,
    selectChannel,
    selectTag,
    resetFilters,
    loadPraiseCards,
    markPraiseCardOpened,
    createPost,
    toggleLikePost,
    toggleCollectPost,
    toggleTopPost,
    deletePost,
    sendPraiseCard,
    toggleLikePraise
  };
});
