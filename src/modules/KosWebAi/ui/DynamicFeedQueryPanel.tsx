import React from 'react';
import { clsx } from 'clsx';
import { EyeOff, Filter, Layers, SortDesc } from 'lucide-react';
import { PAGE_CATEGORIES, PageCategory } from '../types/pageBuilder.types';
import {
  DynamicFeedSortBy,
  DynamicSectionVisibilityRule,
  KoswebDynamicQueryConfig,
} from '../types/sectionConfigs';

const SELECTABLE_SLUG_CATEGORIES: PageCategory[] = [
  'info_content',
  'service_product',
  'event',
  'course',
  'youtube_post',
  'community',
  'fundraising',
  'checkout',
  'general',
];

export interface DynamicFeedQueryPanelProps {
  value: KoswebDynamicQueryConfig;
  onChange: (patch: Partial<KoswebDynamicQueryConfig>) => void;
  showEventSortOption?: boolean;
  showMaxItems?: boolean;
  accentColorClass?: string;
}

export const DynamicFeedQueryPanel: React.FC<DynamicFeedQueryPanelProps> = ({
  value,
  onChange,
  showEventSortOption = false,
  showMaxItems = true,
  accentColorClass = 'sky',
}) => {
  const selectedCats = value.selectedCategories || [];

  const toggleCategory = (cat: PageCategory) => {
    const exists = selectedCats.includes(cat);
    const next = exists ? selectedCats.filter((c) => c !== cat) : [...selectedCats, cat];
    onChange({ selectedCategories: next });
  };

  const activePillClass =
    accentColorClass === 'orange'
      ? 'border-orange-500 bg-orange-500/20 text-white font-bold'
      : accentColorClass === 'purple'
      ? 'border-purple-500 bg-purple-500/20 text-white font-bold'
      : accentColorClass === 'emerald'
      ? 'border-emerald-500 bg-emerald-500/20 text-white font-bold'
      : 'border-sky-500 bg-sky-500/20 text-white font-bold';

  return (
    <div dir="rtl" className="space-y-3 text-xs text-zinc-300">
      {/* Multi-Slug Category Selector */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Filter className="w-3.5 h-3.5 text-sky-400" />
            <span>סינון לפי סלגים של KOSWEB (ריק = הכל):</span>
          </span>
          {selectedCats.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({ selectedCategories: [] })}
              className="text-[10px] text-sky-400 hover:text-sky-300 underline cursor-pointer"
            >
              נקה בחירה ({selectedCats.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SELECTABLE_SLUG_CATEGORIES.map((catKey) => {
            const spec = PAGE_CATEGORIES[catKey];
            const isSelected = selectedCats.includes(catKey);
            return (
              <button
                key={catKey}
                type="button"
                onClick={() => toggleCategory(catKey)}
                className={clsx(
                  'px-2 py-1 rounded-lg border text-[11px] transition flex items-center gap-1.5 cursor-pointer',
                  isSelected
                    ? activePillClass
                    : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
                )}
                title={`${spec.label} (/${spec.slugPrefixLower})`}
              >
                <span className="font-mono text-[10px] opacity-80">/{spec.slugPrefixLower}</span>
                <span>{spec.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sort & Max Items */}
      <div className={clsx('grid gap-2 pt-2 border-t border-white/10', showMaxItems ? 'grid-cols-2' : 'grid-cols-1')}>
        <div>
          <span className="flex items-center gap-1 text-[11px] text-zinc-400 mb-1">
            <SortDesc className="w-3 h-3" />
            <span>סדר תצוגה:</span>
          </span>
          <select
            value={value.sortBy || 'date-desc'}
            onChange={(e) => onChange({ sortBy: e.target.value as DynamicFeedSortBy })}
            className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none"
          >
            <option value="date-desc">תאריך: מהחדש לישן</option>
            <option value="date-asc">תאריך: מהישן לחדש</option>
            {showEventSortOption && <option value="event-upcoming">אירועים: הקרוב ביותר ראשון</option>}
            <option value="views-desc">פופולריות: הכי נצפים</option>
            <option value="title-asc">שם: א&apos; עד ת&apos;</option>
            <option value="title-desc">שם: ת&apos; עד א&apos;</option>
            <option value="manual">סדר ברירת מחדל</option>
          </select>
        </div>

        {showMaxItems && (
          <div>
            <span className="flex items-center gap-1 text-[11px] text-zinc-400 mb-1">
              <Layers className="w-3 h-3" />
              <span>מקסימום פריטים:</span>
            </span>
            <input
              type="number"
              min={1}
              max={48}
              value={value.maxItems || 8}
              onChange={(e) => onChange({ maxItems: Math.max(1, parseInt(e.target.value, 10) || 8) })}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Visibility & Published Rules */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10">
        <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300">
          <input
            type="checkbox"
            checked={value.onlyPublished ?? true}
            onChange={(e) => onChange({ onlyPublished: e.target.checked })}
            className="rounded border-white/20 text-sky-500 focus:ring-0"
          />
          <span>הצג רק עמודים מפורסמים</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300">
          <input
            type="checkbox"
            checked={(value.visibilityRule || 'always') === 'when-has-items'}
            onChange={(e) =>
              onChange({
                visibilityRule: (e.target.checked ? 'when-has-items' : 'always') as DynamicSectionVisibilityRule,
              })
            }
            className="rounded border-white/20 text-sky-500 focus:ring-0"
          />
          <EyeOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>הסתר אזור כשאין פריטים</span>
        </label>
      </div>
    </div>
  );
};
