import itayQuestionsRaw from '../data/itay_guest_questions.json';
import itayAnswersRaw from '../data/itay_guest_answers.json';
import kobyQuestionsRaw from '../data/koby_guest_questions.json';
import kobyAnswersRaw from '../data/koby_guest_answers.json';
import saritQuestionsRaw from '../data/sarit_guest_questions.json';
import saritAnswersRaw from '../data/sarit_guest_answers.json';
import yonyQuestionsRaw from '../data/yony_guest_questions.json';
import yonyAnswersRaw from '../data/yony_guest_answers.json';
import type {
  GuestAnswerItem,
  GuestAnswersJsonFile,
  GuestAnswerVariant,
  GuestExpressionVariant,
  GuestFollowUpCard,
  GuestQaCollection,
  GuestQaResolutionResult,
  GuestQuestionItem,
  GuestQuestionsJsonFile,
  GuestSessionMemory,
} from '../types/guestQa.types';
import type { WorkerBundleDTO, WorkerExpression } from '../types/kosWorkers.types';

const STORAGE_PREFIX = 'kosworkers_guest_qa_v1_';
const HEBREW_PREFIXES = ['ה', 'ו', 'ב', 'ל', 'כ', 'מ', 'ש'];

/**
 * Normalizes Hebrew/English text for keyword matching by stripping punctuation
 * and generating prefix-stripped token variants.
 */
function normalizeTextTokens(input: string): string[] {
  const cleaned = String(input || '')
    .toLowerCase()
    .replace(/["'״׳?!.,:;()[\]{}/\\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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
 * Builds an indexed relational collection linking questions, answers, and cooldown groups.
 */
export function buildGuestQaCollection(
  questionsFile: GuestQuestionsJsonFile,
  answersFile: GuestAnswersJsonFile
): GuestQaCollection {
  const questionsById: Record<string, GuestQuestionItem> = {};
  const answersById: Record<string, GuestAnswerItem> = {};
  const questionToAnswerMap: Record<string, GuestAnswerItem> = {};
  const cooldownGroupsMap: Record<string, GuestQuestionItem[]> = {};

  for (const ans of answersFile.answers) {
    answersById[ans.id] = ans;
  }

  for (const q of questionsFile.questions) {
    questionsById[q.id] = q;
    const linkedAnswer = answersById[q.answerId];
    if (linkedAnswer) {
      questionToAnswerMap[q.id] = linkedAnswer;
    }
    if (!cooldownGroupsMap[q.cooldownGroup]) {
      cooldownGroupsMap[q.cooldownGroup] = [];
    }
    cooldownGroupsMap[q.cooldownGroup].push(q);
  }

  return {
    workerId: questionsFile.workerId,
    fallbackAnswerId: answersFile.fallbackAnswerId,
    questions: questionsFile.questions,
    answers: answersFile.answers,
    questionsById,
    answersById,
    questionToAnswerMap,
    cooldownGroupsMap,
  };
}

let cachedItayCollection: GuestQaCollection | null = null;
let cachedKobyCollection: GuestQaCollection | null = null;
let cachedSaritCollection: GuestQaCollection | null = null;
let cachedYonyCollection: GuestQaCollection | null = null;

/**
 * Prebuilt relational collection for Itay Levi (itay_reception).
 */
export function getItayGuestQaCollection(): GuestQaCollection {
  if (!cachedItayCollection) {
    cachedItayCollection = buildGuestQaCollection(
      itayQuestionsRaw as GuestQuestionsJsonFile,
      itayAnswersRaw as GuestAnswersJsonFile
    );
  }
  return cachedItayCollection;
}

/**
 * Prebuilt relational collection for Koby (koby_crm).
 */
export function getKobyGuestQaCollection(): GuestQaCollection {
  if (!cachedKobyCollection) {
    cachedKobyCollection = buildGuestQaCollection(
      kobyQuestionsRaw as GuestQuestionsJsonFile,
      kobyAnswersRaw as GuestAnswersJsonFile
    );
  }
  return cachedKobyCollection;
}

/**
 * Prebuilt relational collection for Sarit (sarit_accounting).
 */
export function getSaritGuestQaCollection(): GuestQaCollection {
  if (!cachedSaritCollection) {
    cachedSaritCollection = buildGuestQaCollection(
      saritQuestionsRaw as GuestQuestionsJsonFile,
      saritAnswersRaw as GuestAnswersJsonFile
    );
  }
  return cachedSaritCollection;
}

/**
 * Prebuilt relational collection for Yony (yony_branding).
 */
export function getYonyGuestQaCollection(): GuestQaCollection {
  if (!cachedYonyCollection) {
    cachedYonyCollection = buildGuestQaCollection(
      yonyQuestionsRaw as GuestQuestionsJsonFile,
      yonyAnswersRaw as GuestAnswersJsonFile
    );
  }
  return cachedYonyCollection;
}

/**
 * Resolves the prebuilt guest Q&A collection by workerId, or null if unsupported.
 */
export function getWorkerGuestQaCollection(workerId: string): GuestQaCollection | null {
  if (workerId === 'itay_reception') {
    return getItayGuestQaCollection();
  }
  if (workerId === 'koby_crm') {
    return getKobyGuestQaCollection();
  }
  if (workerId === 'sarit_accounting') {
    return getSaritGuestQaCollection();
  }
  if (workerId === 'yony_branding') {
    return getYonyGuestQaCollection();
  }
  return null;
}

export function createInitialGuestSessionMemory(): GuestSessionMemory {
  return {
    askedQuestionIds: [],
    variantCursorByAnswer: {},
    questionImageCursorByQuestion: {},
    answerImageCursorByAnswer: {},
    coveredCooldownGroups: [],
    sessionHeatScore: 1,
  };
}

export function loadGuestSessionMemory(workerId: string): GuestSessionMemory {
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${workerId}`);
    if (!raw) return createInitialGuestSessionMemory();
    const parsed = JSON.parse(raw) as Partial<GuestSessionMemory>;
    return {
      askedQuestionIds: Array.isArray(parsed.askedQuestionIds) ? parsed.askedQuestionIds : [],
      variantCursorByAnswer: parsed.variantCursorByAnswer || {},
      questionImageCursorByQuestion: parsed.questionImageCursorByQuestion || {},
      answerImageCursorByAnswer: parsed.answerImageCursorByAnswer || {},
      coveredCooldownGroups: Array.isArray(parsed.coveredCooldownGroups)
        ? parsed.coveredCooldownGroups
        : [],
      sessionHeatScore:
        typeof parsed.sessionHeatScore === 'number' ? parsed.sessionHeatScore : 1,
    };
  } catch {
    return createInitialGuestSessionMemory();
  }
}

export function saveGuestSessionMemory(workerId: string, memory: GuestSessionMemory): void {
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${workerId}`, JSON.stringify(memory));
  } catch {}
}

function resolveExpressionMedia(
  variants: GuestExpressionVariant[] | undefined,
  defaultExpression: WorkerExpression,
  cursor: number,
  worker?: WorkerBundleDTO | null
): { expression: WorkerExpression; imageSlotKey: WorkerExpression; imageUrl: string } {
  const list = Array.isArray(variants) && variants.length > 0
    ? variants
    : [{ expression: defaultExpression, imageSlotKey: defaultExpression }];

  const picked = list[cursor % list.length];
  const fallbackUrl =
    worker?.media?.shots?.[picked.imageSlotKey] ||
    worker?.media?.shots?.[defaultExpression] ||
    worker?.media?.avatarImageUrl ||
    '';

  return {
    expression: picked.expression,
    imageSlotKey: picked.imageSlotKey,
    imageUrl: picked.customImageUrl || fallbackUrl,
  };
}

function selectNonRepeatingVariant(
  answer: GuestAnswerItem,
  cursor: number,
  isRepeat: boolean
): GuestAnswerVariant {
  const variants = answer.variants;
  if (!variants.length) {
    return { variantIndex: 0, textHe: '' };
  }
  const idx = cursor % variants.length;
  const chosen = variants[idx];
  if (isRepeat && chosen.alreadyAnsweredBridgeHe && !chosen.textHe.startsWith(chosen.alreadyAnsweredBridgeHe)) {
    return {
      ...chosen,
      textHe: `${chosen.alreadyAnsweredBridgeHe}${chosen.textHe}`,
    };
  }
  return chosen;
}

function buildSalesFollowUpCards(
  collection: GuestQaCollection,
  answer: GuestAnswerItem,
  askedQuestionIds: string[],
  nextHeatScore: number
): GuestFollowUpCard[] {
  const askedSet = new Set(askedQuestionIds);

  // Filter out question cards the user has already seen
  const filtered = answer.followUpCards.filter((card) => {
    if (card.cardType !== 'question' || !card.nextQuestionId) return true;
    return !askedSet.has(card.nextQuestionId);
  });

  // If all linked question cards were exhausted, promote the hottest unseen question
  if (filtered.filter((c) => c.cardType === 'question').length === 0) {
    const nextUnseen = collection.questions
      .filter((q) => !askedSet.has(q.id))
      .sort((a, b) => Math.abs(a.heatScore - nextHeatScore) - Math.abs(b.heatScore - nextHeatScore))[0];

    if (nextUnseen) {
      filtered.unshift({
        id: `fc_auto_${nextUnseen.id}`,
        labelHe: nextUnseen.canonicalQuestionHe,
        cardType: 'question',
        nextQuestionId: nextUnseen.id,
        targetHeatScore: nextUnseen.heatScore,
      });
    }
  }

  return filtered.sort((a, b) => a.targetHeatScore - b.targetHeatScore);
}

function finalizeResolution(params: {
  collection: GuestQaCollection;
  question: GuestQuestionItem | null;
  answer: GuestAnswerItem;
  matched: boolean;
  matchScore: number;
  memory: GuestSessionMemory;
  worker?: WorkerBundleDTO | null;
}): GuestQaResolutionResult {
  const { collection, question, answer, matched, matchScore, memory, worker } = params;

  const isRepeat = Boolean(
    question &&
      (memory.askedQuestionIds.includes(question.id) ||
        memory.coveredCooldownGroups.includes(question.cooldownGroup))
  );

  const ansCursor = memory.variantCursorByAnswer[answer.id] || 0;
  const selectedVariant = selectNonRepeatingVariant(answer, ansCursor, isRepeat);

  const qImgCursor = question ? memory.questionImageCursorByQuestion[question.id] || 0 : 0;
  const aImgCursor = memory.answerImageCursorByAnswer[answer.id] || 0;

  const questionMedia = resolveExpressionMedia(
    question?.expressionVariants,
    question?.questionExpression || 'listening',
    qImgCursor,
    worker
  );

  const answerMedia = resolveExpressionMedia(
    answer.expressionVariants,
    selectedVariant.expression || answer.answerExpression,
    aImgCursor,
    worker
  );

  const nextHeatScore = Math.min(
    10,
    Math.max(memory.sessionHeatScore, answer.heatScore) + (isRepeat ? 0 : answer.heatDeltaOnView)
  );

  const nextAsked = question
    ? Array.from(new Set([...memory.askedQuestionIds, question.id]))
    : memory.askedQuestionIds;

  const nextGroups = question
    ? Array.from(new Set([...memory.coveredCooldownGroups, question.cooldownGroup]))
    : memory.coveredCooldownGroups;

  const updatedMemory: GuestSessionMemory = {
    askedQuestionIds: nextAsked,
    variantCursorByAnswer: {
      ...memory.variantCursorByAnswer,
      [answer.id]: ansCursor + 1,
    },
    questionImageCursorByQuestion: question
      ? {
          ...memory.questionImageCursorByQuestion,
          [question.id]: qImgCursor + 1,
        }
      : memory.questionImageCursorByQuestion,
    answerImageCursorByAnswer: {
      ...memory.answerImageCursorByAnswer,
      [answer.id]: aImgCursor + 1,
    },
    coveredCooldownGroups: nextGroups,
    sessionHeatScore: nextHeatScore,
  };

  const followUpCards = buildSalesFollowUpCards(collection, answer, nextAsked, nextHeatScore);

  return {
    matched,
    matchScore,
    question,
    answer,
    selectedVariant,
    isRepeat,
    questionMedia,
    answerMedia,
    followUpCards,
    updatedMemory,
  };
}

/**
 * Resolves a follow-up card or direct question ID through the relational map.
 */
export function resolveGuestQuestionById(
  collection: GuestQaCollection,
  questionId: string,
  memory: GuestSessionMemory,
  worker?: WorkerBundleDTO | null
): GuestQaResolutionResult {
  const question = collection.questionsById[questionId] || null;
  const answer =
    (question && collection.questionToAnswerMap[question.id]) ||
    collection.answersById[collection.fallbackAnswerId];

  return finalizeResolution({
    collection,
    question,
    answer,
    matched: Boolean(question),
    matchScore: question ? 1 : 0,
    memory,
    worker,
  });
}

/**
 * Matches free-text guest input against question keywords, rotates anti-repetition
 * variants & expression images, and returns sales-driving follow-up cards.
 */
export function matchGuestQuestion(
  collection: GuestQaCollection,
  userText: string,
  memory: GuestSessionMemory,
  worker?: WorkerBundleDTO | null
): GuestQaResolutionResult {
  const normalizedInput = String(userText || '').toLowerCase().trim();
  const inputTokens = normalizeTextTokens(userText);

  let bestQuestion: GuestQuestionItem | null = null;
  let bestScore = 0;

  if (inputTokens.length > 0) {
    for (const q of collection.questions) {
      // Skip if any negative keyword appears in the input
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

  const MATCH_THRESHOLD = 0.45;
  if (bestQuestion && bestScore >= MATCH_THRESHOLD) {
    const answer =
      collection.questionToAnswerMap[bestQuestion.id] ||
      collection.answersById[collection.fallbackAnswerId];

    return finalizeResolution({
      collection,
      question: bestQuestion,
      answer,
      matched: true,
      matchScore: Number(Math.min(1, bestScore).toFixed(2)),
      memory,
      worker,
    });
  }

  const fallbackAnswer = collection.answersById[collection.fallbackAnswerId];
  return finalizeResolution({
    collection,
    question: null,
    answer: fallbackAnswer,
    matched: false,
    matchScore: 0,
    memory,
    worker,
  });
}
