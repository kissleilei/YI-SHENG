/**
 * 积分商城后台管理核心（2026-12-17）
 *
 * 解决四个问题：
 * 1. 商品数据从 localStorage 迁到服务端 JSON（跨浏览器/跨账号一致）
 * 2. 分类可自定义增删（不再写死4类）
 * 3. 图片上传校验+落盘（复用 feedbackCore 的 MIME/魔数校验）
 * 4. 库存直接设值 + 操作流水（不再固定 +10/-1）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'src/data');
const STORE_FILE = path.join(DATA_DIR, 'mallStore.json');
const CATEGORY_FILE = path.join(DATA_DIR, 'mallCategories.json');
const LOG_FILE = path.join(DATA_DIR, 'mallStockLogs.json');
export const MALL_UPLOAD_DIR = path.join(DATA_DIR, 'mallUploads');

export interface MallItem {
  id: string; title: string; points: number; stock: number;
  category: string; image: string; salesCount: number;
  desc?: string; deliveryType?: string; highlight?: string;
}
export interface MallCategory { key: string; label: string; builtin?: boolean }
export interface StockLog {
  id: string; itemId: string; itemTitle: string;
  oldStock: number; newStock: number; delta: number;
  operatorId: string; operatorName: string; reason: string; createdAt: string;
}

export const DEFAULT_CATEGORIES: MallCategory[] = [
  { key: 'CULTURE_GIFT', label: '文化定制周边', builtin: true },
  { key: 'OFFICE', label: '效率办公装备', builtin: true },
  { key: 'COUPON', label: '园区消费券', builtin: true },
  { key: 'BENEFIT', label: '带薪与弹性特权', builtin: true }
];

function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return fallback; }
}
function writeJson(file: string, v: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export function loadMall(): MallItem[] { const a = readJson<MallItem[]>(STORE_FILE, []); return Array.isArray(a) ? a : []; }
export function saveMall(list: MallItem[]): void { writeJson(STORE_FILE, list); }
export function loadCategories(): MallCategory[] {
  const a = readJson<MallCategory[]>(CATEGORY_FILE, DEFAULT_CATEGORIES);
  return Array.isArray(a) && a.length ? a : DEFAULT_CATEGORIES;
}
export function saveCategories(list: MallCategory[]): void { writeJson(CATEGORY_FILE, list); }
export function loadStockLogs(): StockLog[] { const a = readJson<StockLog[]>(LOG_FILE, []); return Array.isArray(a) ? a : []; }
function appendStockLog(log: Omit<StockLog, 'id' | 'createdAt'>): void {
  const l = loadStockLogs();
  l.unshift({ ...log, id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, createdAt: new Date().toISOString() });
  writeJson(LOG_FILE, l.slice(0, 500)); // 保留最近 500 条
}

/** 首次从种子数据初始化服务端商品（只在服务端 store 不存在时） */
export function ensureMallSeed(seed: MallItem[]): MallItem[] {
  if (fs.existsSync(STORE_FILE)) return loadMall();
  saveMall(seed);
  return seed;
}

/** 新增商品 */
export function createMallItem(payload: Omit<MallItem, 'id' | 'salesCount'>, operator: { id: string; name: string }): MallItem {
  const list = loadMall();
  const item: MallItem = {
    ...payload,
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    salesCount: 0
  };
  list.unshift(item);
  saveMall(list);
  appendStockLog({ itemId: item.id, itemTitle: item.title, oldStock: 0, newStock: item.stock, delta: item.stock,
    operatorId: operator.id, operatorName: operator.name, reason: '上架新商品' });
  return item;
}

/** 直接设置库存（不是增量），写流水 */
export function setMallStock(itemId: string, newStock: number, reason: string, operator: { id: string; name: string }): MallItem | null {
  const list = loadMall();
  const item = list.find(i => i.id === itemId);
  if (!item) return null;
  const old = item.stock;
  item.stock = Math.max(0, Math.min(99999, Math.round(newStock)));
  saveMall(list);
  appendStockLog({ itemId: item.id, itemTitle: item.title, oldStock: old, newStock: item.stock, delta: item.stock - old,
    operatorId: operator.id, operatorName: operator.name, reason: reason || '后台调整库存' });
  return item;
}

/** 直接设置兑换积分（不是增量），写流水 */
export function setMallPoints(itemId: string, newPoints: number, reason: string, operator: { id: string; name: string }): MallItem | null {
  const list = loadMall();
  const item = list.find(i => i.id === itemId);
  if (!item) return null;
  const old = (item as any).points;
  (item as any).points = Math.max(1, Math.min(100000, Math.round(newPoints)));
  saveMall(list);
  appendStockLog({ itemId: item.id, itemTitle: item.title, oldStock: old, newStock: (item as any).points, delta: (item as any).points - old,
    operatorId: operator.id, operatorName: operator.name, reason: reason || `兑换积分 ${old} → ${(item as any).points}` });
  return item;
}

/** 编辑商品元数据（名称/分类/交付/描述/角标/图片；不动积分/库存/销量，也不写库存流水） */
export function updateMallMeta(
  itemId: string,
  patch: Partial<Pick<MallItem, 'title' | 'category' | 'deliveryType' | 'desc' | 'highlight' | 'image'>>
): MallItem | null {
  const list = loadMall();
  const item = list.find(i => i.id === itemId);
  if (!item) return null;
  if (typeof patch.title === 'string' && patch.title.trim()) item.title = patch.title.trim().slice(0, 80);
  if (typeof patch.category === 'string' && patch.category.trim()) item.category = patch.category.trim().slice(0, 60);
  if (typeof patch.deliveryType === 'string' && patch.deliveryType.trim()) item.deliveryType = patch.deliveryType.trim().slice(0, 40);
  if (typeof patch.desc === 'string') item.desc = patch.desc.slice(0, 400);
  if (typeof patch.highlight === 'string') item.highlight = patch.highlight.slice(0, 60);
  if (typeof patch.image === 'string') item.image = patch.image.slice(0, 500);
  saveMall(list);
  return item;
}

/** 删除分类（有商品引用则拒绝） */
export function deleteCategory(key: string): { ok: boolean; error?: string } {
  const cats = loadCategories();
  const cat = cats.find(c => c.key === key);
  if (!cat) return { ok: false, error: '分类不存在' };
  if (cat.builtin) return { ok: false, error: '内置分类不可删除，可重命名' };
  if (loadMall().some(i => i.category === key)) return { ok: false, error: '该分类下仍有商品，请先修改商品分类' };
  saveCategories(cats.filter(c => c.key !== key));
  return { ok: true };
}

/** 图片上传：MIME + 大小 + 魔数三重校验，返回可访问 URL */
const ALLOWED: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };
export function saveMallImage(dataUrl: string): string {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!m) throw new Error('图片格式不正确');
  const ext = ALLOWED[m[1].toLowerCase()];
  if (!ext) throw new Error('仅支持 PNG / JPG / JPEG / WEBP');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 2 * 1024 * 1024) throw new Error('图片需在 2MB 以内');
  const sig = buf.subarray(0, 8).toString('hex');
  const okPng = sig.startsWith('89504e47'), okJpg = sig.startsWith('ffd8');
  const okWebp = sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP';
  if (!((ext === 'png' && okPng) || (ext === 'jpg' && okJpg) || (ext === 'webp' && okWebp))) throw new Error('图片内容与格式不符');
  fs.mkdirSync(MALL_UPLOAD_DIR, { recursive: true });
  const name = `mall_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(MALL_UPLOAD_DIR, name), buf);
  return `/api/admin/mall/image/${name}`;
}
