import React, { useState } from 'react';
import {
  CreditCard,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Phone,
  Mail,
  Receipt,
  ShieldCheck,
  Zap,
  Repeat,
  Layers,
  RotateCcw,
  ArrowLeft,
} from 'lucide-react';
import { NedarimCheckout } from './NedarimCheckout';
import { NedarimContactAutocomplete, NedarimCrmContact } from './NedarimContactAutocomplete';
import { useNedarimContext } from '../context/NedarimContext';

const QUICK_AMOUNTS = [18, 50, 100, 180, 360, 500];

export const NedarimTerminalTab: React.FC = () => {
  const { isDark, recordTransaction } = useNedarimContext();

  const [dealType, setDealType] = useState<'regular' | 'installments' | 'standing_order'>('regular');
  const [amount, setAmount] = useState<string>('100');
  const [installmentsCount, setInstallmentsCount] = useState<number>(3);
  const [receiptType, setReceiptType] = useState<string>('405');

  const [clientName, setClientName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [mail, setMail] = useState<string>('');
  const [selectedContact, setSelectedContact] = useState<NedarimCrmContact | null>(null);

  const [checkoutActive, setCheckoutActive] = useState<boolean>(false);
  const [activeMethod, setActiveMethod] = useState<'credit' | 'bit' | null>(null);
  const [formError, setFormError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 backdrop-blur-md'
    : 'bg-white border-slate-200 shadow-sm';
  const inputClass = isDark
    ? 'bg-slate-950/90 border-slate-700/80 text-white placeholder-slate-500 focus:border-indigo-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-indigo-500';
  const labelClass = isDark ? 'text-slate-300' : 'text-slate-700';

  const handleSelectContact = (contact: NedarimCrmContact) => {
    setSelectedContact(contact);
    setClientName(contact.name);
    setPhone(contact.phone);
    setMail(contact.email);
  };

  const handleStartCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setFormError('נא להזין סכום חיובי לתשלום.');
      return;
    }
    if (!clientName.trim()) {
      setFormError('נא להזין שם משלם / תורם.');
      return;
    }
    if (!phone.trim() && !mail.trim()) {
      setFormError('נא להזין לפחות טלפון או אימייל לשליחת הקבלה.');
      return;
    }

    setCheckoutActive(true);
  };

  const handleReset = () => {
    setCheckoutActive(false);
    setActiveMethod(null);
    setSuccessMsg('');
    setFormError('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" dir="rtl">
      {/* עמודת הגדרת העסקה (7 עמודות) */}
      <div className="lg:col-span-7 space-y-5">
        <form onSubmit={handleStartCheckout} className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl`}>
          <div className="flex items-center justify-between border-b border-slate-800/40 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
                <CreditCard className="w-5 h-5 text-indigo-400" />
              </div>
              <div>
                <h2 className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  מסוף סליקה מהיר — נדרים פלוס
                </h2>
                <p className="text-xs text-slate-400">
                  הגדרת פרטי עסקה, בחירת לקוח מ-CRM והפעלת מסוף אשראי / Bit
                </p>
              </div>
            </div>
            {checkoutActive && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ערוך פרטים</span>
              </button>
            )}
          </div>

          {formError && (
            <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm font-bold">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{successMsg}</span>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 cursor-pointer"
              >
                עסקה חדשה
              </button>
            </div>
          )}

          {/* סוג עסקה */}
          <div className="space-y-2">
            <label className={`text-xs font-bold block ${labelClass}`}>סוג עסקה</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'regular', label: 'חיוב רגיל', icon: Zap },
                { id: 'installments', label: 'תשלומים', icon: Layers },
                { id: 'standing_order', label: 'הוראת קבע', icon: Repeat },
              ].map((item) => {
                const Icon = item.icon;
                const active = dealType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={checkoutActive}
                    onClick={() => setDealType(item.id as any)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/20'
                        : isDark
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    } ${checkoutActive ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* סכום + סכומים מהירים + מספר תשלומים */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className={`text-xs font-bold block ${labelClass}`}>סכום לחיוב (₪) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                disabled={checkoutActive}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
                className={`w-full px-4 py-2.5 rounded-xl border text-lg font-black outline-none transition ${inputClass}`}
                dir="ltr"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={checkoutActive}
                    onClick={() => setAmount(String(preset))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      Number(amount) === preset
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : isDark
                        ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    ₪{preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className={`text-xs font-bold block ${labelClass}`}>
                {dealType === 'installments' ? 'מספר תשלומים' : 'סוג מסמך להפקה'}
              </label>
              {dealType === 'installments' ? (
                <div className="space-y-2">
                  <input
                    type="number"
                    min={2}
                    max={36}
                    disabled={checkoutActive}
                    value={installmentsCount}
                    onChange={(e) => setInstallmentsCount(Math.max(2, Math.min(36, Number(e.target.value) || 2)))}
                    className={`w-full px-4 py-2.5 rounded-xl border text-sm font-bold outline-none transition ${inputClass}`}
                    dir="ltr"
                  />
                  <p className="text-[11px] text-slate-400">
                    {installmentsCount} תשלומים של ₪{(Number(amount || 0) / installmentsCount).toFixed(2)}
                  </p>
                </div>
              ) : (
                <div className="relative">
                  <Receipt className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                  <select
                    disabled={checkoutActive}
                    value={receiptType}
                    onChange={(e) => setReceiptType(e.target.value)}
                    className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-xs font-bold outline-none transition ${inputClass}`}
                  >
                    <option value="405">405 — קבלה (עמותה / מוסד)</option>
                    <option value="400">400 — קבלה על תרומה (סעיף 46)</option>
                    <option value="320">320 — חשבונית מס / קבלה</option>
                    <option value="305">305 — חשבונית מס</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* פרטי לקוח עם השלמה אוטומטית מ-CRM */}
          <div className="space-y-3 pt-1">
            <label className={`text-xs font-bold block ${labelClass}`}>שם מלא / תורם (חיפוש ב-CRM) *</label>
            <NedarimContactAutocomplete
              value={clientName}
              onChange={setClientName}
              onSelectContact={handleSelectContact}
              selectedContact={selectedContact}
              onClearSelection={() => setSelectedContact(null)}
              isDark={isDark}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className={`text-xs font-bold block ${labelClass}`}>טלפון</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                  <input
                    type="tel"
                    disabled={checkoutActive}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="050-0000000"
                    className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`text-xs font-bold block ${labelClass}`}>אימייל לקבלת קבלה</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                  <input
                    type="email"
                    disabled={checkoutActive}
                    value={mail}
                    onChange={(e) => setMail(e.target.value)}
                    placeholder="client@example.com"
                    className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
                    dir="ltr"
                  />
                </div>
              </div>
            </div>
          </div>

          {!checkoutActive && (
            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-l from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-sm shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>המשך לתשלום במסוף נדרים פלוס (₪{Number(amount || 0).toLocaleString()})</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>

      {/* עמודת ביצוע התשלום (5 עמודות) */}
      <div className="lg:col-span-5">
        <div className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl h-full flex flex-col`}>
          <div className="flex items-center justify-between border-b border-slate-800/40 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <h3 className={`text-sm sm:text-base font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                מסוף חיוב מאובטח (PCI)
              </h3>
            </div>
            {activeMethod && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                {activeMethod === 'bit' ? 'Bit' : 'אשראי'}
              </span>
            )}
          </div>

          {checkoutActive ? (
            <div className="flex-1 space-y-4">
              <div
                className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-xs space-y-0.5">
                  <div className="text-slate-400">משלם: <span className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{clientName}</span></div>
                  <div className="text-slate-400">מסמך: <span className="font-semibold text-indigo-400">{receiptType}</span></div>
                </div>
                <div className="text-left">
                  <span className="text-[10px] text-slate-400 block">סכום לתשלום</span>
                  <span className="text-xl font-black text-emerald-400">₪{Number(amount).toLocaleString()}</span>
                </div>
              </div>

              <NedarimCheckout
                amount={Number(amount)}
                clientName={clientName.trim()}
                phone={phone.trim()}
                mail={mail.trim()}
                receiptType={receiptType}
                isRecurring={dealType === 'standing_order'}
                installments={dealType === 'installments' ? installmentsCount : 1}
                onMethodSelected={setActiveMethod}
                onSuccess={async () => {
                  await recordTransaction({
                    clientName: clientName.trim(),
                    phone: phone.trim(),
                    mail: mail.trim(),
                    amount: Number(amount),
                    paymentType: activeMethod === 'bit' ? 'Bit' : dealType === 'standing_order' ? 'הוראת קבע' : 'אשראי',
                    receiptType,
                    status: 'approved',
                    source: 'terminal',
                    details: dealType === 'installments' ? `${installmentsCount} תשלומים` : undefined,
                  });
                  setSuccessMsg(`התשלום על סך ₪${Number(amount).toLocaleString()} עבור ${clientName} הושלם בהצלחה בנדרים פלוס!`);
                  setCheckoutActive(false);
                  setActiveMethod(null);
                }}
                onCancel={() => {
                  setCheckoutActive(false);
                  setActiveMethod(null);
                }}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                <Smartphone className="w-8 h-8 text-indigo-400" />
              </div>
              <h4 className={`text-sm font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                ממתין להפעלת עסקה
              </h4>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                מלא את סכום החיוב ופרטי הלקוח מימין ולחץ על <strong>המשך לתשלום</strong> כדי לפתוח את מסוף האשראי או QR של Bit מנדרים פלוס.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
