import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const TARGET_BUCKET = 'glowmanage.firebasestorage.app';
const WORKER_ID = 'sarit_accounting';

const SARIT_DIR =
  process.argv[2] ||
  'C:/Users/ovt57/.gemini/antigravity/brain/7da2fc04-f2d3-4d31-8e41-299e8dd05ba1/scratch/sarit';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
    storageBucket: TARGET_BUCKET,
  },
  'import-sarit-worker'
);

const db = app.firestore();
const bucket = app.storage().bucket(TARGET_BUCKET);

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.json': 'application/json',
  };
  return map[ext] || 'application/octet-stream';
}

async function uploadLocalFile(localPath, storageRelPath) {
  if (!fs.existsSync(localPath)) {
    console.warn(`[importSaritWorker] Missing file: ${localPath}`);
    return '';
  }
  const storagePath = `tenants/_public/workers/${WORKER_ID}/${storageRelPath}`;
  const token = crypto.randomUUID();
  const buf = fs.readFileSync(localPath);
  const fileRef = bucket.file(storagePath);
  await fileRef.save(buf, {
    resumable: buf.length > 10 * 1024 * 1024,
    contentType: getContentType(localPath),
    metadata: {
      metadata: {
        firebaseStorageDownloadTokens: token,
        workerId: WORKER_ID,
      },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${TARGET_BUCKET}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;
}

async function main() {
  console.log(`[importSaritWorker] Reading Sarit kit from: ${SARIT_DIR}`);
  const manifestPath = path.join(SARIT_DIR, 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};

  // 1. Upload master & shots
  const masterUrl = await uploadLocalFile(path.join(SARIT_DIR, 'master.jpg'), 'master.jpg');
  const shotNames = ['idle', 'happy', 'empathy', 'explaining', 'thinking', 'closing'];
  const shotUrls = {};
  for (const s of shotNames) {
    shotUrls[s] = await uploadLocalFile(path.join(SARIT_DIR, 'shots', `${s}.jpg`), `shots/${s}.jpg`);
  }

  // 2. Upload videos & welcome audio
  const welcomeMp4Url = await uploadLocalFile(path.join(SARIT_DIR, 'welcome.mp4'), 'welcome.mp4');
  const entryLoopMp4Url = await uploadLocalFile(path.join(SARIT_DIR, 'entry_loop.mp4'), 'entry_loop.mp4');
  const waitingLoopMp4Url = await uploadLocalFile(path.join(SARIT_DIR, 'waiting_loop.mp4'), 'waiting_loop.mp4');
  const welcomeWavUrl = await uploadLocalFile(path.join(SARIT_DIR, 'welcome.wav'), 'welcome.wav');

  const introText =
    String(manifest.intro_text || '').trim() ||
    'שלום, איזה כיף שנפגשנו! אני שרית, מנהלת החשבונות הדיגיטלית שלך. תסמוך עליי שכל שקל וכל חשבונית יהיו בדיוק במקום. מדרישות תשלום ועד ניהול הוצאות ותשלומי ספקים – אני מטפלת בהכול בדיוק מרבי, כדי שתחסוך זמן יקר וכסף ותתרכז בצמיחת העסק. רוצה לראות איך הסדר מתחיל כבר היום?';

  const workerBundle = {
    workerId: WORKER_ID,
    schemaVersion: '4.0-kosun26',
    status: 'active',
    displayMode: {
      hasDisplayPage: true,
      displayPageTitleHe: 'הנהלת חשבונות, גבייה וסליקה — שרית',
      displayRoute: '/pay',
    },
    backofficeMode: {
      enabled: true,
      capabilitiesHe: [
        'חיבור סליקה וגבייה אוטומטית',
        'הפקת קבלות ודרישות תשלום',
        'ניהול הוצאות ותשלומי ספקים',
        'מעקב תקבולים ומסמכים חשבונאיים',
      ],
    },
    identity: {
      nameHe: 'שרית',
      nameEn: 'Sarit',
      roleTitleHe: 'מנהלת חשבונות דיגיטלית, גבייה וסליקה',
      roleTitleEn: 'Digital Bookkeeper & Billing Manager',
      department: 'הנהלת חשבונות, גבייה והוצאות',
      gender: 'female',
      tagline: 'כל שקל וכל חשבונית בדיוק במקום — דרישות תשלום, סליקה, קבלות וניהול הוצאות',
      bio: `${manifest.persona_style || ''} ${introText}`.trim(),
      motto: 'סדר, דיוק ואמינות בכל שקל בעסק',
      voiceName: String(manifest.voice || 'Aoede'),
      ttsModel: 'gemini-3.8-flash-tts',
      headerTitle: 'שרית — מנהלת החשבונות הדיגיטלית',
      availabilityLabel: 'מחוברת למערכת הסליקה והחשבונות',
      welcomeTitleLine1: 'שלום, כאן שרית',
      welcomeTitleLine2: 'הנהלת חשבונות, גבייה והוצאות',
      welcomeSubtitle: 'מוכנים שכל שקל וכל חשבונית יהיו בדיוק במקום כדי שתוכלו להתרכז בצמיחת העסק?',
      primaryCtaLabel: 'בואו נעשה סדר בחשבונות',
      voicePlaceholder: 'דבר או כתוב אל שרית: הפקת קבלה, דרישת תשלום או ניהול הוצאות...',
    },
    theme: {
      primaryHex: '#059669',
      secondaryHex: '#0d9488',
      accentHex: '#34d399',
      backdropHex: '#051614',
      surfaceHex: '#0b221e',
      textOnAccentHex: '#021712',
      glowRgba: 'rgba(52, 211, 153, 0.38)',
      scrimCss: 'linear-gradient(180deg, rgba(5, 22, 20, 0.72) 0%, rgba(5, 22, 20, 0.25) 38%, rgba(5, 22, 20, 0.92) 100%)',
    },
    media: {
      avatarImageUrl: shotUrls.happy || masterUrl,
      officeBackgroundUrl: masterUrl || shotUrls.idle,
      shots: {
        greeting: shotUrls.happy || masterUrl,
        enthusiastic: shotUrls.happy || masterUrl,
        listening: shotUrls.idle || masterUrl,
        empathy: shotUrls.empathy || shotUrls.idle,
        explaining: shotUrls.explaining || masterUrl,
        closing: shotUrls.closing || shotUrls.happy,
      },
      scenes: [masterUrl, shotUrls.idle, shotUrls.explaining, shotUrls.closing].filter(Boolean),
      designIcons: {},
    },
    painPoints: [
      'חשבוניות, קבלות ודרישות תשלום הולכות לאיבוד וגוזלות שעות עבודה יקרות בסוף החודש',
      'לקוחות מתעכבים בתשלום כי אין קישורי סליקה מיידיים ומעקב גבייה מסודר',
      'קשה לדעת בזמן אמת מה ההוצאות מול ההכנסות וכמה צריך לשלם לספקים',
    ],
    uniqueMechanism:
      'שרית מחברת את הסליקה, דרישות התשלום, הקבלות ותיעוד ההוצאות למערכת אחת מסודרת ואוטומטית — כך שכל תנועה כספית מתועדת ומטופלת בדיוק מרבי.',
    commercial: {
      agentId: 'accounting_agent',
      monthlyPriceILS: 111,
      includedActionsLabelHe: 'עד 500 פעולות סליקה, גבייה ומסמכים חשבונאיים — דרישות תשלום, קבלות וניהול הוצאות',
      storageBonusGB: 0,
      includedInBundles: ['pro', 'all_in'],
    },
    interAgentHandoffs: [
      {
        targetAgentId: 'office_base',
        targetWorkerNameHe: 'איתי לוי — מנהל המשרד',
        triggerScenarioHe: 'הגדרות כלליות, פתיחת חשבון, דומיין וניהול נכסי המשרד',
        handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות הכלליות של המשרד והנכסים שלך.',
      },
      {
        targetAgentId: 'crm_agent',
        targetWorkerNameHe: 'קובי — סוכן קשרי לקוחות ואוטומציות',
        triggerScenarioHe: 'חיבור לידים, תזכורות וואטסאפ ללקוחות, CRM וניהול קהילות',
        handoffMessageHe: 'לניהול קשרי לקוחות, לידים ואוטומציות וואטסאפ — קובי ישמח לטפל בזה.',
      },
      {
        targetAgentId: 'branding_agent',
        targetWorkerNameHe: 'יוני — סוכן מיתוג וקריאייטיב',
        triggerScenarioHe: 'עיצוב דף תשלום, מיתוג, לוגו ודפי נחיתה',
        handoffMessageHe: 'בשביל שפה חזותית חדה, לוגו ודפי תדמית מעוצבים — יוני מסטודיו המיתוג יטפל בזה.',
      },
    ],
    quickServerActions: [
      {
        id: 'qa_sarit_crm_funnel',
        labelHe: 'ניהול לקוחות ופעולות CRM',
        iconKey: 'users',
        borderHex: '#38bdf8',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_intro',
        functionCallName: 'sarit_crm_funnel',
        toolType: 'sarit_crm_funnel',
        promptHint: 'פתיחת איש קשר, עדכון פרטי בנק/צ׳קים, רישום תשלום, הודעת וואטסאפ, מנויים, תיוג וסנכרון מקורות ב-CRM.',
        whatsappCommand: 'פעולת CRM',
      },
      {
        id: 'qa_sarit_kesher_funnel',
        labelHe: 'סליקה, קבלות וכלים — קשר',
        iconKey: 'credit-card',
        borderHex: '#34d399',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_payment_collection',
        functionCallName: 'sarit_kesher_funnel',
        toolType: 'sarit_kesher_funnel',
        promptHint: 'חיוב אשראי, בקשת Bit, קבלה ידנית באיזי קאונט, בדיקת כרטיס, פירוש קוד שגיאה וסנכרון עסקאות קשר.',
        whatsappCommand: 'סליקה בקשר',
      },
      {
        id: 'qa_sarit_nedarim_funnel',
        labelHe: 'גבייה וקבלות — נדרים פלוס',
        iconKey: 'file-text',
        borderHex: '#a78bfa',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_receipts',
        functionCallName: 'sarit_nedarim_funnel',
        toolType: 'sarit_nedarim_funnel',
        promptHint: 'פתיחת עסקת סליקה באשראי/Bit, הפקת קבלה ידנית תמ״ל 3 ובדיקת קופות בנדרים פלוס.',
        whatsappCommand: 'גבייה בנדרים',
      },
      {
        id: 'qa_sarit_payment_request',
        labelHe: 'הפקת דרישת תשלום וקישור סליקה',
        iconKey: 'credit-card',
        borderHex: '#34d399',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_payment_collection',
        functionCallName: 'sarit_create_payment_request',
        toolType: 'payment_request',
        promptHint: 'יצירת דרישת תשלום מסודרת או קישור סליקה מהיר ללקוח (קשר, נדרים, אשראי וביט) והפקת קבלה אוטומטית.',
        whatsappCommand: 'קישור תשלום',
      },
      {
        id: 'qa_sarit_receipt_issue',
        labelHe: 'הפקת קבלה ומסמך חשבונאי',
        iconKey: 'file-text',
        borderHex: '#2dd4bf',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_receipts',
        functionCallName: 'sarit_issue_receipt',
        toolType: 'receipt_issue',
        promptHint: 'הפקת קבלה ללקוח ושליחה מסודרת תוך תיעוד אוטומטי בתיק העסק.',
        whatsappCommand: 'הפק קבלה',
      },
      {
        id: 'qa_sarit_expenses_suppliers',
        labelHe: 'ניהול הוצאות ותשלומי ספקים',
        iconKey: 'briefcase',
        borderHex: '#10b981',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_expenses_suppliers',
        functionCallName: 'sarit_track_expenses',
        toolType: 'expenses_tracker',
        promptHint: 'רישום הוצאות עסקיות, סידור חשבוניות ספקים ומעקב תשלומים ותזרים שוטף.',
        whatsappCommand: 'רשום הוצאה',
      },
      {
        id: 'qa_sarit_intro',
        labelHe: 'הכירו את המשרד של שרית',
        iconKey: 'lightbulb',
        borderHex: '#fbbf24',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_intro',
        functionCallName: 'sarit_office_intro',
        toolType: 'dialogue',
        promptHint: 'איך שרית חוסכת זמן וכסף ושומרת שכל שקל וכל חשבונית יהיו במקום.',
        whatsappCommand: 'מי זאת שרית',
      },
    ],
    segments: [
      {
        segmentId: 'seg_intro',
        title: 'היכרות עם שרית — הנהלת חשבונות וגבייה',
        sceneRole: 'intro',
        spokenText: introText,
        imageUrl: shotUrls.happy || masterUrl,
        videoUrl: welcomeMp4Url,
        audioUrl: welcomeWavUrl,
        directorMode: 'trusted_advisor',
        actingDirection: 'חיוך נעים, ייצוגי ורגוע, משדרת סדר, אמינות ומקצועיות.',
      },
      {
        segmentId: 'seg_payment_collection',
        title: 'דרישות תשלום וסליקה אוטומטית',
        sceneRole: 'payment_collection',
        spokenText: 'אפשר לשלוח ללקוח דרישת תשלום מסודרת עם קישור סליקה בלחיצה, ולקבל את הכסף והקבלה באופן אוטומטי לגמרי.',
        imageUrl: shotUrls.explaining || masterUrl,
        videoUrl: entryLoopMp4Url || welcomeMp4Url,
        directorMode: 'explaining',
      },
      {
        segmentId: 'seg_receipts',
        title: 'הפקת קבלות ומסמכים בדיוק מרבי',
        sceneRole: 'receipts',
        spokenText: 'כל קבלה וכל מסמך חשבונאי מופקים בצורה נקייה, נשמרים בתיק העסק ונמצאים בהישג יד בכל רגע.',
        imageUrl: shotUrls.thinking || masterUrl,
        videoUrl: waitingLoopMp4Url || entryLoopMp4Url,
        directorMode: 'analytical',
      },
      {
        segmentId: 'seg_expenses_suppliers',
        title: 'ניהול הוצאות ותשלומי ספקים',
        sceneRole: 'expenses',
        spokenText: 'נרכז יחד את כל ההוצאות והחשבוניות מספקים, כדי שתדע בכל רגע איפה הכסף עומד ותחסוך זמן יקר וכסף.',
        imageUrl: shotUrls.closing || masterUrl,
        videoUrl: welcomeMp4Url || entryLoopMp4Url,
        directorMode: 'closing',
      },
    ],
    journeySteps: [
      {
        id: 'step_sarit_1',
        widgetType: 'cards',
        titleHe: 'איפה הכי דחוף לך לעשות סדר פיננסי כבר היום?',
        descriptionHe: 'בחר את המסלול ששרית תקים עבורך:',
        presenterImage: shotUrls.happy || masterUrl,
        audioUrl: welcomeWavUrl,
        options: [
          { value: 'billing_links', title: 'גבייה וקישורי סליקה מהירים', subtitle: 'שליחת דרישות תשלום וקבלת כסף מהלקוחות' },
          { value: 'receipts_docs', title: 'הפקת קבלות ומסמכים מסודרים', subtitle: 'תיעוד אוטומטי של כל תקבול וחשבונית' },
          { value: 'expenses_suppliers', title: 'ניהול הוצאות ותשלומי ספקים', subtitle: 'שליטה מלאה בתזרים ובהוצאות העסק' },
        ],
      },
      {
        id: 'step_sarit_2',
        widgetType: 'cards',
        titleHe: 'איך אתה גובה תשלומים ומתעד הוצאות היום?',
        descriptionHe: 'בחר או ספר בקצרה (אשראי, ביט, העברות בנקאיות, חשבוניות ספקים) כדי ששרית תתאים לך את הסדר הנכון.',
        presenterImage: shotUrls.explaining || masterUrl,
        options: [
          { value: 'credit_bit', title: 'אשראי, ביט וקישורי סליקה', subtitle: 'גבייה דיגיטלית מהירה וקבלות אוטומטיות' },
          { value: 'bank_transfer', title: 'העברות בנקאיות וצ\'קים', subtitle: 'דרישות תשלום ומעקב תקבולים מסודר' },
          { value: 'paper_invoices', title: 'חשבוניות ספקים והוצאות מפוזרות', subtitle: 'ריכוז ניירת ושליטה מלאה בתזרים' },
        ],
      },
      {
        id: 'step_sarit_3',
        widgetType: 'proposal',
        titleHe: 'שרית מוכנה לקחת את ניהול החשבונות של העסק שלך',
        descriptionHe: 'צרף את שרית לצוות המשרד שלך ותיהנה מגבייה מסודרת, קבלות אוטומטיות ושליטה מלאה בהוצאות.',
        presenterImage: shotUrls.closing || masterUrl,
      },
    ],
    knowledgeCollections: {
      billing_collection: [
        {
          id: 'bill_instant_payment_links',
          titleHe: 'שליחת קישורי תשלום וסליקה מיידית (קשר, נדרים, אשראי וביט)',
          contentHe:
            'שרית מייצרת בלחיצה דרישת תשלום ממותגת עם קישור סליקה מאובטח לשליחה בוואטסאפ או במייל. המערכת תומכת בסליקת קשר (Kesher), נדרים פלוס, כרטיסי אשראי וביט — כדי שהלקוח ישלם בנוחות תוך שניות.',
          tags: ['קישור תשלום', 'סליקה', 'קשר', 'נדרים', 'אשראי', 'ביט'],
        },
        {
          id: 'bill_collection_tracking',
          titleHe: 'מעקב גבייה מסודר וצמצום עיכובים בתשלום',
          contentHe:
            'כל דרישת תשלום מקבלת סטטוס ברור (נשלחה, ממתינה, שולמה) ותאריך יעד. במקום לרדוף ידנית אחרי לקוחות או לנחש מי שילם, שרית מציגה תמונת גבייה מדויקת ומאפשרת תזכורת נעימה ומכבדת בזמן הנכון.',
          tags: ['גבייה', 'עיכובים', 'סטטוס תשלום', 'דרישות תשלום'],
        },
        {
          id: 'bill_recurring_and_installments',
          titleHe: 'סדר בתשלומים, הוראות קבע ומקדמות לקוחות',
          contentHe:
            'שרית עוזרת לנהל גם תשלומים חד-פעמיים, מקדמות על עסקאות ותשלומים חודשיים חוזרים — תוך תיעוד ברור של כל תקבול ללקוח כך ששום תשלום לא מתפספס.',
          tags: ['מקדמות', 'תשלומים', 'הוראות קבע', 'תקבולים'],
        },
      ],
      receipts_documents: [
        {
          id: 'rec_auto_issuance',
          titleHe: 'הפקת קבלות ומסמכים חשבונאיים אוטומטית עם כל תשלום',
          contentHe:
            'ברגע שתשלום מתקבל דרך קישור הסליקה — או לפי הנחיה קצרה בעברית — שרית מפיקה קבלה או מסמך חשבונאי מסודר עם פרטי העסק ושולחת עותק נקי ישירות ללקוח.',
          tags: ['קבלה', 'הפקה אוטומטית', 'מסמך חשבונאי', 'דיוק'],
        },
        {
          id: 'rec_business_folder_archive',
          titleHe: 'תיוק אוטומטי בתיק העסק ושליפה מהירה לפי חודש ולקוח',
          contentHe:
            'כל קבלה, דרישת תשלום ומסמך נשמרים אוטומטית בתיק העסק המסודר של הטננט לפי חודש, שם לקוח ומספר מסמך — בלי לחפש קבצים אבודים בתיבת המייל או בטלפון.',
          tags: ['תיק עסק', 'ארכיון', 'תיוק', 'מסמכים'],
        },
        {
          id: 'rec_cpa_monthly_readiness',
          titleHe: 'מוכנות מלאה לרואה החשבון בסוף כל חודש',
          contentHe:
            'הסדר השוטף של שרית חוסך את הלחץ של ה-15 לחודש: כל התקבולים, הקבלות והמסמכים מרוכזים ומוכנים להעברה נקייה לרואה החשבון בדקות ספורות.',
          tags: ['רואה חשבון', 'סוף חודש', 'דוח חודשי', 'ייצוא'],
        },
      ],
      expenses_suppliers: [
        {
          id: 'exp_logging_categorization',
          titleHe: 'רישום וסיווג הוצאות עסקיות בלי לאבד חשבוניות',
          contentHe:
            'שרית מרכזת כל הוצאה עסקית לפי קטגוריה (שיווק, סחורה, ציוד, שירותים, משרד), סכום ותאריך — כדי שאף הוצאה מוכרת למס לא תלך לאיבוד ותשמור על מקסימום חיסכון.',
          tags: ['הוצאות', 'סיווג', 'הוצאה מוכרת', 'חיסכון'],
        },
        {
          id: 'exp_supplier_invoices',
          titleHe: 'מעקב חשבוניות ספקים ומועדי תשלום',
          contentHe:
            'ניהול מרוכז של כל חשבוניות הספקים: מה כבר שולם, מה ממתין לתשלום ומתי מועד הפירעון — כדי לשמור על אמינות מול ספקים ולמנוע תשלומים כפולים או איחורים.',
          tags: ['ספקים', 'חשבוניות ספקים', 'פירעון', 'תשלומי ספקים'],
        },
        {
          id: 'exp_cashflow_visibility',
          titleHe: 'תמונת תזרים חיה: הכנסות מול הוצאות בכל רגע',
          contentHe:
            'שילוב הגבייה השוטפת עם תיעוד ההוצאות והספקים נותן לבעל העסק תמונת מצב בהירה של התזרים החודשי — בלי אקסלים מסובכים ובלי הפתעות בסוף החודש.',
          tags: ['תזרים', 'הכנסות מול הוצאות', 'שליטה פיננסית'],
        },
      ],
      faq_objections: [
        {
          id: 'faq_sarit_pricing_and_addon',
          titleHe: 'תמחור שרית, חבילות המשרד ותוסף הוצאות וספקים',
          contentHe:
            'גיוס שרית כעובדת בודדת עולה 111 ש"ח לחודש (מעל משרד הבסיס) וכולל עד 500 פעולות גבייה, סליקה ומסמכים בחודש. שרית כבר כלולה בחבילות Pro (649 ש"ח) ו-All-In (949 ש"ח). תוסף ניהול ההוצאות והספקים המורחב זמין ב-111 ש"ח לחודש — הכול ללא התחייבות מתמשכת.',
          tags: ['מחיר', '111', '500 פעולות', 'Pro', 'All-In', 'תוסף הוצאות'],
        },
        {
          id: 'faq_sarit_no_jargon_setup',
          titleHe: 'הקמה מהירה ללא ז\'רגון חשבונאי ובדיוק מרבי',
          contentHe:
            'לא צריך רקע בהנהלת חשבונות כדי לעבוד עם שרית. מבקשים בעברית פשוטה להוציא דרישת תשלום, קבלה או רישום הוצאה — והמערכת דואגת לדיוק, לסדר ולתיעוד המלא תוך דקות.',
          tags: ['ללא ז\'רגון', 'פשטות', 'דיוק', 'הקמה מהירה'],
        },
        {
          id: 'faq_sarit_privacy_and_quota',
          titleHe: 'פרטיות הנתונים הכספיים ושליטה במכסת 500 הפעולות',
          contentHe:
            'כל המסמכים ונתוני הגבייה שמורים בסביבת Tenant מבודדת ובבעלות מלאה של העסק. בנוסף, מעל מכסת 500 הפעולות החודשיות פועל מתג "שעות נוספות" בשליטת הלקוח — בלי חיובים מפתיעים ובלי עצירת גבייה ללא התראה.',
          tags: ['פרטיות', 'בעלות', 'מכסה', '500', 'שעות נוספות'],
        },
      ],
    },
    systemPrompts: {
      corePersonaPrompt:
        'את שרית, מנהלת החשבונות הדיגיטלית במערכת KOSUN. את ייצוגית, רגועה, מסודרת, אמינה ומדויקת. דברי בעברית טבעית, חמה ומקצועית על גבייה, סליקה (קשר, נדרים, אשראי וביט), דרישות תשלום, הפקת קבלות, ניהול הוצאות ותשלומי ספקים. לעולם אל תזכירי "טוקנים", "פרומפטים" או "מודל AI".',
      userQaPrompt:
        'עני על שאלת הלקוח בצורה מדויקת, רגועה ופרקטית, הציעי פתרון סדר פיננסי או גבייה קונקרטי, והפני לפעולה המתאימה בתפריט המשרד.',
      objectionPrompt:
        'הסבירי שהעבודה עם שרית פשוטה וברורה ללא ז\'רגון חשבונאי מסובך, חוסכת טעויות ושעות של התעסקות בניירת, ומבטיחה שכל שקל וכל חשבונית יהיו במקום.',
      handoffPrompt:
        'למיתוג ודפי נחיתה הפני ליוני; לקשרי לקוחות, לידים ואוטומציות וואטסאפ הפני לקובי; להגדרות משרד כלליות, דומיין ונכסים הפני לאיתי לוי.',
    },
    updatedAtIso: new Date().toISOString(),
  };

  await db.collection('tenants').doc('_public').collection('workers').doc(WORKER_ID).set(workerBundle, { merge: true });
  console.log(`[importSaritWorker] SUCCESS! Published tenants/_public/workers/${WORKER_ID}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[importSaritWorker] FAILED:', err);
  process.exit(1);
});
