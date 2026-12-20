import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  FileText,
  Banknote,
  Landmark,
  CreditCard,
  Loader2,
  Receipt,
  Calendar,
} from 'lucide-react';
import { nedarimService } from '../services/nedarimService';
import { useNedarimContext } from '../context/NedarimContext';
import { NedarimContactAutocomplete, NedarimCrmContact } from './NedarimContactAutocomplete';

export const NedarimManualReceiptsTab: React.FC = () => {
  const { isDark, recordTransaction } = useNedarimContext();

  const [selectedContact, setSelectedContact] = useState<NedarimCrmContact | null>(null);
  const [formData, setFormData] = useState({
    clientName: '',
    amount: '',
    paymentType: 'Cash' as 'Cash' | 'Check' | 'BankTransfer' | 'Credit',
    receiptType: '405',
    zeout: '',
    phone: '',
    details: '',
    date: new Date().toISOString().split('T')[0],
    checkNumber: '',
    bankName: '',
    branchNumber: '',
    accountNumber: '',
    transferRef: '',
    cardType: '',
    last4Digits: '',
  });

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 backdrop-blur-md'
    : 'bg-white border-slate-200 shadow-sm';
  const inputClass = isDark
    ? 'bg-slate-950/90 border-slate-700/80 text-white placeholder-slate-500 focus:border-indigo-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-indigo-500';
  const labelClass = isDark ? 'text-slate-300' : 'text-slate-700';

  const handleSelectContact = (c: NedarimCrmContact) => {
    setSelectedContact(c);
    setFormData((prev) => ({
      ...prev,
      clientName: c.name,
      phone: c.phone || prev.phone,
      zeout: c.tz || prev.zeout,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSuccess('');
    setError('');

    if (!formData.clientName.trim() || !formData.amount) {
      setError('נא למלא שם לקוח וסכום.');
      setLoading(false);
      return;
    }

    try {
      const numericAmount = Number(formData.amount);
      const res = await nedarimService.createManualInvoice({
        ...formData,
        clientName: formData.clientName.trim(),
        amount: numericAmount,
      });

      if (res.success) {
        await recordTransaction({
          clientName: formData.clientName.trim(),
          phone: formData.phone.trim(),
          amount: numericAmount,
          paymentType:
            formData.paymentType === 'Cash'
              ? 'מזומן'
              : formData.paymentType === 'Check'
              ? "צ'ק"
              : formData.paymentType === 'BankTransfer'
              ? 'העברה בנקאית'
              : 'אשראי ידני',
          receiptType: formData.receiptType,
          status: 'approved',
          source: 'manual_receipt',
          achnasotId: res.achnasotId,
          details: formData.details,
        });

        setSuccess(
          res.message ||
            `הקבלה הופקה בהצלחה בנדרים פלוס${res.achnasotId ? ` (מספר תיעוד #${res.achnasotId})` : ''}!`
        );
        setSelectedContact(null);
        setFormData((prev) => ({
          ...prev,
          clientName: '',
          amount: '',
          details: '',
          zeout: '',
          phone: '',
          checkNumber: '',
          bankName: '',
          branchNumber: '',
          accountNumber: '',
          transferRef: '',
          cardType: '',
          last4Digits: '',
        }));
      } else {
        setError(res.error || 'שגיאה בהפקת הקבלה');
      }
    } catch (err: any) {
      setError(err?.message || 'שגיאת תקשורת מול נדרים פלוס');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-5 max-w-4xl shadow-xl text-right`} dir="rtl">
      <div className="flex items-center gap-3 border-b border-slate-800/40 pb-4">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
          <Receipt className="w-5 h-5 text-emerald-400" />
        </div>
        <div>
          <h3 className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
            הפקת קבלה ידנית — נדרים פלוס
          </h3>
          <p className="text-xs text-slate-400">
            תיעוד הכנסה חיצונית (מזומן, צ&apos;ק, העברה בנקאית, אשראי) והפקת קבלה רשמית בנדרים פלוס
          </p>
        </div>
      </div>

      {/* בחירת אמצעי תשלום */}
      <div className="space-y-2">
        <label className={`text-xs font-bold block ${labelClass}`}>אמצעי תשלום</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { id: 'Cash', label: 'מזומן', icon: Banknote },
            { id: 'Check', label: "צ'ק", icon: FileText },
            { id: 'BankTransfer', label: 'העברה בנקאית', icon: Landmark },
            { id: 'Credit', label: 'אשראי', icon: CreditCard },
          ].map((m) => {
            const Icon = m.icon;
            const active = formData.paymentType === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setFormData({ ...formData, paymentType: m.id as any })}
                className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-lg shadow-indigo-600/20'
                    : isDark
                    ? 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* פרטי לקוח וסכום */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>שם הלקוח / תורם (חיפוש ב-CRM) *</label>
          <NedarimContactAutocomplete
            value={formData.clientName}
            onChange={(val) => setFormData((prev) => ({ ...prev, clientName: val }))}
            onSelectContact={handleSelectContact}
            selectedContact={selectedContact}
            onClearSelection={() => setSelectedContact(null)}
            isDark={isDark}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>סכום (₪) *</label>
          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={formData.amount}
            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
            placeholder="0.00"
            dir="ltr"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none transition ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>סוג מסמך</label>
          <select
            value={formData.receiptType}
            onChange={(e) => setFormData({ ...formData, receiptType: e.target.value })}
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold outline-none transition ${inputClass}`}
          >
            <option value="405">405 — קבלה (עמותה / מוסד)</option>
            <option value="400">400 — קבלה על תרומה (סעיף 46)</option>
            <option value="320">320 — חשבונית מס / קבלה</option>
            <option value="305">305 — חשבונית מס</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>תאריך ערך</label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
            <input
              type="date"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              dir="ltr"
              className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>טלפון (אופציונלי)</label>
          <input
            type="tel"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            placeholder="050-0000000"
            dir="ltr"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>ת.ז. / ח.פ. (אופציונלי)</label>
          <input
            type="text"
            value={formData.zeout}
            onChange={(e) => setFormData({ ...formData, zeout: e.target.value })}
            dir="ltr"
            className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
          />
        </div>
      </div>

      {/* שדות מותנים לפי אמצעי תשלום */}
      {formData.paymentType === 'Check' && (
        <div
          className={`grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl border ${
            isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">מספר צ&apos;ק</label>
            <input
              type="text"
              value={formData.checkNumber}
              onChange={(e) => setFormData({ ...formData, checkNumber: e.target.value })}
              dir="ltr"
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">בנק</label>
            <input
              type="text"
              value={formData.bankName}
              onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">סניף</label>
            <input
              type="text"
              value={formData.branchNumber}
              onChange={(e) => setFormData({ ...formData, branchNumber: e.target.value })}
              dir="ltr"
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">חשבון</label>
            <input
              type="text"
              value={formData.accountNumber}
              onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
              dir="ltr"
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
        </div>
      )}

      {formData.paymentType === 'BankTransfer' && (
        <div
          className={`p-4 rounded-2xl border ${
            isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <label className="block text-[11px] font-bold text-slate-400 mb-1">אסמכתא להעברה בנקאית</label>
          <input
            type="text"
            value={formData.transferRef}
            onChange={(e) => setFormData({ ...formData, transferRef: e.target.value })}
            dir="ltr"
            placeholder="מספר אסמכתא"
            className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
          />
        </div>
      )}

      {formData.paymentType === 'Credit' && (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl border ${
            isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">מותג כרטיס</label>
            <input
              type="text"
              value={formData.cardType}
              onChange={(e) => setFormData({ ...formData, cardType: e.target.value })}
              placeholder="ויזה / ישראכרט / מאסטרקארד"
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400">4 ספרות אחרונות</label>
            <input
              type="text"
              maxLength={4}
              value={formData.last4Digits}
              onChange={(e) => setFormData({ ...formData, last4Digits: e.target.value })}
              dir="ltr"
              placeholder="1234"
              className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label className={`block text-xs font-bold ${labelClass}`}>פירוט / עבור</label>
        <input
          type="text"
          value={formData.details}
          onChange={(e) => setFormData({ ...formData, details: e.target.value })}
          placeholder="לדוגמה: תרומה כללית / דמי חבר / שירות"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
        />
      </div>

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-l from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-sm shadow-lg shadow-indigo-600/25 cursor-pointer disabled:opacity-50 transition"
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
        <span>הפק קבלה בנדרים פלוס</span>
      </button>
    </form>
  );
};
