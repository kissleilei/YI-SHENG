/**
 * @license
 * 翼声 (Yisheng) - 夸夸卡致谢业务 Composable
 */
import { ref } from 'vue';
import { useFeedStore } from '@/stores/feed';
import { useGrowthStore } from '@/stores/growth';
import { useMessage } from 'naive-ui';
import { getStored } from '@/services/api';
import type { PraiseCard } from '@/types';

export function usePraise() {
  const feedStore = useFeedStore();
  const growthStore = useGrowthStore();
  let message: ReturnType<typeof useMessage> | null = null;
  
  try {
    message = useMessage();
  } catch {
    // 允许在 Provider 外部安全降级
  }

  const isModalOpen = ref(false);
  const isSubmitting = ref(false);

  async function sendCard(payload: {
    recipientName: string;
    recipientDept: string;
    valueTag: PraiseCard['valueTag'];
    messageContent: string;
    pointGift: number;
    cardTheme: PraiseCard['cardTheme'];
  }) {
    if (!payload.recipientName || !payload.messageContent) {
      message?.warning('请填写同事姓名和感谢信内容');
      return false;
    }

    if ((growthStore.point?.balance || 0) < payload.pointGift) {
      message?.error(`可用积分不足 (当前: ${growthStore.point?.balance || 0})`);
      return false;
    }

    isSubmitting.value = true;
    try {
      await feedStore.sendPraiseCard({
        recipientName: payload.recipientName,
        recipientDept: payload.recipientDept,
        valueTag: payload.valueTag,
        message: payload.messageContent,
        pointGift: payload.pointGift,
        cardTheme: payload.cardTheme
      });

      // 开启「先审后发」时，明确告知发送者需审核通过才展示，避免以为没发出去
      const needReview = getStored<boolean>('yisheng_praise_review_v1', false);
      message?.success(
        needReview
          ? `已向「${payload.recipientName}」送出感谢卡（${payload.pointGift} 积分），内容待文化运营审核通过后展示`
          : `已向「${payload.recipientName}」送出文化感谢卡，赠送 ${payload.pointGift} 积分！`
      );
      isModalOpen.value = false;
      return true;
    } catch (err: any) {
      message?.error(err.message || '发送失败');
      return false;
    } finally {
      isSubmitting.value = false;
    }
  }

  return {
    isModalOpen,
    isSubmitting,
    sendCard
  };
}
