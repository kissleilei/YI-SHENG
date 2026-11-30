/**
 * @license
 * 翼声 (Yisheng) - 本地零延迟 SVG 员工头像生成器
 * 采用确定性渐变背景与中文姓名首字/双字徽章，完全离线秒开，彻底消除外链图片阻塞。
 */

export function makeAvatarDataUri(
  displayText: string,
  gradientStart: string,
  gradientEnd: string
): string {
  const cleanText = (displayText || '翼').trim();
  const label = cleanText.length >= 2 ? cleanText.slice(-2) : cleanText;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gradientStart}"/><stop offset="100%" stop-color="${gradientEnd}"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" font-size="38" font-weight="700" letter-spacing="1">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const PALETTE: Array<[string, string]> = [
  ['#2563EB', '#1D4ED8'],
  ['#4F46E5', '#4338CA'],
  ['#0EA5E9', '#0284C7'],
  ['#10B981', '#059669'],
  ['#F59E0B', '#D97706'],
  ['#EC4899', '#DB2777'],
  ['#8B5CF6', '#7C3AED'],
  ['#0F766E', '#115E59']
];

export const PERSON_AVATARS = {
  linYucheng: makeAvatarDataUri('语澄', '#2563EB', '#4F46E5'),
  chenJunfeng: makeAvatarDataUri('峻峰', '#0F172A', '#1E3A8A'),
  suManning: makeAvatarDataUri('曼宁', '#F59E0B', '#D97706'),
  hanXiaoting: makeAvatarDataUri('筱婷', '#EC4899', '#9333EA'),
  zhangJingyuan: makeAvatarDataUri('敬远', '#1E40AF', '#0F172A'),
  zhouZiang: makeAvatarDataUri('子昂', '#0EA5E9', '#2563EB'),
  huangZhanbo: makeAvatarDataUri('展博', '#059669', '#0F766E'),
  zhaoChengyu: makeAvatarDataUri('承宇', '#6366F1', '#4338CA'),
  wuSihan: makeAvatarDataUri('思涵', '#14B8A6', '#0284C7'),
  luWeiming: makeAvatarDataUri('伟明', '#334155', '#1E293B'),
  tangXueqing: makeAvatarDataUri('雪晴', '#E11D48', '#BE185D')
} as const;

const NAME_AVATAR_MAP: Record<string, string> = {
  林语澄: PERSON_AVATARS.linYucheng,
  陈峻峰: PERSON_AVATARS.chenJunfeng,
  苏曼宁: PERSON_AVATARS.suManning,
  韩筱婷: PERSON_AVATARS.hanXiaoting,
  张敬远: PERSON_AVATARS.zhangJingyuan,
  周子昂: PERSON_AVATARS.zhouZiang,
  黄展博: PERSON_AVATARS.huangZhanbo,
  赵承宇: PERSON_AVATARS.zhaoChengyu,
  吴思涵: PERSON_AVATARS.wuSihan,
  陆伟明: PERSON_AVATARS.luWeiming,
  唐雪晴: PERSON_AVATARS.tangXueqing
};

export function getAvatarForName(name: string): string {
  const trimmed = (name || '').trim();
  if (NAME_AVATAR_MAP[trimmed]) {
    return NAME_AVATAR_MAP[trimmed];
  }
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  const [c1, c2] = PALETTE[hash % PALETTE.length];
  return makeAvatarDataUri(trimmed || '翼声', c1, c2);
}

export function sanitizeAvatarUrl(url: string | undefined, name: string): string {
  if (!url || url.includes('unsplash.com')) {
    return getAvatarForName(name);
  }
  return url;
}
