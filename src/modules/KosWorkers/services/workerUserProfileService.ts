import { Firestore, doc, getDoc, setDoc } from 'firebase/firestore';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export type UserPreferredGender = 'male' | 'female' | 'neutral';

export interface WorkerUserActionStats {
  startedCount: number;
  completedCount: number;
  lastUsedAtIso: string;
}

export interface WorkerUserProfile {
  profileKey: string;
  tenantId: string;
  preferredName: string;
  preferredGender: UserPreferredGender;
  visitCount: number;
  firstSeenAtIso: string;
  lastVisitAtIso: string;
  lastWorkerId?: string;
  lastActionId?: string;
  lastActionTitleHe?: string;
  preferredTrack?: 'actions' | 'analytics';
  peakActivityHours: Record<string, number>;
  actionStats: Record<string, WorkerUserActionStats>;
  learnedInsights: string[];
  updatedAtIso: string;
}

export interface PersonalGreetingResult {
  headlineHe: string;
  sublineHe: string;
  expression: 'greeting' | 'enthusiastic' | 'empathy';
}

const PROFILE_STORAGE_PREFIX = 'kosworkers_profile_';
const MAX_LEARNED_INSIGHTS = 12;

function normalizeTenantId(tenantId: string): string {
  return String(tenantId || '_master').trim().toLowerCase() || '_master';
}

function normalizeProfileKey(profileKey: string): string {
  return String(profileKey || 'guest_local').trim() || 'guest_local';
}

function getProfileStorageKey(tenantId: string, profileKey: string): string {
  return `${PROFILE_STORAGE_PREFIX}${normalizeTenantId(tenantId)}_${normalizeProfileKey(profileKey)}`;
}

function createDefaultProfile(
  tenantId: string,
  profileKey: string,
  fallbackName?: string
): WorkerUserProfile {
  const nowIso = new Date().toISOString();
  return {
    profileKey: normalizeProfileKey(profileKey),
    tenantId: normalizeTenantId(tenantId),
    preferredName: String(fallbackName || '').trim(),
    preferredGender: 'neutral',
    visitCount: 0,
    firstSeenAtIso: nowIso,
    lastVisitAtIso: nowIso,
    peakActivityHours: {},
    actionStats: {},
    learnedInsights: [],
    updatedAtIso: nowIso,
  };
}

function isValidGender(value: unknown): value is UserPreferredGender {
  return value === 'male' || value === 'female' || value === 'neutral';
}

function isValidTrack(value: unknown): value is 'actions' | 'analytics' {
  return value === 'actions' || value === 'analytics';
}

function sanitizePeakActivityHours(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [hourKey, count] of Object.entries(raw as Record<string, unknown>)) {
    const hourNum = Number(hourKey);
    if (
      Number.isInteger(hourNum) &&
      hourNum >= 0 &&
      hourNum <= 23 &&
      typeof count === 'number' &&
      Number.isFinite(count) &&
      count >= 0
    ) {
      result[String(hourNum)] = Math.floor(count);
    }
  }
  return result;
}

function sanitizeActionStats(raw: unknown): Record<string, WorkerUserActionStats> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, WorkerUserActionStats> = {};
  for (const [actionId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!actionId || !val || typeof val !== 'object') continue;
    const candidate = val as Partial<WorkerUserActionStats>;
    const startedCount =
      typeof candidate.startedCount === 'number' &&
      Number.isFinite(candidate.startedCount) &&
      candidate.startedCount >= 0
        ? Math.floor(candidate.startedCount)
        : 0;
    const completedCount =
      typeof candidate.completedCount === 'number' &&
      Number.isFinite(candidate.completedCount) &&
      candidate.completedCount >= 0
        ? Math.floor(candidate.completedCount)
        : 0;
    const lastUsedAtIso =
      typeof candidate.lastUsedAtIso === 'string' && candidate.lastUsedAtIso
        ? candidate.lastUsedAtIso
        : new Date().toISOString();

    result[actionId] = {
      startedCount,
      completedCount,
      lastUsedAtIso,
    };
  }
  return result;
}

function deduplicateInsights(insights: unknown, maxItems = MAX_LEARNED_INSIGHTS): string[] {
  if (!Array.isArray(insights)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of insights) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const normalized = trimmed.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    cleaned.push(trimmed);
  }
  if (cleaned.length <= maxItems) return cleaned;
  return cleaned.slice(cleaned.length - maxItems);
}

function coerceProfile(
  raw: unknown,
  tenantId: string,
  profileKey: string,
  fallbackName?: string
): WorkerUserProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  const profile: WorkerUserProfile = {
    profileKey: normalizeProfileKey(profileKey),
    tenantId: normalizeTenantId(tenantId),
    preferredName:
      typeof data.preferredName === 'string' && data.preferredName.trim()
        ? data.preferredName.trim()
        : String(fallbackName || '').trim(),
    preferredGender: isValidGender(data.preferredGender) ? data.preferredGender : 'neutral',
    visitCount:
      typeof data.visitCount === 'number' && Number.isFinite(data.visitCount) && data.visitCount >= 0
        ? Math.floor(data.visitCount)
        : 0,
    firstSeenAtIso:
      typeof data.firstSeenAtIso === 'string' && data.firstSeenAtIso
        ? data.firstSeenAtIso
        : nowIso,
    lastVisitAtIso:
      typeof data.lastVisitAtIso === 'string' && data.lastVisitAtIso
        ? data.lastVisitAtIso
        : nowIso,
    peakActivityHours: sanitizePeakActivityHours(data.peakActivityHours),
    actionStats: sanitizeActionStats(data.actionStats),
    learnedInsights: deduplicateInsights(data.learnedInsights),
    updatedAtIso:
      typeof data.updatedAtIso === 'string' && data.updatedAtIso ? data.updatedAtIso : nowIso,
  };

  if (typeof data.lastWorkerId === 'string' && data.lastWorkerId.trim()) {
    profile.lastWorkerId = data.lastWorkerId.trim();
  }
  if (typeof data.lastActionId === 'string' && data.lastActionId.trim()) {
    profile.lastActionId = data.lastActionId.trim();
  }
  if (typeof data.lastActionTitleHe === 'string' && data.lastActionTitleHe.trim()) {
    profile.lastActionTitleHe = data.lastActionTitleHe.trim();
  }
  if (isValidTrack(data.preferredTrack)) {
    profile.preferredTrack = data.preferredTrack;
  }

  return profile;
}

function readProfileFromLocalStorage(
  tenantId: string,
  profileKey: string,
  fallbackName?: string
): WorkerUserProfile | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(getProfileStorageKey(tenantId, profileKey));
    if (!raw) return null;
    return coerceProfile(JSON.parse(raw), tenantId, profileKey, fallbackName);
  } catch {
    return null;
  }
}

function writeProfileToLocalStorage(profile: WorkerUserProfile): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      getProfileStorageKey(profile.tenantId, profile.profileKey),
      JSON.stringify(profile)
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function mergeProfiles(
  local: WorkerUserProfile,
  remote: WorkerUserProfile
): WorkerUserProfile {
  const remoteIsNewer = remote.updatedAtIso >= local.updatedAtIso;
  const primary = remoteIsNewer ? remote : local;
  const secondary = remoteIsNewer ? local : remote;

  const mergedHours: Record<string, number> = { ...local.peakActivityHours };
  for (const [hour, count] of Object.entries(remote.peakActivityHours)) {
    mergedHours[hour] = Math.max(mergedHours[hour] ?? 0, count);
  }

  const mergedActions: Record<string, WorkerUserActionStats> = { ...local.actionStats };
  for (const [actionId, stats] of Object.entries(remote.actionStats)) {
    const existing = mergedActions[actionId];
    if (!existing) {
      mergedActions[actionId] = stats;
    } else {
      mergedActions[actionId] = {
        startedCount: Math.max(existing.startedCount, stats.startedCount),
        completedCount: Math.max(existing.completedCount, stats.completedCount),
        lastUsedAtIso:
          stats.lastUsedAtIso > existing.lastUsedAtIso
            ? stats.lastUsedAtIso
            : existing.lastUsedAtIso,
      };
    }
  }

  const mergedInsights = deduplicateInsights([
    ...secondary.learnedInsights,
    ...primary.learnedInsights,
  ]);

  const merged: WorkerUserProfile = {
    profileKey: primary.profileKey,
    tenantId: primary.tenantId,
    preferredName: primary.preferredName || secondary.preferredName,
    preferredGender:
      primary.preferredGender !== 'neutral'
        ? primary.preferredGender
        : secondary.preferredGender,
    visitCount: Math.max(local.visitCount, remote.visitCount),
    firstSeenAtIso:
      local.firstSeenAtIso <= remote.firstSeenAtIso
        ? local.firstSeenAtIso
        : remote.firstSeenAtIso,
    lastVisitAtIso:
      local.lastVisitAtIso >= remote.lastVisitAtIso
        ? local.lastVisitAtIso
        : remote.lastVisitAtIso,
    peakActivityHours: mergedHours,
    actionStats: mergedActions,
    learnedInsights: mergedInsights,
    updatedAtIso:
      local.updatedAtIso >= remote.updatedAtIso
        ? local.updatedAtIso
        : remote.updatedAtIso,
  };

  const lastWorkerId = primary.lastWorkerId ?? secondary.lastWorkerId;
  if (lastWorkerId) merged.lastWorkerId = lastWorkerId;

  const lastActionId = primary.lastActionId ?? secondary.lastActionId;
  if (lastActionId) merged.lastActionId = lastActionId;

  const lastActionTitleHe = primary.lastActionTitleHe ?? secondary.lastActionTitleHe;
  if (lastActionTitleHe) merged.lastActionTitleHe = lastActionTitleHe;

  const preferredTrack = primary.preferredTrack ?? secondary.preferredTrack;
  if (preferredTrack) merged.preferredTrack = preferredTrack;

  return merged;
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Partial<T> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key as keyof T] = value as T[keyof T];
    }
  }
  return clean;
}

async function persistProfileToFirestore(
  db: Firestore | undefined,
  profile: WorkerUserProfile
): Promise<void> {
  if (!db) return;
  try {
    const profileRef = doc(
      db,
      'tenants',
      profile.tenantId,
      'worker_user_profiles',
      profile.profileKey
    );
    const payload = stripUndefinedFields(
      profile as unknown as Record<string, unknown>
    );
    await setDoc(profileRef, payload, { merge: true });
  } catch (err) {
    console.warn('[workerUserProfileService] Failed to persist profile to Firestore:', err);
  }
}

export async function loadWorkerUserProfile(params: {
  db?: Firestore;
  tenantId: string;
  profileKey: string;
  fallbackName?: string;
}): Promise<WorkerUserProfile> {
  const cleanTenant = normalizeTenantId(params.tenantId);
  const cleanKey = normalizeProfileKey(params.profileKey);
  const localProfile = readProfileFromLocalStorage(
    cleanTenant,
    cleanKey,
    params.fallbackName
  );

  let remoteProfile: WorkerUserProfile | null = null;
  if (params.db) {
    try {
      const profileRef = doc(
        params.db,
        'tenants',
        cleanTenant,
        'worker_user_profiles',
        cleanKey
      );
      const snap = await getDoc(profileRef);
      if (snap.exists()) {
        remoteProfile = coerceProfile(
          snap.data(),
          cleanTenant,
          cleanKey,
          params.fallbackName
        );
      }
    } catch (err) {
      console.warn('[workerUserProfileService] Failed to load profile from Firestore:', err);
    }
  }

  let resolved: WorkerUserProfile;
  if (localProfile && remoteProfile) {
    resolved = mergeProfiles(localProfile, remoteProfile);
  } else if (remoteProfile) {
    resolved = remoteProfile;
  } else if (localProfile) {
    resolved = localProfile;
  } else {
    resolved = createDefaultProfile(cleanTenant, cleanKey, params.fallbackName);
  }

  writeProfileToLocalStorage(resolved);
  return resolved;
}

export async function saveWorkerUserProfilePatch(params: {
  db?: Firestore;
  tenantId: string;
  profileKey: string;
  patch: Partial<WorkerUserProfile>;
}): Promise<WorkerUserProfile> {
  const current = await loadWorkerUserProfile({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
    fallbackName: params.patch.preferredName,
  });

  const nowIso = new Date().toISOString();
  const next: WorkerUserProfile = {
    ...current,
    ...stripUndefinedFields(params.patch as Record<string, unknown>),
    tenantId: current.tenantId,
    profileKey: current.profileKey,
    peakActivityHours: params.patch.peakActivityHours
      ? sanitizePeakActivityHours(params.patch.peakActivityHours)
      : current.peakActivityHours,
    actionStats: params.patch.actionStats
      ? sanitizeActionStats(params.patch.actionStats)
      : current.actionStats,
    learnedInsights: params.patch.learnedInsights
      ? deduplicateInsights(params.patch.learnedInsights)
      : current.learnedInsights,
    updatedAtIso: nowIso,
  };

  writeProfileToLocalStorage(next);
  await persistProfileToFirestore(params.db, next);
  return next;
}

export async function recordWorkerVisitAndBehavior(params: {
  db?: Firestore;
  tenantId: string;
  profileKey: string;
  workerId: string;
  preferredTrack?: 'actions' | 'analytics';
}): Promise<WorkerUserProfile> {
  const current = await loadWorkerUserProfile({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const currentHour = String(now.getHours());
  const nextHours = {
    ...current.peakActivityHours,
    [currentHour]: (current.peakActivityHours[currentHour] ?? 0) + 1,
  };

  const patch: Partial<WorkerUserProfile> = {
    visitCount: current.visitCount + 1,
    lastVisitAtIso: nowIso,
    lastWorkerId: params.workerId,
    peakActivityHours: nextHours,
    ...(params.preferredTrack ? { preferredTrack: params.preferredTrack } : {}),
  };

  return saveWorkerUserProfilePatch({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
    patch,
  });
}

export async function recordWorkerUserActionEvent(params: {
  db?: Firestore;
  tenantId: string;
  profileKey: string;
  workerId: string;
  actionId: string;
  actionTitleHe: string;
  completed?: boolean;
}): Promise<WorkerUserProfile> {
  const current = await loadWorkerUserProfile({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
  });

  const nowIso = new Date().toISOString();
  const existingStats = current.actionStats[params.actionId] ?? {
    startedCount: 0,
    completedCount: 0,
    lastUsedAtIso: nowIso,
  };

  const nextStarted = params.completed
    ? existingStats.startedCount
    : existingStats.startedCount + 1;
  const nextCompleted = params.completed
    ? existingStats.completedCount + 1
    : existingStats.completedCount;

  const nextActionStats: Record<string, WorkerUserActionStats> = {
    ...current.actionStats,
    [params.actionId]: {
      startedCount: nextStarted,
      completedCount: nextCompleted,
      lastUsedAtIso: nowIso,
    },
  };

  let nextInsights = current.learnedInsights;
  const titleClean = params.actionTitleHe.trim() || params.actionId;

  if (params.completed) {
    if (nextCompleted === 1) {
      nextInsights = deduplicateInsights([
        ...nextInsights,
        `הושלמה לראשונה הפעולה "${titleClean}"`,
      ]);
    } else if (nextCompleted === 3 || nextCompleted === 5 || nextCompleted % 10 === 0) {
      nextInsights = deduplicateInsights([
        ...nextInsights,
        `פעולה מועדפת: "${titleClean}" (${nextCompleted} השלמות)`,
      ]);
    }
  } else if (nextStarted === 5) {
    nextInsights = deduplicateInsights([
      ...nextInsights,
      `שימוש תדיר בפעולה "${titleClean}" (${nextStarted} הפעלות)`,
    ]);
  }

  return saveWorkerUserProfilePatch({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
    patch: {
      lastWorkerId: params.workerId,
      lastActionId: params.actionId,
      lastActionTitleHe: titleClean,
      actionStats: nextActionStats,
      learnedInsights: nextInsights,
    },
  });
}

export async function appendUserLearnedInsight(params: {
  db?: Firestore;
  tenantId: string;
  profileKey: string;
  insight: string;
}): Promise<WorkerUserProfile> {
  const trimmed = params.insight.trim();
  const current = await loadWorkerUserProfile({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
  });

  if (!trimmed) return current;

  const nextInsights = deduplicateInsights([...current.learnedInsights, trimmed]);
  return saveWorkerUserProfilePatch({
    db: params.db,
    tenantId: params.tenantId,
    profileKey: params.profileKey,
    patch: {
      learnedInsights: nextInsights,
    },
  });
}

function getTimeOfDayGreetingHe(hour: number): string {
  if (hour >= 5 && hour < 12) return 'בוקר טוב';
  if (hour >= 12 && hour < 18) return 'צהריים טובים';
  return 'ערב טוב';
}

function getWelcomePhraseHe(
  gender: UserPreferredGender,
  isReturning: boolean
): string {
  if (gender === 'male') {
    return isReturning ? 'ברוך שובך' : 'ברוך הבא';
  }
  if (gender === 'female') {
    return isReturning ? 'ברוכה שובך' : 'ברוכה הבאה';
  }
  return isReturning ? 'טוב שחזרת' : 'שמחים לראותך';
}

export function buildPersonalGreeting(params: {
  profile: WorkerUserProfile;
  worker: WorkerBundleDTO;
}): PersonalGreetingResult {
  const { profile, worker } = params;
  const currentHour = new Date().getHours();
  const timeGreeting = getTimeOfDayGreetingHe(currentHour);
  const nameSuffix = profile.preferredName.trim()
    ? `, ${profile.preferredName.trim()}`
    : '';
  const isReturning = profile.visitCount > 1;
  const welcomePhrase = getWelcomePhraseHe(profile.preferredGender, isReturning);

  const workerNoun = worker.identity.gender === 'female' ? 'העובדת' : 'העובד';
  const headlineHe = `${timeGreeting}${nameSuffix}! ${welcomePhrase}`;

  const sublineHe = profile.lastActionTitleHe
    ? `אני ${worker.identity.nameHe}, ${workerNoun} שלך ל${worker.identity.roleTitleHe}. נמשיך מאיפה שעצרנו ב"${profile.lastActionTitleHe}" או נתחיל משימה חדשה?`
    : `אני ${worker.identity.nameHe}, ${workerNoun} שלך ל${worker.identity.roleTitleHe}. איך נקדם את העבודה היום?`;

  let expression: PersonalGreetingResult['expression'] = 'greeting';
  if (currentHour >= 22 || currentHour < 5) {
    expression = 'empathy';
  } else if (isReturning || Boolean(profile.lastActionTitleHe)) {
    expression = 'enthusiastic';
  }

  return {
    headlineHe,
    sublineHe,
    expression,
  };
}

export function buildPersonalizedSystemContext(profile: WorkerUserProfile): string {
  const genderInstruction =
    profile.preferredGender === 'male'
      ? 'פנה למשתמש בלשון זכר.'
      : profile.preferredGender === 'female'
        ? 'פני למשתמשת בלשון נקבה.'
        : 'פנה למשתמש בלשון ניטרלית ומכבדת.';

  const topHours = Object.entries(profile.peakActivityHours)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([hour]) => `${hour.padStart(2, '0')}:00`);

  const topActions = Object.entries(profile.actionStats)
    .sort(([, a], [, b]) => {
      const scoreA = a.completedCount * 2 + a.startedCount;
      const scoreB = b.completedCount * 2 + b.startedCount;
      return scoreB - scoreA;
    })
    .slice(0, 3)
    .map(
      ([actionId, stats]) =>
        `${actionId} (התחלות: ${stats.startedCount}, השלמות: ${stats.completedCount})`
    );

  const lines: string[] = ['[הקשר מותאם אישית למשתמש]'];
  if (profile.preferredName.trim()) {
    lines.push(`שם מועדף: ${profile.preferredName.trim()}`);
  }
  lines.push(`סגנון פנייה: ${genderInstruction}`);
  lines.push(`מספר ביקורים: ${profile.visitCount}`);
  if (profile.lastActionTitleHe) {
    lines.push(`פעולה אחרונה: ${profile.lastActionTitleHe}`);
  }
  if (topHours.length > 0) {
    lines.push(`שעות שיא לפעילות: ${topHours.join(', ')}`);
  }
  if (topActions.length > 0) {
    lines.push(`פעולות מובילות: ${topActions.join(' | ')}`);
  }
  if (profile.learnedInsights.length > 0) {
    lines.push(`תובנות שנלמדו: ${profile.learnedInsights.join(' ; ')}`);
  }

  return lines.join('\n');
}
