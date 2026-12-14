import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { SaritSprintResult } from '../services/saritSprintFunnels';

export interface SaritSprintResultCardProps {
  result: SaritSprintResult;
  onConfirmAndReturn: () => void;
  onReset: () => void;
}

export const SaritSprintResultCard: React.FC<SaritSprintResultCardProps> = ({
  result,
  onConfirmAndReturn,
  onReset,
}) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const isExecuted = result.mode === 'executed';

  const handleCopy = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx((prev) => (prev === idx ? null : prev)), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div
      dir="rtl"
      className={`rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_20px_55px_rgba(0,0,0,0.7)] backdrop-blur-md border text-right max-h-[64dvh] overflow-y-auto ${
        isExecuted
          ? 'bg-[#06221e]/95 border-emerald-400/55'
          : 'bg-[#09154A]/95 border-amber-400/50'
      }`}
    >
      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {isExecuted ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-black">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>{result.badgeLabelHe || 'הפעולה בוצעה בהצלחה'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-black">
              <Eye className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{result.badgeLabelHe || 'תצוגה מקדימה — מוכן לאישור'}</span>
            </span>
          )}

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-200 hover:text-white underline cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>פעולה חדשה</span>
          </button>
        </div>

        <h3 className="text-sm sm:text-base font-black text-white">{result.titleHe}</h3>
        <p className="text-xs text-slate-200 leading-relaxed">{result.summaryHe}</p>

        {result.warningHe && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{result.warningHe}</span>
          </div>
        )}
      </div>

      {/* Output Cards */}
      {result.outputCards.map((card, idx) => (
        <div
          key={idx}
          className="rounded-xl bg-slate-950/75 border border-emerald-400/35 p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{card.titleHe}</span>
            </span>
            {card.badgeHe && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
                {card.badgeHe}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            {card.fields.map((f, fIdx) => (
              <div
                key={fIdx}
                className="flex items-start justify-between gap-2 text-xs bg-slate-900/75 rounded-lg px-2.5 py-1.5 border border-white/5"
              >
                <span className="text-slate-400 shrink-0">{f.labelHe}:</span>
                <span
                  className={`font-bold text-left break-words ${
                    f.highlight ? 'text-emerald-300' : 'text-white'
                  }`}
                >
                  {f.value}
                </span>
              </div>
            ))}
          </div>

          {(card.copyText || card.externalUrl) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {card.copyText && (
                <button
                  type="button"
                  onClick={() => handleCopy(idx, card.copyText!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-cyan-400/35 text-[11px] font-bold transition cursor-pointer"
                >
                  {copiedIdx === idx ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedIdx === idx ? 'הועתק!' : 'העתק'}</span>
                </button>
              )}
              {card.externalUrl && (
                <a
                  href={card.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{card.externalLabelHe || 'פתח קישור'}</span>
                </a>
              )}
            </div>
          )}
        </div>
      ))}

      {/* Collected Data Summary Card */}
      {result.collectedDataCards.length > 0 && (
        <div className="rounded-xl bg-slate-950/65 border border-white/10 p-3 space-y-1.5">
          <div className="text-[11px] font-black text-cyan-300">
            נתונים שנאספו בספרינט ({result.collectedDataCards.length}):
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {result.collectedDataCards.map((item, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 text-[11px] bg-slate-900/60 rounded-lg px-2.5 py-1.5"
              >
                <span className="text-slate-400">{item.labelHe}</span>
                <span className="text-white font-bold text-left">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Confirmation & Return to Office CTA */}
      <div className="pt-2 border-t border-white/10">
        <button
          type="button"
          onClick={onConfirmAndReturn}
          className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-emerald-400 via-teal-300 to-cyan-300 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(52,211,153,0.3)] transition cursor-pointer"
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span>אישור וחזרה לעמוד המשרד</span>
        </button>
      </div>
    </div>
  );
};
