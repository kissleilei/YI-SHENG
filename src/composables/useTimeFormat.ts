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
   * - ISO 时间戳 / Date → dayjs 相对时间（刚刚 / X分钟前 / X小时前 / 昨天 / MM-DD）
   * - 已是相对文案（刚刚 / X天前 / X小时前 / 昨天 …）→ 原样返回（兼容种子演示数据）
   * - 空值/非法值 → '—'，杜绝 undefined / Invalid Date
   */
  function smartTime(value: string | number | Date | null | undefined): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'string') {
      // 已是人类可读的相对文案，直接返回
      if (/刚刚|前$|今天|昨天|前天|^周|:|-\d{2}/.test(value) && !/^\d{4}-\d{2}-\d{2}T/.test(value)) {
        return value;
      }
      const d = dayjs(value);
      if (!d.isValid()) return '—';
      return d.fromNow();
    }
    const d = dayjs(value);
    return d.isValid() ? d.fromNow() : '—';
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
