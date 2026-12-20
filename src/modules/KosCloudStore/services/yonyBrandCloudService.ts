import { Firestore } from 'firebase/firestore';
import { BrandDna } from '../../../core/contracts';
import { getTenantCollectionPath } from '../../../core/tenant';
import { saveBrandDna } from '../../KosBranding/services/brandDnaFirestore';
import { resolveMediaCollections } from '../config';
import { MediaFolder, MediaGalleryCollectionsConfig, MediaItem } from '../types';
import { FileCompressionService } from './fileCompressionService';
import { FirebaseStorageMediaService } from './firebaseStorageMediaService';
import { FirestoreMediaService } from './firestoreMediaService';

export const YONY_CLOUD_QUOTA_BYTES = 1024 * 1024 * 1024; // 1GB
export const YONY_CLOUD_QUOTA_MB = 1024;

export type YonyFolderKey = 'brand_assets' | 'brand_book' | 'website_images';

export interface YonyFolderDefinition {
  key: YonyFolderKey;
  id: string;
  name: string;
  color: string;
  icon: string;
}

export const YONY_BRAND_FOLDER_DEFINITIONS: Record<YonyFolderKey, YonyFolderDefinition> = {
  brand_assets: {
    key: 'brand_assets',
    id: 'folder_yony_brand_assets',
    name: 'נכסי מיתוג (Brand Assets)',
    color: '#6366f1',
    icon: 'palette',
  },
  brand_book: {
    key: 'brand_book',
    id: 'folder_yony_brand_book',
    name: 'ספר מותג ומסמכים',
    color: '#0ea5e9',
    icon: 'book-open',
  },
  website_images: {
    key: 'website_images',
    id: 'folder_yony_website_images',
    name: 'תמונות לאתר ולדפי נחיתה',
    color: '#10b981',
    icon: 'image',
  },
};

export interface YonyBrandFoldersResult {
  folders: Record<YonyFolderKey, MediaFolder>;
  folderIds: Record<YonyFolderKey, string>;
}

export interface YonyCloudQuotaStatus {
  usedBytes: number;
  usedMB: number;
  quotaMB: number;
  usedPct: number;
  remainingMB: number;
}

export interface SaveCompressedBrandMediaParams {
  db?: Firestore | null;
  tenantId?: string;
  file: File | Blob;
  fileName?: string;
  folderKey: YonyFolderKey;
  tags?: string[];
  sourceModule?: string;
  sourceModuleLabel?: string;
}

export interface SaveCompressedBrandMediaResult {
  item: MediaItem;
  url: string;
  folderId: string;
  quotaStatus: YonyCloudQuotaStatus;
  isOfflineFallback?: boolean;
}

export interface GenerateTripleBrandBookParams {
  db?: Firestore | null;
  tenantId?: string;
  brandDna: BrandDna;
  uploadedAssetUrls?: string[];
}

export interface GenerateTripleBrandBookResult {
  jsonDocSaved: boolean;
  docFileUrl: string;
  jsonFileUrl: string;
  folderIds: Record<YonyFolderKey, string>;
  quotaStatus: YonyCloudQuotaStatus;
  isOfflineFallback?: boolean;
}

function resolveTenantMediaCollections(tenantId: string): Required<MediaGalleryCollectionsConfig> {
  if (!tenantId || tenantId === '_master') {
    return resolveMediaCollections(undefined, {
      mediaItems: 'sdo_media_items',
      folders: 'sdo_media_folders',
    });
  }
  return resolveMediaCollections(undefined, {
    mediaItems: getTenantCollectionPath('sdo_media_items', tenantId),
    folders: getTenantCollectionPath('sdo_media_folders', tenantId),
  });
}

function escapeHtml(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createOfflineBlobUrl(blob: Blob): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  return '';
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_');
  return cleaned || 'brand';
}

/**
 * Ensures the 3 standard Yony Brand folders exist in KosCloud for the given tenant.
 */
export async function ensureYonyBrandFolders(
  db?: Firestore | null,
  tenantId: string = '_master'
): Promise<YonyBrandFoldersResult> {
  const now = Date.now();
  const buildDefaultFolder = (def: YonyFolderDefinition): MediaFolder => ({
    id: def.id,
    name: def.name,
    parentId: null,
    color: def.color,
    icon: def.icon,
    sourceModule: 'yony-brand-cloud',
    tenantId,
    createdAt: now,
    updatedAt: now,
  });

  const resultFolders: Record<YonyFolderKey, MediaFolder> = {
    brand_assets: buildDefaultFolder(YONY_BRAND_FOLDER_DEFINITIONS.brand_assets),
    brand_book: buildDefaultFolder(YONY_BRAND_FOLDER_DEFINITIONS.brand_book),
    website_images: buildDefaultFolder(YONY_BRAND_FOLDER_DEFINITIONS.website_images),
  };

  if (!db) {
    return {
      folders: resultFolders,
      folderIds: {
        brand_assets: resultFolders.brand_assets.id,
        brand_book: resultFolders.brand_book.id,
        website_images: resultFolders.website_images.id,
      },
    };
  }

  const collections = resolveTenantMediaCollections(tenantId);
  let existingFolders: MediaFolder[] = [];
  try {
    existingFolders = await FirestoreMediaService.fetchFolders(db, collections);
  } catch (err) {
    console.warn('[yonyBrandCloudService] Failed fetching existing folders:', err);
  }

  for (const key of Object.keys(YONY_BRAND_FOLDER_DEFINITIONS) as YonyFolderKey[]) {
    const def = YONY_BRAND_FOLDER_DEFINITIONS[key];
    const match = existingFolders.find(
      (f) => f.id === def.id || f.name.trim() === def.name.trim()
    );

    if (match) {
      resultFolders[key] = match;
    } else {
      const created = buildDefaultFolder(def);
      try {
        await FirestoreMediaService.saveFolder(db, collections, created);
      } catch (err) {
        console.warn(`[yonyBrandCloudService] Failed saving folder "${def.name}":`, err);
      }
      resultFolders[key] = created;
    }
  }

  return {
    folders: resultFolders,
    folderIds: {
      brand_assets: resultFolders.brand_assets.id,
      brand_book: resultFolders.brand_book.id,
      website_images: resultFolders.website_images.id,
    },
  };
}

/**
 * Calculates the tenant's KosCloud storage usage against the 1GB smart quota.
 */
export async function getYonyCloudQuotaStatus(
  db?: Firestore | null,
  tenantId: string = '_master'
): Promise<YonyCloudQuotaStatus> {
  if (!db) {
    return {
      usedBytes: 0,
      usedMB: 0,
      quotaMB: YONY_CLOUD_QUOTA_MB,
      usedPct: 0,
      remainingMB: YONY_CLOUD_QUOTA_MB,
    };
  }

  const collections = resolveTenantMediaCollections(tenantId);
  const items = await FirestoreMediaService.fetchMediaItems(db, collections);
  const usedBytes = items.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
  const usedMB = Number((usedBytes / (1024 * 1024)).toFixed(2));
  const usedPct = Number(Math.min(100, (usedBytes / YONY_CLOUD_QUOTA_BYTES) * 100).toFixed(2));
  const remainingMB = Number(Math.max(0, YONY_CLOUD_QUOTA_MB - usedMB).toFixed(2));

  return {
    usedBytes,
    usedMB,
    quotaMB: YONY_CLOUD_QUOTA_MB,
    usedPct,
    remainingMB,
  };
}

/**
 * Compresses images (when applicable), enforces the 1GB tenant quota,
 * uploads to Firebase Storage, and saves metadata into the target KosCloud folder.
 */
export async function saveCompressedBrandMedia(
  params: SaveCompressedBrandMediaParams
): Promise<SaveCompressedBrandMediaResult> {
  const {
    db,
    tenantId = '_master',
    file,
    fileName,
    folderKey,
    tags = [],
    sourceModule = 'yony-brand-cloud',
    sourceModuleLabel = 'אולפן המותג של יוני',
  } = params;

  const originalName =
    fileName || (typeof File !== 'undefined' && file instanceof File ? file.name : `brand_asset_${Date.now()}`);
  const detected = FileCompressionService.detectFileType(originalName, file.type);

  let finalBlob: Blob = file;
  let finalFileName = originalName;
  let finalMimeType = file.type || detected.mimeType;
  let width: number | undefined;
  let height: number | undefined;

  // Compress raster images in browser environments
  if (
    detected.type === 'image' &&
    finalMimeType !== 'image/svg+xml' &&
    typeof document !== 'undefined'
  ) {
    try {
      const compressed = await FileCompressionService.convertAndCompressImage(file, {
        targetFormat: 'image/webp',
        quality: 0.85,
        maxWidth: 1920,
        maxHeight: 1920,
        preserveAspectRatio: true,
      });
      if (compressed.blob.size > 0 && compressed.blob.size <= file.size) {
        finalBlob = compressed.blob;
        finalMimeType = 'image/webp';
        width = compressed.width;
        height = compressed.height;
        finalFileName = originalName.replace(/\.[^/.]+$/, '') + '.webp';
      }
    } catch (err) {
      console.warn('[yonyBrandCloudService] Image compression skipped, using original file:', err);
    }
  }

  const currentQuota = await getYonyCloudQuotaStatus(db, tenantId);
  if (currentQuota.usedBytes + finalBlob.size > YONY_CLOUD_QUOTA_BYTES) {
    throw new Error(
      `חריגה ממכסת האחסון החכמה (1GB) עבור "${tenantId}". נותרו ${currentQuota.remainingMB}MB פנויים.`
    );
  }

  const foldersResult = await ensureYonyBrandFolders(db, tenantId);
  const targetFolder = foldersResult.folders[folderKey];
  const now = Date.now();
  const itemId = `yony_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const mergedTags = Array.from(new Set(['yony_brand_cloud', folderKey, ...tags]));

  if (!db || !db.app) {
    const offlineUrl = createOfflineBlobUrl(finalBlob);
    const offlineItem: MediaItem = {
      id: itemId,
      name: finalFileName,
      type: detected.type,
      mimeType: finalMimeType,
      url: offlineUrl,
      thumbnailUrl: detected.type === 'image' ? offlineUrl : undefined,
      sizeBytes: finalBlob.size,
      width,
      height,
      createdAt: now,
      updatedAt: now,
      tags: mergedTags,
      folderId: targetFolder.id,
      folderName: targetFolder.name,
      sourceModule,
      sourceModuleLabel,
      tenantId,
    };

    const nextUsedBytes = currentQuota.usedBytes + finalBlob.size;
    const nextUsedMB = Number((nextUsedBytes / (1024 * 1024)).toFixed(2));
    return {
      item: offlineItem,
      url: offlineUrl,
      folderId: targetFolder.id,
      quotaStatus: {
        usedBytes: nextUsedBytes,
        usedMB: nextUsedMB,
        quotaMB: YONY_CLOUD_QUOTA_MB,
        usedPct: Number(Math.min(100, (nextUsedBytes / YONY_CLOUD_QUOTA_BYTES) * 100).toFixed(2)),
        remainingMB: Number(Math.max(0, YONY_CLOUD_QUOTA_MB - nextUsedMB).toFixed(2)),
      },
      isOfflineFallback: true,
    };
  }

  const baseMeta: Partial<MediaItem> = {
    id: itemId,
    name: finalFileName,
    type: detected.type,
    mimeType: finalMimeType,
    sizeBytes: finalBlob.size,
    width,
    height,
    createdAt: now,
    tags: mergedTags,
    folderId: targetFolder.id,
    folderName: targetFolder.name,
    sourceModule,
    sourceModuleLabel,
    tenantId,
  };

  const uploadedUrl = await FirebaseStorageMediaService.uploadFileToStorage(
    db.app,
    finalBlob,
    finalFileName,
    undefined,
    baseMeta,
    tenantId
  );

  const mediaItem: MediaItem = {
    id: itemId,
    name: finalFileName,
    type: detected.type,
    mimeType: finalMimeType,
    url: uploadedUrl,
    thumbnailUrl: detected.type === 'image' ? uploadedUrl : undefined,
    sizeBytes: finalBlob.size,
    width,
    height,
    createdAt: now,
    updatedAt: now,
    tags: mergedTags,
    folderId: targetFolder.id,
    folderName: targetFolder.name,
    sourceModule,
    sourceModuleLabel,
    tenantId,
  };

  const collections = resolveTenantMediaCollections(tenantId);
  await FirestoreMediaService.saveMediaItem(db, collections, mediaItem);

  const updatedQuota = await getYonyCloudQuotaStatus(db, tenantId);
  return {
    item: mediaItem,
    url: uploadedUrl,
    folderId: targetFolder.id,
    quotaStatus: updatedQuota,
    isOfflineFallback: false,
  };
}

/**
 * Builds a Word-compatible Hebrew RTL HTML document (.doc) for the Brand Book.
 */
function buildBrandBookRtlDocHtml(
  brandDna: BrandDna,
  uploadedAssetUrls: string[] = []
): string {
  const companyName = escapeHtml(brandDna.identity?.companyName || 'המותג שלי');
  const slogan = escapeHtml(brandDna.identity?.slogan || '');
  const vision = escapeHtml(brandDna.identity?.companyVision || brandDna.identity?.shortVision || '');
  const uvp = escapeHtml(brandDna.audience?.mainUvp || '');
  const primaryColor = escapeHtml(brandDna.designTokens?.primaryColor || '#6366f1');
  const secondaryColor = escapeHtml(brandDna.designTokens?.secondaryColor || '#0ea5e9');
  const bgColor = escapeHtml(brandDna.designTokens?.backgroundColor || '#ffffff');
  const textColor = escapeHtml(brandDna.designTokens?.textColor || '#0f172a');
  const fontFamily = escapeHtml(brandDna.designTokens?.fontFamily || 'Heebo, Arial, sans-serif');

  const targetAudiences = brandDna.audience?.targetAudiences || [];
  const personas = brandDna.audience?.personas || [];
  const powerWords = brandDna.voice?.powerWords || [];
  const forbiddenWords = brandDna.voice?.forbiddenWords || [];
  const services = brandDna.ecosystem?.services || [];
  const allAssets = Array.from(
    new Set([
      ...(brandDna.identity?.logoUrl ? [brandDna.identity.logoUrl] : []),
      ...(brandDna.identity?.vibeImages || []),
      ...uploadedAssetUrls,
    ].filter(Boolean))
  );

  const personality = brandDna.voice?.personality;
  const generatedDate = new Date().toLocaleDateString('he-IL');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40"
      lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>ספר מותג - ${companyName}</title>
  <style>
    body {
      font-family: ${fontFamily};
      direction: rtl;
      text-align: right;
      color: #0f172a;
      background-color: #ffffff;
      line-height: 1.6;
      margin: 32px;
    }
    .header-banner {
      background-color: ${primaryColor};
      color: #ffffff;
      padding: 24px 28px;
      border-radius: 12px;
      margin-bottom: 24px;
    }
    .header-banner h1 {
      margin: 0 0 8px 0;
      font-size: 28px;
    }
    .header-banner p {
      margin: 0;
      font-size: 16px;
    }
    h2 {
      color: ${primaryColor};
      border-bottom: 2px solid ${secondaryColor};
      padding-bottom: 6px;
      margin-top: 28px;
      font-size: 20px;
    }
    .card {
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-right: 4px solid ${primaryColor};
      padding: 14px 18px;
      margin: 12px 0;
    }
    .color-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
    }
    .color-table th, .color-table td {
      border: 1px solid #cbd5e1;
      padding: 10px 12px;
      text-align: right;
    }
    .swatch {
      display: inline-block;
      width: 22px;
      height: 22px;
      border: 1px solid #334155;
      vertical-align: middle;
      margin-left: 8px;
    }
    ul {
      padding-right: 20px;
    }
    li {
      margin-bottom: 6px;
    }
    .meta-footer {
      margin-top: 36px;
      padding-top: 12px;
      border-top: 1px solid #cbd5e1;
      font-size: 12px;
      color: #64748b;
    }
  </style>
</head>
<body dir="rtl">
  <div class="header-banner">
    <h1>ספר מותג רשמי — ${companyName}</h1>
    ${slogan ? `<p><strong>סלוגן:</strong> ${slogan}</p>` : ''}
  </div>

  <h2>1. זהות וחזון המותג</h2>
  <div class="card">
    <p><strong>שם הארגון:</strong> ${companyName}</p>
    ${brandDna.identity?.organizationType ? `<p><strong>סוג ארגון:</strong> ${escapeHtml(brandDna.identity.organizationType)}</p>` : ''}
    ${vision ? `<p><strong>חזון המותג:</strong> ${vision}</p>` : ''}
    ${uvp ? `<p><strong>הצעת הערך המרכזית (UVP):</strong> ${uvp}</p>` : ''}
  </div>

  <h2>2. פלטת צבעים וטיפוגרפיה</h2>
  <table class="color-table">
    <thead>
      <tr>
        <th>תפקיד צבע</th>
        <th>קוד צבע</th>
        <th>תצוגה</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>צבע ראשי (Primary)</td>
        <td dir="ltr">${primaryColor}</td>
        <td><span class="swatch" style="background-color:${primaryColor};"></span></td>
      </tr>
      <tr>
        <td>צבע משני (Secondary)</td>
        <td dir="ltr">${secondaryColor}</td>
        <td><span class="swatch" style="background-color:${secondaryColor};"></span></td>
      </tr>
      <tr>
        <td>צבע רקע (Background)</td>
        <td dir="ltr">${bgColor}</td>
        <td><span class="swatch" style="background-color:${bgColor};"></span></td>
      </tr>
      <tr>
        <td>צבע טקסט (Text)</td>
        <td dir="ltr">${textColor}</td>
        <td><span class="swatch" style="background-color:${textColor};"></span></td>
      </tr>
    </tbody>
  </table>
  <p><strong>פונט מרכזי:</strong> <span dir="ltr">${fontFamily}</span></p>

  <h2>3. קהלי יעד ופרסונות</h2>
  ${
    targetAudiences.length > 0
      ? `<ul>${targetAudiences.map((aud) => `<li>${escapeHtml(aud)}</li>`).join('')}</ul>`
      : '<p>לא הוגדרו קהלי יעד.</p>'
  }
  ${
    personas.length > 0
      ? personas
          .map(
            (p) => `
    <div class="card">
      <p><strong>פרסונה:</strong> ${escapeHtml(p.name)} (${escapeHtml(p.roleOrProfile)})</p>
      <p><strong>כאב מרכזי:</strong> ${escapeHtml(p.mainPain)}</p>
      <p><strong>תוצאה רצויה:</strong> ${escapeHtml(p.dreamOutcome)}</p>
    </div>`
          )
          .join('')
      : ''
  }

  <h2>4. טון דיבור ושפה מותגית (Tone of Voice)</h2>
  <div class="card">
    ${
      personality
        ? `<p><strong>פרופיל אישיות (1-5):</strong> רשמיות: ${personality.formality} | חמימות: ${personality.warmth} | יוקרה: ${personality.luxury} | אנרגיה: ${personality.energy}</p>`
        : ''
    }
    ${
      powerWords.length > 0
        ? `<p><strong>מילות מפתח ומסרי כוח:</strong> ${powerWords.map(escapeHtml).join(' • ')}</p>`
        : ''
    }
    ${
      forbiddenWords.length > 0
        ? `<p><strong>ביטויים לשימוש מופחת / אסורים:</strong> ${forbiddenWords.map(escapeHtml).join(' • ')}</p>`
        : ''
    }
  </div>

  <h2>5. מסרים מרכזיים ושירותי ליבה</h2>
  ${
    services.length > 0
      ? `<ul>${services.map((srv) => `<li>${escapeHtml(srv)}</li>`).join('')}</ul>`
      : '<p>לא הוזנו שירותי ליבה.</p>'
  }

  <h2>6. קישורים לנכסי המותג</h2>
  ${
    allAssets.length > 0
      ? `<ul>${allAssets
          .map(
            (url) =>
              `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" dir="ltr">${escapeHtml(url)}</a></li>`
          )
          .join('')}</ul>`
      : '<p>טרם צורפו קישורי נכסים חיצוניים.</p>'
  }

  <div class="meta-footer">
    נוצר אוטומטית על ידי אולפן המותג KosCloud • תאריך הפקה: ${escapeHtml(generatedDate)}
  </div>
</body>
</html>`;
}

/**
 * Triple Brand Book Generation:
 * 1. Saves BrandDna JSON to Firestore (`saveBrandDna`).
 * 2. Generates formatted Hebrew RTL `.doc` and `.json` Brand Book files and saves both
 *    into the `ספר מותג ומסמכים` KosCloud folder (with guest/offline Blob URL fallback).
 */
export async function generateAndSaveTripleBrandBook(
  params: GenerateTripleBrandBookParams
): Promise<GenerateTripleBrandBookResult> {
  const { db, tenantId = '_master', brandDna, uploadedAssetUrls = [] } = params;

  // 1. Save Brand DNA to Firestore (and LocalStorage)
  const dnaSaveResult = await saveBrandDna(brandDna, db ?? undefined, tenantId);

  // 2. Ensure standard folders exist
  const foldersResult = await ensureYonyBrandFolders(db, tenantId);
  const brandBookFolder = foldersResult.folders.brand_book;

  const companySlug = sanitizeFileSlug(brandDna.identity?.companyName || tenantId || 'brand');
  const timestamp = Date.now();
  const docFileName = `BrandBook_${companySlug}_${timestamp}.doc`;
  const jsonFileName = `BrandBook_${companySlug}_${timestamp}.json`;

  const docHtml = buildBrandBookRtlDocHtml(brandDna, uploadedAssetUrls);
  const docBlob = new Blob(['\ufeff' + docHtml], { type: 'application/msword;charset=utf-8' });

  const brandBookJsonPayload = {
    tenantId,
    generatedAt: new Date().toISOString(),
    brandDna,
    uploadedAssetUrls,
  };
  const jsonBlob = new Blob([JSON.stringify(brandBookJsonPayload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });

  // Guest / offline fallback when Firestore db is unavailable
  if (!db || !db.app) {
    const docFileUrl = createOfflineBlobUrl(docBlob);
    const jsonFileUrl = createOfflineBlobUrl(jsonBlob);
    const quotaStatus = await getYonyCloudQuotaStatus(null, tenantId);

    return {
      jsonDocSaved: dnaSaveResult.success,
      docFileUrl,
      jsonFileUrl,
      folderIds: foldersResult.folderIds,
      quotaStatus,
      isOfflineFallback: true,
    };
  }

  // Check 1GB quota before uploading both files
  const currentQuota = await getYonyCloudQuotaStatus(db, tenantId);
  const totalNewBytes = docBlob.size + jsonBlob.size;
  if (currentQuota.usedBytes + totalNewBytes > YONY_CLOUD_QUOTA_BYTES) {
    throw new Error(
      `חריגה ממכסת האחסון החכמה (1GB) בעת שמירת ספר המותג עבור "${tenantId}".`
    );
  }

  const collections = resolveTenantMediaCollections(tenantId);

  const docItemId = `yony_brandbook_doc_${timestamp}`;
  const docMeta: Partial<MediaItem> = {
    id: docItemId,
    name: docFileName,
    type: 'document',
    mimeType: 'application/msword',
    sizeBytes: docBlob.size,
    createdAt: timestamp,
    tags: ['brand_book', 'doc', 'yony_brand_cloud'],
    folderId: brandBookFolder.id,
    folderName: brandBookFolder.name,
    sourceModule: 'yony-brand-cloud',
    sourceModuleLabel: 'ספר מותג ומסמכים',
    tenantId,
  };

  const jsonItemId = `yony_brandbook_json_${timestamp}`;
  const jsonMeta: Partial<MediaItem> = {
    id: jsonItemId,
    name: jsonFileName,
    type: 'code',
    mimeType: 'application/json',
    sizeBytes: jsonBlob.size,
    createdAt: timestamp,
    tags: ['brand_book', 'json', 'yony_brand_cloud'],
    folderId: brandBookFolder.id,
    folderName: brandBookFolder.name,
    sourceModule: 'yony-brand-cloud',
    sourceModuleLabel: 'ספר מותג ומסמכים',
    tenantId,
  };

  const [docFileUrl, jsonFileUrl] = await Promise.all([
    FirebaseStorageMediaService.uploadFileToStorage(
      db.app,
      docBlob,
      docFileName,
      undefined,
      docMeta,
      tenantId
    ),
    FirebaseStorageMediaService.uploadFileToStorage(
      db.app,
      jsonBlob,
      jsonFileName,
      undefined,
      jsonMeta,
      tenantId
    ),
  ]);

  await Promise.all([
    FirestoreMediaService.saveMediaItem(db, collections, {
      ...(docMeta as MediaItem),
      url: docFileUrl,
      updatedAt: Date.now(),
    }),
    FirestoreMediaService.saveMediaItem(db, collections, {
      ...(jsonMeta as MediaItem),
      url: jsonFileUrl,
      updatedAt: Date.now(),
    }),
  ]);

  const updatedQuota = await getYonyCloudQuotaStatus(db, tenantId);

  return {
    jsonDocSaved: dnaSaveResult.success,
    docFileUrl,
    jsonFileUrl,
    folderIds: foldersResult.folderIds,
    quotaStatus: updatedQuota,
    isOfflineFallback: false,
  };
}
