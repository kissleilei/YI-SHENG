<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { 
  NCard, 
  NButton, 
  NTag, 
  NAvatar, 
  NSelect, 
  NModal,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useHonorStore } from '@/stores/honor';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useFeedStore } from '@/stores/feed';
import { useIamStore } from '@/stores/iam';
import type { Honor } from '@/types';
import { getAvatarForName } from '@/utils/avatars';
import { 
  Award, 
  Medal, 
  Sparkles, 
  Star, 
  Download, 
  FileCheck, 
  CheckCircle2, 
  Flame, 
  Heart,
  Crown
} from 'lucide-vue-next';

const message = useMessage();
const honorStore = useHonorStore();
const userStore = useUserStore();
const growthStore = useGrowthStore();
const feedStore = useFeedStore();
const iamStore = useIamStore();

const selectedYear = ref('ALL');
const selectedCategory = ref('ALL');
const activeRankTab = ref<'CONTRIBUTION' | 'INFLUENCE' | 'LOVE'>('CONTRIBUTION');

onMounted(async () => {
  await Promise.all([
    growthStore.loadGrowthData(),
    feedStore.posts.length === 0 ? feedStore.loadPosts('全部') : Promise.resolve(),
    feedStore.praiseCards.length === 0 ? feedStore.loadPraiseCards() : Promise.resolve()
  ]);
});

// 电子证书模态
const activeCertificate = ref<Honor | null>(null);
const isCertificateModalOpen = ref(false);

const yearOptions = computed(() => {
  const years = Array.from(
    new Set(['2026', '2025', '2024', ...honorStore.honors.map(h => h.year)])
  ).sort((a, b) => b.localeCompare(a));
  return [
    { label: '全部年份', value: 'ALL' },
    ...years.map(y => ({ label: `${y} 年度`, value: y }))
  ];
});

const categoryOptions = [
  { label: '全部奖项', value: 'ALL' },
  { label: '年度风云人物', value: 'ANNUAL_STAR' },
  { label: '技术创新先锋', value: 'TECH_PIONEER' },
  { label: '文化传播使者', value: 'CULTURE_AMBASSADOR' },
  { label: '卓越团队大奖', value: 'TEAM_AWARD' },
  { label: '名人堂传奇', value: 'HALL_OF_FAME' }
];

const SEED_EXP_BY_MEMBER: Record<string, number> = {
  usr_001: 3480,
  usr_002: 3120,
  usr_003: 2950,
  usr_004: 2420,
  usr_005: 2680,
  usr_006: 420
};

const SEED_PRAISE_BY_MEMBER: Record<string, number> = {
  usr_003: 52,
  usr_001: 38,
  usr_002: 31,
  usr_004: 26,
  usr_005: 19,
  usr_006: 2
};

// 动态排行榜数据（融合当前登录用户实时 EXP、帖子点赞数与致谢卡频次）
const contributionRank = computed(() => {
  const curId = userStore.user?.id;
  const ranked = iamStore.members
    .map(m => {
      const exp =
        curId === m.id && growthStore.growth
          ? growthStore.growth.currentExp
          : SEED_EXP_BY_MEMBER[m.id] ?? 1200;
      return {
        id: m.id,
        name: m.name,
        dept: m.department,
        val: exp,
        score: `${exp.toLocaleString()} EXP`,
        avatar: getAvatarForName(m.name)
      };
    })
    .sort((a, b) => b.val - a.val);

  return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
});

const influenceRank = computed(() => {
  const likesByName: Record<string, number> = {
    陈峻峰: 128,
    林语澄: 112,
    黄展博: 94,
    苏曼宁: 76,
    王守模: 88,
    周子昂: 12
  };
  for (const post of feedStore.posts) {
    likesByName[post.author.name] = Math.max(
      likesByName[post.author.name] || 0,
      post.likesCount
    );
  }
  const ranked = iamStore.members
    .map(m => {
      const likes = likesByName[m.name] ?? 20;
      return {
        id: m.id,
        name: m.name,
        dept: m.department,
        val: likes,
        score: `${likes} 赞同`,
        avatar: getAvatarForName(m.name)
      };
    })
    .sort((a, b) => b.val - a.val);

  return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
});

const loveRank = computed(() => {
  const curId = userStore.user?.id;
  const ranked = iamStore.members
    .map(m => {
      const sent =
        curId === m.id && userStore.user
          ? userStore.user.praiseSentCount
          : SEED_PRAISE_BY_MEMBER[m.id] ?? 10;
      return {
        id: m.id,
        name: m.name,
        dept: m.department,
        val: sent,
        score: `${sent} 张感谢卡`,
        avatar: getAvatarForName(m.name)
      };
    })
    .sort((a, b) => b.val - a.val);

  return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
});

const activeRankList = computed(() => {
  if (activeRankTab.value === 'CONTRIBUTION') return contributionRank.value;
  if (activeRankTab.value === 'INFLUENCE') return influenceRank.value;
  return loveRank.value;
});

const myCurrentRank = computed(() => {
  const uname = userStore.user?.name;
  const found = activeRankList.value.find(item => item.name === uname);
  return found ? found.rank : activeRankList.value.length;
});

const filteredHonors = computed(() => {
  return honorStore.honors.filter(h => {
    if (selectedYear.value !== 'ALL' && h.year !== selectedYear.value) return false;
    if (selectedCategory.value !== 'ALL' && h.category !== selectedCategory.value) return false;
    return true;
  });
});

const hallOfFameHonors = computed(() => {
  return honorStore.honors.filter(h => h.isHallOfFame);
});

function previewCertificate(h: Honor) {
  activeCertificate.value = h;
  isCertificateModalOpen.value = true;
}

function downloadCertificate() {
  message.success('电子荣誉证书（高清防伪矢量图）已下载至本地');
}
</script>

<template>
  <div class="space-y-6">

    <!-- 1. 顶部荣誉 Banner -->
    <div class="rounded-2xl bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
      <div class="max-w-3xl space-y-2">
        <div class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded bg-black/15 text-amber-200">
          <Medal class="w-3.5 h-3.5" />
          <span>企业荣誉中心 · Honor & Hall of Fame</span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-bold tracking-tight">
          卓越印记 · 铭刻每一位奋斗者的闪光时刻
        </h2>
        <p class="text-xs sm:text-sm text-amber-100 leading-relaxed">
          荣誉属于那些践行价值观、勇于突破、敢于担当的同行者。电子证书永久上链，存证永不褪色。
        </p>
      </div>

      <div class="p-3 bg-white/10 backdrop-blur-xs rounded-xl border border-white/20 text-center shrink-0">
        <div class="text-[11px] text-amber-200">已颁发荣誉奖项</div>
        <div class="text-2xl font-bold font-mono">{{ honorStore.honors.length }} 项</div>
      </div>
    </div>

    <!-- 2. 中间：名人堂 (Hall of Fame) 传奇殿堂 -->
    <div class="rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-6 shadow-sm space-y-4">
      <div class="flex items-center justify-between pb-3 border-b border-white/10">
        <div class="flex items-center gap-2">
          <Crown class="w-5 h-5 text-amber-400" />
          <h3 class="text-base font-bold">翼声名人堂 (Hall of Fame)</h3>
        </div>
        <span class="text-xs text-amber-300">终身成就与传奇功勋</span>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          v-for="hof in hallOfFameHonors"
          :key="hof.id"
          class="p-4 rounded-xl bg-white/10 border border-amber-400/30 backdrop-blur-xs space-y-3 flex flex-col justify-between"
        >
          <div class="space-y-2">
            <div class="flex items-center gap-3">
              <NAvatar round size="medium" :src="hof.recipientAvatar" class="border-2 border-amber-400" />
              <div>
                <div class="text-xs font-bold text-white">{{ hof.recipientName }}</div>
                <div class="text-[10px] text-slate-300">{{ hof.recipientDept }}</div>
              </div>
            </div>
            <div class="text-xs font-bold text-amber-300">{{ hof.title }}</div>
            <p class="text-[11px] text-slate-300 leading-relaxed line-clamp-3">
              {{ hof.reason }}
            </p>
          </div>

          <NButton
            size="tiny"
            type="warning"
            secondary
            @click="previewCertificate(hof)"
            block
          >
            查看电子勋赏证书
          </NButton>
        </div>
      </div>
    </div>

    <!-- 3. 主体：荣誉墙 (70%) + 排行榜 (30%) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      
      <!-- 荣誉墙 (7/12) -->
      <div class="lg:col-span-8 space-y-4">
        <div class="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <span class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Award class="w-4 h-4 text-amber-500" />
            <span>年度荣誉墙 (Honors Wall)</span>
          </span>

          <div class="flex items-center gap-2">
            <NSelect
              v-model:value="selectedYear"
              :options="yearOptions"
              size="small"
              style="width: 120px;"
            />
            <NSelect
              v-model:value="selectedCategory"
              :options="categoryOptions"
              size="small"
              style="width: 140px;"
            />
          </div>
        </div>

        <div
          v-if="filteredHonors.length === 0"
          class="bg-white rounded-2xl border border-slate-200 p-10 text-center"
        >
          <NEmpty description="该年度或奖项分类下暂无荣誉记录">
            <template #extra>
              <NButton size="small" secondary @click="selectedYear = 'ALL'; selectedCategory = 'ALL'">
                重置筛选条件
              </NButton>
            </template>
          </NEmpty>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div
            v-for="honor in filteredHonors"
            :key="honor.id"
            class="bg-white rounded-xl border border-slate-200 p-4 shadow-xs hover:border-amber-400 transition-all space-y-3 flex flex-col justify-between"
          >
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <NTag size="small" type="warning" :bordered="false">
                  {{ honor.year }} 年度
                </NTag>
                <span class="text-[10px] font-mono text-slate-600">{{ honor.certificateNo }}</span>
              </div>

              <div class="flex items-center gap-3">
                <NAvatar round size="medium" :src="honor.recipientAvatar" class="border border-slate-200" />
                <div>
                  <h4 class="text-xs font-bold text-slate-900">{{ honor.recipientName }}</h4>
                  <div class="text-[10px] text-slate-600">{{ honor.recipientDept }}</div>
                </div>
              </div>

              <div class="text-xs font-bold text-amber-800">{{ honor.title }}</div>
              <p class="text-xs text-slate-600 leading-relaxed line-clamp-3">
                {{ honor.reason }}
              </p>
            </div>

            <div class="pt-2 border-t border-slate-100 flex items-center justify-between">
              <NButton size="tiny" type="default" @click="previewCertificate(honor)">
                证书预览
              </NButton>
              <span class="text-[10px] text-emerald-600 flex items-center gap-1">
                <CheckCircle2 class="w-3 h-3" />
                永久存证
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 排行榜 (5/12: 贡献榜、影响力榜、爱心榜) -->
      <div class="lg:col-span-4 space-y-4">
        <NCard size="small" :bordered="true" class="shadow-xs overflow-hidden">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Crown class="w-4 h-4 text-amber-500" />
                <span>组织文化光荣榜</span>
              </span>
              <span class="text-[10px] text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full font-medium border border-amber-200/60">
                实时榜单
              </span>
            </div>
          </template>

          <!-- 交互式排行榜切换胶囊 (彻底解决原组件空白与样式生硬问题) -->
          <div class="p-1 bg-slate-100/90 rounded-xl flex items-center gap-1 border border-slate-200/60">
            <button
              v-for="tab in [
                { key: 'CONTRIBUTION', label: '贡献榜', desc: 'EXP成长', icon: Award },
                { key: 'INFLUENCE', label: '影响榜', desc: '社区获赞', icon: Flame },
                { key: 'LOVE', label: '爱心榜', desc: '互赠感谢', icon: Heart }
              ]"
              :key="tab.key"
              @click="activeRankTab = tab.key"
              class="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              :class="activeRankTab === tab.key
                ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'"
            >
              <component :is="tab.icon" class="w-3.5 h-3.5" :class="activeRankTab === tab.key ? 'text-amber-500' : 'text-slate-400'" />
              <span>{{ tab.label }}</span>
            </button>
          </div>

          <!-- 榜单评定说明 -->
          <div class="mt-2.5 px-1 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              {{ activeRankTab === 'CONTRIBUTION' ? '按员工累计成长经验值 (EXP) 排名' :
                 activeRankTab === 'INFLUENCE' ? '按文化社区动态互动获赞总数排名' :
                 '按全员互赠文化感谢卡与同侪认可频次排名' }}
            </span>
            <span class="text-[10px] text-emerald-600 font-medium">每日 00:00 结算</span>
          </div>

          <!-- 榜单名次列表 -->
          <div class="mt-3.5 space-y-2.5">
            <div
              v-for="item in activeRankList.slice(0, 3)"
              :key="item.name"
              class="flex items-center justify-between p-2.5 rounded-xl transition-all border group"
              :class="item.rank === 1
                ? 'bg-amber-50/50 border-amber-200/70 hover:border-amber-300'
                : 'bg-white border-slate-100 hover:border-blue-200 hover:bg-slate-50/60'"
            >
              <div class="flex items-center gap-3 min-w-0">
                <!-- 名次徽标 -->
                <div class="relative flex items-center justify-center shrink-0">
                  <span
                    v-if="item.rank === 1"
                    class="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-500 to-amber-300 text-white font-bold text-xs flex items-center justify-center shadow-xs"
                  >
                    1
                  </span>
                  <span
                    v-else-if="item.rank === 2"
                    class="w-6 h-6 rounded-full bg-slate-300 text-slate-700 font-bold text-xs flex items-center justify-center"
                  >
                    2
                  </span>
                  <span
                    v-else
                    class="w-6 h-6 rounded-full bg-amber-700/80 text-white font-bold text-xs flex items-center justify-center"
                  >
                    3
                  </span>
                </div>

                <!-- 头像与光环 -->
                <div class="relative shrink-0">
                  <NAvatar 
                    round 
                    size="small" 
                    :src="item.avatar"
                    :class="item.rank === 1 ? 'ring-2 ring-amber-400 ring-offset-1' : ''"
                  />
                  <Crown
                    v-if="item.rank === 1"
                    class="w-3 h-3 text-amber-500 absolute -top-1.5 -right-1"
                  />
                </div>

                <!-- 姓名与部门 -->
                <div class="min-w-0">
                  <div class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span class="truncate">{{ item.name }}</span>
                    <span 
                      v-if="item.name === userStore.user?.name" 
                      class="text-[9px] bg-blue-100 text-blue-700 font-bold px-1 rounded"
                    >
                      我
                    </span>
                  </div>
                  <div class="text-[10px] text-slate-600 truncate">{{ item.dept }}</div>
                </div>
              </div>

              <!-- 得分指标 -->
              <div class="text-right shrink-0">
                <span 
                  class="text-xs font-bold font-mono"
                  :class="item.rank === 1 ? 'text-amber-600 font-extrabold' : 'text-blue-600'"
                >
                  {{ item.score }}
                </span>
                <span class="block text-[9px] text-slate-600">榜单得分</span>
              </div>
            </div>
          </div>

          <!-- 底部个人榜单排名状态条 -->
          <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/80 -mx-3 -mb-3 p-3">
            <span class="flex items-center gap-1.5 text-[11px]">
              <Sparkles class="w-3.5 h-3.5 text-amber-500" />
              <span>你当前在榜单中位列 <strong class="text-blue-600 font-bold">TOP {{ myCurrentRank }}</strong></span>
            </span>
            <span class="text-[10px] text-slate-600">保持践行，持续领跑</span>
          </div>
        </NCard>
      </div>

    </div>

    <!-- 4. 电子荣誉证书预览模态 (高保真证书卡片) -->
    <NModal
      v-model:show="isCertificateModalOpen"
      preset="card"
      title="翼声数字化荣誉勋赏证书"
      style="width: 580px; max-width: 95vw;"
    >
      <div v-if="activeCertificate" class="space-y-4">
        <!-- 证书纸张实体 -->
        <div class="p-6 rounded-2xl bg-gradient-to-br from-amber-50 via-white to-amber-100/60 border-4 border-amber-300 shadow-xl text-center space-y-4 relative overflow-hidden">
          
          <div class="text-[11px] font-mono text-amber-800 tracking-widest uppercase">
            Yisheng Corporate Culture Award Certificate
          </div>

          <h3 class="text-xl font-bold text-amber-900 tracking-wider">
            荣 誉 证 书
          </h3>

          <div class="py-2 text-xs text-slate-700 leading-relaxed max-w-md mx-auto">
            兹表彰
            <strong class="text-slate-900 text-sm px-1.5 underline underline-offset-4">{{ activeCertificate.recipientName }}</strong>
            同事（{{ activeCertificate.recipientDept }}）：
            <p class="pt-2 text-slate-800 italic">
              “{{ activeCertificate.reason }}”
            </p>
            <p class="pt-2 font-bold text-amber-900 text-sm">
              特授予【{{ activeCertificate.title }}】荣誉称号！
            </p>
          </div>

          <!-- 证书编号与印章 -->
          <div class="pt-4 border-t border-amber-200 flex items-center justify-between text-[10px] text-slate-600 px-4">
            <div>
              <div>存证编号: {{ activeCertificate.certificateNo }}</div>
              <div>颁发年份: {{ activeCertificate.year }} 年</div>
            </div>

            <!-- 印章样式 -->
            <div class="w-16 h-16 rounded-full border-2 border-rose-600 text-rose-600 flex flex-col items-center justify-center font-bold text-[9px] rotate-[-12deg] shadow-xs">
              <span>翼声文化</span>
              <span>委员会</span>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-3 pt-2">
          <NButton size="small" @click="isCertificateModalOpen = false">关闭</NButton>
          <NButton size="small" type="primary" @click="downloadCertificate">
            <template #icon><Download class="w-3.5 h-3.5" /></template>
            保存并下载证书
          </NButton>
        </div>
      </div>
    </NModal>

  </div>
</template>
