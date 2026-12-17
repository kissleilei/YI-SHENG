/**
 * Fluent Emoji 富文本渲染（2026-12-17）
 * 把正文里的 Unicode emoji 字符替换为本地 Fluent SVG <img>，
 * 让所有设备显示统一画风。非 emoji 文本做 HTML 转义，防 XSS。
 */
import { FLUENT_EMOJI_MAP } from '@/data/fluentEmojiMap';

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * 用正则一次性扫描文本，emoji 字符换成 <img>，其余转义。
 * 按映射表最长匹配，支持带变体选择符的 emoji。
 */
export function renderEmojiHtml(text: string): string {
  if (!text) return '';
  const keys = Object.keys(FLUENT_EMOJI_MAP).sort((a, b) => b.length - a.length);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(keys.map(esc).join('|'), 'g');
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, m.index));
    const url = FLUENT_EMOJI_MAP[m[0]];
    out += `<img src="${url}" alt="${escapeHtml(m[0])}" class="inline-emoji" />`;
    last = m.index + m[0].length;
  }
  out += escapeHtml(text.slice(last));
  return out.replace(/\n/g, '<br/>');
}

/** 文本里是否含可渲染的 emoji */
export function hasEmoji(text: string): boolean {
  return Object.keys(FLUENT_EMOJI_MAP).some(k => text.includes(k));
}
