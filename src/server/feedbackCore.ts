/**
 * 平台意见反馈存储层（2026-12-16 临时增量功能）
 *
 * 设计约束：
 * - 真实落盘（JSON 文件，与 pointsStore/communityStore 同模式），不是前端演示数据
 * - 反馈主表 + 操作日志表分开；反馈记录不允许物理删除
 * - 所有状态变更必须写日志（可追溯）
 * - 图片 base64 落盘到 src/data/feedbackUploads/，服务端校验类型/大小
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'src/data');
const STORE_FILE = path.join(DATA_DIR, 'feedbackStore.json');
const LOG_FILE = path.join(DATA_DIR, 'feedbackLogs.json');
export const UPLOAD_DIR = path.join(DATA_DIR, 'feedbackUploads');

export type FeedbackStatus = 'PENDING' | 'VIEWED' | 'PROCESSING' | 'ACCEPTED' | 'DONE' | 'REJECTED';
export const FEEDBACK_STATUSES: FeedbackStatus[] = ['PENDING', 'VIEWED', 'PROCESSING', 'ACCEPTED', 'DONE', 'REJECTED'];
export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  PENDING: '待查看', VIEWED: '已查看', PROCESSING: '处理中',
  ACCEPTED: '已采纳', DONE: '已完成', REJECTED: '暂不采纳'
};

export interface Feedback {
  id: string;
  feedbackNo: string;
  userId: string;
  userName: string;
  department: string;
  feedbackType: string;
  title: string;
  content: string;
  pageUrl: string;
  attachmentUrls: string[];
  status: FeedbackStatus;
  adminRemark: string;
  handlerId: string;
  handlerName: string;
  createdAt: string;
  updatedAt: string;
  processedAt: string;
}

export interface FeedbackLog {
  id: string;
  feedbackId: string;
  operatorId: string;
  operatorName: string;
  operationType: string;
  oldStatus: string;
  newStatus: string;
  operationRemark: string;
  createdAt: string;
}

function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return fallback; }
}
function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // 原子写：临时文件 + rename，避免并发写坏文件
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export function loadFeedbacks(): Feedback[] {
  const list = readJson<Feedback[]>(STORE_FILE, []);
  return Array.isArray(list) ? list : [];
}
export function saveFeedbacks(list: Feedback[]): void { writeJson(STORE_FILE, list); }
export function loadFeedbackLogs(): FeedbackLog[] {
  const list = readJson<FeedbackLog[]>(LOG_FILE, []);
  return Array.isArray(list) ? list : [];
}
export function appendFeedbackLog(log: Omit<FeedbackLog, 'id' | 'createdAt'>): FeedbackLog {
  const full: FeedbackLog = { ...log, id: `fdbklog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, createdAt: new Date().toISOString() };
  const logs = loadFeedbackLogs();
  logs.unshift(full);
  writeJson(LOG_FILE, logs);
  return full;
}

/** 生成反馈编号 FB-YYYYMMDD-XXXX（日期 + 4 位随机，唯一） */
export function makeFeedbackNo(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `FB-${ymd}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

/** 图片 base64 校验 + 落盘，返回可访问的 URL 路径 */
const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp'
};
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB/张
export function saveFeedbackImage(dataUrl: string): string {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!m) throw new Error('图片格式不正确');
  const ext = ALLOWED_MIME[m[1].toLowerCase()];
  if (!ext) throw new Error('仅支持 PNG / JPG / JPEG / WEBP 图片');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw new Error('图片大小需在 2MB 以内');
  // 校验文件头魔数（防伪装扩展名）
  const sig = buf.subarray(0, 8).toString('hex');
  const okPng = sig.startsWith('89504e47');
  const okJpg = sig.startsWith('ffd8');
  const okWebp = sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP';
  if (!((ext === 'png' && okPng) || (ext === 'jpg' && okJpg) || (ext === 'webp' && okWebp))) {
    throw new Error('图片内容与格式不符');
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/api/feedback/image/${name}`;
}
