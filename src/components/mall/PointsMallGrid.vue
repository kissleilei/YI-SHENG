<script setup lang="ts">
import { NInput, NSelect, NEmpty, NButton } from 'naive-ui';
import { Search } from 'lucide-vue-next';
import type { MallItem } from '@/types';
import MallRewardCard from './MallRewardCard.vue';

export type MallCategoryFilter = 'ALL' | 'BENEFIT' | 'OFFICE' | 'CULTURE_GIFT' | 'COUPON';
export type MallSortOption = 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'AFFORDABLE';

defineProps<{
  items: MallItem[];
  balance: number;
  discountRate: number;
  getDiscountedPrice: (points: number) => number;
  wishlistItemId: string;
  selectedCategory: MallCategoryFilter;
  searchKeyword: string;
  sortBy: MallSortOption;
}>();

const emit = defineEmits<{
  (e: 'update:selectedCategory', val: MallCategoryFilter): void;
  (e: 'update:searchKeyword', val: string): void;
  (e: 'update:sortBy', val: MallSortOption): void;
  (e: 'exchange', item: MallItem): void;
  (e: 'toggleWishlist', item: MallItem): void;
  (e: 'resetFilters'): void;
}>();

const categoryTabs: { label: string; val: MallCategoryFilter }[] = [
  { label: '全部福利', val: 'ALL' },
  { label: '带薪与弹性特权', val: 'BENEFIT' },
  { label: '效率办公装备', val: 'OFFICE' },
  { label: '文化定制周边', val: 'CULTURE_GIFT' },
  { label: '园区消费券', val: 'COUPON' }
];

const sortOptions = [
  { label: '推荐排序', value: 'DEFAULT' },
  { label: '积分从低到高', value: 'PRICE_ASC' },
  { label: '积分从高到低', value: 'PRICE_DESC' },
  { label: '只看当前可兑换', value: 'AFFORDABLE' }
];
</script>

<template>
  <div class="space-y-5">
    <!-- 筛选与搜索条 -->
    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          v-for="cat in categoryTabs"
          :key="cat.val"
          type="button"
          @click="emit('update:selectedCategory', cat.val)"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          :class="selectedCategory === cat.val
            ? 'bg-blue-700 text-white'
            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'"
        >
          {{ cat.label }}
        </button>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <NInput
          :value="searchKeyword"
          @update:value="val => emit('update:searchKeyword', val)"
          size="small"
          clearable
          placeholder="搜索福利名称..."
          style="width: 190px;"
        >
          <template #prefix>
            <Search class="w-3.5 h-3.5 text-slate-400" />
          </template>
        </NInput>
        <NSelect
          :value="sortBy"
          @update:value="val => emit('update:sortBy', val)"
          :options="sortOptions"
          size="small"
          style="width: 145px;"
        />
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="items.length === 0" class="bg-white rounded-2xl border border-slate-200 py-14">
      <NEmpty description="未找到符合条件的福利项目">
        <template #extra>
          <NButton size="small" @click="emit('resetFilters')">
            重置筛选条件
          </NButton>
        </template>
      </NEmpty>
    </div>

    <!-- 卡片式福利货架网格 -->
    <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      <MallRewardCard
        v-for="item in items"
        :key="item.id"
        :item="item"
        :discounted-price="getDiscountedPrice(item.points)"
        :user-balance="balance"
        :discount-rate="discountRate"
        :is-wishlisted="wishlistItemId === item.id"
        @exchange="emit('exchange', $event)"
        @toggle-wishlist="emit('toggleWishlist', $event)"
      />
    </div>
  </div>
</template>
