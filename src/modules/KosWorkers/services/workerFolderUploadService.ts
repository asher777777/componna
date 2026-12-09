import { Firestore } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import type { WorkerBundleDTO, WorkerSegmentDTO } from '../types/kosWorkers.types';
import { savePublishedWorker } from './workerCatalogService';

export interface FolderUploadProgress {
  phase: 'scanning' | 'uploading' | 'saving' | 'done';
  completed: number;
  total: number;
  currentFile: string;
}

/**
 * Zero-code Worker Drop-In Importer:
 * Reads a local worker folder (matching c:\workers\דיוד or standard WorkerBundle layout),
 * uploads all media files to glowmanage Storage under tenants/_public/workers/{workerId}/,
 * rewrites every URL to point to our project, and saves the unified WorkerBundleDTO to Firestore.
 */
export async function importWorkerFolderToCloud(params: {
  db: Firestore;
  files: File[];
  workerIdOverride?: string;
  onProgress?: (p: FolderUploadProgress) => void;
}): Promise<WorkerBundleDTO> {
  const { db, files, workerIdOverride, onProgress } = params;
  const storage = getStorage();

  const fileMap = new Map<string, File>();
  for (const f of files) {
    const relRaw = ((f as any).webkitRelativePath || f.name).replace(/\\/g, '/');
    const parts = relRaw.split('/');
    // Drop top folder prefix (e.g. "דיוד/profile.json" -> "profile.json")
    const normalized = parts.length > 1 ? parts.slice(1).join('/') : parts[0];
    fileMap.set(normalized.toLowerCase(), f);
  }

  const readJson = async (key: string): Promise<any | null> => {
    const f = fileMap.get(key.toLowerCase());
    if (!f) return null;
    try {
      const txt = await f.text();
      return JSON.parse(txt);
    } catch {
      return null;
    }
  };

  onProgress?.({ phase: 'scanning', completed: 0, total: files.length, currentFile: 'manifests' });

  const workerManifest = await readJson('worker.manifest.json');
  const profileJson = await readJson('profile.json');
  const uiManifest = await readJson('client-ui-manifest.json');
  const journeyJson = await readJson('journey.json');

  const rawId =
    workerIdOverride ||
    workerManifest?.workerId ||
    profileJson?.id ||
    uiManifest?.workerId ||
    `worker_${Date.now()}`;
  const workerId = String(rawId)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');

  // Upload all binary media assets (webp, jpg, jpeg, png, svg, wav, mp3, mp4)
  const mediaFiles = Array.from(fileMap.entries()).filter(([rel]) =>
    /\.(webp|jpg|jpeg|png|svg|wav|mp3|mp4)$/i.test(rel)
  );

  const uploadedUrlByRel = new Map<string, string>();
  let completed = 0;

  for (const [rel, file] of mediaFiles) {
    onProgress?.({
      phase: 'uploading',
      completed,
      total: mediaFiles.length,
      currentFile: rel,
    });
    const cleanRel = rel.replace(/[^\w./-]/g, (ch) => (ch === ' ' ? '_' : encodeURIComponent(ch)));
    const storagePath = `tenants/_public/workers/${workerId}/${cleanRel}`;
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file, {
      contentType: file.type || undefined,
    });
    const dlUrl = await getDownloadURL(storageRef);
    uploadedUrlByRel.set(rel, dlUrl);
    completed++;
  }

  const findUrl = (...candidates: string[]): string => {
    for (const c of candidates) {
      const low = c.toLowerCase();
      if (uploadedUrlByRel.has(low)) return uploadedUrlByRel.get(low)!;
      for (const [k, v] of uploadedUrlByRel.entries()) {
        if (k.endsWith(low)) return v;
      }
    }
    return '';
  };

  // Build segments from uploaded folder + uiManifest reels
  const reels: any[] = Array.isArray(uiManifest?.reels) ? uiManifest.reels : [];
  const segments: WorkerSegmentDTO[] = reels.map((r: any) => {
    const segId = String(r.segmentId || '');
    return {
      segmentId: segId,
      title: String(r.title || segId),
      sceneRole: String(r.sceneRole || segId),
      spokenText: String(r.spokenText || ''),
      imageUrl: findUrl(`segments/${segId}/image.jpg`, `segments/${segId}/image.webp`, `segments/${segId}/image.svg`) || r.segmentImageUrl || '',
      iconUrl: findUrl(`segments/${segId}/icon.svg`) || undefined,
      audioUrl: findUrl(`segments/${segId}/audio.wav`, `segments/${segId}/audio.mp3`) || undefined,
      videoUrl: findUrl(`segments/${segId}/video.mp4`) || undefined,
    };
  });

  // Collect SVG design icons
  const designIcons: Record<string, string> = {};
  for (const [rel, url] of uploadedUrlByRel.entries()) {
    if (rel.includes('icons/') && rel.endsWith('.svg')) {
      const base = rel.split('/').pop()?.replace(/\.svg$/i, '') || rel;
      designIcons[base] = url;
    }
  }

  // Collect scene images
  const scenes: string[] = [];
  for (const [rel, url] of uploadedUrlByRel.entries()) {
    if (rel.includes('scenes/') && /\.(webp|jpg|png)$/i.test(rel)) {
      scenes.push(url);
    }
  }

  const greetingShot = findUrl('headshot_front_webp.webp', 'shots/headshot_front_webp.webp');
  const officeBg = findUrl('רקע המשרד.jpg', 'office_bg.jpg', 'office_bg.webp') || findUrl('segments/seg_intro/image.jpg');

  const baseBundle: WorkerBundleDTO = workerManifest
    ? {
        ...workerManifest,
        workerId,
        media: {
          ...workerManifest.media,
          avatarImageUrl: greetingShot || workerManifest.media?.avatarImageUrl || '',
          officeBackgroundUrl: officeBg || workerManifest.media?.officeBackgroundUrl || '',
        },
        updatedAtIso: new Date().toISOString(),
      }
    : {
        workerId,
        schemaVersion: '4.0-kosun26',
        status: 'active',
        identity: {
          nameHe: String(profileJson?.nameHe || 'עובד דיגיטלי'),
          nameEn: String(profileJson?.nameEn || workerId),
          roleTitleHe: String(profileJson?.roleTitleHe || 'מומחה משרד דיגיטלי'),
          roleTitleEn: String(profileJson?.roleTitleEn || ''),
          department: String(profileJson?.department || 'ניהול משרד'),
          gender: 'male',
          tagline: String(profileJson?.tagline || 'אינטראקציה שהיא נכס'),
          bio: String(profileJson?.bio || ''),
          motto: 'אינטראקציה שהיא נכס',
          voiceName: String(profileJson?.voiceName || 'Fenrir'),
          ttsModel: String(profileJson?.ttsModel || 'gemini-3.8-flash-tts'),
          headerTitle: String(uiManifest?.headerTitle || `${profileJson?.nameHe || 'עובד'} - ${profileJson?.roleTitleHe || ''}`),
          availabilityLabel: String(uiManifest?.availabilityLabel || 'מחובר ומחכה לך'),
          welcomeTitleLine1: String(uiManifest?.welcomeTitleLine1 || 'ברוכים הבאים'),
          welcomeTitleLine2: String(uiManifest?.welcomeTitleLine2 || 'למשרד הדיגיטלי שלי'),
          welcomeSubtitle: String(uiManifest?.welcomeSubtitle || 'במה נוכל לקדם את העסק שלך היום?'),
          primaryCtaLabel: String(uiManifest?.primaryCtaLabel || 'מתחילים שיחה'),
          voicePlaceholder: String(uiManifest?.voicePlaceholder || 'כתוב או הקלט כאן...'),
        },
        theme: uiManifest?.theme || {
          primaryHex: '#10b981',
          secondaryHex: '#14b8a6',
          accentHex: '#34d399',
          backdropHex: '#071917',
          surfaceHex: '#0f2926',
          textOnAccentHex: '#041422',
          glowRgba: 'rgba(52, 211, 153, 0.42)',
          scrimCss: 'linear-gradient(180deg, rgba(7, 25, 23, 0.72) 0%, rgba(7, 25, 23, 0.25) 38%, rgba(7, 25, 23, 0.92) 100%)',
        },
        media: {
          avatarImageUrl: greetingShot,
          officeBackgroundUrl: officeBg,
          shots: {
            greeting: greetingShot,
            enthusiastic: findUrl('half_body_expressive_webp.webp') || greetingShot,
            listening: findUrl('half_body_neutral_webp.webp') || greetingShot,
            empathy: findUrl('headshot_side_profile_webp.webp', 'headshot_three_quarter_right_webp.webp') || greetingShot,
            explaining: findUrl('headshot_three_quarter_left_webp.webp') || greetingShot,
            closing: findUrl('full_body_dynamic_webp.webp', 'full_body_front_webp.webp') || greetingShot,
          },
          scenes,
          designIcons,
        },
        painPoints: [
          'פניות של לקוחות נופלות בין הכיסאות כשאין קבלת פנים חיה 24/7',
          'בעל העסק מבזבז שעות על תפעול מערכות מפוזרות במקום לנהל את העסק',
          'אינטראקציות עם לקוחות הולכות לאיבוד ולא נשמרות כנכס מניב',
        ],
        uniqueMechanism:
          'אצלנו ה-AI הוא המערכת עצמה: העובד מנהל את קבלת הפנים, מתעד כל שיחה כנכס ב-CRM, ומפעיל ישירות את צוות המומחים של המשרד.',
        commercial: {
          agentId: 'office_base',
          monthlyPriceILS: 89,
          includedActionsLabelHe: 'סאב-דומיין אישי, כרטיס ביקור חי, משרד ניהול אחורי, 1GB אחסון ועד 50,000 בקשות שרת',
          storageBonusGB: 1,
          includedInBundles: ['starter', 'growth', 'pro', 'all_in'],
        },
        interAgentHandoffs: [],
        quickServerActions: Array.isArray(uiManifest?.quickActions) ? uiManifest.quickActions : [],
        segments,
        journeySteps: Array.isArray(journeyJson?.steps) ? journeyJson.steps : [],
        knowledgeCollections: {},
        systemPrompts: {
          corePersonaPrompt: `אתה ${profileJson?.nameHe || 'איתי לוי'}, ${profileJson?.roleTitleHe || 'פקיד קבלה ומנהל משרד'} במערכת KOSUN ("אינטראקציה שהיא נכס").`,
          userQaPrompt: 'ענה בצורה מקצועית, ישירה וחמה בגובה העיניים והצע תמיד להפוך את השיחה לנכס מעשי במשרד.',
          objectionPrompt: 'הסבר שאין התחייבות ואין מינוס, ושכל נכס שנבנה שייך במלואו ללקוח.',
          handoffPrompt: 'כאשר הלקוח מבקש מיתוג, לידים או סליקה, הצע לו לגייס את המומחה המתאים מתוך צוות המשרד.',
        },
        updatedAtIso: new Date().toISOString(),
      };

  onProgress?.({ phase: 'saving', completed: mediaFiles.length, total: mediaFiles.length, currentFile: 'Firestore' });
  await savePublishedWorker(db, baseBundle);
  onProgress?.({ phase: 'done', completed: mediaFiles.length, total: mediaFiles.length, currentFile: workerId });

  return baseBundle;
}
