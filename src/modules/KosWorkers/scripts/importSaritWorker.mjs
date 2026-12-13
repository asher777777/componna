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
        triggerScenarioHe: 'הגדרות כלליות, פתיחת חשבון וניהול נכסי המשרד',
        handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות הכלליות של המשרד שלך.',
      },
      {
        targetAgentId: 'crm_agent',
        targetWorkerNameHe: 'קובי — סוכן קשרי לקוחות ואוטומציות',
        triggerScenarioHe: 'חיבור לידים, תזכורות וואטסאפ ללקוחות וניהול קהילות',
        handoffMessageHe: 'לניהול קשרי לקוחות, לידים ואוטומציות וואטסאפ — קובי ישמח לטפל בזה.',
      },
      {
        targetAgentId: 'branding_agent',
        targetWorkerNameHe: 'יוני — סוכן מיתוג וקריאייטיב',
        triggerScenarioHe: 'עיצוב דף תשלום, מיתוג ודפי נחיתה',
        handoffMessageHe: 'בשביל שפה חזותית חדה ודפי תדמית מעוצבים — יוני מסטודיו המיתוג יטפל בזה.',
      },
    ],
    quickServerActions: [
      {
        id: 'qa_sarit_payment_request',
        labelHe: 'הפקת דרישת תשלום וקישור סליקה',
        iconKey: 'credit-card',
        borderHex: '#34d399',
        bgHex: 'rgba(5, 22, 20, 0.76)',
        targetSegmentId: 'seg_payment_collection',
        functionCallName: 'sarit_create_payment_request',
        toolType: 'dialogue',
        promptHint: 'יצירת דרישת תשלום מסודרת או קישור סליקה מהיר ללקוח והפקת קבלה אוטומטית.',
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
        toolType: 'dialogue',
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
        toolType: 'dialogue',
        promptHint: 'רישום הוצאות עסקיות, סידור חשבוניות ספקים ומעקב תשלומים שוטף.',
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
        widgetType: 'entry',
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
        descriptionHe: 'ספר בקצרה (העברות בנקאיות, ביט, אשראי, חשבוניות נייר) כדי ששרית תתאים לך את הסדר הנכון.',
        presenterImage: shotUrls.explaining || masterUrl,
      },
      {
        id: 'step_sarit_3',
        widgetType: 'proposal',
        titleHe: 'שרית מוכנה לקחת את ניהול החשבונות של העסק שלך',
        descriptionHe: 'צרף את שרית לצוות המשרד שלך ותיהנה מגבייה מסודרת, קבלות אוטומטיות ושליטה מלאה בהוצאות.',
        presenterImage: shotUrls.closing || masterUrl,
      },
    ],
    knowledgeCollections: {},
    systemPrompts: {
      corePersonaPrompt:
        'את שרית, מנהלת החשבונות הדיגיטלית במערכת KOSUN. את ייצוגית, רגועה, מסודרת, אמינה ומדויקת. דברי בעברית טבעית, חמה ומקצועית על גבייה, סליקה, דרישות תשלום, הפקת קבלות, ניהול הוצאות ותשלומי ספקים. לעולם אל תזכירי "טוקנים", "פרומפטים" או "מודל AI".',
      userQaPrompt:
        'עני על שאלת הלקוח בצורה מדויקת, רגועה ופרקטית, הציעי פתרון סדר פיננסי או גבייה קונקרטי, והפני לפעולה מתאימה במשרד.',
      objectionPrompt:
        'הסבירי שהעבודה עם שרית פשוטה וברורה, חוסכת טעויות ושעות של התעסקות בניירת, ומבטיחה שכל שקל וכל חשבונית יהיו במקום.',
      handoffPrompt:
        'למיתוג ודפי נחיתה הפני ליוני; לקשרי לקוחות ואוטומציות וואטסאפ הפני לקובי; להגדרות משרד כלליות הפני לאיתי לוי.',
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
