import React from 'react';
import { ArrowLeft, BarChart3, Building2, ChevronDown, Zap } from 'lucide-react';
import type { WorkerBundleDTO, WorkerQuickActionDTO } from '../types/kosWorkers.types';

export interface WorkerTopCapsuleProps {
  title: string;
  avatarUrl?: string;
  isMainOffice?: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  hasGapDot?: boolean;
  /** Optional inline track switcher (used on Worker Office stage) */
  officeTrack?: 'actions' | 'analytics';
  onSelectTrack?: (track: 'actions' | 'analytics') => void;
  /** Optional escape button (used inside WorkerActionView so user can always return to office) */
  onBackToOffice?: () => void;
  backToOfficeLabel?: string;
  /** Dropdown lists */
  hiredOtherWorkers?: WorkerBundleDTO[];
  unhiredOtherWorkers?: WorkerBundleDTO[];
  onSelectWorker?: (workerId: string) => void;
  remainingActions?: WorkerQuickActionDTO[];
  onSelectAction?: (action: WorkerQuickActionDTO) => void;
  usageCounts?: Record<string, number>;
  getActionLabel?: (action: WorkerQuickActionDTO) => string;
  onSwitchToClassicView?: () => void;
  /** Optional Main Office extra content (auth strip + all workers list) */
  mainOfficeMenuContent?: React.ReactNode;
}

/**
 * Single shared, dumb Top Capsule + Dropdown Menu used across both
 * WorkerStageCanvas and WorkerActionView so the office UI stays 100% unified.
 */
export const WorkerTopCapsule: React.FC<WorkerTopCapsuleProps> = ({
  title,
  avatarUrl,
  isMainOffice = false,
  menuOpen,
  onToggleMenu,
  hasGapDot = false,
  officeTrack,
  onSelectTrack,
  onBackToOffice,
  backToOfficeLabel = 'חזרה למשרד',
  hiredOtherWorkers = [],
  unhiredOtherWorkers = [],
  onSelectWorker,
  remainingActions = [],
  onSelectAction,
  usageCounts = {},
  getActionLabel = (a) => a.labelHe,
  onSwitchToClassicView,
  mainOfficeMenuContent,
}) => {
  return (
    <div className="relative z-40 w-full flex flex-col items-center">
      {/* Main Unified Dark Obsidian Pill (High Contrast Over Any Video/Window) */}
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleMenu}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleMenu();
          }
        }}
        className="relative z-40 w-full max-w-[380px] h-[48px] rounded-full bg-[#060e1a] hover:bg-[#0b182c] border border-amber-300/50 text-white shadow-[0_12px_36px_rgba(0,0,0,0.75)] flex items-center justify-between gap-2 pr-1.5 pl-3 transition cursor-pointer"
      >
        {/* Avatar / Main Office Emblem */}
        <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-amber-300/20 to-sky-400/20 overflow-hidden shrink-0 border border-amber-300/45 flex items-center justify-center">
          {isMainOffice ? (
            <Building2 className="w-4 h-4 text-amber-300" />
          ) : (
            avatarUrl && (
              <img
                src={avatarUrl}
                alt={title}
                className="w-full h-full object-cover object-top scale-105"
              />
            )
          )}
          {!isMainOffice && hasGapDot && (
            <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-slate-950" />
          )}
        </div>

        {/* Clean Single-Line Title */}
        <div className="flex-1 min-w-0 text-right px-1">
          <div className="truncate text-xs font-bold leading-none text-white/95">
            {title}
          </div>
        </div>

        {/* Inline Track Switcher OR Back-to-Office Escape Button */}
        {!isMainOffice && onBackToOffice && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBackToOffice();
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#102438] hover:bg-[#173350] border border-amber-300/45 text-[11px] font-bold text-amber-200 transition cursor-pointer"
          >
            <span>{backToOfficeLabel}</span>
            <ArrowLeft className="w-3 h-3" />
          </button>
        )}

        {!isMainOffice && !onBackToOffice && officeTrack && onSelectTrack && (
          <div
            role="tablist"
            aria-label="נתיב עבודה במשרד"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 p-0.5 rounded-full bg-black/50 border border-white/15 flex items-center gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={officeTrack === 'actions'}
              title="פעולות במשרד"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTrack('actions');
              }}
              style={officeTrack === 'actions' ? { backgroundColor: 'var(--w-accent, #f59e0b)' } : undefined}
              className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                officeTrack === 'actions' ? 'text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={officeTrack === 'analytics'}
              title="נתונים ואנליטיקה"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTrack('analytics');
              }}
              style={officeTrack === 'analytics' ? { backgroundColor: 'var(--w-secondary, #38bdf8)' } : undefined}
              className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                officeTrack === 'analytics' ? 'text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 text-amber-300 transition-transform duration-200 shrink-0 ${
            menuOpen ? 'rotate-180' : ''
          }`}
        />
      </div>

      {/* Unified Dropdown Drawer */}
      {menuOpen && (
        <div className="w-full max-w-[380px] mt-2 z-40 rounded-2xl bg-slate-950/90 backdrop-blur-2xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.85)] p-3 space-y-2.5 max-h-[68dvh] overflow-y-auto">
          {mainOfficeMenuContent}

          {!isMainOffice && (
            <div className="space-y-2.5">
              {hiredOtherWorkers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold tracking-wider text-emerald-300/90 px-1">
                    הצוות הפעיל במשרד שלך:
                  </div>
                  {hiredOtherWorkers.map((w) => (
                    <button
                      key={w.workerId}
                      type="button"
                      onClick={() => onSelectWorker?.(w.workerId)}
                      className="w-full text-right rounded-xl px-3 py-2 bg-white/[0.04] hover:bg-white/[0.09] border border-emerald-400/30 transition flex items-center gap-2.5 cursor-pointer"
                    >
                      {w.media.avatarImageUrl && (
                        <img
                          src={w.media.avatarImageUrl}
                          alt={w.identity.nameHe}
                          className="w-8 h-8 rounded-full object-cover object-top shrink-0 border border-emerald-400/40"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white">{w.identity.nameHe}</div>
                        <div className="text-[10px] text-slate-300/85 leading-snug">{w.identity.roleTitleHe}</div>
                      </div>
                      <ArrowLeft className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {unhiredOtherWorkers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold tracking-wider text-amber-200/85 px-1">
                    עובדים נוספים להשכרה במשרד:
                  </div>
                  {unhiredOtherWorkers.map((w) => (
                    <button
                      key={w.workerId}
                      type="button"
                      onClick={() => onSelectWorker?.(w.workerId)}
                      className="w-full text-right rounded-xl px-3 py-2 bg-white/[0.03] hover:bg-white/[0.08] border border-amber-300/25 transition flex items-center gap-2.5 cursor-pointer"
                    >
                      {w.media.avatarImageUrl && (
                        <img
                          src={w.media.avatarImageUrl}
                          alt={w.identity.nameHe}
                          className="w-8 h-8 rounded-full object-cover object-top shrink-0 border border-amber-300/40"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white">{w.identity.nameHe}</div>
                        <div className="text-[10px] text-slate-300/85 leading-snug">{w.identity.roleTitleHe}</div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[10px] font-extrabold text-amber-200">
                        ₪{w.commercial.monthlyPriceILS}/ח׳
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {remainingActions.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-300/85 px-1">
                    פעולות נוספות:
                  </div>
                  {remainingActions.map((act) => {
                    const borderColor = act.borderHex || '#10b981';
                    const count = usageCounts[act.id] || 0;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => onSelectAction?.(act)}
                        className="w-full text-right rounded-xl px-3 py-2 bg-[#0d1f2d]/90 hover:bg-[#11293b] transition flex items-center gap-2.5 shadow-md cursor-pointer"
                        style={{ border: `1px solid ${borderColor}` }}
                      >
                        <span
                          aria-hidden="true"
                          className="w-1 h-4 rounded-full shrink-0"
                          style={{ backgroundColor: borderColor }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold text-white leading-snug">
                            {getActionLabel(act)}
                          </div>
                        </div>
                        {count > 0 && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-slate-300">
                            {count}×
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {onSwitchToClassicView && (
            <div className="pt-2 mt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onSwitchToClassicView}
                className="w-full text-right rounded-xl px-3.5 py-2.5 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-semibold text-slate-300 flex items-center justify-between transition cursor-pointer"
              >
                <span>חזרה לתצוגת האתר הקלאסית</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
