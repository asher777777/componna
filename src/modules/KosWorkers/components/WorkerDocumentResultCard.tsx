import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  generateWorkerReportPdf,
  type GenerateWorkerReportPdfResponse,
} from '../api/kosWorkersApi';
import type { WorkerLiveExecutionResult } from '../services/workerLiveActionExecutor';
import type { KobyActionExecutionResult } from '../services/kobyActionExecutor';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerDocumentResultCardProps {
  tenantId: string;
  worker: WorkerBundleDTO;
  titleHe: string;
  summaryHe: string;
  markdownBody: string;
  clientName?: string;
  recipientPhone?: string;
  primaryUrl?: string;
  primaryUrlLabel?: string;
  isPreview?: boolean;
  onActivateInOffice?: () => void;
  onReset: () => void;
}

function cleanLine(s: string): string {
  return String(s || '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^[-*_]{3,}$/gm, '')
    .trim();
}

export function buildMarkdownFromLiveResult(res: WorkerLiveExecutionResult): string {
  const parts: string[] = [];
  if (res.summaryHe) parts.push(res.summaryHe);
  if (res.createdAssets?.length) {
    parts.push('### נכסים שנוצרו במשרד');
    for (const a of res.createdAssets) {
      parts.push(`- ${a.labelHe}${a.detailHe ? `: ${a.detailHe}` : ''}`);
    }
  }
  if (res.competitorsHe?.length) {
    parts.push('### ניתוח מתחרים והזדמנויות');
    for (const c of res.competitorsHe) {
      parts.push(`**${c.name}**\n- חוזקה: ${c.strength}\n- הזדמנות: ${c.gap}`);
    }
  }
  if (res.differentiatorsHe?.length) {
    parts.push('### נקודות בידול מומלצות');
    for (const d of res.differentiatorsHe) parts.push(`- ${d}`);
  }
  if (res.recommendedOffersHe?.length) {
    parts.push('### הצעות ערך מומלצות');
    for (const o of res.recommendedOffersHe) parts.push(`- ${o}`);
  }
  if (res.expenses?.length) {
    parts.push('### הוצאות שתועדו');
    for (const e of res.expenses) {
      parts.push(`- ${e.supplierName} (${e.categoryHe}): ₪${e.amountILS}`);
    }
  }
  if (res.taxTipsHe?.length) {
    parts.push('### המלצות והנחיות');
    for (const t of res.taxTipsHe) parts.push(`- ${t}`);
  }
  if (res.paymentMessageHe) {
    parts.push(`### הודעת תשלום\n${res.paymentMessageHe}`);
  }
  if (res.receiptSummaryHe) {
    parts.push(`### פרטי מסמך חשבונאי\n${res.receiptSummaryHe}`);
  }
  if (res.keyMessagesHe?.length) {
    parts.push('### מסרי מותג מרכזיים');
    for (const m of res.keyMessagesHe) parts.push(`- ${m}`);
  }
  return parts.join('\n\n');
}

export function buildMarkdownFromKobyResult(res: KobyActionExecutionResult): string {
  const parts: string[] = [];
  if (res.summaryHe) parts.push(res.summaryHe);
  if (res.formUrl) {
    const formLines = [
      res.formTitleHe ? `כותרת הטופס: ${res.formTitleHe}` : '',
      res.formDescriptionHe ? `תיאור: ${res.formDescriptionHe}` : '',
      `קישור ישיר לטופס הפעיל: ${res.formUrl}`,
    ].filter(Boolean);
    parts.push(`### טופס לידים פעיל\n${formLines.map((l) => `- ${l}`).join('\n')}`);
  }
  if (res.formFields?.length) {
    parts.push(
      `### שדות קליטה וסינון בטופס (${res.formFields.length})\n${res.formFields
        .map((f) => {
          const req = f.required ? 'חובה' : 'רשות';
          const opts = f.options?.length ? ` · אפשרויות: ${f.options.join(', ')}` : '';
          return `- ${f.label} (${req})${opts}`;
        })
        .join('\n')}`
    );
  }
  if (res.createdAssets?.length) {
    parts.push('### נכסים שנוצרו במשרד');
    for (const a of res.createdAssets) {
      const urlSuffix = a.liveUrl ? ` · קישור: ${a.liveUrl}` : '';
      parts.push(`- ${a.labelHe}${a.detailHe ? `: ${a.detailHe}` : ''}${urlSuffix}`);
    }
  }
  if (res.triggerKeyword || res.waMeTestUrl) {
    const botMeta = [
      res.triggerKeyword ? `מילת טריגר: ${res.triggerKeyword}` : '',
      res.waMeTestUrl ? `קישור לבדיקה בוואטסאפ: ${res.waMeTestUrl}` : '',
    ].filter(Boolean);
    parts.push(`### הפעלת הבוט בוואטסאפ\n${botMeta.map((l) => `- ${l}`).join('\n')}`);
  }
  if (res.welcomeMessage) {
    parts.push(`### הודעת פתיחה בוואטסאפ\n${res.welcomeMessage}`);
  }
  if (res.botButtons?.length) {
    parts.push('### כפתורים ותגובות אוטומטיות');
    for (const b of res.botButtons) {
      parts.push(`- ${b.buttonText || b.title}: ${b.replyText}`);
    }
  }
  if (res.pipelineStagesHe?.length) {
    parts.push(`### שלבי פייפליין\n${res.pipelineStagesHe.map((s) => `- ${s}`).join('\n')}`);
  }
  if (res.autoReplyHe) {
    parts.push(`### הודעת מענה אוטומטית לליד\n${res.autoReplyHe}`);
  }
  if (res.groups?.length && !res.createdAssets?.some((a) => a.kind === 'crm_group')) {
    parts.push('### קבוצות וקהילות');
    for (const g of res.groups) {
      parts.push(`- ${g.name}${g.description ? `: ${g.description}` : ''}`);
    }
  }
  if (res.broadcastTemplates?.length) {
    parts.push('### תבניות שידור ושימור');
    for (const t of res.broadcastTemplates) {
      parts.push(`- ${t.titleHe}: ${t.messageHe}`);
    }
  }
  return parts.join('\n\n');
}

/**
 * Universal, face-safe Document Delivery Card for ALL KosWorkers (Sarit, Koby, Yony & future workers).
 * Displays a compact summary, generates a branded PDF saved to KosCloud, and enables 1-click WhatsApp delivery.
 */
export const WorkerDocumentResultCard: React.FC<WorkerDocumentResultCardProps> = ({
  tenantId,
  worker,
  titleHe,
  summaryHe,
  markdownBody,
  clientName,
  recipientPhone,
  primaryUrl,
  primaryUrlLabel,
  isPreview = false,
  onActivateInOffice,
  onReset,
}) => {
  const [pdfExporting, setPdfExporting] = useState(false);
  const [exportedPdf, setExportedPdf] = useState<GenerateWorkerReportPdfResponse | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const cleanSummary = cleanLine(summaryHe).slice(0, 180);
  const cleanDetails = cleanLine(markdownBody);

  const handleGeneratePdf = async (sendWhatsApp: boolean) => {
    if (pdfExporting) return;
    setPdfExporting(true);
    setExportError(null);
    try {
      const res = await generateWorkerReportPdf({
        tenantId,
        workerId: worker.workerId,
        workerNameHe: worker.identity.nameHe,
        workerRoleHe: worker.identity.roleTitleHe,
        clientName: clientName || tenantId,
        titleHe,
        markdownContent: markdownBody || summaryHe,
        accentHex: worker.theme?.accentHex || '#fbbf24',
        recipientPhone: recipientPhone || undefined,
        sendWhatsApp,
      });
      setExportedPdf(res);
    } catch (err: any) {
      setExportError(err?.message || 'לא ניתן להפיק את מסמך ה-PDF כרגע.');
    } finally {
      setPdfExporting(false);
    }
  };

  const whatsappShareHref = `https://wa.me/${
    recipientPhone ? recipientPhone.replace(/\D/g, '').replace(/^0/, '972') : ''
  }?text=${encodeURIComponent(
    `${titleHe} — מאת ${worker.identity.nameHe}:\n${exportedPdf?.pdfUrl || cleanSummary}`
  )}`;

  return (
    <div
      dir="rtl"
      className="rounded-2xl bg-[#060e1a]/95 border border-amber-300/35 p-3.5 space-y-2.5 shadow-[0_20px_55px_rgba(0,0,0,0.8)] backdrop-blur-xl"
    >
      {/* Compact Header (Never Covers Worker's Face) */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          <span>{isPreview ? 'מוכן לתצוגה והפקה' : 'המסמך מוכן על השולחן'}</span>
        </span>
        <div className="flex items-center gap-2.5">
          {cleanDetails && (
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              {showDetails ? 'הסתר פירוט' : 'קרא פירוט'}
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-200 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>חדש</span>
          </button>
        </div>
      </div>

      {/* 2-Line Executive Summary */}
      {cleanSummary && (
        <p className="text-xs text-slate-200 leading-relaxed line-clamp-2">{cleanSummary}</p>
      )}

      {/* Optional Expandable Clean Details */}
      {showDetails && cleanDetails && (
        <div className="max-h-36 overflow-y-auto rounded-xl bg-black/40 border border-white/10 p-2.5 text-[11px] text-slate-200 leading-relaxed whitespace-pre-line">
          {cleanDetails}
        </div>
      )}

      {/* Branded PDF + KosCloud + WhatsApp Document Bar */}
      <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate">{titleHe}.pdf</div>
            <div className="text-[10px] text-slate-400">
              {exportedPdf
                ? `נשמר ב-KosCloud (${exportedPdf.pageCount} עמ׳)`
                : 'ייצוא PDF ושמירה אוטומטית ב-KosCloud'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!exportedPdf ? (
            <button
              type="button"
              disabled={pdfExporting}
              onClick={() => void handleGeneratePdf(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs transition cursor-pointer"
            >
              {pdfExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{pdfExporting ? 'מפיק PDF...' : 'הפק ושמור ב-KosCloud'}</span>
            </button>
          ) : (
            <>
              <a
                href={exportedPdf.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>פתח PDF</span>
              </a>
              {recipientPhone ? (
                <button
                  type="button"
                  disabled={pdfExporting}
                  onClick={() => void handleGeneratePdf(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold text-xs transition cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{exportedPdf.whatsappSent ? 'נשלח לוואטסאפ ✓' : 'שלח לוואטסאפ'}</span>
                </button>
              ) : (
                <a
                  href={whatsappShareHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold text-xs transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>שתף בוואטסאפ</span>
                </a>
              )}
            </>
          )}
        </div>
      </div>

      {exportError && (
        <div className="text-[11px] text-rose-300 font-semibold">{exportError}</div>
      )}

      {/* Optional Primary Live Link or Guest Activation */}
      {(primaryUrl || (isPreview && onActivateInOffice)) && (
        <div className="flex flex-wrap items-center gap-2">
          {primaryUrl && (
            <a
              href={primaryUrl}
              target="_blank"
              rel="noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-extrabold text-white transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-cyan-300" />
              <span>{primaryUrlLabel || 'פתח נכס חי'}</span>
            </a>
          )}
          {isPreview && onActivateInOffice && (
            <button
              type="button"
              onClick={onActivateInOffice}
              className="flex-1 py-2 px-3 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/45 text-amber-200 font-extrabold text-xs transition cursor-pointer"
            >
              הפעל ושמור במשרד ←
            </button>
          )}
        </div>
      )}
    </div>
  );
};
