import React, { useState, useEffect } from 'react';
import { Save, CheckCircle2, AlertCircle, Wifi, Loader2, ShieldCheck } from 'lucide-react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { nedarimService } from '../services/nedarimService';
import { useNedarimContext } from '../context/NedarimContext';

export const NedarimSettingsTab: React.FC = () => {
  const { apiKeys, updateApiKeys } = useSystemConnection();
  const { isDark } = useNedarimContext();

  const [mosadid, setMosadid] = useState(apiKeys.nedarimMosadId || '');
  const [apivalid, setApivalid] = useState(apiKeys.nedarimApiValid || '');
  const [apipassword, setApipassword] = useState(apiKeys.nedarimApiPassword || '');
  const [group, setGroup] = useState(apiKeys.nedarimGroup || '');
  const [paymentProvider, setPaymentProvider] = useState<'kesher' | 'nedarim'>(
    apiKeys.paymentProvider || 'kesher'
  );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setMosadid(apiKeys.nedarimMosadId || '');
    setApivalid(apiKeys.nedarimApiValid || '');
    setApipassword(apiKeys.nedarimApiPassword || '');
    setGroup(apiKeys.nedarimGroup || '');
    setPaymentProvider(apiKeys.paymentProvider || 'kesher');
  }, [apiKeys]);

  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800 backdrop-blur-md'
    : 'bg-white border-slate-200 shadow-sm';
  const inputClass = isDark
    ? 'bg-slate-950/90 border-slate-700/80 text-white placeholder-slate-500 focus:border-indigo-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-indigo-500';
  const labelClass = isDark ? 'text-slate-300' : 'text-slate-700';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateApiKeys({
        paymentProvider,
        nedarimMosadId: mosadid.trim(),
        nedarimApiValid: apivalid.trim(),
        nedarimApiPassword: apipassword.trim(),
        nedarimGroup: group.trim(),
      });
      setStatusMsg({ type: 'ok', text: 'הגדרות נדרים פלוס נשמרו בהצלחה!' });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'שגיאה בשמירת ההגדרות' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await nedarimService.testConnection({
        mosadid: mosadid.trim(),
        apivalid: apivalid.trim(),
        apipassword: apipassword.trim(),
      });
      if (res.success) {
        const count = Array.isArray(res.data) ? res.data.length : 0;
        setStatusMsg({ type: 'ok', text: `החיבור לנדרים פלוס תקין! נמצאו ${count} קופות פעילות.` });
      } else {
        setStatusMsg({ type: 'err', text: res.error || 'בדיקת החיבור נכשלה' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'שגיאת תקשורת מול נדרים פלוס' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={handleSave} className={`${cardBg} border rounded-3xl p-5 sm:p-6 space-y-5 max-w-3xl shadow-xl text-right`} dir="rtl">
      <div className="flex items-center gap-3 border-b border-slate-800/40 pb-4">
        <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5 text-indigo-400" />
        </div>
        <div>
          <h3 className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
            הגדרות חיבור API — נדרים פלוס
          </h3>
          <p className="text-xs text-slate-400">
            נשמר ברמת הטננט (`settings/api_keys`) ומוגן מאחורי השרת.
          </p>
        </div>
      </div>

      <label
        className={`flex items-center justify-between p-4 rounded-2xl border cursor-pointer transition ${
          paymentProvider === 'nedarim'
            ? 'bg-emerald-500/10 border-emerald-500/30'
            : isDark
            ? 'bg-slate-950/70 border-slate-800'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div>
          <span className={`text-xs sm:text-sm font-black block ${isDark ? 'text-white' : 'text-slate-900'}`}>
            קבע את נדרים פלוס כספק הסליקה הפעיל לטננט
          </span>
          <span className="text-[11px] text-slate-400">
            כשמופעל, שרית וכל טפסי הגבייה בטננט יסלקו ויפיקו קבלות דרך נדרים פלוס בלבד.
          </span>
        </div>
        <input
          type="checkbox"
          checked={paymentProvider === 'nedarim'}
          onChange={(e) => setPaymentProvider(e.target.checked ? 'nedarim' : 'kesher')}
          className="w-5 h-5 rounded text-indigo-600 cursor-pointer shrink-0"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>Mosad ID (מספר מוסד) *</label>
          <input
            type="text"
            value={mosadid}
            onChange={(e) => setMosadid(e.target.value)}
            required
            dir="ltr"
            className={`w-full h-11 px-3.5 rounded-xl border text-sm text-left outline-none transition ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>API Valid (טוקן אימות) *</label>
          <input
            type="text"
            value={apivalid}
            onChange={(e) => setApivalid(e.target.value)}
            required
            dir="ltr"
            className={`w-full h-11 px-3.5 rounded-xl border text-sm text-left outline-none transition ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>API Password (סיסמת דוחות וקבלות)</label>
          <input
            type="text"
            value={apipassword}
            onChange={(e) => setApipassword(e.target.value)}
            dir="ltr"
            className={`w-full h-11 px-3.5 rounded-xl border text-sm text-left outline-none transition ${inputClass}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={`block text-xs font-bold ${labelClass}`}>Group / קטגוריה (אופציונלי)</label>
          <input
            type="text"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className={`w-full h-11 px-3.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
          />
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer disabled:opacity-50 transition shadow-lg shadow-indigo-600/20"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>שמור הגדרות</span>
        </button>

        <button
          type="button"
          onClick={handleTest}
          disabled={testing || !mosadid || !apivalid}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border font-bold text-sm cursor-pointer disabled:opacity-50 transition ${
            isDark
              ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
              : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
          }`}
        >
          {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
          <span>בדוק חיבור</span>
        </button>
      </div>
    </form>
  );
};
