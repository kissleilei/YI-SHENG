/**
 * 内容安全：敏感词过滤核心（2026-12-17）
 *
 * 背景：原词库只存在浏览器 localStorage 且从未接入发布链路——形同虚设。
 * 现在：服务端权威词库 + 发布/评论双端点过滤，分级处置。
 *
 * 分级（与后台 SensitiveWordSeverity 一致）：
 *  - BLOCK：直接拒绝发布（违法违规/广告引流/泄密）
 *  - MASK ：命中词打码后发布（人身攻击等，保留表达但去除攻击性）
 *  - MANUAL：允许发布但标记待人工审核（疑似作弊/需确认）
 *
 * 注：内部安全 KB 未覆盖本场景，采用通用内容审核设计（默认拒绝 + 分级 + 审计留痕）。
 */
import fs from 'node:fs';
import path from 'node:path';

const STORE_FILE = path.resolve(process.cwd(), 'src/data/sensitiveWords.json');

export interface SensitiveWord {
  id: string; word: string;
  category: '广告引流' | '涉政敏感' | '人身攻击' | '保密合规' | '反作弊' | '辱骂攻击';
  severity: 'BLOCK' | 'MASK' | 'MANUAL';
  hitCount: number; enabled: boolean; updatedAt: string;
}

/** 默认词库：后台 7 条原样迁移 + 补充常见人身攻击词（MASK，避免误伤正常讨论） */
export const DEFAULT_WORDS: SensitiveWord[] = [
  { id: 'sw_01', word: '代开发票', category: '广告引流', severity: 'BLOCK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_02', word: '加微私聊转账', category: '广告引流', severity: 'BLOCK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_03', word: '未脱敏生产密钥', category: '保密合规', severity: 'BLOCK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_04', word: '内幕消息保底收益', category: '反作弊', severity: 'MANUAL', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_05', word: '废物混子', category: '人身攻击', severity: 'MASK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_06', word: '互刷积分脚本', category: '反作弊', severity: 'MANUAL', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_07', word: '敏感时政暗语', category: '涉政敏感', severity: 'BLOCK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_08', word: '垃圾公司', category: '辱骂攻击', severity: 'MASK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_09', word: '垃圾部门', category: '辱骂攻击', severity: 'MASK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_10', word: '傻逼', category: '辱骂攻击', severity: 'MASK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' },
  { id: 'sw_11', word: '去死', category: '辱骂攻击', severity: 'MASK', hitCount: 0, enabled: true, updatedAt: '2026-12-17' }
];

export function loadWords(): SensitiveWord[] {
  try { const a = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); return Array.isArray(a) && a.length ? a : DEFAULT_WORDS; }
  catch { return DEFAULT_WORDS; }
}
export function saveWords(list: SensitiveWord[]): void {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  const tmp = `${STORE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_FILE);
}

export interface FilterResult {
  pass: boolean;
  action: 'ALLOW' | 'MASK' | 'BLOCK' | 'MANUAL';
  text: string;
  hits: Array<{ word: string; severity: string }>;
}

/** 过滤文本：命中 BLOCK 直接拒；MASK 打码；MANUAL 放行但标记；多条命中取最严 */
export function filterText(input: string): FilterResult {
  const text = String(input || '');
  const enabled = loadWords().filter(w => w.enabled);
  const hits: FilterResult['hits'] = [];
  let out = text;
  let action: FilterResult['action'] = 'ALLOW';

  const rank: Record<string, number> = { ALLOW: 0, MANUAL: 1, MASK: 2, BLOCK: 3 };
  for (const w of enabled) {
    if (!w.word || !text.includes(w.word)) continue;
    hits.push({ word: w.word, severity: w.severity });
    if (rank[w.severity] > rank[action]) action = w.severity;
    if (w.severity === 'MASK') out = out.split(w.word).join(w.word[0] + '*'.repeat(Math.max(1, w.word.length - 2)) + w.word[w.word.length - 1]);
  }
  if (hits.length) {
    const list = loadWords();
    for (const h of hits) { const r = list.find(x => x.word === h.word); if (r) r.hitCount += 1; }
    saveWords(list);
  }
  return { pass: action !== 'BLOCK', action, text: out, hits };
}
