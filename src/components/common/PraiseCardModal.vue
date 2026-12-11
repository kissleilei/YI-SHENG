<script setup lang="ts">
import { ref, computed } from 'vue';
import { 
  NModal, 
  NCard, 
  NInput, 
  NButton, 
  NSpace, 
  NTag, 
  NRadioGroup, 
  NRadioButton,
  useMessage 
} from 'naive-ui';
import { HeartHandshake, Sparkles, Coins } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { useGrowthStore } from '@/stores/growth';
import { useCultureTheme } from '@/composables/useCultureTheme';
import type { OrgMember, PraiseCard } from '@/types';
import { getDirectoryMembers } from '@/services/directory';

const props = defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'success'): void;
}>();

const message = useMessage();
const feedStore = useFeedStore();
const growthStore = useGrowthStore();
const { corporateValues, getValueTagType } = useCultureTheme();

const recipientName = ref('');
// 2026-12-11：默认值不再写死演示部门「平台研发中心」，按所选同事的真实部门自动带出
const recipientDept = ref('');
const valueTag = ref<PraiseCard['valueTag']>('客户第一');
const praiseText = ref('');
const pointGift = ref(30);
const cardTheme = ref<PraiseCard['cardTheme']>('amber');
const isSubmitting = ref(false);

// 快捷选择：运行时人员目录（内网=真实钉钉目录，公开站=脱敏演示目录）
const colleagues = computed(() => getDirectoryMembers().slice(0, 8).map(m => ({
  name: m.name,
  dept: `${m.department} · ${m.jobTitle || m.primaryRole}`
})));

// 工号/姓名搜索（2026-12-09）：输入即过滤组织目录
const memberMatches = computed(() => {
  const q = recipientName.value.trim().toLowerCase();
  if (!q) return [];
  return getDirectoryMembers()
    .filter(m => m.empNo.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
    .slice(0, 8);
});

function selectColleague(c: { name: string; dept: string }) {
  recipientName.value = c.name;
  recipientDept.value = c.dept;
}
function selectMember(m: OrgMember) {
  recipientName.value = m.name;
  recipientDept.value = `${m.department} · ${m.jobTitle || m.primaryRole}`;
}

async function handleSubmit() {
  if (!recipientName.value.trim() || !praiseText.value.trim()) {
    message.warning('请填写同事姓名与致谢内容');
    return;
  }

  if ((growthStore.point?.balance || 0) < pointGift.value) {
    message.error(`可用积分不足 (当前积分: ${growthStore.point?.balance || 0})`);
    return;
  }

  isSubmitting.value = true;
  try {
    await feedStore.sendPraiseCard({
      recipientName: recipientName.value,
      recipientDept: recipientDept.value,
      valueTag: valueTag.value,
      message: praiseText.value,
      pointGift: pointGift.value,
      cardTheme: cardTheme.value
    });

    message.success(`文化感谢卡已送达「${recipientName.value}」，赠送 ${pointGift.value} 积分！`);
    recipientName.value = '';
    praiseText.value = '';
    emit('update:show', false);
    emit('success');
  } catch (err: any) {
    message.error(err.message || '发送失败');
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <NModal
    :show="show"
    @update:show="emit('update:show', $event)"
    preset="card"
    title="发送文化感谢卡 (Praise Card)"
    style="width: 520px; max-width: 95vw;"
    :bordered="false"
    size="medium"
  >
    <div class="space-y-4 text-xs">
      <!-- 快捷同事选择 -->
      <div class="space-y-1.5">
        <label class="font-bold text-slate-800">致谢同事</label>
        <NInput
          v-model:value="recipientName"
          placeholder="输入同事姓名或工号搜索（例如：李洁雪 / 1004601）"
          size="medium"
        />
        <div
          v-if="memberMatches.length"
          class="rounded-lg border border-slate-200 bg-white shadow-sm max-h-40 overflow-y-auto divide-y divide-slate-100"
        >
          <button
            v-for="m in memberMatches"
            :key="m.id"
            type="button"
            class="w-full px-3 py-2 text-left hover:bg-blue-50 transition-colors"
            @click="selectMember(m)"
          >
            <span class="font-semibold text-slate-900">{{ m.name }}</span>
            <span class="text-slate-500 ml-2 tabular-nums">工号 {{ m.empNo }}</span>
            <span class="block text-[11px] text-slate-500">{{ m.department }} · {{ m.jobTitle }}</span>
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-600">
          <span>快捷选择：</span>
          <NTag
            v-for="c in colleagues"
            :key="c.name"
            size="small"
            clickable
            @click="selectColleague(c)"
          >
            {{ c.name }}
          </NTag>
        </div>
      </div>

      <!-- 所属部门 -->
      <div class="space-y-1.5">
        <label class="font-bold text-slate-800">所在部门 / 团队</label>
        <NInput
          v-model:value="recipientDept"
          placeholder="例如：综合管理部 · 人力政策与方案课"
          size="medium"
        />
      </div>

      <!-- 企业价值观 -->
      <div class="space-y-1.5">
        <label class="font-bold text-slate-800">认同的企业价值观</label>
        <div class="grid grid-cols-3 gap-2">
          <NButton
            v-for="val in corporateValues"
            :key="val.tag"
            size="small"
            :type="valueTag === val.tag ? getValueTagType(val.tag) : 'default'"
            :secondary="valueTag !== val.tag"
            @click="valueTag = val.tag"
            block
          >
            {{ val.tag }}
          </NButton>
        </div>
      </div>

      <!-- 感谢信留言 -->
      <div class="space-y-1.5">
        <label class="font-bold text-slate-800">暖心感谢信 (让认可具体且真诚)</label>
        <NInput
          v-model:value="praiseText"
          type="textarea"
          :rows="3"
          placeholder="写下 ta 在工作中帮助你、攻坚克难或感动你的闪光瞬间..."
        />
      </div>

      <!-- 附赠积分 -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <label class="font-bold text-slate-800">心意积分赠礼</label>
          <span class="text-slate-600">
            可用积分: <strong class="text-amber-600 tabular-nums">{{ growthStore.point?.balance }}</strong> 分
          </span>
        </div>
        <div class="grid grid-cols-4 gap-2">
          <NButton
            v-for="pts in [10, 20, 30, 50]"
            :key="pts"
            size="small"
            :type="pointGift === pts ? 'warning' : 'default'"
            :secondary="pointGift !== pts"
            @click="pointGift = pts"
            block
          >
            +{{ pts }} 积分
          </NButton>
        </div>
      </div>

      <!-- 底部操作按钮 -->
      <div class="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
        <NButton @click="emit('update:show', false)">取消</NButton>
        <NButton
          type="primary"
          :loading="isSubmitting"
          @click="handleSubmit"
        >
          <template #icon>
            <HeartHandshake class="w-4 h-4" />
          </template>
          立即送出感谢卡
        </NButton>
      </div>
    </div>
  </NModal>
</template>
