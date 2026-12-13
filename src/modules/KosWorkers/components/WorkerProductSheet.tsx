import React from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  Play,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { HiredAgentSummary, WorkerAgentKey, WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerProductSheetProps {
  worker: WorkerBundleDTO;
  hiredState?: HiredAgentSummary;
  onEnterRoom: (worker: WorkerBundleDTO) => void;
  onHireClick: (worker: WorkerBundleDTO) => void;
  onToggleOvertime?: (worker: WorkerBundleDTO, nextVal: boolean) => void;
  onSwitchWorkerByAgentId?: (agentId: WorkerAgentKey) => void;
}

/**
 * 100% Data-Driven Dumb Employee Product Card:
 * Renders pain points, unique mechanism, monthly cost in ILS, inter-agent handoffs,
 * and monthly work-capacity bar (ZERO token jargon).
 */
export const WorkerProductSheet: React.FC<WorkerProductSheetProps> = ({
  worker,
  hiredState,
  onEnterRoom,
  onHireClick,
  onToggleOvertime,
  onSwitchWorkerByAgentId,
}) => {
  const isActive = hiredState?.status === 'active' || worker.commercial.agentId === 'office_base';
  const workPct = Math.min(100, Math.max(0, Number(hiredState?.workUsedPct || 0)));

  const barColor =
    workPct >= 95 ? 'bg-rose-500' : workPct >= 75 ? 'bg-amber-400' : 'bg-emerald-400';

  return (
    <article
      dir="rtl"
      className="rounded-3xl border border-slate-800 bg-slate-900/85 overflow-hidden shadow-xl flex flex-col justify-between transition hover:border-slate-600"
    >
      {/* Top Visual Banner */}
      <div
        className="relative p-5 flex items-center gap-4 border-b border-white/10"
        style={{ background: worker.theme.scrimCss || worker.theme.backdropHex }}
      >
        <div
          className="w-16 h-16 rounded-2xl overflow-hidden border-2 shrink-0 bg-slate-950"
          style={{ borderColor: worker.theme.accentHex }}
        >
          {worker.media.avatarImageUrl ? (
            <img
              src={worker.media.avatarImageUrl}
              alt={worker.identity.nameHe}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400">
              <UserCheck className="w-7 h-7" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-white truncate">{worker.identity.nameHe}</h3>
            <span className="text-sm font-black px-2.5 py-1 rounded-full bg-slate-950/75 text-amber-300 border border-amber-400/30 shrink-0">
              ₪{worker.commercial.monthlyPriceILS} / חודש
            </span>
          </div>
          <p className="text-xs font-semibold mt-0.5" style={{ color: worker.theme.accentHex }}>
            {worker.identity.roleTitleHe}
          </p>
          <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{worker.identity.tagline}</p>
        </div>
      </div>

      {/* Body: Pain Points, Unique Mechanism, Handoffs, Capacity */}
      <div className="p-5 space-y-4 flex-1">
        {/* Pain Points Solved */}
        {worker.painPoints.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>הבעיות הכואבות שהוא פותר</span>
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {worker.painPoints.slice(0, 3).map((pt, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-rose-400 mt-0.5">•</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Unique Mechanism */}
        {worker.uniqueMechanism && (
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>הדרך הייחודית שלנו</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{worker.uniqueMechanism}</p>
          </div>
        )}

        {/* Included Work Quota & Storage */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700">
            <Clock className="w-3 h-3 text-amber-400" />
            <span>{worker.commercial.includedActionsLabelHe}</span>
          </span>
          {worker.commercial.storageBonusGB > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700">
              <HardDrive className="w-3 h-3 text-cyan-400" />
              <span>+{worker.commercial.storageBonusGB}GB אחסון</span>
            </span>
          )}
        </div>

        {/* Backoffice Capabilities Badges */}
        {worker.backofficeMode?.capabilitiesHe && worker.backofficeMode.capabilitiesHe.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300">
              <Cpu className="w-3.5 h-3.5" />
              <span>יכולות באקאופיס פעילות</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {worker.backofficeMode.capabilitiesHe.map((cap, idx) => (
                <span
                  key={idx}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-200 border border-cyan-500/30"
                >
                  {cap}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Inter-Agent Handoffs */}
        {worker.interAgentHandoffs.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>שיתוף פעולה עם הצוות</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {worker.interAgentHandoffs.map((h, idx) =>
                onSwitchWorkerByAgentId ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSwitchWorkerByAgentId(h.targetAgentId)}
                    title={h.handoffMessageHe || `עבור אל ${h.targetWorkerNameHe}`}
                    className="text-[11px] px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 hover:border-cyan-400/60 transition cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="font-bold text-cyan-300">{h.targetWorkerNameHe}</span>
                    <span className="text-slate-400">:</span>
                    <span>{h.triggerScenarioHe}</span>
                  </button>
                ) : (
                  <span
                    key={idx}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700"
                  >
                    {h.targetWorkerNameHe}: {h.triggerScenarioHe}
                  </span>
                )
              )}
            </div>
          </div>
        )}

        {/* Active Work Capacity Bar + Overtime Switch */}
        {isActive && hiredState && (
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-semibold">ניצול שעות עבודה חודשיות</span>
              <span className="font-bold text-white">{workPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${workPct}%` }} />
            </div>
            {onToggleOvertime && (
              <label className="flex items-center justify-between text-xs text-slate-300 pt-1 cursor-pointer">
                <span>אשר שעות נוספות אוטומטיות מהיתרה</span>
                <input
                  type="checkbox"
                  checked={Boolean(hiredState.overtimeEnabled)}
                  onChange={(e) => onToggleOvertime(worker, e.target.checked)}
                  className="accent-emerald-400 w-4 h-4"
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-5 pb-5 pt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onEnterRoom(worker)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-4 text-xs font-extrabold transition"
          style={{
            backgroundColor: worker.theme.primaryHex,
            color: worker.theme.textOnAccentHex || '#041422',
          }}
        >
          <Play className="w-3.5 h-3.5" />
          <span>כניסה למשרד של {worker.identity.nameHe}</span>
        </button>

        {!isActive ? (
          <button
            type="button"
            onClick={() => onHireClick(worker)}
            className="rounded-xl py-2.5 px-4 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 transition shrink-0"
          >
            גייס למשרד
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-xl py-2.5 px-3 text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>פעיל</span>
          </span>
        )}
      </div>
    </article>
  );
};
