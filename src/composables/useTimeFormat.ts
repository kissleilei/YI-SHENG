/**
 * @license
 * 翼声 (Yisheng) - 基于 dayjs 的时间与日期格式化 Composable
 */
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

// 初始化 dayjs 中文语言包与相对时间插件
dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

export function useTimeFormat() {
  /**
   * 格式化相对时间 (例如: "10分钟前", "2小时前", "昨天")
   */
  function fromNow(dateString: string | number | Date): string {
    if (!dateString) return '';
    // 如果本身已经是模拟字符串（如 "刚刚", "10分钟前"），直接返回
    if (typeof dateString === 'string' && (dateString.includes('前') || dateString.includes('刚刚') || dateString.includes('今天') || dateString.includes('昨天'))) {
      return dateString;
    }
    return dayjs(dateString).fromNow();
  }

  /**
   * 智能时间显示（全平台统一）：
   * - 7 天内 → 相对时间（刚刚 / X分钟前 / X小时前 / 昨天 / X天前），随时间自然推移
   * - 超过 7 天 → 具体日期 MM-DD HH:mm（上周/上个月的内容可追溯，不再永远"2小时前"）
   * - 空值/非法值 → '—'，杜绝 undefined / Invalid Date
   */
  function smartTime(value: string | number | Date | null | undefined): string {
    if (value === null || value === undefined || value === '') return '—';
    // 注意（2026-12-16）：不再把"X小时前"这类写死文案原样返回——
    // 那会导致"昨天2小时前、今天还是2小时前"。真实时间戳按间隔动态显示：
    // 7 天内 → 相对时间；超过 7 天 → 具体日期（永久运行的平台需要可追溯）。
    const d = dayjs(value);
    if (!d.isValid()) return '—';
    const daysAgo = dayjs().diff(d, 'day', true);
    if (daysAgo > 7) return d.format('MM-DD HH:mm');
    if (daysAgo < 0) return d.format('MM-DD HH:mm'); // 未来时间按具体日期显示
    return d.fromNow();
  }

  /**
   * 格式化标准日期 (YYYY-MM-DD HH:mm)
   */
  function formatDateTime(date: string | number | Date, format = 'YYYY-MM-DD HH:mm'): string {
    if (!date) return '';
    return dayjs(date).format(format);
  }

  /**
   * 格式化纯日期 (YYYY-MM-DD)
   */
  function formatDate(date: string | number | Date, format = 'YYYY-MM-DD'): string {
    if (!date) return '';
    return dayjs(date).format(format);
  }

  return {
    dayjs,
    fromNow,
    smartTime,
    formatDateTime,
    formatDate
  };
}
