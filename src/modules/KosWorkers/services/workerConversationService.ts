import { Firestore, arrayUnion, doc, getDoc, setDoc } from 'firebase/firestore';

export interface WorkerConversationStepEntry {
  stepId: string;
  stepIndex: number;
  stepTitle: string;
  value: string;
  recordedAtIso: string;
}

export interface WorkerConversationDoc {
  sessionId: string;
  tenantId: string;
  workerId: string;
  actionId: string;
  toolType: string;
  currentStepId: string;
  stepIndex: number;
  totalSteps: number;
  progressPercent: number;
  answers: Record<string, string>;
  stepHistory: WorkerConversationStepEntry[];
  completed: boolean;
  outputSummary?: string;
  updatedAtIso: string;
  createdAtIso: string;
}

export async function saveWorkerConversationStep(params: {
  db: Firestore | undefined;
  tenantId: string;
  sessionId: string;
  workerId: string;
  actionId: string;
  toolType: string;
  stepId: string;
  stepIndex: number;
  totalSteps: number;
  stepTitle: string;
  value: string;
  answers: Record<string, string>;
  completed?: boolean;
  outputSummary?: string;
}): Promise<void> {
  const {
    db,
    tenantId,
    sessionId,
    workerId,
    actionId,
    toolType,
    stepId,
    stepIndex,
    totalSteps,
    stepTitle,
    value,
    answers,
    completed = false,
    outputSummary,
  } = params;

  const cleanTenant = String(tenantId || '_master').trim().toLowerCase() || '_master';
  const nowIso = new Date().toISOString();
  const progressPercent = completed
    ? 100
    : totalSteps > 0
      ? Math.min(99, Math.round(((stepIndex + 1) / totalSteps) * 100))
      : 0;

  const entry: WorkerConversationStepEntry = {
    stepId,
    stepIndex,
    stepTitle,
    value,
    recordedAtIso: nowIso,
  };

  // Always keep a local mirror for instant resume
  try {
    localStorage.setItem(
      `kosun_worker_conv_${cleanTenant}_${workerId}_${actionId}`,
      JSON.stringify({ sessionId, stepIndex, answers, completed, updatedAtIso: nowIso })
    );
  } catch {}

  if (!db) return;

  try {
    const convRef = doc(db, 'tenants', cleanTenant, 'worker_conversations', sessionId);
    const snap = await getDoc(convRef).catch(() => null);
    const payload: Record<string, any> = {
      sessionId,
      tenantId: cleanTenant,
      workerId,
      actionId,
      toolType,
      currentStepId: stepId,
      stepIndex,
      totalSteps,
      progressPercent,
      answers,
      completed,
      updatedAtIso: nowIso,
      ...(outputSummary ? { outputSummary } : {}),
    };

    if (!snap || !snap.exists()) {
      payload.createdAtIso = nowIso;
      payload.stepHistory = [entry];
      await setDoc(convRef, payload, { merge: true });
    } else {
      payload.stepHistory = arrayUnion(entry);
      await setDoc(convRef, payload, { merge: true });
    }
  } catch (err) {
    console.warn('[workerConversationService] Save step failed (non-blocking):', err);
  }
}
