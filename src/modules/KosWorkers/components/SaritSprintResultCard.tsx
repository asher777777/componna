import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  RotateCcw,
  X,
} from 'lucide-react';
import type { SaritResultCardField, SaritSprintResult } from '../services/saritSprintFunnels';

export interface SaritSprintResultCardProps {
  result: SaritSprintResult;
  onConfirmAndReturn: () => void;
  onReset: () => void;
}

interface CardGroup {
  id: string;
  titleHe: string;
  badgeHe?: string;
  fields: SaritResultCardField[];
  copyText?: string;
  externalUrl?: string;
  externalLabelHe?: string;
}

function chunkFields(fields: SaritResultCardField[], size = 4): SaritResultCardField[][] {
  if (fields.length <= size) return [fields];
  const chunks: SaritResultCardField[][] = [];
  for (let i = 0; i < fields.length; i += size) {
    chunks.push(fields.slice(i, i + size));
  }
  return chunks;
}

export const SaritSprintResultCard: React.FC<SaritSprintResultCardProps> = ({
  result,
  onConfirmAndReturn,
  onReset,
}) => {
  const isExecuted = result.mode === 'executed';
  const [groupIdx, setGroupIdx] = useState(0);
  const [showSummaryToast, setShowSummaryToast] = useState(false);
  const [selectedCardDetail, setSelectedCardDetail] = useState<{
    titleHe: string;
    value: string;
    copyText?: string;
    externalUrl?: string;
    externalLabelHe?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const groups: CardGroup[] = useMemo(() => {
    const list: CardGroup[] = [];

    result.outputCards.forEach((card, cIdx) => {
      const chunks = chunkFields(card.fields, 4);
      chunks.forEach((chunk, pIdx) => {
        list.push({
          id: `out_${cIdx}_${pIdx}`,
          titleHe: chunks.length > 1 ? `${card.titleHe} (${pIdx + 1}/${chunks.length})` : card.titleHe,
          badgeHe: card.badgeHe,
          fields: chunk,
          copyText: card.copyText,
          externalUrl: card.externalUrl,
          externalLabelHe: card.externalLabelHe,
        });
      });
    });

    if (result.collectedDataCards.length > 0) {
      const chunks = chunkFields(result.collectedDataCards, 4);
      chunks.forEach((chunk, pIdx) => {
        list.push({
          id: `col_${pIdx}`,
          titleHe: chunks.length > 1 ? `נתונים שנאספו (${pIdx + 1}/${chunks.length})` : 'נתונים שנאספו בספרינט',
          badgeHe: `${result.collectedDataCards.length} שדות`,
          fields: chunk,
        });
      });
    }

    if (list.length === 0) {
      list.push({
        id: 'summary_only',
        titleHe: result.titleHe,
        badgeHe: result.badgeLabelHe,
        fields: [
          {
            labelHe: 'סיכום',
            value: result.summaryHe,
            highlight: true,
          },
        ],
      });
    }

    return list;
  }, [result]);

  const safeIdx = Math.min(groupIdx, Math.max(0, groups.length - 1));
  const currentGroup = groups[safeIdx];

  const handlePrevGroup = () => {
    setGroupIdx((prev) => (prev > 0 ? prev - 1 : groups.length - 1));
  };

  const handleNextGroup = () => {
    setGroupIdx((prev) => (prev < groups.length - 1 ? prev + 1 : 0));
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div dir="rtl" className="w-full flex flex-col justify-end gap-2 text-right">
      {/* Floating Summary Popover (opens on click when viewing summary or card detail) */}
      {(showSummaryToast || selectedCardDetail) && (
        <div className="relative rounded-2xl bg-[#081624]/92 border border-cyan-400/45 backdrop-blur-xl px-4 py-3 shadow-2xl space-y-2">
          <button
            type="button"
            onClick={() => {
              setShowSummaryToast(false);
              setSelectedCardDetail(null);
            }}
            className="absolute top-2.5 left-2.5 p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            title="סגור"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="text-[11px] font-black text-cyan-300 pl-6">
            {selectedCardDetail ? selectedCardDetail.titleHe : `סיכום: ${result.titleHe}`}
          </div>

          <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
            {selectedCardDetail ? selectedCardDetail.value : result.summaryHe}
          </p>

          {!selectedCardDetail && result.warningHe && (
            <p className="text-[11px] text-amber-300 leading-snug">{result.warningHe}</p>
          )}

          {(selectedCardDetail?.copyText ||
            selectedCardDetail?.externalUrl ||
            currentGroup?.copyText ||
            currentGroup?.externalUrl) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(selectedCardDetail?.copyText || currentGroup?.copyText) && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(selectedCardDetail?.copyText || currentGroup?.copyText || '')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-cyan-400/35 text-[11px] font-bold transition cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'הועתק!' : 'העתק'}</span>
                </button>
              )}
              {(selectedCardDetail?.externalUrl || currentGroup?.externalUrl) && (
                <a
                  href={selectedCardDetail?.externalUrl || currentGroup?.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {selectedCardDetail?.externalLabelHe ||
                      currentGroup?.externalLabelHe ||
                      'פתח קישור'}
                  </span>
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Slim Top Status + Summary Trigger Pill + Group Carousel Arrows */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => {
            setSelectedCardDetail(null);
            setShowSummaryToast((p) => !p);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md border text-[11px] font-black transition cursor-pointer ${
            isExecuted
              ? 'bg-[#06221e]/85 border-emerald-400/50 text-emerald-200 hover:border-emerald-300'
              : 'bg-[#09154A]/85 border-amber-400/50 text-amber-200 hover:border-amber-300'
          }`}
        >
          {isExecuted ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          ) : (
            <Eye className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          )}
          <span className="truncate max-w-[175px]">
            {result.badgeLabelHe || result.titleHe}
          </span>
          <FileText className="w-3 h-3 opacity-80 shrink-0" />
        </button>

        {/* Arrows to slide between groups */}
        {groups.length > 1 && (
          <div className="inline-flex items-center gap-1 rounded-full bg-[#081523]/88 border border-white/15 px-1.5 py-0.5 backdrop-blur-md">
            <button
              type="button"
              onClick={handlePrevGroup}
              aria-label="קבוצה קודמת"
              className="p-1 rounded-full hover:bg-white/10 text-cyan-200 transition cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-black text-slate-200 px-1 tabular-nums">
              {safeIdx + 1}/{groups.length}
            </span>
            <button
              type="button"
              onClick={handleNextGroup}
              aria-label="קבוצה הבאה"
              className="p-1 rounded-full hover:bg-white/10 text-cyan-200 transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Current Group Label */}
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-black text-white drop-shadow">
          {currentGroup.titleHe}
        </span>
        <button
          type="button"
          onClick={() => {
            setSelectedCardDetail(null);
            setShowSummaryToast((p) => !p);
          }}
          className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
        >
          {showSummaryToast ? 'הסתר סיכום' : 'לחץ לסיכום מלא'}
        </button>
      </div>

      {/* Compact 2x2 Cards Grid (Matches WorkerStageCanvas office cards!) */}
      <div className="grid grid-cols-2 gap-1.5">
        {currentGroup.fields.map((field, fIdx) => (
          <button
            key={fIdx}
            type="button"
            onClick={() => {
              setShowSummaryToast(false);
              setSelectedCardDetail({
                titleHe: field.labelHe,
                value: field.value,
                copyText: currentGroup.copyText,
                externalUrl: currentGroup.externalUrl,
                externalLabelHe: currentGroup.externalLabelHe,
              });
            }}
            className={`w-full text-right rounded-xl px-2.5 py-2 bg-[#081523]/88 hover:bg-[#0d2236]/95 backdrop-blur-md transition flex flex-col justify-between gap-0.5 shadow-lg cursor-pointer border ${
              field.highlight ? 'border-emerald-400/55' : 'border-cyan-400/30'
            }`}
          >
            <span className="text-[10px] font-bold text-slate-400 truncate w-full">
              {field.labelHe}
            </span>
            <span
              className={`text-xs font-extrabold leading-tight line-clamp-2 ${
                field.highlight ? 'text-emerald-300' : 'text-white'
              }`}
            >
              {field.value}
            </span>
          </button>
        ))}
      </div>

      {/* Bottom Confirm & Return to Office CTA + Restart */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onConfirmAndReturn}
          className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-l from-emerald-400 via-teal-300 to-cyan-300 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-[0_10px_28px_rgba(52,211,153,0.3)] transition cursor-pointer"
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span>אישור וחזרה לעמוד המשרד</span>
        </button>
        <button
          type="button"
          onClick={onReset}
          title="פעולה חדשה"
          className="p-2.5 rounded-xl bg-[#081523]/90 hover:bg-slate-800 border border-white/15 text-cyan-200 transition cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
