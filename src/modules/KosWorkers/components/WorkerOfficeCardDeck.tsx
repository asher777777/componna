import React from 'react';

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
}

/**
 * Single shared, dumb 2x2 card deck used for both Actions (clickable)
 * and Authenticated User Analytics (non-clickable readouts).
 */
export const WorkerOfficeCardDeck: React.FC<WorkerOfficeCardDeckProps> = ({ items }) => {
  return (
    <div className="pointer-events-auto grid grid-cols-2 gap-1.5">
      {items.slice(0, 4).map((item) => {
        const inner = (
          <>
            <span
              aria-hidden="true"
              className="w-1 h-5 rounded-full shrink-0"
              style={{ backgroundColor: item.accentHex }}
            />
            <div className="min-w-0 flex-1 text-right">
              <div className="text-[11px] font-bold text-slate-200 leading-tight line-clamp-2">
                {item.titleHe}
              </div>
              {item.valueHe !== undefined && (
                <div className="text-sm font-black text-white tabular-nums mt-0.5 leading-none">
                  {item.valueHe}
                </div>
              )}
            </div>
            {item.hasDot && (
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            )}
          </>
        );

        if (item.onClick) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="relative w-full text-right rounded-xl px-2.5 py-2 bg-[#081523]/86 hover:bg-[#0d2236]/95 backdrop-blur-md transition flex items-center gap-2 shadow-lg cursor-pointer"
              style={{ border: `1px solid ${item.accentHex}` }}
            >
              {inner}
            </button>
          );
        }

        return (
          <div
            key={item.id}
            className="relative w-full text-right rounded-xl px-2.5 py-2 bg-[#07121f]/88 backdrop-blur-md flex items-center gap-2 shadow-md cursor-default select-none"
            style={{ border: `1px solid ${item.accentHex}55` }}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
};
