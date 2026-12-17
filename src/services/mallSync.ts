/**
 * 积分商城服务端同步层（2026-12-17）
 *
 * 服务端 mallStore.json 为权威；localStorage (yisheng_mall_v3) 退化为缓存。
 * 后台改商品/库存 → 服务端；前台加载 → 拉服务端覆盖本地；兑换扣库存 → 推送本地快照回服务端。
 * 公开静态站无后端 → fetch 失败静默降级，行为不变。
 */
import { useUserStore } from '@/stores/user';
import type { MallItem } from '@/types';

const MALL_KEY = 'yisheng_mall_v3';

function token(): string { return useUserStore().accessToken || ''; }
function headers(): Record<string, string> { return { Authorization: `Bearer ${token()}` }; }

/** 拉取服务端商品（失败返回 null，调用方保留本地缓存） */
export async function pullMall(): Promise<MallItem[] | null> {
  try {
    const res = await fetch('/api/mall/state', { headers: headers() });
    if (!res.ok) return null;
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    localStorage.setItem(MALL_KEY, JSON.stringify(items));
    return items;
  } catch { return null; }
}

/** 推送本地商品快照回服务端（兑换扣库存后用；只推 stock/salesCount，不覆盖后台的商品元数据） */
export async function pushMallStock(items: MallItem[]): Promise<void> {
  try {
    await fetch('/api/mall/stock', {
      method: 'PUT', headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: items.map(i => ({ id: i.id, stock: i.stock, salesCount: i.salesCount })) })
    });
  } catch { /* 静态站无后端，静默降级 */ }
}
