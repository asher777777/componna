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
  const [paymentMode, setPaymentMode] = useState<'wallet' | 'kesher'>(
    selection?.kind === 'wallet_topup' ? 'kesher' : 'wallet'
  );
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
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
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
    <div dir="rtl" className="fixed inset-0 z-50 bg-slate-950 text-slate-100 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 py-8 space-y-6">
        {/* Top Bar inside 100% Fullscreen Modal */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white">מעמד חתימה והסכם משרד רשמי</h2>
              <p className="text-xs text-slate-400">
                {fullDomain} · כל רכישה מתועדת ב-PDF חתום על בלנק KOSUN ונשלחת ישירות לוואטסאפ שלך
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
            title="סגור"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {signedContract ? (
          <div className="rounded-3xl border border-emerald-500/40 bg-emerald-950/20 p-8 text-center space-y-5">
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1">
              {signedContract.isSimulated && (
                <div className="inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-extrabold mb-2">
                  מצב טסט — דילוג על חיוב כספי (PDF + וואטסאפ + עדכון משרד פעילים)
                </div>
              )}
              <h3 className="text-2xl font-black text-white">
                הסכם נחתם והנכס הופעל במשרד שלך
              </h3>
              <p className="text-sm text-slate-300">
                מספר אסמכתא: <span className="font-mono text-emerald-300">{signedContract.contractId}</span>
                {signedContract.whatsappSent === true
                  ? ' · העתק ה-PDF החתום נשלח כעת לוואטסאפ שלך ונשמר בקלסר המסמכים של המשרד.'
                  : signedContract.whatsappError
                    ? ` · נשמר בקלסר המשרד (וואטסאפ: ${signedContract.whatsappError}).`
                    : ' · נשמר בקלסר המסמכים של המשרד.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {signedContract.pdfUrl && (
                <a
                  href={signedContract.pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm transition"
                >
                  <FileText className="w-4 h-4" />
                  <span>צפייה והורדת ההסכם החתום (PDF)</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setSignedContract(null);
                  onClose();
                }}
                className="px-6 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm transition"
              >
                חזרה למשרד
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Right: Summary + Highlights + Charter */}
            <div className="lg:col-span-6 space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300">פירוט הנכס הנרכש</span>
                  <span className="text-xl font-black text-white">₪{effectiveAmount}</span>
                </div>
                <h3 className="text-lg font-extrabold text-white">{selection.titleHe}</h3>
                {selection.kind === 'wallet_topup' && (
                  <div className="pt-1">
                    <label className="block text-xs text-slate-400 mb-1">בחר סכום טעינה בשקלים:</label>
                    <div className="flex gap-2">
                      {[100, 249, 379, 649].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTopupAmount(amt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                            topupAmount === amt
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-slate-950 text-slate-200 border-slate-700'
                          }`}
                        >
                          ₪{amt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <ul className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-slate-800">
                  {selection.highlightsHe.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>אמנת שירות, החזר כספי והגשת תלונה</span>
                </div>
                <p>
                  אצלנו אין התחייבות ואין מינוס — בהגעה ל-0 יתרה המשרד מוקפא אוטומטית והנכסים נשמרים. ניתן לבקש החזר על יתרה שלא נוצלה תוך 14 יום (בניכוי 2% עמלת סליקה), או לשלוח "תלונה" בוואטסאפ למענה אנושי מתועד תוך 24 שעות עסקים.
                </p>
                <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-200 font-semibold">
                  <input
                    type="checkbox"
                    checked={acceptedCharter}
                    onChange={(e) => setAcceptedCharter(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>קראתי ואני מאשר את תנאי השכירות ואמנת השירות</span>
                </label>
              </div>
            </div>

            {/* Left: Payment Method + Digital Signature Canvas */}
            <div className="lg:col-span-6 space-y-4">
              {selection.kind !== 'wallet_topup' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('wallet')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      paymentMode === 'wallet'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                    <span>מארנק המשרד (₪{currentBalanceILS})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('kesher')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      paymentMode === 'kesher'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>סליקת אשראי (קשר)</span>
                  </button>
                </div>
              )}

              {paymentMode === 'wallet' && selection.kind !== 'wallet_topup' && !hasEnoughWallet && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  יתרת הארנק (₪{currentBalanceILS}) נמוכה ממחיר הרכישה (₪{effectiveAmount}). עבור לטאב "סליקת אשראי (קשר)" כדי לטעון ולהפעיל מיד.
                </div>
              )}

              {(paymentMode === 'kesher' || selection.kind === 'wallet_topup') && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
                  <div className="text-xs font-bold text-amber-300">סליקה מאובטחת באמצעות קשר</div>
                  <input
                    type="text"
                    dir="ltr"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="מספר כרטיס אשראי"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono"
                    required
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      placeholder="MMYY"
                      className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white font-mono"
                      required
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value)}
                      placeholder="CVV"
                      className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white font-mono"
                      required
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={cardHolderId}
                      onChange={(e) => setCardHolderId(e.target.value)}
                      placeholder="ת.ז."
                      className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              {/* Digital Signature Canvas */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <PenTool className="w-3.5 h-3.5 text-amber-400" />
                    <span>חתימה דיגיטלית להטבעה בחוזה ה-PDF</span>
                  </span>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>נקה חתימה</span>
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
                  className="w-full h-36 rounded-xl bg-white border-2 border-dashed border-slate-400 touch-none cursor-crosshair"
                />
                <p className="text-[11px] text-slate-400">
                  חתום בעכבר או באצבע — החתימה תוטבע אוטומטית על בלנק KOSUN יחד עם תאריך ושעה מדויקים.
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* WhatsApp Target Phone Input */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-1.5">
                <label className="text-xs font-bold text-cyan-300 block">
                  מספר וואטסאפ לקבלת ההסכם החתום (PDF)
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="למשל: 052-6968008"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || (paymentMode === 'wallet' && selection.kind !== 'wallet_topup' && !hasEnoughWallet)}
                className="w-full rounded-2xl py-3.5 px-5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm transition disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>
                  {submitting
                    ? 'מפיק חוזה PDF חתום ומפעיל נכס...'
                    : `חתימה ואישור סופי (₪${effectiveAmount})`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleTestBypass}
                disabled={submitting}
                className="w-full rounded-2xl py-2.5 px-4 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'מפעיל עובד ושולח מסמך לוואטסאפ...' : 'בדיקת טסט — דלג על תשלום (הפעל עובד + שלח PDF בוואטסאפ)'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
