import React, { useState } from 'react';
import {
  Clock,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Layers,
  Loader2,
  Building2,
} from 'lucide-react';
import { useNedarimContext } from '../context/NedarimContext';
import { nedarimService } from '../services/nedarimService';

export const NedarimTransactionsLogTab: React.FC = () => {
  const { isDark, transactions, isLoadingTransactions, refreshTransactions } = useNedarimContext();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'failed'>('all');

  const [kupot, setKupot] = useState<any[] | null>(null);
  const [loadingKupot, setLoadingKupot] = useState(false);
  const [kupotError, setKupotError] = useState('');

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 backdrop-blur-md'
    : 'bg-white border-slate-200 shadow-sm';
  const inputClass = isDark
    ? 'bg-slate-950/90 border-slate-700/80 text-white placeholder-slate-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400';

  const filteredTransactions = transactions.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        t.clientName.toLowerCase().includes(q) ||
        (t.phone || '').includes(q) ||
        (t.achnasotId || '').toLowerCase().includes(q) ||
        t.paymentType.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleLoadKupot = async () => {
    setLoadingKupot(true);
    setKupotError('');
    try {
      const res = await nedarimService.getKupot();
      if (res.success) {
        setKupot(Array.isArray(res.data) ? res.data : []);
      } else {
        setKupotError(res.error || 'לא ניתן לטעון קופות מנדרים פלוס');
      }
    } catch (err: any) {
      setKupotError(err?.message || 'שגיאת תקשורת מול שרת נדרים');
    } finally {
      setLoadingKupot(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* כרטיס קופות פעילות בנדרים פלוס */}
      <div className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-4 shadow-lg`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h3 className={`text-sm sm:text-base font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                קופות פעילות בנדרים פלוס (GetKupot)
              </h3>
              <p className="text-xs text-slate-400">שליפת רשימת הקופות והקמפיינים המשויכים למוסד</p>
            </div>
          </div>

          <button
            type="button"
            disabled={loadingKupot}
            onClick={handleLoadKupot}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
          >
            {loadingKupot ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
            <span>טען קופות פעילות</span>
          </button>
        </div>

        {kupotError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold">
            {kupotError}
          </div>
        )}

        {kupot && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {kupot.length === 0 ? (
              <p className="text-xs text-slate-400 col-span-full">לא נמצאו קופות פעילות.</p>
            ) : (
              kupot.map((k: any, idx: number) => (
                <div
                  key={k.KupaId || k.Id || idx}
                  className={`p-3.5 rounded-2xl border ${
                    isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`font-bold text-xs ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {k.Name || k.KupaName || k.Title || `קופה #${idx + 1}`}
                  </div>
                  {(k.KupaId || k.Id) && (
                    <div className="text-[11px] text-slate-400 font-mono mt-1" dir="ltr">
                      ID: {k.KupaId || k.Id}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* יומן עסקאות וקבלות */}
      <div className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              <Clock className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
              <h3 className={`text-base font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                יומן עסקאות וקבלות נדרים פלוס
              </h3>
              <p className="text-xs text-slate-400">היסטוריית סליקות וקבלות ידניות שהופקו דרך הטננט</p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshTransactions}
            disabled={isLoadingTransactions}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTransactions ? 'animate-spin' : ''}`} />
            <span>רענן יומן</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי שם לקוח, טלפון, אמצעי תשלום או מזהה..."
              className={`w-full pr-9 pl-3 py-2 rounded-xl border text-xs outline-none ${inputClass}`}
            />
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'all', label: 'הכל' },
              { id: 'approved', label: 'אושרו' },
              { id: 'failed', label: 'נכשלו' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-indigo-600 text-white'
                    : isDark
                    ? 'bg-slate-800 text-slate-400 hover:text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-3 px-3 font-bold">תאריך</th>
                <th className="py-3 px-3 font-bold">לקוח</th>
                <th className="py-3 px-3 font-bold">אמצעי תשלום</th>
                <th className="py-3 px-3 font-bold">סוג מסמך</th>
                <th className="py-3 px-3 font-bold">סכום</th>
                <th className="py-3 px-3 font-bold">סטטוס</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {isLoadingTransactions ? 'טוען עסקאות...' : 'עדיין לא תועדו עסקאות ביומן נדרים פלוס.'}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.id} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 px-3 text-slate-400 font-mono" dir="ltr">
                      {new Date(tx.createdAt).toLocaleString('he-IL', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className={`py-3 px-3 font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      <div>{tx.clientName}</div>
                      {tx.phone && <div className="text-[11px] text-slate-400 font-normal" dir="ltr">{tx.phone}</div>}
                    </td>
                    <td className="py-3 px-3 text-slate-300">
                      <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>{tx.paymentType}</span>
                      {tx.details && <span className="block text-[10px] text-slate-400">{tx.details}</span>}
                    </td>
                    <td className="py-3 px-3 text-slate-400 font-mono">
                      {tx.receiptType || '405'}
                      {tx.achnasotId && <span className="block text-[10px] text-indigo-400">#{tx.achnasotId}</span>}
                    </td>
                    <td className="py-3 px-3 font-black text-emerald-400">₪{tx.amount.toLocaleString()}</td>
                    <td className="py-3 px-3">
                      {tx.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          אושר
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 font-bold">
                          <XCircle className="w-3 h-3" />
                          נכשל
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
