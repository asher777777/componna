import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, Globe, Lock, MessageCircle, Sparkles, User } from 'lucide-react';

interface OnboardingSessionInfo {
  name: string;
  phone: string;
  coins: number;
  status: string;
  subdomain?: string;
  username?: string;
  waReturnUrl: string;
}

const FUNCTIONS_BASE = 'https://us-central1-glowmanage.cloudfunctions.net';

export const WhatsAppOnboardingPage: React.FC = () => {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const token = (params.get('token') || '').trim();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [session, setSession] = useState<OnboardingSessionInfo | null>(null);

  const [username, setUsername] = useState('');
  const [domainLangHint, setDomainLangHint] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [completedResult, setCompletedResult] = useState<{
    subdomain: string;
    fullDomain: string;
    coins: number;
    waReturnUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadError('חסר קוד הרשמה בקישור. פתח את הקישור שנשלח אליך בוואטסאפ.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(
          `${FUNCTIONS_BASE}/getWhatsAppOnboardingSession?token=${encodeURIComponent(token)}`
        );
        const data = await resp.json();
        if (cancelled) return;
        if (!resp.ok || !data.success) {
          setLoadError(data.error || 'לא ניתן לטעון את פרטי ההרשמה.');
        } else {
          setSession(data);
          if (data.status === 'completed' && data.subdomain) {
            setCompletedResult({
              subdomain: data.subdomain,
              fullDomain: `${data.subdomain}.kosun.pro`,
              coins: Number(data.coins || 100),
              waReturnUrl: data.waReturnUrl || 'https://wa.me/972544567299',
            });
          }
        }
      } catch {
        if (!cancelled) setLoadError('שגיאת תקשורת מול השרת. נסה שוב בעוד רגע.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const cleanSubdomainPreview = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (cleanSubdomainPreview.length < 3 || cleanSubdomainPreview.length > 30) {
      setSubmitError('שם המשתמש חייב להכיל 3–30 תווים באנגלית (אותיות קטנות, מספרים או מקף).');
      return;
    }
    if (password.length < 6) {
      setSubmitError('הסיסמה חייבת להכיל לפחות 6 תווים.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('הסיסמאות אינן תואמות.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch(`${FUNCTIONS_BASE}/completeWhatsAppOnboarding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          username: cleanSubdomainPreview,
          password,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        setSubmitError(data.error || 'אירעה שגיאה בפתיחת המשרד הדיגיטלי.');
        return;
      }

      const resultPayload = {
        subdomain: data.subdomain,
        fullDomain: data.fullDomain,
        coins: Number(data.coins || 100),
        waReturnUrl: data.waReturnUrl || session?.waReturnUrl || 'https://wa.me/972544567299',
      };
      setCompletedResult(resultPayload);

      // Redirect back to the WhatsApp chat shortly after approval
      window.setTimeout(() => {
        window.location.href = resultPayload.waReturnUrl;
      }, 1800);
    } catch {
      setSubmitError('שגיאת חיבור. נסה שוב.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-4 sm:p-6"
    >
      <div className="w-full max-w-lg rounded-3xl border border-slate-800/80 bg-slate-900/85 backdrop-blur-xl shadow-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">KOSUN · פתיחת משרד דיגיטלי</h1>
              <p className="text-xs text-slate-400">הפיכת האינטרקציה לנכס דיגיטלי מניב</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-xs font-bold text-amber-300">
            <Coins className="w-3.5 h-3.5" />
            100 מטבעות
          </span>
        </div>

        {loading && (
          <div className="py-12 text-center text-slate-400 text-sm">טוען את פרטי ההרשמה שלך...</div>
        )}

        {!loading && loadError && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
            <p className="text-rose-200 text-sm font-medium">{loadError}</p>
          </div>
        )}

        {!loading && !loadError && completedResult && (
          <div className="space-y-5 text-center py-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white mb-1">המשרד הדיגיטלי שלך נפתח בהצלחה!</h2>
              <p className="text-sm text-slate-300">
                טענו לחשבונך <span className="text-amber-300 font-bold">{completedResult.coins} מטבעות</span>. מעבירים אותך בחזרה לשיחת הוואטסאפ...
              </p>
            </div>

            <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 text-right space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">כתובת המשרד:</span>
                <span className="text-emerald-300 font-mono" dir="ltr">
                  https://{completedResult.fullDomain}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">שם משתמש:</span>
                <span className="text-white font-mono" dir="ltr">
                  {completedResult.subdomain}
                </span>
              </div>
            </div>

            <a
              href={completedResult.waReturnUrl}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3.5 px-5 transition"
            >
              <MessageCircle className="w-5 h-5" />
              חזרה לשיחת הוואטסאפ
            </a>
          </div>
        )}

        {!loading && !loadError && session && !completedResult && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2.5 text-sm">
              <div className="text-xs font-semibold text-slate-400 mb-1">פרטים שנאספו בשיחה:</div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">שם מלא:</span>
                <span className="font-semibold text-white">{session.name || 'אורח'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">וואטסאפ מאומת:</span>
                <span className="font-mono text-slate-200" dir="ltr">
                  {session.phone}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">מענק פתיחה:</span>
                <span className="font-bold text-amber-300">{session.coins} מטבעות (ללא התחייבות, ללא מינוס)</span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                בחר שם משתמש (כתובת המשרד הדיגיטלי שלך)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  dir="ltr"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  pattern="[a-z0-9-]{3,30}"
                  value={username}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const filtered = raw.toLowerCase().replace(/[^a-z0-9-]/g, '');
                    setDomainLangHint(raw.toLowerCase() !== filtered);
                    setUsername(filtered);
                  }}
                  placeholder="mybusiness"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none pr-10 pl-4 py-3 text-sm text-white font-mono"
                  required
                />
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400" dir="ltr">
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>https://{cleanSubdomainPreview || 'yourname'}.kosun.pro</span>
              </div>
              <p className={`mt-1 text-xs ${domainLangHint ? 'text-amber-300 font-medium' : 'text-slate-400'}`}>
                באנגלית בלבד: אותיות קטנות (a-z), ספרות ומקף (-) — ללא עברית או רווחים.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">בחר סיסמה</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="לפחות 6 תווים"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none pr-10 pl-4 py-3 text-sm text-white"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">אימות סיסמה</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  dir="ltr"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="הקלד שוב את הסיסמה"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none pr-10 pl-4 py-3 text-sm text-white"
                  required
                />
              </div>
            </div>

            {submitError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold py-3.5 px-5 transition disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-5 h-5" />
              {submitting ? 'פותח את המשרד הדיגיטלי...' : 'אישור ופתיחת המשרד עם 100 מטבעות'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
