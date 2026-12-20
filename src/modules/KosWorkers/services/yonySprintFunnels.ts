import type { WorkerQuickActionDTO } from '../../../core/contracts';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';
import type { YonyPrimaryFocus } from '../../KosWebAi/services/yonyHomePageGenerator';

export const YONY_MONTHLY_PAGE_LIMIT = 5;

export const YONY_PRIMARY_FOCUS_OPTIONS: Array<{
  value: YonyPrimaryFocus;
  label: string;
  subtitle: string;
}> = [
  {
    value: 'services_first',
    label: 'שירותים במרכז',
    subtitle: 'דגש על הצעות שירות, תיאום פגישות ומכירה ישירה',
  },
  {
    value: 'courses_articles_first',
    label: 'קורסים ומאמרים במרכז',
    subtitle: 'דגש על תוכן, ידע, סדנאות וקורסים דיגיטליים',
  },
  {
    value: 'balanced',
    label: 'מאוזן (שירותים + תוכן)',
    subtitle: 'שילוב מאוזן בין סל השירותים למאמרים והדרכות',
  },
];

export const YONY_CATEGORY_SUGGESTIONS = [
  'ייעוץ עסקי וליווי',
  'קליניקה, בריאות וטיפול',
  'קורסים, סדנאות והדרכה',
  'שירותים מקצועיים ודיגיטל',
] as const;

export const YONY_EXTRA_QUICK_ACTIONS: WorkerQuickActionDTO[] = [
  {
    id: 'qa_yony_home_page',
    labelHe: 'מחולל עמוד בית חכם',
    iconKey: 'layout',
    borderHex: '#38bdf8',
    bgHex: 'rgba(8, 26, 48, 0.78)',
    targetSegmentId: 'seg_intro',
    functionCallName: 'yony_home_page_funnel',
    toolType: 'yony_home_page_funnel',
    promptHint:
      'בניית עמוד בית ממותג לפי קטגוריית העסק ומיקוד התוכן (שירותים, קורסים ומאמרים או מאוזן).',
    whatsappCommand: 'בנה עמוד בית',
  },
  {
    id: 'qa_yony_page_views',
    labelHe: 'דוח צפיות בעמודים',
    iconKey: 'trending-up',
    borderHex: '#34d399',
    bgHex: 'rgba(8, 26, 48, 0.78)',
    targetSegmentId: 'seg_intro',
    functionCallName: 'yony_page_views_funnel',
    toolType: 'yony_page_views_funnel',
    promptHint: 'הצגת דוח צפיות חי עבור עמוד הבית, דפי הנחיתה והתוכן של העסק.',
    whatsappCommand: 'דוח צפיות',
  },
];

/**
 * Adds Yoni's Home Page Generator and Page Views Report quick actions
 * when viewing `yony_branding`, without duplicating existing actions.
 */
export function enrichYonyQuickActions(
  worker: WorkerBundleDTO,
  baseActions?: WorkerQuickActionDTO[]
): WorkerQuickActionDTO[] {
  const existing = Array.isArray(baseActions)
    ? baseActions
    : Array.isArray(worker.quickServerActions)
      ? worker.quickServerActions
      : [];
  if (worker.workerId !== 'yony_branding') return existing;

  const existingTypes = new Set(existing.map((a) => a.toolType));
  const additions = YONY_EXTRA_QUICK_ACTIONS.filter((a) => !existingTypes.has(a.toolType));
  return [...existing, ...additions];
}
