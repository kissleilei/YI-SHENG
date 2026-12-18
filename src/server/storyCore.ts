/**
 * 企业故事投稿与发布存储层（2026-12-18 增量功能）
 *
 * 背景：文化中心「企业故事 · 贡献者联盟」原来只有后台运营录入本地内容，
 * 一线员工看到身边故事无法投稿。本层提供「员工投稿 → 文化委员会审核 → 通过后发布上架」
 * 的完整服务端落盘，前台 CultureView 展示，后台 AdminCulturePanel 审核。
 *
 * 设计约束：
 * - 真实落盘（JSON 文件，与 feedbackCore / opsCore 同模式），不是前端演示数据
 * - 投稿主表 + 发布故事表分开；投稿记录不做物理删除，状态流转全部留痕（reviewer / remark / reviewedAt）
 * - 封面图 base64 落盘到 src/data/storyUploads/，服务端校验类型 / 大小 / 魔数
 * - 发布后的故事由前台按 id 去重合并展示；作者奖励走经验账本 refId=story|{publishedStoryId} 幂等
 */
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'src/data');
const STORE_FILE = path.join(DATA_DIR, 'storyStore.json');
export const STORY_UPLOAD_DIR = path.join(DATA_DIR, 'storyUploads');

export type StorySubmissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export const STORY_SUBMISSION_STATUSES: StorySubmissionStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
export const STORY_STATUS_LABELS: Record<StorySubmissionStatus, string> = {
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已驳回'
};

export interface StorySubmission {
  id: string;
  title: string;
  summary: string;
  content: string;
  /** 审核列表/详情用：/api/culture/story-image/xxx，无封面为空串 */
  coverUrl: string;
  authorId: string;
  authorName: string;
  department: string;
  status: StorySubmissionStatus;
  reviewRemark: string;
  reviewerId: string;
  reviewerName: string;
  createdAt: string;
  reviewedAt: string;
  /** 审核通过后生成的企业故事 id（sty_sub_xxx） */
  publishedStoryId: string;
}

export interface PublishedStory {
  id: string;
  submissionId?: string;
  title: string;
  author: string;
  date: string;
  readTime: string;
  reads: number;
  likes: number;
  cover: string;
  summary: string;
  content: string;
  source?: string;
  createdAt: string;
}

export interface StoryStore {
  submissions: StorySubmission[];
  published: PublishedStory[];
}

function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return fallback; }
}
function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // 原子写：临时文件 + rename，避免并发写坏文件
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

export function loadStoryStore(): StoryStore {
  const raw = readJson<Partial<StoryStore>>(STORE_FILE, {});
  return {
    submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
    published: Array.isArray(raw.published) ? raw.published : []
  };
}
export function saveStoryStore(store: StoryStore): void {
  writeJson(STORE_FILE, store);
}

/** 图片 base64 校验 + 落盘，返回可访问的 URL 路径（故事封面为公开展示内容，图片不做鉴权） */
const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp'
};
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3MB/张
export function saveStoryCover(dataUrl: string): string {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!m) throw new Error('图片格式不正确');
  const ext = ALLOWED_MIME[m[1].toLowerCase()];
  if (!ext) throw new Error('仅支持 PNG / JPG / JPEG / WEBP 图片');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw new Error('图片大小需在 3MB 以内');
  // 校验文件头魔数（防伪装扩展名）
  const sig = buf.subarray(0, 8).toString('hex');
  const okPng = sig.startsWith('89504e47');
  const okJpg = sig.startsWith('ffd8');
  const okWebp = sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP';
  if (!((ext === 'png' && okPng) || (ext === 'jpg' && okJpg) || (ext === 'webp' && okWebp))) {
    throw new Error('图片内容与格式不符');
  }
  fs.mkdirSync(STORY_UPLOAD_DIR, { recursive: true });
  const name = `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  fs.writeFileSync(path.join(STORY_UPLOAD_DIR, name), buf);
  return `/api/culture/story-image/${name}`;
}

/** 根据正文长度估算阅读时长（约 350 字/分钟，下限 2 分钟） */
export function estimateReadTime(content: string): string {
  const chars = String(content || '').replace(/\s+/g, '').length;
  return `${Math.max(2, Math.ceil(chars / 350))}分钟`;
}

/** 审核通过：把投稿转成一条可发布的企业故事 */
export function buildPublishedStory(sub: StorySubmission): PublishedStory {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const summary = sub.summary || sub.content.replace(/\s+/g, ' ').slice(0, 80);
  return {
    id: `sty_sub_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    submissionId: sub.id,
    title: sub.title,
    author: sub.department ? `${sub.authorName} (${sub.department})` : sub.authorName,
    date,
    readTime: estimateReadTime(sub.content),
    reads: 0,
    likes: 0,
    cover: sub.coverUrl || '',
    summary,
    content: sub.content,
    source: 'SUBMISSION',
    createdAt: now.toISOString()
  };
}
