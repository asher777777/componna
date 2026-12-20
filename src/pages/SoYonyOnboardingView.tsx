import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Gift,
  Globe,
  Loader2,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { useSystemConnection } from '../core/connection/SystemConnectionContext';
import { WorkerOfficeCardDeck, type OfficeDeckCardItem } from '../modules/KosWorkers/components/WorkerOfficeCardDeck';
import { WorkerVoiceTextCapsule } from '../modules/KosWorkers/components/WorkerVoiceTextCapsule';

const ONBOARD_ENDPOINT =
  'https://us-central1-glowmanage.cloudfunctions.net/onboardYonySubdomain';

interface PainCard {
  id: string;
  rank: number;
  titleHe: string;
  valueHe: string;
  accentHex: string;
  beforeHe: string;
  afterHe: string;
  segmentId: string;
}

const YONY_PAIN_CARDS: PainCard[] = [
  {
    id: 'pain_1',
    rank: 1,
    titleHe: 'תדמית חובבנית והתמקחות מחיר',
    valueHe: 'מותג סמכותי',
    accentHex: '#f59e0b',
    beforeHe: 'לקוחות מתמקחים על מחיר כי הנראות מפוזרת ולא משדרת ערך.',
    afterHe: 'Brand DNA שלם שמבדל אותך ומעלה את הערך הנתפס מהשנייה הראשונה.',
    segmentId: 'seg_visual_upgrade',
  },
  {
    id: 'pain_2',
    rank: 2,
    titleHe: 'שריפת תקציב על דפים ריקים',
    valueHe: 'דפי המרה',
    accentHex: '#34d399',
    beforeHe: 'תנועה נשלחת לדפים איטיים שלא ממירים, ולידים נופלים בין הכיסאות.',
    afterHe: 'דפי נחיתה ממותגים עם טופס שמתריע לך ישירות לוואטסאפ.',
    segmentId: 'seg_landing_page',
  },
  {
    id: 'pain_3',
    rank: 3,
    titleHe: 'שיווק על עיוור מול מתחרים',
    valueHe: 'מודיעין שוק',
    accentHex: '#818cf8',
    beforeHe: 'כותבים מסרים בניחוש בלי לדעת איפה המתחרים חלשים.',
    afterHe: 'מחקר שוק ומתחרים שמזקק הצעת ערך מנצחת ויתרון תחרותי.',
    segmentId: 'seg_market_research',
  },
  {
    id: 'pain_4',
    rank: 4,
    titleHe: 'תלות בספקים יקרים ואיטיים',
    valueHe: 'בדקות — לא שבועות',
    accentHex: '#38bdf8',
    beforeHe: 'אלפי שקלים ושבועות המתנה בין מעצב, קופירייטר ובונה אתרים.',
    afterHe: 'סטודיו אחד מהיר שמעלה עמודים ונכסים באותו יום.',
    segmentId: 'seg_intro',
  },
  {
    id: 'pain_5',
    rank: 5,
    titleHe: 'חוסר אחידות בין נכסי העסק',
    valueHe: 'שפה אחידה',
    accentHex: '#a78bfa',
    beforeHe: 'כל עמוד ופרסום נראים כמו עסק אחר בצבעים ופונטים שונים.',
    afterHe: 'כל דף ותמונה שואבים אוטומטית מאותו ספר מותג מרכזי.',
    segmentId: 'seg_visual_upgrade',
  },
  {
    id: 'pain_6',
    rank: 6,
    titleHe: 'מחסור בתמונות וקופי שוטף',
    valueHe: 'קריאייטיב חי',
    accentHex: '#fb7185',
    beforeHe: 'תקועים בלי תמונות אווירה איכותיות או ניסוחים ממירים בעברית.',
    afterHe: 'תמונות ממותגות, הסרת רקע וכותרות מותאמות מותג בלחיצה.',
    segmentId: 'seg_visual_upgrade',
  },
  {
    id: 'pain_7',
    rank: 7,
    titleHe: 'נכסים ותובנות אבודים',
    valueHe: '1GB KosCloud',
    accentHex: '#2dd4bf',
    beforeHe: 'לוגואים, דוחות ותמונות מפוזרים בצ׳אטים ובכוננים ישנים.',
    afterHe: 'ספר מותג JSON + DOC ותיקיות מדיה מסודרות בבעלותך המלאה.',
    segmentId: 'seg_intro',
  },
  {
    id: 'pain_8',
    rank: 8,
    titleHe: 'ריטיינרים והפתעות בחשבון',
    valueHe: '200 ₪ חינם',
    accentHex: '#fbbf24',
    beforeHe: 'התחייבויות כובלות וחיובים לא צפויים על כל שינוי קטן.',
    afterHe: 'יוני ב-199 ₪/חודש — ואתה מקבל 200 ₪/חודש חינם בהשקה.',
    segmentId: 'seg_intro',
  },
];

interface WorkerSegmentMedia {
  segmentId: string;
  sceneRole?: string;
  videoUrl?: string;
  imageUrl?: string;
}

type PaymentPreference = 'free_trial' | 'google_pay' | 'card_scan';

const TOTAL_ONBOARDING_STEPS = 9;

export const SoYonyOnboardingView: React.FC = () => {
  const { db } = useSystemConnection();
  const navigate = useNavigate();

  const [yonyMedia, setYonyMedia] = useState<{
    avatarUrl: string;
    posterUrl: string;
    segments: WorkerSegmentMedia[];
  }>({
    avatarUrl: '',
    posterUrl: '',
    segments: [],
  });

  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Stage UI state (all inside the 9:16 frame!)
  const [deckPage, setDeckPage] = useState<0 | 1>(0);
  const [selectedPain, setSelectedPain] = useState<PainCard | null>(null);
  const [videoPhase, setVideoPhase] = useState<'intro' | 'waiting'>('intro');
  const [ceremonyOpen, setCeremonyOpen] = useState(false);
  const [step, setStep] = useState<number>(1);

  // Onboarding / Contract form state
  const [subdomain, setSubdomain] = useState('');
  const [subdomainStatus, setSubdomainStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [nickname, setNickname] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [existingSiteOrSocialUrl, setExistingSiteOrSocialUrl] = useState('');
  const [paymentPreference, setPaymentPreference] = useState<PaymentPreference>('free_trial');
  const [cardLast4, setCardLast4] = useState('');
  const [cardScanPreviewName, setCardScanPreviewName] = useState('');
  const [gpayStatusNote, setGpayStatusNote] = useState<string | null>(null);
  const [hasSigned, setHasSigned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    subdomain: string;
    fullDomain: string;
    contractId: string;
    pdfUrl: string;
    whatsappSent?: boolean;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // Load Yoni's real videos & avatar from Firestore
  useEffect(() => {
    if (!db) return;
    let cancelled = false;
    getDoc(doc(db, 'tenants', '_public', 'workers', 'yony_branding'))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const d = snap.data() as any;
        const segs: WorkerSegmentMedia[] = Array.isArray(d?.segments) ? d.segments : [];
        const avatar = d?.media?.avatarImageUrl || d?.media?.shots?.greeting || '';
        const poster =
          d?.media?.shots?.greeting ||
          segs.find((s) => s.imageUrl)?.imageUrl ||
          avatar;
        setYonyMedia({ avatarUrl: avatar, posterUrl: poster, segments: segs });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db]);

  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const stopVoiceRecognition = () => {
    try {
      recognitionRef.current?.stop?.();
    } catch {}
    setIsListening(false);
  };

  const toggleVoiceRecognition = (onTranscript: (text: string) => void) => {
    if (isListening) {
      stopVoiceRecognition();
      return;
    }
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = 'he-IL';
      rec.interimResults = false;
      rec.onresult = (evt: any) => {
        const transcript = evt?.results?.[0]?.[0]?.transcript || '';
        if (transcript) onTranscript(transcript);
      };
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  // Auto-save conversational draft so every step is preserved
  useEffect(() => {
    try {
      const saved = localStorage.getItem('kosun_so_yony_draft_v1');
      if (saved) {
        const d = JSON.parse(saved);
        if (d.nickname) setNickname(d.nickname);
        if (d.companyName) setCompanyName(d.companyName);
        if (d.gender === 'female' || d.gender === 'male') setGender(d.gender);
        if (d.ownerPhone) setOwnerPhone(d.ownerPhone);
        if (d.subdomain) setSubdomain(d.subdomain);
        if (d.username) setUsername(d.username);
        if (d.existingSiteOrSocialUrl) setExistingSiteOrSocialUrl(d.existingSiteOrSocialUrl);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        'kosun_so_yony_draft_v1',
        JSON.stringify({
          nickname,
          companyName,
          gender,
          ownerPhone,
          subdomain,
          username,
          existingSiteOrSocialUrl,
        })
      );
    } catch {}
  }, [nickname, companyName, gender, ownerPhone, subdomain, username, existingSiteOrSocialUrl]);

  // Active background video: selected pain card -> intro -> waiting loop
  const activeVideoUrl = useMemo(() => {
    if (selectedPain) {
      const matched = yonyMedia.segments.find(
        (s) => s.segmentId === selectedPain.segmentId && s.videoUrl
      );
      if (matched?.videoUrl) return matched.videoUrl;
    }

    if (videoPhase === 'waiting') {
      const waitingSeg = yonyMedia.segments.find(
        (s) =>
          (s.segmentId === 'seg_waiting_loop' || s.sceneRole === 'waiting_loop') &&
          Boolean(s.videoUrl)
      );
      if (waitingSeg?.videoUrl) return waitingSeg.videoUrl;
    }

    const intro = yonyMedia.segments.find(
      (s) => (s.segmentId === 'seg_intro' || s.sceneRole === 'intro') && s.videoUrl
    );
    if (intro?.videoUrl) return intro.videoUrl;
    return yonyMedia.segments.find((s) => Boolean(s.videoUrl))?.videoUrl || '';
  }, [yonyMedia.segments, selectedPain, videoPhase]);

  const shouldLoopVideo = Boolean(selectedPain) || videoPhase === 'waiting';

  // Ensure video resumes playing if waiting_loop falls back to the same seg_intro URL
  useEffect(() => {
    if (!selectedPain && videoPhase === 'waiting' && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [videoPhase, selectedPain, activeVideoUrl]);

  // Switch to waiting loop when capsule opens + read step instructions via browser SpeechSynthesis
  useEffect(() => {
    if (ceremonyOpen) {
      setVideoPhase('waiting');
    }
  }, [ceremonyOpen]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!ceremonyOpen || result || muted) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
      return;
    }
    const cleanName = nickname.trim();
    const cleanComp = companyName.trim() || 'העסק שלך';
    const prompts: Record<number, string> = {
      1: 'איך תרצה שאקרא לך?',
      2: `נעים מאוד ${cleanName}! מה שם החברה או העסק שלך?`,
      3: `היי ${cleanName}, במיוחד עבור ${cleanComp}: קבל חודש ראשון במאתיים שקלים חינם לגיוס יוני!`,
      4: `${cleanName}, לאיזה מספר וואטסאפ לשלוח את ההסכם ופרטי הגישה?`,
      5: `${cleanName}, בחר את כתובת המשרד של ${cleanComp}`,
      6: `${cleanName}, הגדר שם משתמש וסיסמה לכניסה למשרד`,
      7: `${cleanName}, יש ל-${cleanComp} אתר קיים או עמוד ברשתות החברתיות?`,
      8: `${cleanName}, באיזה אמצעי תרצה לאמת את ההצטרפות?`,
      9: `${cleanName}, חתימה דיגיטלית קצרה והמשרד שלך באוויר. לאחר חודש הניסיון תידרש הזנת פרטי אשראי, ואצלנו אין מינוס אף פעם.`,
    };
    const msg = prompts[step];
    if (!msg) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(msg);
      utter.lang = 'he-IL';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {}
  }, [ceremonyOpen, step, result, muted]);

  // Subdomain availability check
  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (!clean) {
      setSubdomainStatus('idle');
      return;
    }
    if (!/^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/.test(clean)) {
      setSubdomainStatus('invalid');
      return;
    }
    setSubdomainStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `${ONBOARD_ENDPOINT}?checkSubdomain=${encodeURIComponent(clean)}`
        );
        const data = await res.json();
        setSubdomainStatus(data?.available ? 'available' : 'taken');
      } catch {
        setSubdomainStatus('idle');
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [subdomain]);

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

  const openCeremony = () => {
    setErrorMsg(null);
    setStep(1);
    setCeremonyOpen(true);
  };

  const goBackStep = () => {
    setErrorMsg(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const goNextStep = () => {
    setErrorMsg(null);
    if (step === 1 && !nickname.trim()) {
      setErrorMsg('נא להזין כינוי או שם פרטי.');
      return;
    }
    if (step === 2 && !companyName.trim()) {
      setErrorMsg('נא להזין את שם החברה או העסק.');
      return;
    }
    if (step === 4 && !ownerPhone.trim()) {
      setErrorMsg('נא להזין מספר טלפון וואטסאפ.');
      return;
    }
    if (step === 5) {
      const cleanSub = subdomain.trim().toLowerCase();
      if (!cleanSub || subdomainStatus === 'invalid') {
        setErrorMsg('יש להזין סאב-דומיין תקין באנגלית (2–32 תווים).');
        return;
      }
      if (subdomainStatus === 'checking') {
        setErrorMsg('בודק זמינות סאב-דומיין, המתן רגע...');
        return;
      }
      if (subdomainStatus === 'taken') {
        setErrorMsg('הסאב-דומיין תפוס — בחר שם אחר.');
        return;
      }
    }
    if (step === 6 && (!username.trim() || !password.trim())) {
      setErrorMsg('נא להזין שם משתמש וסיסמה.');
      return;
    }
    setStep((prev) => Math.min(TOTAL_ONBOARDING_STEPS, prev + 1));
  };

  const handleGooglePay = async () => {
    setErrorMsg(null);
    setGpayStatusNote(null);
    setPaymentPreference('google_pay');

    if (typeof window !== 'undefined' && 'PaymentRequest' in window) {
      try {
        const request = new window.PaymentRequest(
          [
            {
              supportedMethods: 'https://google.com/pay',
              data: {
                environment: 'TEST',
                apiVersion: 2,
                apiVersionMinor: 0,
                allowedPaymentMethods: [
                  {
                    type: 'CARD',
                    parameters: {
                      allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
                      allowedCardNetworks: ['VISA', 'MASTERCARD'],
                    },
                  },
                ],
                merchantInfo: { merchantName: 'KOSUN' },
                transactionInfo: {
                  totalPriceStatus: 'FINAL',
                  totalPrice: '0.00',
                  currencyCode: 'ILS',
                },
              },
            },
          ],
          {
            total: {
              label: 'חודש ניסיון חינם — יוני (KOSUN)',
              amount: { currency: 'ILS', value: '0.00' },
            },
          }
        );
        const canPay = await request.canMakePayment();
        if (canPay) {
          const response = await request.show();
          await response.complete('success');
          setGpayStatusNote('אומת בהצלחה באמצעות Google Pay');
          setStep(9);
          return;
        }
      } catch {
        // Graceful fallback below if unsupported or dismissed in desktop/sandbox
      }
    }

    setGpayStatusNote('Google Pay נבחר (אימות יושלם בהמשך החיוב — 0 ₪ היום)');
    setStep(9);
  };

  const handleSubmitContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanSub = subdomain.trim().toLowerCase();

    if (!cleanSub || subdomainStatus === 'invalid') {
      setErrorMsg('יש להזין סאב-דומיין תקין באנגלית (2–32 תווים).');
      return;
    }
    if (subdomainStatus === 'taken') {
      setErrorMsg('הסאב-דומיין תפוס — בחר שם אחר.');
      return;
    }
    if (!nickname.trim() || !companyName.trim() || !ownerPhone.trim() || !username.trim() || !password.trim()) {
      setErrorMsg('נא למלא את כל פרטי החשבון הנדרשים.');
      return;
    }
    if (!hasSigned || !canvasRef.current) {
      setErrorMsg('נא לחתום דיגיטלית בתיבת החתימה.');
      return;
    }

    const signatureDataUrl = canvasRef.current.toDataURL('image/png');
    setSubmitting(true);
    try {
      const resp = await fetch(ONBOARD_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subdomain: cleanSub,
          nickname: nickname.trim(),
          companyName: companyName.trim(),
          gender,
          ownerPhone: ownerPhone.trim(),
          username: username.trim(),
          password: password.trim(),
          existingSiteOrSocialUrl: existingSiteOrSocialUrl.trim() || undefined,
          paymentPreference,
          cardLast4: cardLast4.trim() || undefined,
          signatureDataUrl,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json?.success) {
        throw new Error(json?.error || 'אירעה שגיאה בהקמת המשרד.');
      }

      try {
        localStorage.setItem(
          `kosun_${cleanSub}_onboarding_profile`,
          JSON.stringify({
            nickname: nickname.trim(),
            companyName: companyName.trim(),
            gender,
          })
        );
      } catch {}

      setResult({
        subdomain: json.subdomain,
        fullDomain: json.fullDomain,
        contractId: json.contractId,
        pdfUrl: json.pdfUrl,
        whatsappSent: json.whatsappSent,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'שגיאה בהקמת המשרד.');
    } finally {
      setSubmitting(false);
    }
  };

  const visibleCards = YONY_PAIN_CARDS.slice(deckPage * 4, deckPage * 4 + 4);
  const deckItems: OfficeDeckCardItem[] = visibleCards.map((c) => ({
    id: c.id,
    titleHe: `${c.rank}. ${c.titleHe}`,
    valueHe: c.valueHe,
    accentHex: c.accentHex,
    hasDot: selectedPain?.id === c.id,
    onClick: () => setSelectedPain((prev) => (prev?.id === c.id ? null : c)),
  }));

  return (
    <div
      dir="rtl"
      className="h-[100dvh] w-screen bg-[#020611] flex items-center justify-center overflow-hidden select-none"
    >
      {/* 9:16 Stage Frame matching WorkerStageCanvas */}
      <div className="relative h-[min(100dvh,940px)] w-full max-w-[430px] aspect-[9/16] bg-slate-950 sm:rounded-[28px] overflow-hidden shadow-[0_30px_90px_rgba(0,0,0,0.85)] border border-white/10">
        {/* Background Full-Bleed Video / Poster */}
        {activeVideoUrl ? (
          <video
            ref={videoRef}
            key={activeVideoUrl}
            src={activeVideoUrl}
            poster={yonyMedia.posterUrl || undefined}
            autoPlay
            loop={shouldLoopVideo}
            onEnded={() => {
              if (!selectedPain && videoPhase === 'intro') {
                setVideoPhase('waiting');
              }
            }}
            muted={muted}
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : yonyMedia.posterUrl ? (
          <img
            src={yonyMedia.posterUrl}
            alt="יוני — מיתוג וצמיחה"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900 via-[#07152a] to-slate-950" />
        )}

        {/* Top & Bottom cinematic vignette */}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-transparent to-slate-950/90 pointer-events-none" />

        {/* TOP CAPSULE + SOUND TOGGLE + BACK TO LISTING */}
        <div className="absolute top-3 inset-x-3 z-30 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            title="חזרה לכל העובדים"
            className="w-9 h-9 rounded-full bg-slate-950/80 border border-white/20 text-white flex items-center justify-center backdrop-blur-md shrink-0 cursor-pointer hover:bg-slate-900"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="flex-1 min-w-0 rounded-full bg-[#0a1426]/88 backdrop-blur-xl border border-amber-300/35 px-3 py-1.5 flex items-center gap-2.5 shadow-xl">
            {yonyMedia.avatarUrl ? (
              <img
                src={yonyMedia.avatarUrl}
                alt="רועי & יוני"
                className="w-8 h-8 rounded-full object-cover border border-amber-300/50 shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </span>
            )}
            <div className="min-w-0 flex-1 text-right">
              <div className="text-xs font-black text-white truncate">
                רועי · קבל את יוני ב-200 ₪ חינם
              </div>
              <div className="text-[10px] font-bold text-amber-200 truncate">
                במקום 199 ₪/חודש — מענק חודשי מלא במתנה
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'הפעל שמע' : 'השתק'}
            className="w-9 h-9 rounded-full bg-slate-950/80 border border-white/20 text-white flex items-center justify-center backdrop-blur-md shrink-0 cursor-pointer hover:bg-slate-900"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
          </button>
        </div>

        {/* SELECTED PAIN CARD GLASS POPUP OVER VIDEO */}
        {selectedPain && !ceremonyOpen && (
          <div className="absolute top-20 inset-x-3 z-30 rounded-2xl bg-[#071525]/92 backdrop-blur-xl border border-white/20 p-3.5 shadow-2xl space-y-2 text-right">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-black"
                style={{ color: selectedPain.accentHex }}
              >
                {selectedPain.rank}. {selectedPain.titleHe}
              </span>
              <button
                type="button"
                onClick={() => setSelectedPain(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[11px] text-rose-200/90 leading-snug">
              <strong className="text-rose-300">לפני: </strong>
              {selectedPain.beforeHe}
            </div>
            <div className="text-[11px] text-emerald-200 leading-snug">
              <strong className="text-emerald-300">אחרי יוני: </strong>
              {selectedPain.afterHe}
            </div>
          </div>
        )}

        {/* BOTTOM DUMB DECK (2x2 PAIN CARDS) + YELLOW HIRE CTA */}
        {!ceremonyOpen && (
          <div className="absolute inset-x-3 bottom-3 z-30 flex flex-col gap-2">
            {/* Deck page switcher pill */}
            <div className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[10px] font-bold text-slate-200 backdrop-blur-md">
                <Gift className="w-3 h-3 text-amber-300" />
                <span>מה יוני פותר לך ({deckPage === 0 ? '1–4' : '5–8'} מתוך 8)</span>
              </span>
              <button
                type="button"
                onClick={() => setDeckPage((p) => (p === 0 ? 1 : 0))}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-950/85 hover:bg-slate-900 border border-amber-300/40 text-[10px] font-black text-amber-200 backdrop-blur-md cursor-pointer"
              >
                {deckPage === 0 ? (
                  <>
                    <span>עוד 4 בעיות</span>
                    <ChevronLeft className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    <ChevronRight className="w-3 h-3" />
                    <span>חזור ל-1–4</span>
                  </>
                )}
              </button>
            </div>

            {/* Shared Dumb 2x2 Card Deck */}
            <WorkerOfficeCardDeck items={deckItems} />

            {/* Yellow CTA matching WorkerStageCanvas */}
            <button
              type="button"
              onClick={openCeremony}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-slate-950 font-black text-sm shadow-[0_12px_30px_rgba(251,191,36,0.45)] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>להפעלת יוני ב-200 ₪/חודש חינם לחץ</span>
            </button>
          </div>
        )}

        {/* COMPACT SINGLE-QUESTION 9:16 GLASS CAPSULE (Waiting video remains visible in background) */}
        {ceremonyOpen && (
          <div className="absolute inset-x-3 bottom-3 z-40 max-h-[68dvh] overflow-y-auto">
            {result ? (
              <div className="rounded-2xl bg-[#071726]/[0.72] backdrop-blur-md border border-emerald-400/40 p-4 space-y-3 text-center shadow-2xl">
                <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" />
                <h2 className="text-base font-black text-white">
                  המשרד של {companyName} מוכן!
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  שלחנו לוואטסאפ שלך את <strong className="text-emerald-300">ההסכם החתום</strong>, כתובת המשרד, שם המשתמש והסיסמה.
                </p>
                <div
                  dir="ltr"
                  className="rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-xs font-mono text-cyan-300"
                >
                  https://{result.fullDomain}
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  <a
                    href={`https://${result.fullDomain}`}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <span>כניסה למשרד שלי</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {result.pdfUrl && (
                    <a
                      href={result.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <span>צפייה בהסכם החתום (PDF)</span>
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#071726]/[0.58] border border-cyan-300/30 p-3.5 shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md space-y-3 text-right">
                {/* Header: Back Arrow + Close (Natural conversation — no step numbers) */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    {step > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          stopVoiceRecognition();
                          goBackStep();
                        }}
                        aria-label="חזרה"
                        className="p-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
                      >
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stopVoiceRecognition();
                      setCeremonyOpen(false);
                    }}
                    aria-label="סגור"
                    className="p-1.5 rounded-xl bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Nickname */}
                {step === 1 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                      איך תרצה שאקרא לך?
                    </h3>
                    <div className="-mx-3.5 -mb-3.5">
                      <WorkerVoiceTextCapsule
                        value={nickname}
                        onChange={setNickname}
                        onSubmit={goNextStep}
                        isListening={isListening}
                        onToggleListening={() => toggleVoiceRecognition((t) => setNickname(t))}
                        placeholderHe="השם או הכינוי שלך..."
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {/* Company Name + Gender */}
                {step === 2 && (
                  <div className="space-y-3">
                    <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                      נעים מאוד {nickname.trim()}! מה שם החברה או העסק שלך?
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(['male', 'female'] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGender(g)}
                          className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                            gender === g
                              ? 'bg-cyan-400/20 border-cyan-300 text-cyan-100'
                              : 'bg-[#071726]/60 border-white/15 text-slate-300'
                          }`}
                        >
                          {g === 'male' ? 'פנייה בזכר' : 'פנייה בנקבה'}
                        </button>
                      ))}
                    </div>
                    <div className="-mx-3.5 -mb-3.5">
                      <WorkerVoiceTextCapsule
                        value={companyName}
                        onChange={setCompanyName}
                        onSubmit={goNextStep}
                        isListening={isListening}
                        onToggleListening={() => toggleVoiceRecognition((t) => setCompanyName(t))}
                        placeholderHe="לדוגמה: סטודיו אור..."
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {/* Step 3: 200 NIS Free Month Offer */}
                {step === 3 && (
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-amber-400/10 border border-amber-300/35 p-4 space-y-2">
                      <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-black">
                        <Gift className="w-4 h-4" />
                        <span>הטבת השקה בלעדית</span>
                      </div>
                      <h3 className="text-base font-black text-white leading-snug">
                        היי {nickname.trim()}, במיוחד עבור {companyName.trim()}: קבל חודש ראשון ב-200 ₪ חינם לגיוס יוני!
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={goNextStep}
                      className="w-full py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-950 font-black text-xs cursor-pointer"
                    >
                      מאשר וממשיך
                    </button>
                  </div>
                )}

                {/* WhatsApp Phone */}
                {step === 4 && (
                  <div className="space-y-3">
                    <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                      {nickname.trim()}, לאיזה מספר וואטסאפ לשלוח את ההסכם ופרטי הגישה?
                    </h3>
                    <div className="-mx-3.5 -mb-3.5">
                      <WorkerVoiceTextCapsule
                        value={ownerPhone}
                        onChange={setOwnerPhone}
                        onSubmit={goNextStep}
                        isListening={isListening}
                        onToggleListening={() =>
                          toggleVoiceRecognition((t) => setOwnerPhone(t.replace(/\s+/g, '')))
                        }
                        inputType="tel"
                        inputMode="tel"
                        dir="ltr"
                        placeholderHe="050-0000000"
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {/* Subdomain */}
                {step === 5 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                      {nickname.trim()}, בחר את כתובת המשרד של {companyName.trim()}:
                    </h3>
                    {subdomain.trim() && (
                      <div dir="ltr" className="text-[11px] font-mono text-cyan-200 flex items-center justify-between px-1">
                        <span>{subdomain.trim().toLowerCase()}.kosun.pro</span>
                        {subdomainStatus === 'available' && (
                          <span className="text-emerald-400 font-bold" dir="rtl">פנוי להקמה</span>
                        )}
                        {subdomainStatus === 'taken' && (
                          <span className="text-rose-400 font-bold" dir="rtl">תפוס — בחר שם אחר</span>
                        )}
                        {subdomainStatus === 'invalid' && (
                          <span className="text-amber-300" dir="rtl">אותיות באנגלית ומספרים (2–32)</span>
                        )}
                      </div>
                    )}
                    <div className="-mx-3.5 -mb-3.5">
                      <WorkerVoiceTextCapsule
                        value={subdomain}
                        onChange={(v) => setSubdomain(v.toLowerCase())}
                        onSubmit={goNextStep}
                        isListening={isListening}
                        onToggleListening={() =>
                          toggleVoiceRecognition((t) =>
                            setSubdomain(t.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                          )
                        }
                        dir="ltr"
                        placeholderHe="mybrand"
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                {/* Step 6: Username & Password */}
                {step === 6 && (
                  <div className="space-y-3">
                    <h3 className="text-base font-black text-white leading-snug">
                      {nickname.trim()}, הגדר שם משתמש וסיסמה לכניסה למשרד:
                    </h3>
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          שם משתמש
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full rounded-2xl bg-slate-900 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          סיסמה
                        </label>
                        <input
                          type="password"
                          dir="ltr"
                          autoFocus
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              goNextStep();
                            }
                          }}
                          placeholder="••••••"
                          className="w-full rounded-2xl bg-slate-900 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={goNextStep}
                      className="w-full py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-950 font-black text-xs cursor-pointer"
                    >
                      המשך
                    </button>
                  </div>
                )}

                {/* Step 7: Existing Site or Social Media URL (optional) */}
                {step === 7 && (
                  <div className="space-y-3">
                    <h3 className="text-base font-black text-white leading-snug">
                      {nickname.trim()}, יש ל-{companyName.trim()} אתר קיים או עמוד ברשתות החברתיות?
                    </h3>
                    <input
                      type="url"
                      dir="ltr"
                      autoFocus
                      value={existingSiteOrSocialUrl}
                      onChange={(e) => setExistingSiteOrSocialUrl(e.target.value)}
                      placeholder="https://instagram.com/..."
                      className="w-full rounded-2xl bg-slate-900 border border-white/15 px-3.5 py-3 text-sm text-white focus:outline-none focus:border-amber-400"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={goNextStep}
                        className="col-span-2 py-3 rounded-2xl bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        המשך
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExistingSiteOrSocialUrl('');
                          setErrorMsg(null);
                          setStep(8);
                        }}
                        className="py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-slate-200 font-bold text-xs cursor-pointer"
                      >
                        דלג
                      </button>
                    </div>
                  </div>
                )}

                {/* Step 8: Payment / Verification */}
                {step === 8 && (
                  <div className="space-y-3">
                    <h3 className="text-base font-black text-white leading-snug">
                      אמצעי אימות לחודש הניסיון
                    </h3>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentPreference('free_trial');
                          setGpayStatusNote(null);
                          setStep(9);
                        }}
                        className={`w-full p-3 rounded-2xl border text-right flex items-center gap-2.5 transition cursor-pointer ${
                          paymentPreference === 'free_trial'
                            ? 'bg-amber-400/15 border-amber-400 text-white'
                            : 'bg-slate-900 border-white/15 text-slate-200 hover:border-white/30'
                        }`}
                      >
                        <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                        <span className="text-xs font-black">
                          המשך בחודש ניסיון חינם (ללא כרטיס עכשיו)
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleGooglePay}
                        className={`w-full p-3 rounded-2xl border text-right flex items-center gap-2.5 transition cursor-pointer ${
                          paymentPreference === 'google_pay'
                            ? 'bg-amber-400/15 border-amber-400 text-white'
                            : 'bg-slate-900 border-white/15 text-slate-200 hover:border-white/30'
                        }`}
                      >
                        <Smartphone className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span className="text-xs font-black">תשלום מהיר ב-Google Pay</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPaymentPreference('card_scan');
                          setGpayStatusNote(null);
                        }}
                        className={`w-full p-3 rounded-2xl border text-right flex items-center gap-2.5 transition cursor-pointer ${
                          paymentPreference === 'card_scan'
                            ? 'bg-amber-400/15 border-amber-400 text-white'
                            : 'bg-slate-900 border-white/15 text-slate-200 hover:border-white/30'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 text-sky-300 shrink-0" />
                        <span className="text-xs font-black">סריקת כרטיס אשראי</span>
                      </button>
                    </div>

                    {paymentPreference === 'card_scan' && (
                      <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-3 space-y-2.5">
                        <label className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                          <Camera className="w-4 h-4 text-sky-300" />
                          <span>{cardScanPreviewName ? `נבחר: ${cardScanPreviewName}` : 'צלם / סרוק כרטיס אשראי'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) setCardScanPreviewName(f.name);
                            }}
                          />
                        </label>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-300 mb-1">
                            או הזן 4 ספרות אחרונות של הכרטיס
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={4}
                            inputMode="numeric"
                            value={cardLast4}
                            onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="1234"
                            className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={goNextStep}
                          className="w-full py-2.5 rounded-xl bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-950 font-black text-xs cursor-pointer"
                        >
                          המשך לחתימה
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 9: Digital Signature + Legal Clarification */}
                {step === 9 && (
                  <form onSubmit={handleSubmitContract} className="space-y-3">
                    <h3 className="text-base font-black text-white leading-snug">
                      חתימה דיגיטלית ואישור ההסכם
                    </h3>

                    <div className="rounded-xl bg-amber-400/10 border border-amber-300/30 px-3 py-2 text-[11px] font-bold text-amber-100 leading-relaxed">
                      לאחר חודש הניסיון תידרש הזנת פרטי אשראי להמשך פעילות · אצלנו אין מינוס אף פעם
                    </div>

                    {gpayStatusNote && (
                      <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-1.5 text-[11px] text-emerald-200 font-bold">
                        {gpayStatusNote}
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <PenTool className="w-3.5 h-3.5 text-amber-300" />
                          <span>חתום כאן באצבע או בעכבר</span>
                        </span>
                        <button
                          type="button"
                          onClick={clearSignature}
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>נקה</span>
                        </button>
                      </div>
                      <canvas
                        ref={canvasRef}
                        width={360}
                        height={110}
                        onPointerDown={startDraw}
                        onPointerMove={moveDraw}
                        onPointerUp={endDraw}
                        onPointerLeave={endDraw}
                        className="w-full h-[100px] rounded-2xl bg-white border border-slate-300 touch-none cursor-crosshair"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-l from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 disabled:opacity-60 text-slate-950 font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>מקים משרד ושולח לוואטסאפ...</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-4 h-4" />
                          <span>חתום, הקם משרד ושלח לוואטסאפ</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                {errorMsg && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-[11px] text-rose-200">
                    {errorMsg}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SoYonyOnboardingView;
