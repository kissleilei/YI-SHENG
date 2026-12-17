/** 活动图片上传校验与落盘（复用商城三重校验思路） */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ACTIVITY_UPLOAD_DIR = path.resolve(process.cwd(), 'src/data/activityUploads');
const ALLOWED: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };

export function saveActivityImage(dataUrl: string): string {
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
  fs.mkdirSync(ACTIVITY_UPLOAD_DIR, { recursive: true });
  const name = `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(ACTIVITY_UPLOAD_DIR, name), buf);
  return `/api/admin/activities/image/${name}`;
}
