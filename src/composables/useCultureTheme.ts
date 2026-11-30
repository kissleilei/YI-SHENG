/**
 * @license
 * 翼声 (Yisheng) - 企业文化主题与色彩 Composable
 */
import type { PraiseCard } from '@/types';

export function useCultureTheme() {
  const corporateValues: { tag: PraiseCard['valueTag']; color: string; desc: string }[] = [
    { tag: '客户第一', color: 'info', desc: '创造长远价值，倾听真实声音' },
    { tag: '极致创新', color: 'primary', desc: '第一性原理，突破技术边界' },
    { tag: '坦诚有爱', color: 'warning', desc: '直面问题，传递组织温情' },
    { tag: '敏捷协同', color: 'success', desc: '打破壁垒，以目标为导向' },
    { tag: '追求卓越', color: 'error', desc: '精益求精，对标最高水准' },
    { tag: '担当共赢', color: 'default', desc: '不推诿责任，伙伴共同成长' }
  ];

  function getValueTagType(tag: PraiseCard['valueTag']): 'default' | 'primary' | 'info' | 'success' | 'warning' | 'error' {
    switch (tag) {
      case '客户第一': return 'info';
      case '极致创新': return 'primary';
      case '坦诚有爱': return 'warning';
      case '敏捷协同': return 'success';
      case '追求卓越': return 'error';
      default: return 'default';
    }
  }

  function getCardThemeClass(theme: PraiseCard['cardTheme']) {
    switch (theme) {
      case 'blue':
        return 'bg-blue-50/50 border-blue-200 text-blue-900';
      case 'emerald':
        return 'bg-emerald-50/50 border-emerald-200 text-emerald-900';
      case 'purple':
        return 'bg-purple-50/50 border-purple-200 text-purple-900';
      case 'rose':
        return 'bg-rose-50/50 border-rose-200 text-rose-900';
      case 'amber':
      default:
        return 'bg-amber-50/50 border-amber-200 text-amber-900';
    }
  }

  return {
    corporateValues,
    getValueTagType,
    getCardThemeClass
  };
}
