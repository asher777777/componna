import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Eye,
  GitBranch,
  Layers,
  MessageCircle,
  Radio,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import type { KobyActionExecutionResult } from '../services/kobyActionExecutor';

export interface KobyLiveAssetCardProps {
  result: KobyActionExecutionResult;
  displayRoute?: string;
  displayPageTitleHe?: string;
  onReset: () => void;
  onActivateInOffice?: () => void;
}

export const KobyLiveAssetCard: React.FC<KobyLiveAssetCardProps> = ({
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
  const crmRoute = displayRoute || '/crm-groups';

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

      {/* ACTION 1: WHATSAPP AUTOMATION BLUEPRINT */}
      {result.actionType === 'whatsapp_automation' && (
        <div className="space-y-3">
          {result.triggerKeyword && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-xs font-extrabold text-emerald-200">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-300" />
                <span>מילת טריגר: {result.triggerKeyword}</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'wa_trigger_welcome',
                    [
                      result.triggerKeyword ? `מילת טריגר: ${result.triggerKeyword}` : '',
                      result.welcomeMessage || '',
                    ]
                      .filter(Boolean)
                      .join('\n\n')
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/35 text-[11px] font-bold text-cyan-200 transition cursor-pointer"
              >
                {copiedKey === 'wa_trigger_welcome' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>הועתק!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק טריגר ופתיחה</span>
                  </>
                )}
              </button>
            </div>
          )}

          {result.welcomeMessage && (
            <div className="rounded-2xl rounded-tr-sm bg-[#0b3b2c]/90 border border-emerald-400/35 p-3.5 space-y-1 shadow-inner">
              <div className="text-[10px] font-bold text-emerald-300/90">
                הודעת פתיחה אוטומטית בוואטסאפ
              </div>
              <div className="text-xs sm:text-sm text-emerald-50 leading-relaxed whitespace-pre-line">
                {result.welcomeMessage}
              </div>
            </div>
          )}

          {result.botButtons && result.botButtons.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold text-cyan-300">
                כפתורי תפריט ותגובות אוטומטיות ({result.botButtons.length}):
              </div>
              <div className="space-y-2">
                {result.botButtons.map((btn, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-slate-950/75 border border-cyan-400/25 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-black text-emerald-200">
                        <span>{btn.buttonText || btn.title}</span>
                      </span>
                      {btn.title && btn.buttonText && btn.title !== btn.buttonText && (
                        <span className="text-[10px] font-semibold text-slate-400 truncate">
                          {btn.title}
                        </span>
                      )}
                    </div>
                    {btn.replyText && (
                      <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed whitespace-pre-line pr-1">
                        {btn.replyText}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {result.waMeTestUrl && (
              <a
                href={result.waMeTestUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>נסה את הבוט עכשיו בוואטסאפ</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {!result.triggerKeyword && result.welcomeMessage && (
              <button
                type="button"
                onClick={() => handleCopy('wa_welcome_only', result.welcomeMessage || '')}
                className="py-2.5 px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/35 text-cyan-200 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                {copiedKey === 'wa_welcome_only' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>הועתק!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>העתק הודעת פתיחה</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ACTION 2: CRM PIPELINE & LEAD FORM BLUEPRINT */}
      {result.actionType === 'crm_pipeline' && (
        <div className="space-y-3">
          {(result.formTitleHe || (result.formFields && result.formFields.length > 0)) && (
            <div className="rounded-xl bg-slate-950/75 border border-cyan-400/30 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black text-cyan-200">
                <ClipboardList className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>{result.formTitleHe || 'טופס קליטת לידים אוטומטי'}</span>
              </div>
              {result.formFields && result.formFields.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {result.formFields.map((field, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/15 text-[11px] font-semibold text-slate-100"
                    >
                      <span>{field.label}</span>
                      {field.required && <span className="text-amber-300 font-black">*</span>}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {result.pipelineStagesHe && result.pipelineStagesHe.length > 0 && (
            <div className="rounded-xl bg-slate-950/75 border border-emerald-400/25 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
                <GitBranch className="w-3.5 h-3.5" />
                <span>שלבי משפך ה-CRM:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {result.pipelineStagesHe.map((stage, idx) => (
                  <React.Fragment key={idx}>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold text-emerald-100">
                      <span className="text-emerald-300 font-mono text-[10px]">{idx + 1}.</span>
                      <span>{stage}</span>
                    </span>
                    {idx < result.pipelineStagesHe!.length - 1 && (
                      <ArrowLeft className="w-3 h-3 text-slate-500 shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {result.formUrl && (
              <>
                <a
                  href={result.formUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 shadow-lg transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>פתח את טופס הלידים החי</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy('crm_form_url', result.formUrl || '')}
                  className="py-2.5 px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/35 text-cyan-200 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  {copiedKey === 'crm_form_url' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>הקישור הועתק!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>העתק קישור לטופס</span>
                    </>
                  )}
                </button>
              </>
            )}
            <a
              href={crmRoute}
              className="py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{displayPageTitleHe || 'פתח את מרכז ה-CRM והקבוצות'}</span>
            </a>
          </div>
        </div>
      )}

      {/* ACTION 3: COMMUNITY HUB BLUEPRINT */}
      {result.actionType === 'community_hub' && (
        <div className="space-y-3">
          {result.groups && result.groups.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300">
                <Users className="w-3.5 h-3.5" />
                <span>קבוצות קהילה ({result.groups.length}):</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {result.groups.map((grp, idx) => (
                  <div
                    key={grp.id || idx}
                    className="rounded-xl bg-slate-950/75 border border-white/15 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: grp.color || '#22d3ee' }}
                        />
                        <span className="text-xs font-black text-white truncate">{grp.name}</span>
                      </div>
                      {grp.category && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-bold text-cyan-200">
                          {grp.category === 'community'
                            ? 'קהילה'
                            : grp.category === 'group'
                              ? 'קבוצת CRM'
                              : grp.category}
                        </span>
                      )}
                    </div>
                    {grp.description && (
                      <p className="text-[11px] text-slate-300 leading-snug pr-4">
                        {grp.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.broadcastTemplates && result.broadcastTemplates.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
                <Radio className="w-3.5 h-3.5" />
                <span>תבניות שידור מוכנות ({result.broadcastTemplates.length}):</span>
              </div>
              <div className="space-y-2">
                {result.broadcastTemplates.map((tpl, idx) => {
                  const tplKey = `tpl_${tpl.id || idx}`;
                  return (
                    <div
                      key={tplKey}
                      className="rounded-xl bg-slate-950/75 border border-emerald-400/25 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-white">{tpl.titleHe}</span>
                        {tpl.timingHe && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                            {tpl.timingHe}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                        {tpl.messageHe}
                      </p>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleCopy(tplKey, tpl.messageHe)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/30 text-[11px] font-bold text-cyan-200 transition cursor-pointer"
                        >
                          {copiedKey === tplKey ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>הועתק!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>העתק הודעה</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-1">
            <a
              href={crmRoute}
              className="w-full py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-black text-xs inline-flex items-center justify-center gap-2 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>פתח את הקבוצות ב-CRM</span>
            </a>
          </div>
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
