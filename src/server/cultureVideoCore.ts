/**
 * 企业文化视频上传落盘（2026-12-22）
 *
 * 背景：原来后台上传视频存浏览器 IndexedDB 的 blob objectURL（media://），
 * 但 mp4 的 moov 原子常在文件尾，blob URL 不支持 HTTP Range 请求，浏览器
 * 无法解析 → MEDIA_ERR_SRC_NOT_SUPPORTED(err4)，视频黑屏。
 * 改为存服务端 + HTTP 同源路径播放（Express 原生支持 Range），既能播放，
 * 也让全公司浏览器都能看到同一份视频。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const CULTURE_VIDEO_DIR = path.resolve(process.cwd(), 'src/data/cultureVideos');
// 视频列表配置（服务端权威）：后台上传/编辑后写入，全员前台拉取，避免只存个人 localStorage 别人看不到。
const VIDEO_LIST_FILE = path.resolve(process.cwd(), 'src/data/cultureVideoList.json');

export interface CultureVideoItem {
  id: string;
  title?: string;
  duration?: string;
  views?: string;
  cover?: string;
  videoUrl?: string;
  [key: string]: unknown;
}

/** 读取服务端视频列表；文件不存在/损坏时返回空数组（前台回退到本地默认） */
export function loadCultureVideos(): CultureVideoItem[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(VIDEO_LIST_FILE, 'utf8'));
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

/** 保存服务端视频列表（后台保存视频栏目时调用） */
export function saveCultureVideos(items: CultureVideoItem[]): void {
  fs.mkdirSync(path.dirname(VIDEO_LIST_FILE), { recursive: true });
  fs.writeFileSync(VIDEO_LIST_FILE, JSON.stringify({ items }, null, 2), 'utf8');
}

// 视频魔数签名（前 12 字节）
function looksLikeVideo(buf: Buffer, mime: string): boolean {
  const s = buf.subarray(0, 12).toString('hex');
  const ftyp = buf.subarray(4, 8).toString() === 'ftyp'; // MP4 / MOV
  const webm = s.startsWith('1a45dfa3'); // WebM / Matroska
  if (mime === 'video/webm') return webm;
  if (mime === 'video/quicktime') return ftyp;
  return ftyp || webm; // video/mp4 及其它
}

export function saveCultureVideo(dataUrl: string): string {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!m) throw new Error('视频格式不正确');
  const mime = m[1].toLowerCase();
  if (!['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(mime)) {
    throw new Error('仅支持 MP4 / WebM / MOV 视频');
  }
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length) throw new Error('视频文件为空');
  if (buf.length > 100 * 1024 * 1024) throw new Error('视频不能超过 100MB');
  if (!looksLikeVideo(buf, mime)) throw new Error('视频内容与格式不符');

  const ext = mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4';
  fs.mkdirSync(CULTURE_VIDEO_DIR, { recursive: true });
  const name = `vid_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(CULTURE_VIDEO_DIR, name), buf);
  // 与前端所有 /api/ 请求一致走站点根路径；<video src> 同源加载，Express sendFile 原生支持 HTTP Range。
  return `/api/culture/video/${name}`;
}
