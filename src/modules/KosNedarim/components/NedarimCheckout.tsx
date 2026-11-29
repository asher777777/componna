import React, { useState, useEffect } from 'react';
import { CreditCard, Smartphone, Loader2, AlertCircle } from 'lucide-react';
import { nedarimService } from '../services/nedarimService';

export interface NedarimCheckoutProps {
  amount: number;
  clientName: string;
  phone: string;
  mail: string;
  receiptType?: string;
  isRecurring?: boolean;
  installments?: number;
  tenantId?: string;
  onMethodSelected?: (method: 'credit' | 'bit' | null) => void;
  onSuccess: () => void;
  onCancel?: () => void;
}

export const NedarimCheckout: React.FC<NedarimCheckoutProps> = ({
  amount,
  clientName,
  phone,
  mail,
  receiptType,
  isRecurring,
  installments,
  tenantId,
  onMethodSelected,
  onSuccess,
  onCancel,
}) => {
  const [paymentMethod, setPaymentMethod] = useState<'credit' | 'bit' | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [transactionData, setTransactionData] = useState<any>(null);
  const [bitCheckCount, setBitCheckCount] = useState(0);

  const txId = String(transactionData?.ID || transactionData?.PreTransactionId || '').trim();

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.Name === 'Height') {
        const frame = document.getElementById('NedarimFrame') as HTMLIFrameElement | null;
        if (frame) frame.style.height = parseInt(event.data.Value, 10) + 40 + 'px';
      } else if (event.data?.Name === 'ValidateFields') {
        if (event.data.Value === 'OK') {
          const frame = document.getElementById('NedarimFrame') as HTMLIFrameElement | null;
          if (frame?.contentWindow && txId) {
            frame.contentWindow.postMessage({ Name: 'FinishTransaction', Value: txId }, '*');
          } else {
            setError('חסר מזהה עסקה לשליחה למסוף נדרים פלוס.');
            setSubmitting(false);
          }
        } else {
          const fieldLabels: Record<string, string> = {
            Card: 'מספר כרטיס אשראי',
            Expiration: 'תוקף הכרטיס (MM/YY)',
            CVV: 'קוד אבטחה (CVV)',
          };
          const fieldName = fieldLabels[event.data.Field] || 'פרטי הכרטיס';
          const reason = event.data.ErrorType === 'Empty' ? 'לא הוזן' : 'אינו תקין';
          setError(`${fieldName} ${reason}. אנא בדוק ונסה שוב.`);
          setSubmitting(false);
        }
      } else if (event.data?.Name === 'TransactionResponse') {
        setSubmitting(false);
        if (event.data.Value?.Status === 'Error') {
          setError(event.data.Value.Message || event.data.Value.BackMessage || 'שגיאה בתשלום');
          setLoading(false);
        } else {
          onSuccess();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSuccess, txId]);

  useEffect(() => {
    if (paymentMethod === 'bit' && transactionData?.PreTransactionId) {
      const interval = setInterval(async () => {
        try {
          const res = await nedarimService.checkBitTransaction(transactionData.PreTransactionId, tenantId);
          setBitCheckCount((c) => c + 1);
          if (res.Status === 'OK') {
            clearInterval(interval);
            onSuccess();
          } else if (res.Status === 'Error' && res.Message === 'העסקה לא אושרה') {
            clearInterval(interval);
            setError('פג תוקף העסקה');
          }
        } catch {
          // Ignore polling transient errors
        }
      }, 6000);

      if (bitCheckCount >= 20) {
        clearInterval(interval);
      }

      return () => clearInterval(interval);
    }
    return undefined;
  }, [paymentMethod, transactionData, bitCheckCount, onSuccess, tenantId]);

  const initTransaction = async (type: 'credit' | 'bit') => {
    setLoading(true);
    setError('');
    setPaymentMethod(type);
    onMethodSelected?.(type);

    try {
      const data = await nedarimService.createTransaction(
        {
          amount,
          paymentType: type,
          clientName,
          phone,
          mail,
          receiptType,
          isRecurring,
          installments,
        },
        tenantId
      );

      if (data.Status === 'Error' || data.Result === 'Error' || data.success === false) {
        setError(data.Message || data.error || 'שגיאה ביצירת עסקה בנדרים פלוס');
        setLoading(false);
        return;
      }

      const resolvedTxId = String(data?.ID || data?.PreTransactionId || '').trim();
      const resolvedIframe =
        data?.IframeUrl ||
        data?.iframeUrl ||
        data?.Url ||
        (resolvedTxId
          ? `https://www.matara.pro/nedarimplus/iframe${String(data?.NeedZeout || '') === '1' ? '?NeedZeout=1' : ''}`
          : '');

      const resolvedBitUrl =
        data?.BitUrl ||
        data?.DirectLink ||
        (typeof data?.Message === 'string' && data.Message.startsWith('http') ? data.Message : '');

      if (type === 'credit' && !resolvedIframe) {
        setError(data?.Message || data?.error || 'לא התקבל קישור למסוף נדרים פלוס. בדוק את הגדרות המוסד ונסה שוב.');
        setLoading(false);
        return;
      }

      if (type === 'bit' && !resolvedBitUrl && !data?.PreTransactionId) {
        setError(data?.Message || data?.error || 'לא התקבל קישור לתשלום ב-Bit מנדרים פלוס.');
        setLoading(false);
        return;
      }

      setTransactionData(data);
      setLoading(false);
    } catch (e: any) {
      setError(e?.message || 'תקלה בתקשורת עם נדרים פלוס');
      setLoading(false);
    }
  };

  const handleCreditSubmit = () => {
    const frame = document.getElementById('NedarimFrame') as HTMLIFrameElement | null;
    if (!frame?.contentWindow || !txId) {
      setError('טופס הסליקה עדיין נטען. אנא המתן רגע ונסה שוב.');
      return;
    }
    setError('');
    setSubmitting(true);
    frame.contentWindow.postMessage({ Name: 'ValidateFields' }, '*');
  };

  const iframeUrl =
    transactionData?.IframeUrl ||
    transactionData?.iframeUrl ||
    transactionData?.Url ||
    (txId && paymentMethod === 'credit'
      ? `https://www.matara.pro/nedarimplus/iframe${String(transactionData?.NeedZeout || '') === '1' ? '?NeedZeout=1' : ''}`
      : '');

  const bitUrl =
    transactionData?.BitUrl ||
    transactionData?.DirectLink ||
    (typeof transactionData?.Message === 'string' && transactionData.Message.startsWith('http')
      ? transactionData.Message
      : '');

  return (
    <div className="space-y-4 text-right" dir="rtl">
      {!paymentMethod && (
        <div className={`grid ${isRecurring ? 'grid-cols-1' : 'grid-cols-2'} gap-3`}>
          <button
            type="button"
            onClick={() => initTransaction('credit')}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            <span>{isRecurring ? 'כרטיס אשראי — הוראת קבע (נדרים)' : 'כרטיס אשראי (נדרים)'}</span>
          </button>
          {!isRecurring && (
            <button
              type="button"
              onClick={() => initTransaction('bit')}
              className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#0B132B] hover:bg-slate-900 text-[#00D2D2] font-bold text-sm cursor-pointer transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              <span>תשלום ב-Bit</span>
            </button>
          )}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          <span>מתחבר למסוף נדרים פלוס...</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaymentMethod(null);
              setError('');
              setTransactionData(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-bold shrink-0 cursor-pointer"
          >
            נסה שוב
          </button>
        </div>
      )}

      {iframeUrl && paymentMethod === 'credit' && (
        <div className="space-y-3">
          <iframe
            id="NedarimFrame"
            src={iframeUrl}
            onLoad={(e) => {
              try {
                e.currentTarget.contentWindow?.postMessage({ Name: 'GetHeight' }, '*');
              } catch {
                // ignore cross-origin pre-init
              }
            }}
            className="w-full min-h-[260px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
            title="Nedarim Plus Payment"
          />
          <button
            type="button"
            disabled={submitting}
            onClick={handleCreditSubmit}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-sm cursor-pointer transition-colors shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>מעבד תשלום בנדרים פלוס...</span>
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4" />
                <span>{amount > 0 ? `אשר ובצע תשלום (₪${amount})` : 'אשר ובצע תשלום'}</span>
              </>
            )}
          </button>
        </div>
      )}

      {paymentMethod === 'bit' && bitUrl && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center space-y-3">
          <p className="text-sm font-bold text-slate-800 dark:text-white">השלם את התשלום באפליקציית Bit</p>
          <a
            href={bitUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block px-6 py-2.5 rounded-xl bg-[#0B132B] text-[#00D2D2] font-bold text-sm"
          >
            פתח תשלום ב-Bit
          </a>
        </div>
      )}

      {onCancel && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-slate-500 hover:text-slate-700 underline cursor-pointer"
          >
            ביטול
          </button>
        </div>
      )}
    </div>
  );
};
