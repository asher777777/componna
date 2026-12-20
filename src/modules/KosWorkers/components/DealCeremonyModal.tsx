import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Loader2,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { executeKesherWalletTopup, executePurchaseWithContract } from '../api/kosWorkersApi';
import type { DealCeremonySelection } from '../types/kosWorkers.types';

export interface DealCeremonyModalProps {
  isOpen: boolean;
  tenantId: string;
  clientName: string;
  ownerPhone: string;
  fullDomain: string;
  currentBalanceILS: number;
  selection: DealCeremonySelection | null;
  onClose: () => void;
  onSuccess: () => void;
}

/**
 * 100% Fullscreen Digital Closing Ceremony Modal (Cashwan Branding):
 * - Displays purchase highlights, start time, and refund/complaint charter
 * - Captures client's handwritten digital signature on Canvas
 * - Supports paying from Office Wallet OR Kesher Credit Card Topup
 * - Server generates signed 2-page PDF on KOSUN letterhead & sends to WhatsApp
 */
export const DealCeremonyModal: React.FC<DealCeremonyModalProps> = ({
  isOpen,
  tenantId,
  clientName,
  ownerPhone,
  fullDomain,
  currentBalanceILS,
  selection,
  onClose,
  onSuccess,
}) => {
  const [ceremonyStep, setCeremonyStep] = useState<1 | 2>(1);
  const [paymentMode, setPaymentMode] = useState<'wallet' | 'kesher'>(() => {
    if (selection?.kind === 'wallet_topup') return 'kesher';
    return currentBalanceILS >= (selection?.amountILS || 0) ? 'wallet' : 'kesher';
  });
  const [whatsappPhone, setWhatsappPhone] = useState(ownerPhone || '');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolderId, setCardHolderId] = useState('');
  const [topupAmount, setTopupAmount] = useState<number>(selection?.amountILS || 249);
  const [acceptedCharter, setAcceptedCharter] = useState(true);
  const [hasSigned, setHasSigned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedContract, setSignedContract] = useState<{
    contractId: string;
    pdfUrl: string;
    isSimulated?: boolean;
    whatsappSent?: boolean;
    whatsappError?: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  if (!isOpen || !selection) return null;

  const effectiveAmount = selection.kind === 'wallet_topup' ? topupAmount : selection.amountILS;
  const hasEnoughWallet = currentBalanceILS >= effectiveAmount;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#d97706';
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasSigned(true);
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSigned(false);
  };

  const handleTestBypass = async () => {
    setErrorMsg(null);
    const signatureDataUrl = hasSigned && canvasRef.current ? canvasRef.current.toDataURL('image/png') : undefined;
    setSubmitting(true);
    try {
      const targetKind = selection.kind === 'wallet_topup' ? 'office_rent' : selection.kind;
      const targetItemId = selection.kind === 'wallet_topup' ? 'office_base' : selection.itemId;
      const buyRes = await executePurchaseWithContract({
        tenantId,
        kind: targetKind,
        itemId: targetItemId,
        signatureDataUrl,
        testSkipPayment: true,
        fallbackClientName: clientName,
        fallbackOwnerPhone: whatsappPhone.trim() || ownerPhone,
        fallbackFullDomain: fullDomain,
      });
      setSignedContract({
        contractId: buyRes.contract.contractId,
        pdfUrl: buyRes.contract.pdfUrl,
        isSimulated: true,
        whatsappSent: buyRes.contract.whatsappSent,
        whatsappError: buyRes.contract.whatsappError,
      });
      onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'שגיאה בהפעלת בדיקת הטסט בשרת.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!acceptedCharter) {
      setErrorMsg('יש לאשר את אמנת השירות ותנאי ההחזר הכספי.');
      return;
    }
    if (!hasSigned || !canvasRef.current) {
      setErrorMsg('נא לחתום בתוך משטח החתימה הדיגיטלית כדי להפיק את ההסכם הרשמי.');
      return;
    }

    const signatureDataUrl = canvasRef.current.toDataURL('image/png');
    setSubmitting(true);
    try {
      if (paymentMode === 'kesher' || selection.kind === 'wallet_topup') {
        const cleanCard = cardNumber.replace(/\D/g, '');
        if (cleanCard.length < 12 || !cardExpiry.trim()) {
          throw new Error('נא להזין פרטי כרטיס אשראי תקינים לסליקה דרך קשר.');
        }
        const topupRes = await executeKesherWalletTopup({
          tenantId,
          amountILS: effectiveAmount,
          signatureDataUrl,
          purchaseDescriptionHe: selection.titleHe,
          kesherPayload: {
            Json: {
              func: 'SendTransaction',
              tran: {
                CreditNum: cleanCard,
                Expiry: cardExpiry.replace(/\D/g, ''),
                Cvv: cardCvv.trim(),
                Id: cardHolderId.trim(),
                Total: Math.round(effectiveAmount * 100),
                Currency: 1,
                FullName: clientName,
                Phone: ownerPhone,
                Comment: `${selection.titleHe} (${fullDomain})`,
              },
            },
          },
        });
        if (!topupRes.success) {
          throw new Error(topupRes.error || 'העסקה בקשר נדחתה.');
        }

        // If user also selected a bundle/agent, complete the purchase from the topped-up wallet immediately
        if (selection.kind !== 'wallet_topup') {
          const buyRes = await executePurchaseWithContract({
            tenantId,
            kind: selection.kind,
            itemId: selection.itemId,
            signatureDataUrl,
          });
          setSignedContract({
            contractId: buyRes.contract.contractId,
            pdfUrl: buyRes.contract.pdfUrl,
          });
        } else if (topupRes.contract) {
          setSignedContract({
            contractId: topupRes.contract.contractId,
            pdfUrl: topupRes.contract.pdfUrl,
          });
        }
      } else {
        const buyRes = await executePurchaseWithContract({
          tenantId,
          kind: selection.kind,
          itemId: selection.itemId,
          signatureDataUrl,
        });
        setSignedContract({
          contractId: buyRes.contract.contractId,
          pdfUrl: buyRes.contract.pdfUrl,
        });
      }

      onSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'אירעה שגיאה בהשלמת העסקה.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center">
      {/* Centered 9:16 Living Office Frame (Matches Office & Action Stages) */}
      <div className="relative w-full h-full md:w-auto md:h-[96dvh] md:aspect-[9/16] md:rounded-3xl bg-[#060e1a] border border-amber-300/35 shadow-[0_28px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-slate-100">
        {/* Top Obsidian Header */}
        <div className="shrink-0 px-4 pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#071222]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-white truncate">הצטרפות והסכם משרד</h2>
              <p className="text-[10px] text-slate-400 truncate">{fullDomain}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            title="חזרה למשרד"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
          {signedContract ? (
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/25 p-5 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                {signedContract.isSimulated && (
                  <div className="inline-block px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[10px] font-extrabold">
                    מצב בדיקה — הופעל ללא חיוב
                  </div>
                )}
                <h3 className="text-lg font-black text-white">ההסכם נחתם והעובד פעיל!</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  אסמכתא: <span className="font-mono text-emerald-300">{signedContract.contractId}</span>
                  {signedContract.whatsappSent === true
                    ? ' · ה-PDF החתום נשלח לוואטסאפ שלך ונשמר ב-KosCloud.'
                    : ' · ההסכם נשמר בקלסר המסמכים של המשרד.'}
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                {signedContract.pdfUrl && (
                  <a
                    href={signedContract.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                  >
                    <FileText className="w-4 h-4" />
                    <span>צפה בהסכם החתום (PDF)</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSignedContract(null);
                    setCeremonyStep(1);
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition cursor-pointer"
                >
                  חזרה למשרד
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-3.5">
              {/* Step Indicator */}
              <div className="flex items-center gap-1.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setCeremonyStep(1)}
                  className={`flex-1 py-1.5 rounded-full border transition cursor-pointer ${
                    ceremonyStep === 1
                      ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400'
                  }`}
                >
                  1. פרטי ההצטרפות ותשלום
                </button>
                <button
                  type="button"
                  onClick={() => setCeremonyStep(2)}
                  className={`flex-1 py-1.5 rounded-full border transition cursor-pointer ${
                    ceremonyStep === 2
                      ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400'
                  }`}
                >
                  2. חתימה ואישור סופי
                </button>
              </div>

              {ceremonyStep === 1 ? (
                <div className="space-y-3">
                  {/* Compact Executive Summary Card */}
                  <div className="rounded-2xl border border-amber-300/30 bg-white/[0.04] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-amber-300">סיכום הפעלה</span>
                      <span className="text-lg font-black text-white tabular-nums">₪{effectiveAmount}/ח׳</span>
                    </div>
                    <h3 className="text-sm font-extrabold text-white leading-snug">{selection.titleHe}</h3>
                    {selection.kind === 'wallet_topup' && (
                      <div className="flex gap-1.5 pt-1">
                        {[100, 249, 379, 649].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setTopupAmount(amt)}
                            className={`flex-1 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              topupAmount === amt
                                ? 'bg-amber-400 text-slate-950 border-amber-400'
                                : 'bg-slate-950 text-slate-200 border-white/15'
                            }`}
                          >
                            ₪{amt}
                          </button>
                        ))}
                      </div>
                    )}
                    <ul className="space-y-1 text-[11px] text-slate-300 pt-2 border-t border-white/10">
                      {selection.highlightsHe.slice(0, 3).map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Payment Method Pills */}
                  {selection.kind !== 'wallet_topup' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('wallet')}
                        className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          paymentMode === 'wallet'
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-400'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>ארנק (₪{currentBalanceILS})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('kesher')}
                        className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          paymentMode === 'kesher'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-400'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>אשראי (קשר)</span>
                      </button>
                    </div>
                  )}

                  {(paymentMode === 'kesher' || selection.kind === 'wallet_topup') && (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                      <div className="text-[11px] font-bold text-amber-200">פרטי סליקה מאובטחת (קשר)</div>
                      <input
                        type="text"
                        dir="ltr"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="מספר כרטיס אשראי"
                        className="w-full rounded-xl bg-slate-950/80 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-300"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MMYY"
                          className="rounded-xl bg-slate-950/80 border border-white/15 px-2.5 py-2 text-xs text-white font-mono"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value)}
                          placeholder="CVV"
                          className="rounded-xl bg-slate-950/80 border border-white/15 px-2.5 py-2 text-xs text-white font-mono"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={cardHolderId}
                          onChange={(e) => setCardHolderId(e.target.value)}
                          placeholder="ת.ז."
                          className="rounded-xl bg-slate-950/80 border border-white/15 px-2.5 py-2 text-xs text-white font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setCeremonyStep(2)}
                    className="w-full rounded-xl py-3 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition cursor-pointer"
                  >
                    המשך לחתימה דיגיטלית ←
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Dark Obsidian Signature Pad with Gold Ink (Matches Office Brand) */}
                  <div className="rounded-2xl border border-white/15 bg-white/[0.03] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <PenTool className="w-3.5 h-3.5 text-amber-300" />
                        <span>חתימה על ההסכם</span>
                      </span>
                      <button
                        type="button"
                        onClick={clearSignature}
                        className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>נקה</span>
                      </button>
                    </div>
                    <canvas
                      ref={canvasRef}
                      width={520}
                      height={160}
                      onPointerDown={startDraw}
                      onPointerMove={moveDraw}
                      onPointerUp={endDraw}
                      onPointerLeave={endDraw}
                      className="w-full h-32 rounded-xl bg-[#0a1628] border border-amber-300/40 touch-none cursor-crosshair"
                    />
                    <p className="text-[10px] text-slate-400">
                      חתום באצבע או בעכבר — החתימה תוטבע בזהב על גבי מסמך ה-PDF.
                    </p>
                  </div>

                  {/* WhatsApp + Charter */}
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
                    <label className="text-[11px] font-bold text-cyan-200 block">
                      וואטסאפ לקבלת ההסכם (PDF)
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      placeholder="052-0000000"
                      className="w-full rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                    />
                    <label className="flex items-start gap-2 pt-1 cursor-pointer text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={acceptedCharter}
                        onChange={(e) => setAcceptedCharter(e.target.checked)}
                        className="accent-amber-400 w-3.5 h-3.5 mt-0.5 shrink-0"
                      />
                      <span>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 inline ml-1" />
                        מאשר את תנאי השכירות ואמנת השירות (ללא התחייבות וללא מינוס)
                      </span>
                    </label>
                  </div>

                  {errorMsg && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || (paymentMode === 'wallet' && selection.kind !== 'wallet_topup' && !hasEnoughWallet)}
                    className="w-full rounded-xl py-3 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>
                      {submitting
                        ? 'מפיק הסכם PDF ומפעיל...'
                        : `חתימה והפעלה במשרד (₪${effectiveAmount})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestBypass}
                    disabled={submitting}
                    className="w-full rounded-xl py-2 px-3 bg-white/[0.04] hover:bg-white/[0.09] border border-white/15 text-slate-300 font-bold text-[11px] transition cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'מפעיל ושולח מסמך...' : 'הפעלת ניסיון (דילוג על חיוב + שליחת PDF)'}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
