import React, { useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink } from 'lucide-react';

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
  detailRows?: OfficeDeckDetailRow[];
  onClick?: () => void;
}

export interface WorkerOfficeCardDeckProps {
  items: OfficeDeckCardItem[];
  /** When true, clicking a card raises/expands it inline to show top 5 items + "Full List" link */
  expandable?: boolean;
  /** Called when user clicks the bottom "Full List" link inside an expanded card */
  onOpenFullList?: (item: OfficeDeckCardItem, row?: OfficeDeckDetailRow) => void;
}

/**
 * Shared 2-column card deck used for both Actions (2x2) and Authenticated User Analytics (up to 2x3).
 */
export const WorkerOfficeCardDeck: React.FC<WorkerOfficeCardDeckProps> = ({
  items,
  expandable = false,
  onOpenFullList,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const visibleItems = expandable ? items.slice(0, 6) : items.slice(0, 4);

  return (
    <div className="pointer-events-auto grid grid-cols-2 gap-1.5">
      {visibleItems.map((item) => {
        const isExpanded = expandable && expandedId === item.id;
        const topFive = (item.detailRows || []).slice(0, 5);
        const totalCount = (item.detailRows || []).length;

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
                  className={`text-sm font-black tabular-nums mt-0.5 leading-none ${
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
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-700 shrink-0 transition-transform duration-200 ${
                  isExpanded ? 'rotate-180 text-slate-950' : ''
                }`}
              />
            )}
          </>
        );

        if (expandable) {
          return (
            <div
              key={item.id}
              className={`rounded-xl bg-white/75 backdrop-blur-xl shadow-lg transition-all duration-200 overflow-hidden ${
                isExpanded ? 'col-span-2 ring-1 ring-slate-900/20' : ''
              }`}
              style={{ border: `1px solid ${item.accentHex}` }}
            >
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : item.id)}
                className="w-full text-right px-2.5 py-2 hover:bg-white/40 transition flex items-center gap-2 cursor-pointer"
              >
                {headerInner}
              </button>

              {isExpanded && (
                <div className="px-2.5 pb-2.5 pt-1 border-t border-slate-900/15 space-y-1.5">
                  {topFive.length > 0 ? (
                    <div className="space-y-1">
                      {topFive.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => onOpenFullList?.(item, row)}
                          className="w-full rounded-lg bg-white/60 hover:bg-white/85 border border-slate-900/15 px-2.5 py-1.5 flex items-center justify-between gap-2 text-right transition cursor-pointer"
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
                            {row.badgeHe && (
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
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] font-medium text-slate-700 text-center py-2">
                      אין עדיין רשומות בקטגוריה זו
                    </div>
                  )}

                  {onOpenFullList && (
                    <button
                      type="button"
                      onClick={() => onOpenFullList(item)}
                      className="w-full mt-1 py-1.5 px-3 rounded-lg bg-slate-900/10 hover:bg-slate-900/20 border border-slate-900/20 text-[11px] font-extrabold text-slate-950 flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <span>
                        לרשימה המלאה{totalCount > 0 ? ` (${totalCount})` : ''}
                      </span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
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
