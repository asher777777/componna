import type { WorkerBundleDTO, WorkerExpression } from './kosWorkers.types';

export type GuestQaCategory =
  | 'onboarding'
  | 'pricing'
  | 'capabilities'
  | 'integrations'
  | 'support'
  | 'security';

export interface GuestExpressionVariant {
  expression: WorkerExpression;
  /** Key inside worker.media.shots (e.g., "listening", "enthusiastic", "explaining") */
  imageSlotKey: WorkerExpression;
  /** Optional direct URL override when custom media assets are prepared per question/answer */
  customImageUrl?: string;
}

export interface GuestQuestionItem {
  id: string;
  category: GuestQaCategory;
  canonicalQuestionHe: string;
  /** Thermometer score 1 (cold curiosity) to 10 (hot ready-to-buy / critical objection) */
  heatScore: number;
  keywords: string[];
  negativeKeywords?: string[];
  cooldownGroup: string;
  questionExpression: WorkerExpression;
  /** Visual variations for the agent while the question is active/selected */
  expressionVariants: GuestExpressionVariant[];
  answerId: string;
}

export interface GuestAnswerVariant {
  variantIndex: number;
  alreadyAnsweredBridgeHe?: string;
  textHe: string;
  expression?: WorkerExpression;
  imageSlotKey?: WorkerExpression;
}

export type GuestFollowUpCardType =
  | 'question'
  | 'action_auth'
  | 'action_ceremony'
  | 'quick_action';

export interface GuestFollowUpCard {
  id: string;
  labelHe: string;
  cardType: GuestFollowUpCardType;
  targetHeatScore: number;
  nextQuestionId?: string;
  quickActionId?: string;
  ceremonyItemId?: string;
}

export interface GuestAnswerItem {
  id: string;
  questionId: string | null;
  heatScore: number;
  heatDeltaOnView: number;
  keywords: string[];
  answerExpression: WorkerExpression;
  expressionVariants: GuestExpressionVariant[];
  variants: GuestAnswerVariant[];
  followUpCards: GuestFollowUpCard[];
}

export interface GuestQuestionsJsonFile {
  schemaVersion: string;
  workerId: string;
  questions: GuestQuestionItem[];
}

export interface GuestAnswersJsonFile {
  schemaVersion: string;
  workerId: string;
  fallbackAnswerId: string;
  answers: GuestAnswerItem[];
}

export interface GuestSessionMemory {
  askedQuestionIds: string[];
  variantCursorByAnswer: Record<string, number>;
  questionImageCursorByQuestion: Record<string, number>;
  answerImageCursorByAnswer: Record<string, number>;
  coveredCooldownGroups: string[];
  sessionHeatScore: number;
}

export interface GuestQaCollection {
  workerId: string;
  fallbackAnswerId: string;
  questions: GuestQuestionItem[];
  answers: GuestAnswerItem[];
  questionsById: Record<string, GuestQuestionItem>;
  answersById: Record<string, GuestAnswerItem>;
  questionToAnswerMap: Record<string, GuestAnswerItem>;
  cooldownGroupsMap: Record<string, GuestQuestionItem[]>;
}

export interface GuestQaResolutionResult {
  matched: boolean;
  matchScore: number;
  question: GuestQuestionItem | null;
  answer: GuestAnswerItem;
  selectedVariant: GuestAnswerVariant;
  isRepeat: boolean;
  questionMedia: {
    expression: WorkerExpression;
    imageSlotKey: WorkerExpression;
    imageUrl: string;
  };
  answerMedia: {
    expression: WorkerExpression;
    imageSlotKey: WorkerExpression;
    imageUrl: string;
  };
  followUpCards: GuestFollowUpCard[];
  updatedMemory: GuestSessionMemory;
}

export interface ResolveWorkerImageContext {
  worker?: WorkerBundleDTO | null;
}
