import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileCheck2,
  Lightbulb,
  MessageCircle,
  Palette,
  Receipt,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { WorkerLiveExecutionResult } from '../services/workerLiveActionExecutor';

export interface WorkerLiveAssetCardProps {
  result: WorkerLiveExecutionResult;
  displayRoute?: string;
  displayPageTitleHe?: string;
  onReset: () => void;
  onActivateInOffice?: () => void;
}

export const WorkerLiveAssetCard: React.FC<WorkerLiveAssetCardProps> = ({
  result,
  displayRoute,
  displayPageTitleHe,
  onReset,
  onActivateInOffice,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const isExecuted = result.mode === 'executed';
  const brandStudioRoute = result.brandDnaRoute || displayRoute || '/brand-dna';

  return (
    <div
      dir="rtl"
      className={`rounded-2xl p-5 space-y-4 shadow-[0_20px_55px_rgba(0,0,0,0.65)] backdrop-blur-md border ${
        isExecuted
          ? 'bg-[#06221e]/95 border-emerald-400/55'
          : 'bg-[#09154A]/95 border-amber-400/50'
      }`}
    >
      {/* Header & Mode Badge */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          {isExecuted ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-black">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>✅ נכסים חיים נוצרו ופעילים במשרד שלך</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-black">
              <Eye className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>👁️ תצוגה מקדימה — הנכסים מוכנים להפעלה במשרד שלך</span>
            </span>
          )}

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-200 hover:text-white underline cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>שיחה חדשה</span>
          </button>
        </div>

        {result.summaryHe && (
          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-medium">
            {result.summaryHe}
          </p>
        )}

        {result.warningHe && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{result.warningHe}</span>
          </div>
        )}
      </div>

      {/* Created Assets Checklist */}
      {result.createdAssets.length > 0 && (
        <div className="rounded-xl bg-slate-950/70 border border-emerald-400/30 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
            <Sparkles className="w-3.5 h-3.5" />
            <span>נכסים שנשמרו במערכת ({result.createdAssets.length}):</span>
          </div>
          <ul className="space-y-1.5">
            {result.createdAssets.map((asset) => (
              <li
                key={`${asset.kind}_${asset.id}`}
                className="flex items-start justify-between gap-2 rounded-lg bg-slate-900/80 border border-white/10 px-3 py-2"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">
                      {asset.labelHe}
                    </div>
                    {asset.detailHe && (
                      <div className="text-[11px] text-slate-300/90 mt-0.5 leading-snug">
                        {asset.detailHe}
                      </div>
                    )}
                  </div>
                </div>
                {asset.liveUrl && (
                  <a
                    href={asset.liveUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="פתח נכס חי"
                    className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 transition shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* SARIT 1: PAYMENT REQUEST */}
      {result.actionType === 'payment_request' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-slate-950/75 border border-emerald-400/35 p-3.5 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300">
                <CreditCard className="w-3.5 h-3.5" />
                <span>דרישת תשלום מוכנה לשליחה</span>
              </div>
              <div className="text-sm font-black text-white">
                {result.serviceTitleHe || 'שירות עסקי'}
              </div>
              {result.clientNameHe && (
                <div className="text-[11px] text-slate-300">לכבוד: {result.clientNameHe}</div>
              )}
            </div>
            {typeof result.amountILS === 'number' && (
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-base font-black font-mono shrink-0">
                ₪{result.amountILS.toLocaleString('he-IL')}
              </span>
            )}
          </div>

          {result.paymentMessageHe && (
            <div className="rounded-2xl rounded-tr-sm bg-[#0b3b2c]/90 border border-emerald-400/35 p-3.5 space-y-1 shadow-inner">
              <div className="text-[10px] font-bold text-emerald-300/90">
                הודעת תשלום מוכנה לוואטסאפ
              </div>
              <div className="text-xs sm:text-sm text-emerald-50 leading-relaxed whitespace-pre-line">
                {result.paymentMessageHe}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {result.whatsappShareUrl && (
              <a
                href={result.whatsappShareUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 min-w-[190px] py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>שלח דרישת תשלום בוואטסאפ</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {result.paymentUrl && (
              <a
                href={result.paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 px-3.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>פתח קישור סליקה חי</span>
              </a>
            )}
            {(result.paymentUrl || result.paymentMessageHe) && (
              <button
                type="button"
                onClick={() =>
                  handleCopy('payment_link', result.paymentUrl || result.paymentMessageHe || '')
                }
                className="py-2.5 px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/35 text-cyan-200 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                {copiedKey === 'payment_link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>הקישור הועתק!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק קישור</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* SARIT 2: RECEIPT / INVOICE ISSUE */}
      {result.actionType === 'receipt_issue' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-950/85 border border-emerald-400/40 overflow-hidden shadow-lg">
            <div className="px-4 py-2.5 bg-emerald-500/15 border-b border-emerald-400/30 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-200">
                <FileCheck2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{result.docTypeHe || 'קבלה דיגיטלית'}</span>
              </div>
              {result.docNumber && (
                <span
                  dir="ltr"
                  className="px-2.5 py-0.5 rounded-md bg-slate-900/90 border border-emerald-400/40 text-[11px] font-mono font-bold text-emerald-300"
                >
                  #{result.docNumber}
                </span>
              )}
            </div>

            <div className="p-4 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5">
                  <div className="text-[10px] text-slate-400">לכבוד הלקוח</div>
                  <div className="text-xs sm:text-sm font-extrabold text-white mt-0.5 truncate">
                    {result.clientNameHe || 'לקוח כללי'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/80 border border-emerald-400/30 p-2.5">
                  <div className="text-[10px] text-slate-400">סכום המסמך</div>
                  <div className="text-sm sm:text-base font-black text-emerald-300 font-mono mt-0.5">
                    ₪{Number(result.amountILS || 0).toLocaleString('he-IL')}
                  </div>
                </div>
              </div>

              {result.receiptSummaryHe && (
                <div className="rounded-xl bg-slate-900/70 border border-white/10 p-3 text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                  {result.receiptSummaryHe}
                </div>
              )}

              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'receipt_summary',
                      [
                        `${result.docTypeHe || 'קבלה'} ${result.docNumber ? `#${result.docNumber}` : ''}`.trim(),
                        result.clientNameHe ? `לקוח: ${result.clientNameHe}` : '',
                        typeof result.amountILS === 'number' ? `סכום: ₪${result.amountILS}` : '',
                        result.receiptSummaryHe || '',
                      ]
                        .filter(Boolean)
                        .join('\n')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/35 text-[11px] font-bold text-cyan-200 transition cursor-pointer"
                >
                  {copiedKey === 'receipt_summary' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>פרטי המסמך הועתקו!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>העתק סיכום מסמך</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SARIT 3: EXPENSES TRACKER */}
      {result.actionType === 'expenses_tracker' && (
        <div className="space-y-3">
          {result.expenses && result.expenses.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300">
                <Receipt className="w-3.5 h-3.5" />
                <span>הוצאות שנקלטו ({result.expenses.length}):</span>
              </div>
              <div className="space-y-2">
                {result.expenses.map((exp, idx) => (
                  <div
                    key={exp.id || idx}
                    className="rounded-xl bg-slate-950/75 border border-white/15 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs sm:text-sm font-black text-white truncate">
                          {exp.supplierName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-bold text-cyan-200">
                          {exp.categoryHe}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs font-black font-mono text-amber-200 shrink-0">
                        ₪{Number(exp.amountILS || 0).toLocaleString('he-IL')}
                      </span>
                    </div>
                    {exp.notesHe && (
                      <p className="text-[11px] text-slate-300 leading-snug">{exp.notesHe}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.taxTipsHe && result.taxTipsHe.length > 0 && (
            <div className="rounded-xl bg-slate-950/75 border border-amber-400/30 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-amber-300">
                <Lightbulb className="w-3.5 h-3.5" />
                <span>טיפים חכמים להכרה במס ומע״מ:</span>
              </div>
              <ul className="space-y-1.5">
                {result.taxTipsHe.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-slate-200 leading-snug">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* YONY 1: VISUAL UPGRADE / BRAND DNA */}
      {result.actionType === 'visual_upgrade' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-950/80 border border-cyan-400/35 p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300">
                <Palette className="w-3.5 h-3.5" />
                <span>תעודת זהות מותגית (Brand DNA)</span>
              </div>
              {result.brandNameHe && (
                <h4 className="text-base sm:text-lg font-black text-white">{result.brandNameHe}</h4>
              )}
              {result.taglineHe && (
                <p className="text-xs sm:text-sm font-bold text-amber-200 leading-snug">
                  “{result.taglineHe}”
                </p>
              )}
            </div>

            {result.palette && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-300">פלטת צבעי המותג:</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'primary', label: 'צבע ראשי', hex: result.palette.primaryHex },
                    { key: 'secondary', label: 'צבע משני', hex: result.palette.secondaryHex },
                    { key: 'accent', label: 'צבע הדגשה', hex: result.palette.accentHex },
                  ].map((swatch) => (
                    <button
                      key={swatch.key}
                      type="button"
                      onClick={() => handleCopy(`hex_${swatch.key}`, swatch.hex)}
                      title="לחץ להעתקת קוד צבע"
                      className="rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 p-2 text-right space-y-1.5 transition cursor-pointer"
                    >
                      <div
                        className="w-full h-10 rounded-lg border border-white/20 shadow-inner"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <div className="text-[10px] font-bold text-slate-300 truncate">
                        {swatch.label}
                      </div>
                      <div
                        dir="ltr"
                        className="text-[11px] font-mono font-bold text-cyan-200 flex items-center justify-between gap-1"
                      >
                        <span className="truncate">{swatch.hex}</span>
                        {copiedKey === `hex_${swatch.key}` ? (
                          <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {result.toneOfVoiceHe && (
              <div className="rounded-xl bg-slate-900/80 border border-white/10 px-3 py-2 space-y-0.5">
                <div className="text-[10px] font-bold text-cyan-300">טון דיבור ואווירה</div>
                <div className="text-xs text-slate-100 leading-relaxed">{result.toneOfVoiceHe}</div>
              </div>
            )}

            {result.keyMessagesHe && result.keyMessagesHe.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-emerald-300">מסרי מפתח ממירים:</div>
                <ul className="space-y-1.5">
                  {result.keyMessagesHe.map((msg, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-lg bg-slate-900/75 border border-white/10 px-3 py-2 text-xs text-slate-100 leading-snug"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                      <span>{msg}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <a
            href={brandStudioRoute}
            className="w-full py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-black text-xs inline-flex items-center justify-center gap-2 transition"
          >
            <Palette className="w-3.5 h-3.5" />
            <span>{displayPageTitleHe || 'פתח את סטודיו המותג'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* YONY 2: MARKET RESEARCH */}
      {result.actionType === 'market_research' && (
        <div className="space-y-3">
          {result.competitorsHe && result.competitorsHe.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300">
                <Target className="w-3.5 h-3.5" />
                <span>ניתוח מתחרים ופערי שוק ({result.competitorsHe.length}):</span>
              </div>
              <div className="space-y-2">
                {result.competitorsHe.map((comp, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-slate-950/75 border border-white/15 p-3 space-y-1.5"
                  >
                    <div className="text-xs sm:text-sm font-black text-white">{comp.name}</div>
                    <div className="text-[11px] text-slate-300 leading-snug">
                      <span className="font-bold text-emerald-300">חוזקה: </span>
                      <span>{comp.strength}</span>
                    </div>
                    <div className="text-[11px] text-slate-200 leading-snug">
                      <span className="font-bold text-amber-300">פער להזדמנות: </span>
                      <span>{comp.gap}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.differentiatorsHe && result.differentiatorsHe.length > 0 && (
            <div className="rounded-xl bg-slate-950/75 border border-cyan-400/25 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>נקודות בידול מומלצות:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.differentiatorsHe.map((diff, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[11px] font-bold text-cyan-100"
                  >
                    {diff}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.recommendedOffersHe && result.recommendedOffersHe.length > 0 && (
            <div className="rounded-xl bg-slate-950/75 border border-emerald-400/30 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>הצעות ערך וחבילות מומלצות:</span>
              </div>
              <ul className="space-y-1.5">
                {result.recommendedOffersHe.map((offer, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-xs text-slate-100 leading-snug"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{offer}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Guest Preview Activation CTA */}
      {result.mode === 'preview' && onActivateInOffice && (
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onActivateInOffice}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-l from-amber-400 via-amber-300 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(251,191,36,0.3)] transition cursor-pointer"
          >
            <span>הפעל ושמור נכסים אלו במשרד שלי ←</span>
          </button>
        </div>
      )}
    </div>
  );
};
