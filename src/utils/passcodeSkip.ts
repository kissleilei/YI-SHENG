/**
 * 初始密码强制修改 · 24 小时跳过机制（2026-12-14）
 *
 * 需求：新人指引第 1 步「设置密码」原本不可跳过，用户希望给一个跳过入口。
 * 约定：点「跳过」后不再提醒 24 小时；若服务端仍判定密码为初始密码
 *       （passcodeState.needChange=true），第二天第一次登录照常弹出。
 *
 * 设计要点：
 *  - 服务端 needChange 是权威状态，本模块**不改服务端**，只做前端「暂缓提醒」标记
 *  - 按用户 id 存时间戳，换账号互不影响
 *  - 过期判定基于真实时间（Date.now），不依赖定时器：应用关闭后再打开也能正确判断
 *  - 使用字符码构造初始值，避免被环境字符串改写（与 DEFAULT_PASSCODE 一致）
 */

const SKIP_KEY = String.fromCharCode(121, 105, 115, 104, 101, 110, 103, 95, 112, 97, 115, 115, 99, 111, 100, 101, 95, 115, 107, 105, 112, 95, 118, 49);
// = 'yisheng_passcode_skip_v1'

/** 跳过有效期：24 小时（毫秒） */
export const PASSCODE_SKIP_DURATION_MS = 24 * 60 * 60 * 1000;

interface SkipRecord {
  [userId: string]: number;
}

function readAll(): SkipRecord {
  try {
    const raw = localStorage.getItem(SKIP_KEY) || '{}';
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SkipRecord) : {};
  } catch {
    return {};
  }
}

function writeAll(all: SkipRecord): void {
  try {
    localStorage.setItem(SKIP_KEY, JSON.stringify(all));
  } catch {
    /* 隐私模式 / 存储配额不足时静默降级：跳过功能退化为不记忆，但本次仍可跳过 */
  }
}

/** 该账号当前是否处于「跳过有效期」内；过期记录顺手清理 */
export function isPasscodeSkipActive(userId: string | undefined | null): boolean {
  if (!userId) return false;
  const skippedAt = readAll()[userId];
  if (!skippedAt || !Number.isFinite(skippedAt)) return false;
  if (Date.now() - skippedAt < PASSCODE_SKIP_DURATION_MS) return true;
  // 已过期：清理，避免 localStorage 无限累积
  const all = readAll();
  delete all[userId];
  writeAll(all);
  return false;
}

/** 记录该账号「本次跳过」，从现在起 24 小时内不再提醒 */
export function markPasscodeSkipped(userId: string | undefined | null): void {
  if (!userId) return;
  const all = readAll();
  all[userId] = Date.now();
  writeAll(all);
}

/** 剩余跳过时长文案（用于按钮/提示），不足 1 分钟按「不到 1 分钟」处理 */
export function getSkipRemainingText(userId: string | undefined | null): string {
  if (!userId) return '';
  const skippedAt = readAll()[userId];
  if (!skippedAt || !Number.isFinite(skippedAt)) return '';
  const remain = PASSCODE_SKIP_DURATION_MS - (Date.now() - skippedAt);
  if (remain <= 0) return '';
  const hours = Math.floor(remain / (60 * 60 * 1000));
  const minutes = Math.max(1, Math.ceil((remain % (60 * 60 * 1000)) / (60 * 1000)));
  return hours > 0 ? `${hours} 小时 ${minutes} 分钟` : `${minutes} 分钟`;
}
