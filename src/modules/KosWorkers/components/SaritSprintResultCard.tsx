import React, { useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  MessageCircle,
  Phone,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import type { SaritSprintResult } from '../services/saritSprintFunnels';

export interface SaritSprintResultCardProps {
  result: SaritSprintResult;
  onConfirmAndReturn: () => void;
  onReset: () => void;
}

function sanitizeUserText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\bFirestore\b/gi, 'מערכת הלקוחות')
    .replace(/\bFirebase\b/gi, 'המערכת')
    .replace(/ב-מערכת הלקוחות/g, 'במערכת הלקוחות')
    .replace(/ל-מערכת הלקוחות/g, 'למערכת הלקוחות')
    .replace(/בספרינט/g, 'בפעולה')
    .trim();
}

export const SaritSprintResultCard: React.FC<SaritSprintResultCardProps> = ({
  result,
  onConfirmAndReturn,
  onReset,
}) => {
  const isExecuted = result.mode === 'executed';
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const contacts = result.contactsList || [];
  const outputCards = result.outputCards || [];
  const suggestedActions = result.suggestedActions || [];
  const fallbackFields =
    contacts.length === 0 && outputCards.length === 0 ? result.collectedDataCards || [] : [];

  const handleCopy = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Clipboard may be restricted
    }
  };

  const cleanSummary = sanitizeUserText(result.summaryHe);
  const cleanBadge = sanitizeUserText(result.badgeLabelHe) || (isExecuted ? 'הושלם' : 'תצוגה מקדימה');

  return (
    <div
      dir="rtl"
      className="w-full my-auto max-h-full rounded-2xl bg-[#071726]/[0.62] border border-cyan-300/30 shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md flex flex-col overflow-hidden text-right"
    >
      {/* 1. UNIFIED STATUS & SUMMARY HEADER */}
      <div className="shrink-0 px-4 pt-3.5 pb-3 border-b border-cyan-300/20 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isExecuted ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <Eye className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <h3 className="text-xs sm:text-sm font-black text-white truncate">
              {sanitizeUserText(result.titleHe)}
            </h3>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${
              isExecuted
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
            }`}
          >
            {cleanBadge}
          </span>
        </div>

        {cleanSummary && (
          <p className="text-[11px] sm:text-xs text-slate-100/95 leading-relaxed">{cleanSummary}</p>
        )}

        {result.warningHe && (
          <p className="text-[11px] text-amber-200 leading-snug">
            {sanitizeUserText(result.warningHe)}
          </p>
        )}
      </div>

      {/* 2. SCROLLABLE STRUCTURED DATA BODY (Consistent full-width rows by data type) */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3.5">
        {/* TYPE A: CONTACTS LIST (אנשי קשר) */}
        {contacts.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-cyan-200">
                <Users className="w-3.5 h-3.5 text-cyan-300" />
                <span>אנשי הקשר ({contacts.length})</span>
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {contacts.map((contact, idx) => (
                <div
                  key={contact.id || `${contact.name}_${idx}`}
                  className="w-full rounded-xl px-3 py-2 bg-[#071726]/[0.5] border border-cyan-300/20 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-7 h-7 rounded-full bg-cyan-400/15 border border-cyan-300/35 text-cyan-200 text-xs font-black flex items-center justify-center shrink-0">
                      {(contact.name || '?').charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-white truncate">
                        {contact.name}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-300/90 truncate">
                        {contact.phone && (
                          <span className="inline-flex items-center gap-1" dir="ltr">
                            <Phone className="w-2.5 h-2.5 text-emerald-300" />
                            {contact.phone}
                          </span>
                        )}
                        {contact.detailHe && <span>· {contact.detailHe}</span>}
                      </div>
                    </div>
                  </div>
                  {contact.badgeHe && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 shrink-0">
                      {contact.badgeHe}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TYPE B: KEY-VALUE RESULT METRICS & DETAILS (רשימת ערכים) */}
        {outputCards.map((card, cIdx) => (
          <div key={cIdx} className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-black text-cyan-200">
                {sanitizeUserText(card.titleHe)}
              </span>
              {card.badgeHe && (
                <span className="text-[10px] font-bold text-slate-300">
                  {sanitizeUserText(card.badgeHe)}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-[#071726]/[0.5] border border-cyan-300/20 divide-y divide-white/10 overflow-hidden">
              {card.fields.map((field, fIdx) => (
                <div
                  key={fIdx}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-slate-300 font-semibold">
                    {sanitizeUserText(field.labelHe)}
                  </span>
                  <span
                    className={`font-extrabold text-left ${
                      field.highlight ? 'text-emerald-300' : 'text-white'
                    }`}
                  >
                    {sanitizeUserText(field.value)}
                  </span>
                </div>
              ))}
            </div>

            {(card.copyText || card.externalUrl) && suggestedActions.length === 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {card.copyText && (
                  <button
                    type="button"
                    onClick={() => handleCopy(`card_${cIdx}`, card.copyText || '')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#071726]/[0.55] hover:bg-cyan-500/20 text-cyan-200 border border-cyan-300/30 text-[11px] font-bold transition cursor-pointer"
                  >
                    {copiedKey === `card_${cIdx}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === `card_${cIdx}` ? 'הועתק!' : 'העתק'}</span>
                  </button>
                )}
                {card.externalUrl && (
                  <a
                    href={card.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-[11px] transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{card.externalLabelHe || 'פתח קישור'}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        ))}

        {/* FALLBACK VALUES (Only when there are no outputCards and no contactsList) */}
        {fallbackFields.length > 0 && (
          <div className="rounded-xl bg-[#071726]/[0.5] border border-cyan-300/20 divide-y divide-white/10 overflow-hidden">
            {fallbackFields.map((field, fIdx) => (
              <div
                key={fIdx}
                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-slate-300 font-semibold">
                  {sanitizeUserText(field.labelHe)}
                </span>
                <span className="font-extrabold text-white text-left">
                  {sanitizeUserText(field.value)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* TYPE C: SUGGESTED NEXT ACTIONS (הצעות לפעילויות המשך) */}
        {suggestedActions.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 px-0.5 text-[11px] font-black text-cyan-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>פעולות מומלצות להמשך</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {suggestedActions.map((act, aIdx) => {
                const key = `act_${aIdx}`;
                if (act.kind === 'whatsapp' || act.kind === 'link') {
                  return (
                    <a
                      key={key}
                      href={act.url || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="group w-full rounded-xl px-3 py-2 bg-[#071726]/[0.5] hover:bg-emerald-500/20 border border-emerald-400/30 hover:border-emerald-300/75 text-right transition flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                          {act.kind === 'whatsapp' ? (
                            <MessageCircle className="w-3.5 h-3.5" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {act.labelHe}
                          </div>
                          {act.subtitleHe && (
                            <div className="text-[10px] text-slate-300 truncate">
                              {act.subtitleHe}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-emerald-300 text-xs font-black shrink-0">◀</span>
                    </a>
                  );
                }

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (act.kind === 'copy' && act.copyText) {
                        void handleCopy(key, act.copyText);
                      } else if (act.kind === 'new_action') {
                        onReset();
                      }
                    }}
                    className="group w-full rounded-xl px-3 py-2 bg-[#071726]/[0.5] hover:bg-cyan-500/20 border border-cyan-300/25 hover:border-cyan-300/75 text-right transition flex items-center justify-between gap-2.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-cyan-400/15 text-cyan-200 flex items-center justify-center shrink-0">
                        {act.kind === 'copy' ? (
                          copiedKey === key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {act.kind === 'copy' && copiedKey === key ? 'הרשימה הועתקה!' : act.labelHe}
                        </div>
                        {act.subtitleHe && (
                          <div className="text-[10px] text-slate-300 truncate">
                            {act.subtitleHe}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-cyan-300/80 text-xs font-black shrink-0">◀</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. UNIFIED FOOTER BAR */}
      <div className="shrink-0 border-t border-cyan-300/20 bg-[#071726]/[0.48] px-3 py-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={onConfirmAndReturn}
          className="flex-1 py-2 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span>אישור וחזרה למשרד</span>
        </button>
        <button
          type="button"
          onClick={onReset}
          title="פעולה חדשה"
          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-cyan-200 transition cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
