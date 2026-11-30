<script setup lang="ts">
import { ref } from 'vue';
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
import type { PraiseCard } from '@/types';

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
const recipientDept = ref('平台研发中心');
const valueTag = ref<PraiseCard['valueTag']>('客户第一');
const praiseText = ref('');
const pointGift = ref(30);
const cardTheme = ref<PraiseCard['cardTheme']>('amber');
const isSubmitting = ref(false);

const colleagues = [
  { name: '陈峻峰', dept: '基础架构部 · 技术专家' },
  { name: '苏曼宁', dept: '人力资源与文化部 · 运营专家' },
  { name: '黄展博', dept: '客户成功部 · 华南区经理' },
  { name: '韩筱婷', dept: '体验设计组 · 资深UI设计师' },
  { name: '吴思涵', dept: '数据工程团队 · 资深开发' }
];

function selectColleague(c: { name: string; dept: string }) {
  recipientName.value = c.name;
  recipientDept.value = c.dept;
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
          placeholder="输入同事姓名（例如：张伟）"
          size="medium"
        />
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
          placeholder="例如：平台研发中心 · 架构部"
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
