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
    formatDateTime,
    formatDate
  };
}
