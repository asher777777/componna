import * as admin from 'firebase-admin';
import * as itayQuestionsRaw from './data/itay_guest_questions.json';
import * as itayAnswersRaw from './data/itay_guest_answers.json';
import { sendGreenApiText } from './whatsappFlyerLanding';

const SESSIONS_COLLECTION = 'wa_cs_bot_sessions';
const HEBREW_PREFIXES = ['ה', 'ו', 'ב', 'ל', 'כ', 'מ', 'ש'];

export interface CsFollowUpCard {
  id: string;
  labelHe: string;
  cardType: 'question' | 'action_auth' | 'action_ceremony' | 'quick_action';
  targetHeatScore: number;
  nextQuestionId?: string;
  quickActionId?: string;
  ceremonyItemId?: string;
}

interface CsExpressionVariant {
  expression: string;
  imageSlotKey: string;
  customImageUrl?: string;
}

interface CsQuestionItem {
  id: string;
  category: string;
  canonicalQuestionHe: string;
  heatScore: number;
  keywords: string[];
  negativeKeywords?: string[];
  cooldownGroup: string;
  questionExpression: string;
  expressionVariants: CsExpressionVariant[];
  answerId: string;
}

interface CsAnswerVariant {
  variantIndex: number;
  alreadyAnsweredBridgeHe?: string;
  textHe: string;
}

interface CsAnswerItem {
  id: string;
  questionId: string | null;
  heatScore: number;
  heatDeltaOnView: number;
  keywords: string[];
  answerExpression: string;
  expressionVariants: CsExpressionVariant[];
  variants: CsAnswerVariant[];
  followUpCards: CsFollowUpCard[];
}

export type PainPointKey = 'branding' | 'website' | 'whatsapp' | 'crm_billing';

export type FunnelStage =
  | 'activated'
  | 'pain_identified'
  | 'grant_offered'
  | 'question_explored'
  | 'soft_exit';

export interface CsBotSessionDoc {
  chatId: string;
  normPhone: string;
  tenantId: string;
  workerId: string;
  isActive: boolean;
  awaitingPainPoint?: boolean;
  selectedPainPoint?: PainPointKey | null;
  funnelStage?: FunnelStage;
  sessionHeatScore: number;
  askedQuestionIds: string[];
  variantCursorByAnswer: Record<string, number>;
  questionImageCursorByQuestion: Record<string, number>;
  answerImageCursorByAnswer: Record<string, number>;
  coveredCooldownGroups: string[];
  lastFollowUpCards: CsFollowUpCard[];
  turnCount: number;
  quietMode?: boolean;
  optedOutFollowUp?: boolean;
  followUpCount?: number;
  lastFollowUpAtMs?: number | null;
  nextFollowUpAtMs?: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface HandleCustomerServiceBotParams {
  db: admin.firestore.Firestore;
  tenantId: string;
  targetChatId: string;
  normPhone: string;
  messageText: string;
  selectedButtonId?: string;
  greenApiInstanceId: string;
  greenApiToken: string;
}

const QUESTIONS: CsQuestionItem[] = (itayQuestionsRaw as { questions: CsQuestionItem[] }).questions || [];
const ANSWERS: CsAnswerItem[] = (itayAnswersRaw as { answers: CsAnswerItem[] }).answers || [];
const FALLBACK_ANSWER_ID: string =
  (itayAnswersRaw as { fallbackAnswerId?: string }).fallbackAnswerId || 'a_fallback';

const QUESTIONS_BY_ID: Record<string, CsQuestionItem> = {};
const ANSWERS_BY_ID: Record<string, CsAnswerItem> = {};
const QUESTION_TO_ANSWER: Record<string, CsAnswerItem> = {};

for (const ans of ANSWERS) {
  ANSWERS_BY_ID[ans.id] = ans;
}
for (const q of QUESTIONS) {
  QUESTIONS_BY_ID[q.id] = q;
  if (ANSWERS_BY_ID[q.answerId]) {
    QUESTION_TO_ANSWER[q.id] = ANSWERS_BY_ID[q.answerId];
  }
}

interface PainPointConfig {
  key: PainPointKey;
  numberLabel: string;
  menuLabelHe: string;
  keywords: string[];
  painReliefReplyHe: string;
  followUpQuestionId: string;
}

const PAIN_POINTS: PainPointConfig[] = [
  {
    key: 'branding',
    numberLabel: '1',
    menuLabelHe: 'מיתוג לעסק (להיראות מקצועי ולבלוט מול מתחרים)',
    keywords: ['מיתוג', 'לוגו', 'עיצוב', 'נראות', 'תדמית', 'שפה חזותית'],
    painReliefReplyHe:
      'מבין אותך לגמרי — כשלעסק אין שפה ויזואלית אחידה ומיתוג חד, לקוחות נוטים להשוות רק לפי מחיר ולא מרגישים את הערך האמיתי שלך.\n\nברגע שאתה נרשם (בלי אשראי), *כרטיס הביקור הדיגיטלי שלך כבר נוצר אוטומטית*, ובנוסף מחכים לך *100 מטבעות מתנה* שאיתם תוכל לבנות לעסק מיתוג מלא — וגם להמשיך להשתמש ביתרה להקמת אתר, בוט בוואטסאפ או ניהול לקוחות.\n\nהתחל כאן בחינם:\nhttps://kosun.pro',
    followUpQuestionId: 'q_11',
  },
  {
    key: 'website',
    numberLabel: '2',
    menuLabelHe: 'אתר שמציג את השירותים (שללקוחות יהיה מקום ברור להשאיר פרטים)',
    keywords: ['אתר', 'דף', 'עמוד נחיתה', 'שירותים', 'נוכחות', 'גוגל'],
    painReliefReplyHe:
      'בדיוק — כשלקוח מחפש אותך או מקבל המלצה ואין לו מקום מסודר לראות את השירותים ולהשאיר פרטים, לידים חמים פשוט מתפספסים.\n\nברגע שאתה נרשם (בלי אשראי), *כרטיס הביקור שלך כבר נוצר אוטומטית*, ובנוסף תקבל *100 מטבעות מתנה* שאיתם תוכל להקים אתר שמציג את השירותים שלך תוך דקות — ועם היתרה לנסות גם מיתוג, בוט בוואטסאפ או ניהול לקוחות.\n\nהתחל כאן בחינם:\nhttps://kosun.pro',
    followUpQuestionId: 'q_12',
  },
  {
    key: 'whatsapp',
    numberLabel: '3',
    menuLabelHe: 'אוטומציות בוואטסאפ ששומרות על הלקוחות ומגדילות הכנסות',
    keywords: ['וואטסאפ', 'אוטומציה', 'אוטומציות', 'בוט', 'מענה', 'הכנסות', 'הודעות'],
    painReliefReplyHe:
      'זה אחד הכאבים הכי גדולים בעסק: פנייה שמגיעה כשאתה עסוק מתקררת תוך דקות, ולקוחות קיימים נשכחים בלי מעקב.\n\nברגע שאתה נרשם (בלי אשראי), *כרטיס הביקור שלך כבר נוצר אוטומטית*, ובנוסף מחכים לך *100 מטבעות מתנה* שאיתם תוכל להקים בוט ואוטומציות בוואטסאפ ששומרות על קשר ומגדילות הכנסות — ולהשתמש בשאר היתרה גם לאתר, מיתוג או ניהול לקוחות.\n\nהתחל כאן בחינם:\nhttps://kosun.pro',
    followUpQuestionId: 'q_16',
  },
  {
    key: 'crm_billing',
    numberLabel: '4',
    menuLabelHe: 'ניהול לקוחות ואנשי קשר, גבייה והוצאת קבלות וחשבוניות',
    keywords: ['אנשי קשר', 'לקוחות', 'גביה', 'גבייה', 'קבלות', 'חשבוניות', 'סליקה', 'crm'],
    painReliefReplyHe:
      'מכיר את זה מקרוב — רשימות מפוזרות ומרדף אחרי תשלומים וקבלות שורפים שעות כל שבוע.\n\nברגע שאתה נרשם (בלי אשראי), *כרטיס הביקור שלך כבר נוצר אוטומטית*, ובנוסף מחכים לך *100 מטבעות מתנה* שיאפשרו לך לחבר ניהול אנשי קשר, גבייה והפקת קבלות וחשבוניות במקום אחד — ועם היתרה ליהנות גם מאתר, מיתוג או בוט בוואטסאפ.\n\nהתחל כאן בחינם:\nhttps://kosun.pro',
    followUpQuestionId: 'q_18',
  },
];

function detectPainPoint(text: string): PainPointConfig | null {
  const norm = normalizeHebrewExact(text);
  if (!norm) return null;
  if (/^[1-4]$/.test(norm)) {
    return PAIN_POINTS[Number(norm) - 1] || null;
  }
  const tokens = normalizeTextTokens(text);
  let best: PainPointConfig | null = null;
  let bestHits = 0;
  for (const p of PAIN_POINTS) {
    let hits = 0;
    for (const kw of p.keywords) {
      if (norm.includes(kw) || tokens.includes(kw)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = p;
    }
  }
  return bestHits > 0 ? best : null;
}

const STARTER_FOLLOW_UP_CARDS: CsFollowUpCard[] = [
  {
    id: 'starter_free',
    labelHe: 'מה אפשר לעשות עם 100 המטבעות אחרי ההרשמה?',
    cardType: 'question',
    nextQuestionId: 'q_04',
    targetHeatScore: 7,
  },
  {
    id: 'starter_coins',
    labelHe: 'איך מקבלים את 100 המטבעות בוואטסאפ בלי אשראי?',
    cardType: 'question',
    nextQuestionId: 'q_05',
    targetHeatScore: 9,
  },
];

function normalizeHebrewExact(raw: string): string {
  return String(raw || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[?!.,:;"'״׳\-_/\\()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeTextTokens(input: string): string[] {
  const cleaned = normalizeHebrewExact(input);
  if (!cleaned) return [];
  const rawWords = cleaned.split(' ').filter(Boolean);
  const tokenSet = new Set<string>(rawWords);
  for (const word of rawWords) {
    if (word.length > 2 && HEBREW_PREFIXES.includes(word[0])) {
      tokenSet.add(word.slice(1));
    }
  }
  return Array.from(tokenSet);
}

/**
 * Exact activation trigger: ONLY "קושאן שירות לקוחות".
 */
export function isCustomerServiceTrigger(text: string): boolean {
  return normalizeHebrewExact(text) === 'קושאן שירות לקוחות';
}

/**
 * Test reset command: "טרלול" wipes conversation session and memory.
 */
export function isCustomerServiceResetCommand(text: string): boolean {
  return normalizeHebrewExact(text) === 'טרלול';
}

/**
 * Detects polite exit / "I'll think about it" signals so the bot stops pushing sales cards.
 */
export function isSoftExitMessage(text: string): boolean {
  const norm = normalizeHebrewExact(text);
  if (!norm) return false;
  const exitPhrases = [
    'תודה',
    'תודה רבה',
    'אחשוב על זה',
    'אני אחשוב',
    'נחשוב על זה',
    'לא כרגע',
    'לא עכשיו',
    'נדבר בהמשך',
    'אולי בהמשך',
    'ביי',
    'להתראות',
    'יום טוב',
    'אחלה תודה',
    'הבנתי תודה',
  ];
  return exitPhrases.some((p) => norm === p || norm.startsWith(`${p} `));
}

function pickExpression(
  variants: CsExpressionVariant[] | undefined,
  defaultExp: string,
  cursor: number
): string {
  if (!variants || variants.length === 0) return defaultExp;
  return variants[cursor % variants.length].expression || defaultExp;
}

function pickNonRepeatingVariant(
  answer: CsAnswerItem,
  cursor: number,
  isRepeat: boolean
): { variantIndex: number; textHe: string } {
  const variants = answer.variants || [];
  if (!variants.length) return { variantIndex: 0, textHe: '' };
  const idx = cursor % variants.length;
  const chosen = variants[idx];
  const textHe =
    isRepeat && chosen.alreadyAnsweredBridgeHe
      ? `${chosen.alreadyAnsweredBridgeHe}${chosen.textHe}`
      : chosen.textHe;
  return { variantIndex: chosen.variantIndex, textHe };
}

function buildFollowUpCards(
  answer: CsAnswerItem,
  askedQuestionIds: string[],
  heatScore: number,
  matched: boolean
): CsFollowUpCard[] {
  const askedSet = new Set(askedQuestionIds);
  const filtered = (answer.followUpCards || []).filter((card) => {
    if (card.cardType !== 'question' || !card.nextQuestionId) return true;
    return !askedSet.has(card.nextQuestionId);
  });

  if (filtered.filter((c) => c.cardType === 'question').length === 0) {
    const nextUnseen = QUESTIONS
      .filter((q) => !askedSet.has(q.id))
      .sort((a, b) => Math.abs(a.heatScore - heatScore) - Math.abs(b.heatScore - heatScore))[0];
    if (nextUnseen) {
      filtered.unshift({
        id: `auto_${nextUnseen.id}`,
        labelHe: nextUnseen.canonicalQuestionHe,
        cardType: 'question',
        nextQuestionId: nextUnseen.id,
        targetHeatScore: nextUnseen.heatScore,
      });
    }
  }

  // Non-nagging progressive disclosure:
  // - On fallback (unmatched): show up to 3 options so the user isn't stuck
  // - Cold / support (heat <= 4): at most 1 gentle suggestion
  // - Warm (heat 5-7): at most 2 relevant suggestions
  // - Hot (heat >= 8): up to 3 suggestions including conversion CTA
  const maxCards = !matched ? 3 : heatScore <= 4 ? 1 : heatScore <= 7 ? 2 : 3;
  return filtered.sort((a, b) => a.targetHeatScore - b.targetHeatScore).slice(0, maxCards);
}

function matchQuestionFromJson(userText: string): {
  question: CsQuestionItem | null;
  answer: CsAnswerItem;
  matched: boolean;
  matchScore: number;
} {
  const normalizedInput = normalizeHebrewExact(userText);
  const inputTokens = normalizeTextTokens(userText);

  let bestQuestion: CsQuestionItem | null = null;
  let bestScore = 0;

  if (inputTokens.length > 0) {
    for (const q of QUESTIONS) {
      const hasNegative = (q.negativeKeywords || []).some((nk) =>
        normalizedInput.includes(nk.toLowerCase())
      );
      if (hasNegative) continue;

      let hits = 0;
      for (const kw of q.keywords) {
        const kwLower = kw.toLowerCase();
        if (normalizedInput.includes(kwLower)) {
          hits += kwLower.includes(' ') ? 1.6 : 1;
        } else {
          const kwTokens = normalizeTextTokens(kwLower);
          if (kwTokens.some((t) => inputTokens.includes(t))) {
            hits += 0.85;
          }
        }
      }

      const denom = Math.min(2.2, Math.max(1.2, inputTokens.length * 0.5));
      const score = hits / denom;
      if (score > bestScore) {
        bestScore = score;
        bestQuestion = q;
      }
    }
  }

  if (bestQuestion && bestScore >= 0.45 && QUESTION_TO_ANSWER[bestQuestion.id]) {
    return {
      question: bestQuestion,
      answer: QUESTION_TO_ANSWER[bestQuestion.id],
      matched: true,
      matchScore: Number(Math.min(1, bestScore).toFixed(2)),
    };
  }

  return {
    question: null,
    answer: ANSWERS_BY_ID[FALLBACK_ANSWER_ID] || ANSWERS[0],
    matched: false,
    matchScore: 0,
  };
}

function formatBotWhatsAppReply(
  replyText: string,
  followUpCards: CsFollowUpCard[]
): string {
  const lines: string[] = [replyText];
  if (followUpCards.length === 1) {
    lines.push('');
    lines.push(`💡 *אפשר גם לבדוק:* השב *1* ל"${followUpCards[0].labelHe}"`);
  } else if (followUpCards.length > 1) {
    lines.push('');
    lines.push('━━━━━━━━━━━━━━━━━━');
    lines.push('*אפשר להמשיך מכאן* (השב במספר או שאל חופשי):');
    followUpCards.forEach((card, idx) => {
      lines.push(`*${idx + 1}.* ${card.labelHe}`);
    });
  }
  return lines.join('\n');
}

async function deleteSessionAndHistory(
  db: admin.firestore.Firestore,
  chatId: string
): Promise<boolean> {
  const sessionRef = db.collection(SESSIONS_COLLECTION).doc(chatId);
  const sessionSnap = await sessionRef.get();
  const messagesSnap = await sessionRef.collection('messages').get();

  if (!sessionSnap.exists && messagesSnap.empty) {
    return false;
  }

  const batch = db.batch();
  messagesSnap.forEach((docSnap) => batch.delete(docSnap.ref));
  if (sessionSnap.exists) {
    batch.delete(sessionRef);
  }
  await batch.commit();
  return true;
}

/**
 * Server-only (zero-Gemini) WhatsApp Customer Service Bot powered by Itay's 30 Q&A JSONs.
 * - Activates ONLY on exact trigger "קושאן שירות לקוחות"
 * - Resets & wipes memory on "טרלול"
 * - Persists all turns, heat scores, and matched Q&A metadata to Firestore
 */
export async function handleWhatsAppCustomerServiceBot(
  params: HandleCustomerServiceBotParams
): Promise<boolean> {
  const {
    db,
    tenantId,
    targetChatId,
    normPhone,
    messageText,
    selectedButtonId,
    greenApiInstanceId,
    greenApiToken,
  } = params;

  const sessionRef = db.collection(SESSIONS_COLLECTION).doc(targetChatId);

  // 1. Test Reset Command: "טרלול" -> wipe session + all messages from memory
  if (isCustomerServiceResetCommand(messageText)) {
    await deleteSessionAndHistory(db, targetChatId);
    await sendGreenApiText(
      greenApiInstanceId,
      greenApiToken,
      targetChatId,
      '🔄 *השיחה אופסה ונמחקה מהזיכרון.*\nשלח *"קושאן שירות לקוחות"* כדי להתחיל בדיקה חדשה מאפס.'
    );
    return true;
  }

  // 2. Exact Activation Trigger: "קושאן שירות לקוחות"
  if (isCustomerServiceTrigger(messageText)) {
    const nowMs = Date.now();
    const freshSession: CsBotSessionDoc = {
      chatId: targetChatId,
      normPhone,
      tenantId,
      workerId: 'itay_reception',
      isActive: true,
      awaitingPainPoint: true,
      selectedPainPoint: null,
      funnelStage: 'activated',
      sessionHeatScore: 1,
      askedQuestionIds: [],
      variantCursorByAnswer: {},
      questionImageCursorByQuestion: {},
      answerImageCursorByAnswer: {},
      coveredCooldownGroups: [],
      lastFollowUpCards: [],
      turnCount: 0,
      quietMode: false,
      optedOutFollowUp: false,
      followUpCount: 0,
      lastFollowUpAtMs: null,
      nextFollowUpAtMs: null,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    // Wipe any leftover messages before starting fresh
    await deleteSessionAndHistory(db, targetChatId);
    await sessionRef.set(freshSession);
    await sessionRef.collection('messages').add({
      turnNumber: 0,
      role: 'system_activation',
      userMessage: messageText,
      botReply: 'שירות לקוחות קושאן הופעל — בירור כאב ראשון (ללא ג׳מיני)',
      funnelStage: 'activated',
      selectedPainPoint: null,
      heatScoreBefore: 1,
      heatScoreAfter: 1,
      engine: 'json_server_only_no_gemini',
      createdAtIso: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
    });

    const painDiscoveryBody = [
      'שלום! כאן *איתי לוי* מקושאן 👋',
      'כדי שנתמקד בדיוק במה שיעזור לך, ספר לי — *עם איזה אתגר בעסק הכי היית רוצה להתקדם היום?*',
      '',
      ...PAIN_POINTS.map((p) => `*${p.numberLabel}.* ${p.menuLabelHe}`),
      '',
      '👇 *השב עם המספר (1–4) או כתוב לי במילים שלך מה הקושי שלך.*',
    ].join('\n');

    await sendGreenApiText(
      greenApiInstanceId,
      greenApiToken,
      targetChatId,
      painDiscoveryBody
    );
    return true;
  }

  // 3. Check if this chat currently has an active Customer Service Bot session
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    return false;
  }

  const session = sessionSnap.data() as CsBotSessionDoc;
  if (!session?.isActive) {
    return false;
  }

  const nowMs = Date.now();
  const nextTurn = (session.turnCount || 0) + 1;
  const normInput = normalizeHebrewExact(messageText);

  // 3.5 Polite exit / "I'll think about it" -> stop sales push & enter quiet mode
  if (isSoftExitMessage(messageText)) {
    const softExitReply =
      'בשמחה! שמרתי עבורך את כל מה שדיברנו עליו. אני כאן מתי שתרצה להמשיך — בלי לחץ ובלי הצקות 🙂';
    await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, softExitReply);
    await sessionRef.update({
      quietMode: true,
      optedOutFollowUp: true,
      funnelStage: 'soft_exit',
      nextFollowUpAtMs: null,
      lastFollowUpCards: [],
      turnCount: nextTurn,
      updatedAtMs: nowMs,
    });
    await sessionRef.collection('messages').add({
      turnNumber: nextTurn,
      userMessage: messageText,
      botReply: softExitReply,
      matched: true,
      matchScore: 1,
      matchedQuestionId: null,
      matchedAnswerId: 'soft_exit',
      funnelStage: 'soft_exit',
      selectedPainPoint: session.selectedPainPoint || null,
      heatScoreBefore: session.sessionHeatScore || 1,
      heatScoreAfter: session.sessionHeatScore || 1,
      quietModeTriggered: true,
      engine: 'json_server_only_no_gemini',
      createdAtIso: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
    });
    return true;
  }

  // 3.6 Pain-Point Identification Step (first user response after activation)
  if (session.awaitingPainPoint) {
    const pickedPain = detectPainPoint(messageText);
    if (pickedPain) {
      const nextCards: CsFollowUpCard[] = [];
      const linkedQ = QUESTIONS_BY_ID[pickedPain.followUpQuestionId];
      if (linkedQ) {
        nextCards.push({
          id: `pain_q_${pickedPain.key}`,
          labelHe: linkedQ.canonicalQuestionHe,
          cardType: 'question',
          nextQuestionId: linkedQ.id,
          targetHeatScore: 7,
        });
      }
      const nextHeat = Math.max(session.sessionHeatScore || 1, 7);
      const formattedPainReply = formatBotWhatsAppReply(pickedPain.painReliefReplyHe, nextCards);
      await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, formattedPainReply);

      await sessionRef.update({
        awaitingPainPoint: false,
        selectedPainPoint: pickedPain.key,
        funnelStage: 'grant_offered',
        sessionHeatScore: nextHeat,
        lastFollowUpCards: nextCards,
        quietMode: false,
        optedOutFollowUp: false,
        followUpCount: 0,
        nextFollowUpAtMs: nowMs + 3 * 60 * 60 * 1000,
        turnCount: nextTurn,
        updatedAtMs: nowMs,
      });
      await sessionRef.collection('messages').add({
        turnNumber: nextTurn,
        userMessage: messageText,
        botReply: formattedPainReply,
        matched: true,
        matchScore: 1,
        matchedQuestionId: null,
        matchedAnswerId: `pain:${pickedPain.key}`,
        funnelStage: 'grant_offered',
        selectedPainPoint: pickedPain.key,
        heatScoreBefore: session.sessionHeatScore || 1,
        heatScoreAfter: nextHeat,
        followUpCards: nextCards,
        engine: 'json_server_only_no_gemini',
        createdAtIso: new Date(nowMs).toISOString(),
        createdAtMs: nowMs,
      });
      return true;
    }
  }

  // Check if user selected a numbered follow-up card (1, 2, 3) or buttonId
  let selectedCard: CsFollowUpCard | null = null;
  if (selectedButtonId) {
    selectedCard =
      (session.lastFollowUpCards || []).find((c) => c.id === selectedButtonId) || null;
  } else if (/^[1-3]$/.test(normInput)) {
    const cardIdx = Number(normInput) - 1;
    selectedCard = (session.lastFollowUpCards || [])[cardIdx] || null;
  }

  // Handle non-question conversion action cards directly (no Gemini)
  if (selectedCard && selectedCard.cardType !== 'question') {
    let actionReply = '';
    const extraAsked: string[] = [];
    if (selectedCard.cardType === 'action_auth') {
      actionReply =
        'מעולה! כדי לפתוח את המשרד האישי שלך ולקבל מיד 100 מטבעות היכרות בוואטסאפ (ללא אשראי), היכנס לקושאן ולחץ על התחברות בוואטסאפ:\nhttps://kosun.pro';
      extraAsked.push('q_05');
    } else if (selectedCard.cardType === 'action_ceremony') {
      actionReply = `בחירה מצוינת (${selectedCard.labelHe})! תוכל להשלים את החתימה הדיגיטלית והקמת המשרד ישירות דרך מסך הגיוס בקושאן — ההסכם יישלח אליך כ-PDF מיד לוואטסאפ:\nhttps://kosun.pro`;
    } else {
      actionReply = `מצוין! פעולת "${selectedCard.labelHe}" זמינה עבורך להפעלה מיידית במשרד הדיגיטלי של איתי לוי:\nhttps://kosun.pro`;
    }

    const updatedAsked = Array.from(new Set([...(session.askedQuestionIds || []), ...extraAsked]));
    const nextHeat = Math.min(10, Math.max(session.sessionHeatScore, Math.min(9, selectedCard.targetHeatScore)));
    const nextCards = STARTER_FOLLOW_UP_CARDS.filter(
      (c) => c.nextQuestionId && !updatedAsked.includes(c.nextQuestionId)
    );

    const formattedReply = formatBotWhatsAppReply(actionReply, nextCards);
    await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, formattedReply);

    await sessionRef.update({
      sessionHeatScore: nextHeat,
      askedQuestionIds: updatedAsked,
      lastFollowUpCards: nextCards,
      quietMode: false,
      optedOutFollowUp: false,
      followUpCount: 0,
      nextFollowUpAtMs: nowMs + 3 * 60 * 60 * 1000,
      turnCount: nextTurn,
      updatedAtMs: nowMs,
    });
    await sessionRef.collection('messages').add({
      turnNumber: nextTurn,
      userMessage: messageText,
      selectedCardId: selectedCard.id,
      botReply: formattedReply,
      matched: true,
      matchScore: 1,
      matchedQuestionId: null,
      matchedAnswerId: `action:${selectedCard.cardType}`,
      heatScoreBefore: session.sessionHeatScore,
      heatScoreAfter: nextHeat,
      followUpCards: nextCards,
      engine: 'json_server_only_no_gemini',
      createdAtIso: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
    });
    return true;
  }

  // Resolve either by clicked question card OR by keyword matching against JSON
  let matched = false;
  let matchScore = 0;
  let question: CsQuestionItem | null = null;
  let answer: CsAnswerItem = ANSWERS_BY_ID[FALLBACK_ANSWER_ID] || ANSWERS[0];

  if (selectedCard?.nextQuestionId && QUESTIONS_BY_ID[selectedCard.nextQuestionId]) {
    question = QUESTIONS_BY_ID[selectedCard.nextQuestionId];
    answer = QUESTION_TO_ANSWER[question.id] || answer;
    matched = true;
    matchScore = 1;
  } else {
    const res = matchQuestionFromJson(messageText);
    question = res.question;
    answer = res.answer;
    matched = res.matched;
    matchScore = res.matchScore;
  }

  const askedIds = session.askedQuestionIds || [];
  const coveredGroups = session.coveredCooldownGroups || [];
  const isRepeat = Boolean(
    question &&
      (askedIds.includes(question.id) || coveredGroups.includes(question.cooldownGroup))
  );

  const ansCursor = (session.variantCursorByAnswer || {})[answer.id] || 0;
  const pickedVariant = pickNonRepeatingVariant(answer, ansCursor, isRepeat);

  const qImgCursor = question ? (session.questionImageCursorByQuestion || {})[question.id] || 0 : 0;
  const aImgCursor = (session.answerImageCursorByAnswer || {})[answer.id] || 0;

  const questionExpression = pickExpression(
    question?.expressionVariants,
    question?.questionExpression || 'listening',
    qImgCursor
  );
  const answerExpression = pickExpression(
    answer.expressionVariants,
    answer.answerExpression || 'explaining',
    aImgCursor
  );

  const nextHeat = Math.min(
    10,
    Math.max(session.sessionHeatScore || 1, answer.heatScore) + (isRepeat ? 0 : answer.heatDeltaOnView)
  );
  const nextAskedIds = question ? Array.from(new Set([...askedIds, question.id])) : askedIds;
  const nextCoveredGroups = question
    ? Array.from(new Set([...coveredGroups, question.cooldownGroup]))
    : coveredGroups;

  const nextFollowUpCards = buildFollowUpCards(answer, nextAskedIds, nextHeat, matched);
  const formattedReply = formatBotWhatsAppReply(pickedVariant.textHe, nextFollowUpCards);

  await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, formattedReply);

  const nextVariantCursor = {
    ...(session.variantCursorByAnswer || {}),
    [answer.id]: ansCursor + 1,
  };
  const nextQImgCursor = question
    ? { ...(session.questionImageCursorByQuestion || {}), [question.id]: qImgCursor + 1 }
    : session.questionImageCursorByQuestion || {};
  const nextAImgCursor = {
    ...(session.answerImageCursorByAnswer || {}),
    [answer.id]: aImgCursor + 1,
  };

  const nextFunnelStage: FunnelStage =
    session.funnelStage === 'grant_offered' ? 'grant_offered' : 'question_explored';

  await sessionRef.update({
    awaitingPainPoint: false,
    funnelStage: nextFunnelStage,
    sessionHeatScore: nextHeat,
    askedQuestionIds: nextAskedIds,
    coveredCooldownGroups: nextCoveredGroups,
    variantCursorByAnswer: nextVariantCursor,
    questionImageCursorByQuestion: nextQImgCursor,
    answerImageCursorByAnswer: nextAImgCursor,
    lastFollowUpCards: nextFollowUpCards,
    quietMode: false,
    optedOutFollowUp: false,
    followUpCount: 0,
    nextFollowUpAtMs: nextHeat >= 6 ? nowMs + 3 * 60 * 60 * 1000 : null,
    turnCount: nextTurn,
    updatedAtMs: nowMs,
  });

  await sessionRef.collection('messages').add({
    turnNumber: nextTurn,
    userMessage: messageText,
    botReply: formattedReply,
    matched,
    matchScore,
    matchedQuestionId: question?.id || null,
    matchedAnswerId: answer.id,
    variantIndex: pickedVariant.variantIndex,
    isRepeat,
    funnelStage: nextFunnelStage,
    selectedPainPoint: session.selectedPainPoint || null,
    heatScoreBefore: session.sessionHeatScore || 1,
    heatScoreAfter: nextHeat,
    questionExpression,
    answerExpression,
    followUpCards: nextFollowUpCards,
    engine: 'json_server_only_no_gemini',
    createdAtIso: new Date(nowMs).toISOString(),
    createdAtMs: nowMs,
  });

  return true;
}

/**
 * Two-touch anti-nagging follow-up cadence for warm/hot sessions (heat >= 6):
 * - Touch 1 (+3h): value-first check-in
 * - Touch 2 (+4d): polite closing, then permanent quietMode until user initiates
 */
export async function runCustomerServiceFollowUpTick(params: {
  db: admin.firestore.Firestore;
  greenApiInstanceId: string;
  greenApiToken: string;
}): Promise<{ sentCount: number }> {
  const { db, greenApiInstanceId, greenApiToken } = params;
  const nowMs = Date.now();
  const snap = await db
    .collection(SESSIONS_COLLECTION)
    .where('isActive', '==', true)
    .where('quietMode', '==', false)
    .get();

  let sentCount = 0;
  for (const docSnap of snap.docs) {
    const s = docSnap.data() as CsBotSessionDoc;
    if (s.optedOutFollowUp || (s.sessionHeatScore || 0) < 6) continue;
    if (!s.nextFollowUpAtMs || s.nextFollowUpAtMs > nowMs) continue;

    const count = s.followUpCount || 0;
    if (count === 0) {
      await sendGreenApiText(
        greenApiInstanceId,
        greenApiToken,
        s.chatId,
        'היי, כאן איתי מקושאן 👋 רק מעדכן ששמרתי לך את הטבת 100 המטבעות פתוחה. אם תרצה שאכין לך דוגמה קצרה לעסק שלך — פשוט כתוב לי מה תחום העיסוק.'
      );
      await docSnap.ref.update({
        followUpCount: 1,
        lastFollowUpAtMs: nowMs,
        nextFollowUpAtMs: nowMs + 4 * 24 * 60 * 60 * 1000,
      });
      sentCount++;
    } else if (count === 1) {
      await sendGreenApiText(
        greenApiInstanceId,
        greenApiToken,
        s.chatId,
        'היי, רק מוודא אם תרצה לחזור לבדוק את המשרד הדיגיטלי בקושאן. לא אשלח הודעות נוספות בינתיים — אני כאן תמיד כשתצטרך 🙂'
      );
      await docSnap.ref.update({
        followUpCount: 2,
        lastFollowUpAtMs: nowMs,
        nextFollowUpAtMs: null,
        quietMode: true,
      });
      sentCount++;
    }
  }
  return { sentCount };
}
