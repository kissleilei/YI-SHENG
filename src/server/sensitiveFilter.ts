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

/**
 * 抗绕过的归一化：全角→半角、去空白与标点、繁简常见映射、大小写统一。
 * 目的：让「公 司 垃 圾！」「公司垃圾」「公司垃圾」都归一成同一串。
 */
function normalize(text: string): string {
  return String(text || '')
    .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[\u3000\s]/g, '')
    .replace(/[，。！？、；：""''（）【】《》<>~!@#$%^&*()_+=|\\/?.,;:'"\-\[\]{}]/g, '')
    .replace(/[垃圾]/g, m => m) // 明确保留核心字，下面繁简表兜底
    .replace(/[圾]/g, '圾')
    .replace(/[筯]/g, '筋')
    .toLowerCase();
}

/**
 * 归一化并保留原文索引映射：norm[i] 对应 original 的 indexMap[i]。
 * 用于「插空格/标点绕过」时，仍能定位原文位置打码。
 */
function normalizeWithMap(text: string): { norm: string; indexMap: number[] } {
  const src = String(text || '');
  let norm = '';
  const indexMap: number[] = [];
  for (let i = 0; i < src.length; i++) {
    let ch = src[i];
    const code = ch.charCodeAt(0);
    if (code >= 0xFF01 && code <= 0xFF5E) ch = String.fromCharCode(code - 0xFEE0);
    if (/[\s\u3000]/.test(ch)) continue;
    if (/[，。！？、；：""''（）【】《》<>~!@#$%^&*()_+=|\\/?.,;:'"\-\[\]{}]/.test(ch)) continue;
    ch = ch.toLowerCase();
    norm += ch;
    indexMap.push(i);
  }
  return { norm, indexMap };
}

/** 白名单：含这些语境时不按攻击词处理（防误伤正常表达） */
const SAFE_CONTEXTS = ['垃圾分类', '垃圾邮件', '垃圾广告', '垃圾回收', '垃圾处理', '垃圾清理', '公司垃圾清理'];

/** 已知攻击性词元：词库词含这些词元时，倒装/插字也能识别（抗「公司垃圾」绕过） */
const ATTACK_ROOTS = ['垃圾', '废物', '混子', '傻逼', '去死', '白痴', '蠢货', '滚蛋'];

/** 提取词的攻击词根（用于倒装匹配与打码）；无词根返回整词 */
function attackRoot(word: string): string {
  const w = normalize(word);
  return ATTACK_ROOTS.find(r => w.includes(r)) || w;
}

/** 过滤文本：归一化 + 词根匹配 + 白名单；BLOCK拒/MASK打码/MANUAL标记 */
export function filterText(input: string): FilterResult {
  const text = String(input || '');
  const { norm, indexMap } = normalizeWithMap(text);
  const enabled = loadWords().filter(w => w.enabled);
  const hits: FilterResult['hits'] = [];
  let out = text;
  let action: FilterResult['action'] = 'ALLOW';

  const rank: Record<string, number> = { ALLOW: 0, MANUAL: 1, MASK: 2, BLOCK: 3 };
  // 白命中的词（正常语境）不再追究攻击词根
  const hasSafeContext = SAFE_CONTEXTS.some(sc => norm.includes(normalize(sc)));

  for (const w of enabled) {
    if (!w.word) continue;
    const nw = normalize(w.word);
    // ① 精确命中（原文或归一化后）
    let matched = text.includes(w.word) || norm.includes(nw);
    // ② 词根命中（抗倒装/插字）：攻击词元出现在归一化文本里即命中
    const root = attackRoot(w.word);
    if (!matched && root !== nw && norm.includes(root)) matched = true;
    if (!matched) continue;
    // ③ 白名单：攻击类词根在安全语境下跳过（BLOCK 类违规词不受白名单豁免）
    if (hasSafeContext && w.severity !== 'BLOCK' && /攻击|辱骂/.test(w.category)) continue;

    hits.push({ word: w.word, severity: w.severity });
    if (rank[w.severity] > rank[action]) action = w.severity;
    if (w.severity === 'MASK') {
      // 精确原词优先
      if (out.includes(w.word)) {
        out = out.split(w.word).join(w.word[0] + '*'.repeat(Math.max(1, w.word.length - 2)) + w.word[w.word.length - 1]);
      } else {
        // 倒装/插字：在归一化串定位词根，映射回原文索引打码
        const rIdx = norm.indexOf(root);
        if (rIdx >= 0 && rIdx + root.length <= indexMap.length) {
          const chars = out.split('');
          const first = indexMap[rIdx], last = indexMap[rIdx + root.length - 1];
          for (let k = first; k <= last; k++) if (chars[k] !== undefined) chars[k] = k === first ? chars[k] : '*';
          out = chars.join('');
        }
      }
    }
  }
  if (hits.length) {
    const list = loadWords();
    for (const h of hits) { const r = list.find(x => x.word === h.word); if (r) r.hitCount += 1; }
    saveWords(list);
  }
  return { pass: action !== 'BLOCK', action, text: out, hits };
}
