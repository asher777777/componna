import React, { useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink, X } from 'lucide-react';

export interface OfficeDeckDetailRow {
  id: string;
  titleHe: string;
  metaHe?: string;
  badgeHe?: string;
  url?: string;
  actionId?: string;
  progressPct?: number;
}

export interface OfficeDeckCardItem {
  id: string;
  titleHe: string;
  valueHe?: string;
  accentHex: string;
  hasDot?: boolean;
  actionId?: string;
  detailRows?: OfficeDeckDetailRow[];
  onClick?: () => void;
}

export interface WorkerOfficeCardDeckProps {
  items: OfficeDeckCardItem[];
  /** When true, clicking a card raises/expands it in clean Focus Mode showing top 5 items + bottom CTA */
  expandable?: boolean;
  /** Custom label for the bottom CTA inside an expanded card */
  fullListLabel?: string;
  /** Called when user clicks a row or the bottom CTA inside an expanded card */
  onOpenFullList?: (item: OfficeDeckCardItem, row?: OfficeDeckDetailRow) => void;
}

const GENERIC_ACTION_BADGES = new Set(['בצע', 'פתח', 'הפעל', 'בצע עכשיו', 'הפעל עכשיו']);

/**
 * Shared 2-column card deck used for both Actions and Authenticated User Analytics (up to 2x3).
 * In expandable mode, expanding a card enters a clean Focus Mode so it never clips under the top capsule
 * or leaves an asymmetric 5-card grid underneath.
 */
export const WorkerOfficeCardDeck: React.FC<WorkerOfficeCardDeckProps> = ({
  items,
  expandable = false,
  fullListLabel,
  onOpenFullList,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const visibleItems = expandable ? items.slice(0, 6) : items.slice(0, 4);
  const expandedItem = expandable && expandedId ? visibleItems.find((i) => i.id === expandedId) : undefined;

  if (expandable && expandedItem) {
    const topFive = (expandedItem.detailRows || []).slice(0, 5);
    const totalCount = (expandedItem.detailRows || []).length;

    return (
      <div className="pointer-events-auto flex flex-col gap-1.5">
        {/* Compact 1-row quick switcher chips for all 6 cards */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {visibleItems.map((chip) => {
            const isActive = chip.id === expandedItem.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setExpandedId(isActive ? null : chip.id)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold backdrop-blur-md border transition cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white/75 hover:bg-white/90 text-slate-800 border-slate-900/15'
                }`}
              >
                {chip.titleHe}
              </button>
            );
          })}
        </div>

        {/* Single Clean Focus Card */}
        <div
          className="rounded-2xl bg-white/80 backdrop-blur-xl shadow-2xl ring-1 ring-slate-900/15 overflow-hidden"
          style={{ border: `1px solid ${expandedItem.accentHex}` }}
        >
          <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-900/10">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-1.5 h-5 rounded-full shrink-0"
                style={{ backgroundColor: expandedItem.accentHex }}
              />
              <div className="min-w-0 text-right">
                <div className="text-xs font-extrabold text-slate-950 truncate">
                  {expandedItem.titleHe}
                </div>
                {expandedItem.valueHe !== undefined && (
                  <div className="text-[11px] font-bold text-slate-700 truncate">
                    {expandedItem.valueHe}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpandedId(null)}
              className="p-1 rounded-lg bg-slate-900/10 hover:bg-slate-900/20 text-slate-800 hover:text-slate-950 transition cursor-pointer shrink-0"
              title="חזרה לכל הכרטסיות"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 space-y-1.5 max-h-[42dvh] overflow-y-auto">
            {topFive.length > 0 ? (
              <div className="space-y-1">
                {topFive.map((row) => {
                  const showBadgePill = Boolean(row.badgeHe && !GENERIC_ACTION_BADGES.has(row.badgeHe.trim()));
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => onOpenFullList?.(expandedItem, row)}
                      className="w-full rounded-xl bg-white/65 hover:bg-white/90 border border-slate-900/12 px-2.5 py-1.5 flex items-center justify-between gap-2 text-right transition cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold text-slate-950 truncate">
                          {row.titleHe}
                        </div>
                        {row.metaHe && (
                          <div className="text-[10px] font-medium text-slate-700 truncate">
                            {row.metaHe}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {showBadgePill && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-900/10 border border-slate-900/15 text-[10px] font-extrabold text-slate-900 tabular-nums">
                            {row.badgeHe}
                          </span>
                        )}
                        {row.url && (
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1 rounded-md bg-slate-900/10 hover:bg-slate-900/20 text-slate-900 transition"
                            title="פתח מסמך"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <ArrowLeft className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-[11px] font-medium text-slate-700 text-center py-2">
                אין עדיין רשומות בקטגוריה זו
              </div>
            )}

            {onOpenFullList && (
              <button
                type="button"
                onClick={() => onOpenFullList(expandedItem)}
                className="w-full mt-1 py-1.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-[11px] font-extrabold text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>
                  {fullListLabel
                    ? fullListLabel
                    : `לרשימה המלאה${totalCount > 0 ? ` (${totalCount})` : ''}`}
                </span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto grid grid-cols-2 gap-1.5">
      {visibleItems.map((item) => {
        const headerInner = (
          <>
            <span
              aria-hidden="true"
              className="w-1 h-5 rounded-full shrink-0"
              style={{ backgroundColor: item.accentHex }}
            />
            <div className="min-w-0 flex-1 text-right">
              <div
                className={`text-[11px] font-bold leading-tight line-clamp-2 ${
                  expandable ? 'text-slate-800' : 'text-slate-200'
                }`}
              >
                {item.titleHe}
              </div>
              {item.valueHe !== undefined && (
                <div
                  className={`text-sm font-black tabular-nums mt-0.5 leading-none truncate ${
                    expandable ? 'text-slate-950' : 'text-white'
                  }`}
                >
                  {item.valueHe}
                </div>
              )}
            </div>
            {item.hasDot && (
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            )}
            {expandable && (
              <ChevronDown className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            )}
          </>
        );

        if (expandable) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setExpandedId(item.id)}
              className="w-full text-right rounded-xl px-2.5 py-2 bg-white/75 hover:bg-white/90 backdrop-blur-xl shadow-lg transition flex items-center gap-2 cursor-pointer"
              style={{ border: `1px solid ${item.accentHex}` }}
            >
              {headerInner}
            </button>
          );
        }

        if (item.onClick) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="relative w-full text-right rounded-xl px-2.5 py-2 bg-[#081523]/90 hover:bg-[#0d2236]/95 backdrop-blur-md transition flex items-center gap-2 shadow-lg cursor-pointer"
              style={{ border: `1px solid ${item.accentHex}` }}
            >
              {headerInner}
            </button>
          );
        }

        return (
          <div
            key={item.id}
            className="relative w-full text-right rounded-xl px-2.5 py-2 bg-[#07121f]/90 backdrop-blur-md flex items-center gap-2 shadow-md cursor-default select-none"
            style={{ border: `1px solid ${item.accentHex}55` }}
          >
            {headerInner}
          </div>
        );
      })}
    </div>
  );
};
