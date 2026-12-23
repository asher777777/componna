import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Loader2, Lock, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { useTenantScope } from '../../../core/tenant';
import { DEFAULT_FORMS_COLLECTION } from '../../KosForms/config/constants';
import { SMART_FORM_TEMPLATES } from '../../KosForms/config/formTemplates';
import { getSmartFormById } from '../../KosForms/services/formStorageService';
import { useFormRunnerState } from '../../KosForms/hooks/useFormRunnerState';
import { StepRenderer } from '../../KosForms/components/runner/StepRenderer';
import { resolveFinalPaymentAmount } from '../../KosForms/services/ticketCouponService';
import type { SmartFormDefinition } from '../../KosForms/types';
import { getPublishedWorker, subscribePublishedWorkers } from '../services/workerCatalogService';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export interface SaritPaymentLinkViewProps {
  formId: string;
}

export const SaritPaymentLinkView: React.FC<SaritPaymentLinkViewProps> = ({ formId }) => {
  const { db } = useSystemConnection();
  const { tenantId, getScopedCollectionPath } = useTenantScope();
  const location = useLocation();
  const [saritWorker, setSaritWorker] = useState<WorkerBundleDTO | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [loadedForm, setLoadedForm] = useState<SmartFormDefinition | null>(null);
  const [isLoadingForm, setIsLoadingForm] = useState<boolean>(true);

  const effectiveCollectionName = getScopedCollectionPath(DEFAULT_FORMS_COLLECTION);

  useEffect(() => {
    if (!db) return;
    let cancelled = false;

    const pickBestWorker = (list: WorkerBundleDTO[]) =>
      list.find((w) => w.workerId === 'sarit_accounting') ||
      list.find((w) => w.commercial?.agentId === 'accounting_agent') ||
      list[0] ||
      null;

    // Always load public Sarit bundle as guaranteed fallback for unauthenticated payment links
    getPublishedWorker(db, 'sarit_accounting', '_public')
      .then((pubWorker) => {
        if (!cancelled && pubWorker) {
          setSaritWorker((prev) => prev || pubWorker);
        }
      })
      .catch(() => {});

    const unsub = subscribePublishedWorkers(
      db,
      (list) => {
        const found = pickBestWorker(list);
        if (found) {
          setSaritWorker((prev) => {
            if (!prev) return found;
            const foundHasVideo = Boolean(found.segments?.some((s) => s.videoUrl));
            const prevHasVideo = Boolean(prev.segments?.some((s) => s.videoUrl));
            if (!foundHasVideo && prevHasVideo) return prev;
            return found;
          });
        }
      },
      () => {},
      tenantId || '_public'
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [db, tenantId]);

  useEffect(() => {
    let active = true;
    setIsLoadingForm(true);
    getSmartFormById(formId, undefined, effectiveCollectionName)
      .then((f) => {
        if (!active) return;
        setLoadedForm(
          f || SMART_FORM_TEMPLATES.find((t) => t.id === formId) || SMART_FORM_TEMPLATES[0] || null
        );
      })
      .catch(() => {
        if (!active) return;
        setLoadedForm(SMART_FORM_TEMPLATES[0] || null);
      })
      .finally(() => {
        if (active) setIsLoadingForm(false);
      });
    return () => {
      active = false;
    };
  }, [formId, effectiveCollectionName, tenantId]);

  const urlMeta = useMemo(() => {
    const params = new URLSearchParams(location.search || '');
    const amountRaw = params.get('amount')?.trim();
    const service = params.get('service')?.trim();
    const clientName = params.get('clientName')?.trim();
    const amountNum = amountRaw ? Number(amountRaw) : NaN;
    const amountValue = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0;
    const amountLabel =
      amountValue > 0 ? `₪${amountValue.toLocaleString('he-IL')}` : amountRaw || '';
    return { amountLabel, amountValue, service, clientName };
  }, [location.search]);

  const normalizedForm = useMemo<SmartFormDefinition | null>(() => {
    if (!loadedForm) return null;
    const rawFields: any[] = Array.isArray((loadedForm as any).fields)
      ? (loadedForm as any).fields
      : [];
    const baseSteps =
      Array.isArray(loadedForm.steps) && loadedForm.steps.length > 0
        ? [...loadedForm.steps]
        : rawFields.map((f: any, idx: number) => ({
            id: f.id || `field_${idx}`,
            fieldType:
              f.type === 'tel'
                ? ('phone' as const)
                : f.type === 'email'
                ? ('email' as const)
                : ('text' as const),
            mappingKey: f.name || f.id,
            title: f.label || f.name || `שלב ${idx + 1}`,
            placeholder: f.placeholder || f.label || '',
            required: Boolean(f.required),
            order: idx,
            iconName: f.type === 'tel' ? 'Phone' : f.type === 'email' ? 'Mail' : 'User',
          }));

    // Lock amount when fixed amount is already supplied in URL or payment form
    const resolvedFixedAmount =
      urlMeta.amountValue > 0
        ? urlMeta.amountValue
        : Number((loadedForm as any).amountILS) || 0;
    const filteredSteps =
      resolvedFixedAmount > 0
        ? baseSteps.filter((s) => {
            const keyStr = `${s.id || ''} ${s.mappingKey || ''} ${s.title || ''}`.toLowerCase();
            return s.fieldType === 'payment' || (!keyStr.includes('amount') && !keyStr.includes('סכום'));
          })
        : baseSteps;

    const hasPaymentStep = filteredSteps.some((s) => s.fieldType === 'payment');
    if (!hasPaymentStep) {
      const resolvedAmt = resolvedFixedAmount > 0 ? resolvedFixedAmount : 100;
      filteredSteps.push({
        id: 'field_payment',
        fieldType: 'payment',
        title: urlMeta.service || loadedForm.title || 'השלמת תשלום',
        defaultValue: resolvedAmt,
        paymentDocumentType: 320,
        required: true,
        order: filteredSteps.length,
        iconName: 'CreditCard',
      } as any);
    }

    return {
      ...loadedForm,
      steps: filteredSteps,
    };
  }, [loadedForm, urlMeta.amountValue, urlMeta.service]);

  const bgUrl = saritWorker?.media?.officeBackgroundUrl || '';
  const avatarUrl = saritWorker?.media?.avatarImageUrl || '';
  const workerName = saritWorker?.identity?.nameHe || 'שרית';
  const waitingVideoUrl = useMemo(() => {
    if (!saritWorker?.segments?.length) return '';
    const waitingSeg =
      saritWorker.segments.find(
        (s) =>
          s.segmentId === 'seg_waiting_loop' ||
          s.sceneRole === 'waiting_loop' ||
          (s.videoUrl && s.videoUrl.includes('waiting_loop'))
      ) || null;
    if (waitingSeg?.videoUrl) return waitingSeg.videoUrl;
    const introSeg =
      saritWorker.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
      saritWorker.segments.find((s) => Boolean(s.videoUrl));
    return introSeg?.videoUrl || '';
  }, [saritWorker]);

  return (
    <div
      dir="rtl"
      className="relative min-h-[100dvh] w-full overflow-hidden flex items-center justify-center bg-black text-white"
      style={{ fontFamily: 'Heebo, sans-serif' }}
    >
      {/* Ambient Blurred Office Backdrop on Desktop Sides */}
      {(bgUrl || avatarUrl) && (
        <img
          src={bgUrl || avatarUrl}
          alt=""
          className="fixed inset-0 w-full h-full object-cover blur-2xl opacity-45 scale-110 pointer-events-none"
        />
      )}

      {/* 9:16 Live Office Stage */}
      <div className="relative z-10 w-full h-[100dvh] md:w-auto md:aspect-[9/16] md:border-x md:border-emerald-400/25 bg-black flex flex-col justify-between overflow-hidden shadow-2xl">
        {/* Sarit Nodding & Waiting Video */}
        <div className="absolute inset-0 z-0 pointer-events-none">
          {waitingVideoUrl && !videoFailed ? (
            <video
              key={waitingVideoUrl}
              src={waitingVideoUrl}
              poster={bgUrl || avatarUrl || undefined}
              preload="auto"
              autoPlay
              loop
              playsInline
              muted
              onError={() => setVideoFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : bgUrl || avatarUrl ? (
            <img
              src={bgUrl || avatarUrl}
              alt="משרד שרית"
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.22),rgba(15,23,42,0.96)_65%)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/85" />
        </div>

        {/* Clean Single-Line Top Office Capsule */}
        <header className="relative z-10 w-full flex justify-center pt-3.5 sm:pt-5 px-3 shrink-0">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-2xl border border-amber-300/35 shadow-[0_12px_36px_rgba(0,0,0,0.45)] max-w-full overflow-hidden">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={workerName}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover ring-2 ring-emerald-400/70 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-emerald-300" />
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs font-extrabold text-white min-w-0 truncate">
              <span className="shrink-0">{workerName}</span>
              <span className="text-amber-300/70 shrink-0">•</span>
              <span className="truncate">
                {urlMeta.clientName ? `שלום ${urlMeta.clientName}` : 'משרד הנהלת חשבונות'}
              </span>
            </div>

            {urlMeta.amountLabel && (
              <div className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[11px] font-black">
                <Lock className="w-3 h-3" />
                <span>{urlMeta.amountLabel}</span>
              </div>
            )}
          </div>
        </header>

        {/* Open Center Stage — Top ~60% kept completely clear so Sarit is the hero */}
        <div className="flex-1" />

        {/* Integral Bottom Office Flow (~35% height): Explanation + Step Chips + Text Capsule */}
        <div className="relative z-10 w-full px-3 pb-3 sm:px-4 sm:pb-4 flex flex-col gap-2 shrink-0">
          {isLoadingForm || !normalizedForm ? (
            <div className="rounded-full bg-slate-950/85 backdrop-blur-2xl border border-amber-300/35 px-4 py-2.5 flex items-center justify-center gap-2 text-white shadow-xl">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span className="text-xs font-bold">טוען פרטי תשלום...</span>
            </div>
          ) : (
            <SaritNaturalPaymentDock
              form={normalizedForm}
              collectionName={effectiveCollectionName}
              tenantId={tenantId || '_master'}
              workerName={workerName}
              urlMeta={urlMeta}
            />
          )}

          <footer className="w-full flex justify-center">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300/90 drop-shadow">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>תשלום מאובטח • הפקת קבלה אוטומטית ממשרד {workerName}</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};

interface SaritNaturalPaymentDockProps {
  form: SmartFormDefinition;
  collectionName: string;
  tenantId: string;
  workerName: string;
  urlMeta: {
    amountLabel: string;
    amountValue: number;
    service?: string;
    clientName?: string;
  };
}

const SaritNaturalPaymentDock: React.FC<SaritNaturalPaymentDockProps> = ({
  form,
  collectionName,
  tenantId,
  workerName,
  urlMeta,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prefilledNameRef = useRef(false);
  const notifiedPaymentRef = useRef(false);

  const {
    currentStepIndex,
    currentStep,
    isLastStep,
    answers,
    currentAnswer,
    validationError,
    isSubmitting,
    isCompleted,
    submissionId,
    setStepAnswer,
    handleNext,
    setCurrentStepIndex,
  } = useFormRunnerState({
    form,
    collectionName,
    onComplete: (finalAnswers, subId) => {
      if (notifiedPaymentRef.current) return;
      notifiedPaymentRef.current = true;
      const clientName =
        String(finalAnswers.fullName || finalAnswers.field_full_name || urlMeta.clientName || 'לקוח').trim();
      const phone = String(finalAnswers.phone || finalAnswers.field_phone || '').trim();
      const email = String(finalAnswers.email || finalAnswers.field_email || '').trim();
      const paymentRef = String(finalAnswers.field_payment || subId || '').trim();
      const amountILS =
        urlMeta.amountValue > 0
          ? urlMeta.amountValue
          : Number((form as any).amountILS || form.steps?.find((s) => s.fieldType === 'payment')?.defaultValue) || 0;
      const serviceTitle = urlMeta.service || form.title || 'תשלום';

      fetch('/api/notify-sarit-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          formId: form.id,
          submissionId: subId,
          clientName,
          phone,
          email,
          amountILS,
          serviceTitle,
          paymentRef,
        }),
      }).catch((err) => console.warn('[SaritPaymentLinkView] notify-sarit-payment failed:', err));
    },
  });

  const visibleSteps = useMemo(
    () => (form.steps || []).filter((s) => (s.fieldType || (s as any).type) !== 'hidden'),
    [form.steps]
  );

  // Pre-fill clientName from URL and advance past name step if more steps exist
  useEffect(() => {
    if (prefilledNameRef.current || !urlMeta.clientName || !currentStep) return;
    const stepLabel = `${currentStep.title || (currentStep as any).label || ''} ${currentStep.id || ''}`.toLowerCase();
    if ((stepLabel.includes('שם') || stepLabel.includes('name')) && !currentAnswer) {
      prefilledNameRef.current = true;
      setStepAnswer(urlMeta.clientName);
      if (visibleSteps.length > 1 && currentStepIndex === 0) {
        setTimeout(() => setCurrentStepIndex(1), 0);
      }
    }
  }, [urlMeta.clientName, currentStep, currentAnswer, setStepAnswer, visibleSteps.length, currentStepIndex, setCurrentStepIndex]);

  const officeTheme = useMemo(
    () => ({
      ...(form.theme || {}),
      stylePreset: 'standard' as const,
      cardBackground: 'rgba(255, 255, 255, 0.92)',
      textColor: '#0F172A',
      primaryColor: '#0F172A',
      accentColor: '#10B981',
      backgroundType: 'color' as const,
      backgroundImageUrl: '',
      displayMode: 'single_field_focus' as const,
    }),
    [form.theme]
  );

  if (isCompleted) {
    const payerName =
      String(answers.fullName || answers.field_full_name || urlMeta.clientName || '').trim();
    const payerPhone = String(answers.phone || answers.field_phone || '').trim();
    const refCode = String(submissionId || '').slice(-6);
    return (
      <div className="rounded-2xl bg-slate-950/85 backdrop-blur-2xl border border-emerald-400/45 shadow-2xl p-4 text-white flex flex-col gap-2.5 text-center">
        <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="text-base font-black text-white">
          התשלום עבר בהצלחה{urlMeta.amountLabel ? ` (${urlMeta.amountLabel})` : ''}!
        </h3>
        <p className="text-xs text-slate-200 leading-relaxed">
          {payerName ? `תודה ${payerName}! ` : 'תודה רבה! '}
          {payerPhone
            ? `הקבלה המקורית תישלח אליך לוואטסאפ (${payerPhone}) בדקות הקרובות.`
            : 'הקבלה המקורית הופקה ותישלח אליך בהקדם.'}
        </p>
        <div className="text-[11px] font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-400/35 rounded-xl px-3 py-1.5 whitespace-nowrap">
          עדכון נשלח למשרד {workerName} • אסמכתא <span dir="ltr">#{refCode}</span>
        </div>
      </div>
    );
  }

  if (!currentStep) return null;

  const stepKind = String(currentStep.fieldType || (currentStep as any).type || 'text').toLowerCase();
  const stepTitle = currentStep.title || (currentStep as any).label || '';

  const isPaidPaymentStep =
    stepKind === 'payment' &&
    (() => {
      const { isFreeByCoupon, finalAmount } = resolveFinalPaymentAmount(
        answers,
        Number(currentStep.defaultValue) || 100,
        currentStep,
        form.steps
      );
      return !isFreeByCoupon && finalAmount > 0;
    })();

  const isSimpleTextInputStep = [
    'text',
    'short_text',
    'long_text',
    'email',
    'phone',
    'tel',
    'number',
    'url',
  ].includes(stepKind);

  const serviceDesc = urlMeta.service || form.title || 'השירות';
  const amountText = urlMeta.amountLabel ? ` בסך ${urlMeta.amountLabel}` : '';

  const getNaturalQuestion = () => {
    const t = `${stepTitle} ${stepKind}`.toLowerCase();
    if (stepKind === 'payment') return 'הכל מוכן — אפשר להשלים את התשלום למטה.';
    if (t.includes('טלפון') || t.includes('phone') || t.includes('tel')) {
      return 'מה מספר הטלפון שלך לשליחת הקבלה?';
    }
    if (t.includes('מייל') || t.includes('email')) {
      return 'לאיזה מייל לשלוח עותק? (אפשר גם לדלג)';
    }
    if (t.includes('שם') || t.includes('name')) {
      return 'מה השם המלא שיופיע על הקבלה?';
    }
    return stepTitle || 'מלא את הפרט הבא';
  };

  const inputType =
    stepKind === 'email'
      ? 'email'
      : stepKind === 'phone' || stepKind === 'tel'
      ? 'tel'
      : stepKind === 'number'
      ? 'number'
      : 'text';

  return (
    <div className="flex flex-col gap-2 w-full">
      {/* Compact Natural Explanation Strip (2 lines max, zero redundancy) */}
      <div className="rounded-2xl bg-slate-950/75 backdrop-blur-xl border border-white/15 px-3.5 py-2 shadow-lg">
        <div className="flex items-start gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
          <p className="text-xs leading-relaxed text-slate-100">
            <span className="font-bold text-emerald-300">{workerName}: </span>
            הכנתי עבורך תשלום מאובטח{amountText} עבור <strong className="text-white">{serviceDesc}</strong>.{' '}
            <span className="text-amber-200 font-semibold">{getNaturalQuestion()}</span>
          </p>
        </div>
      </div>

      {/* Slim Frosted Step Chips */}
      {visibleSteps.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {visibleSteps.map((s, idx) => {
            const sKind = String(s.fieldType || (s as any).type || '').toLowerCase();
            const label = sKind === 'payment' ? 'תשלום' : (s.title || (s as any).label || `שלב ${idx + 1}`);
            const val = answers[s.mappingKey || s.id];
            const isFilled = val !== undefined && val !== null && String(val).trim() !== '';
            const isActive = idx === currentStepIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setCurrentStepIndex(idx)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold backdrop-blur-xl border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white/95 text-slate-900 border-emerald-400 shadow-md'
                    : isFilled
                    ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400/40'
                    : 'bg-slate-950/70 text-slate-300 border-white/15 hover:bg-slate-900/85'
                }`}
              >
                {isFilled && !isActive && <Check className="w-3 h-3 text-emerald-300" />}
                <span>{isFilled && !isActive ? String(val) : label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Validation Error Pill */}
      {validationError && (
        <div className="px-3.5 py-1.5 rounded-full bg-rose-950/90 border border-rose-400/50 text-rose-100 text-xs font-semibold text-center">
          {validationError}
        </div>
      )}

      {/* Payment Step or Complex Step vs Signature Dark Text Capsule */}
      {!isSimpleTextInputStep ? (
        <div className="rounded-2xl bg-white/92 backdrop-blur-2xl border border-emerald-400/50 p-3 text-slate-900 shadow-2xl max-h-[38dvh] overflow-y-auto">
          <StepRenderer
            key={currentStep.id}
            step={currentStep}
            form={form}
            value={currentAnswer}
            onChange={setStepAnswer}
            onEnter={handleNext}
            theme={officeTheme}
            validationError={validationError}
            allAnswers={answers}
            autoFocus={false}
          />
          {!isPaidPaymentStep && (
            <div className="flex justify-end pt-2 mt-2 border-t border-slate-900/10">
              <button
                type="button"
                onClick={handleNext}
                disabled={isSubmitting}
                className="px-5 py-2 rounded-full bg-slate-900 text-white text-xs font-extrabold cursor-pointer"
              >
                {isLastStep ? 'אישור ושליחה' : 'המשך'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleNext();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-full bg-slate-950/90 backdrop-blur-2xl border border-amber-300/35 shadow-[0_12px_36px_rgba(0,0,0,0.5)]"
        >
          <input
            ref={inputRef}
            type={inputType}
            value={currentAnswer ?? ''}
            onChange={(e) => setStepAnswer(e.target.value)}
            placeholder={
              currentStep.placeholder ||
              `הקלד ${stepTitle || 'כאן'}...`
            }
            dir="rtl"
            autoFocus
            className="flex-1 bg-transparent text-white placeholder:text-slate-400 text-sm px-2 py-1 !outline-none focus:!outline-none focus:ring-0 border-0 min-w-0"
          />

          {!currentStep.required && (
            <button
              type="button"
              onClick={handleNext}
              className="shrink-0 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
            >
              דלג
            </button>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            aria-label={isLastStep ? 'אישור ושליחה' : 'הבא'}
            className="shrink-0 w-9 h-9 rounded-full bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-200 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4 rotate-180" />
            )}
          </button>
        </form>
      )}
    </div>
  );
};
