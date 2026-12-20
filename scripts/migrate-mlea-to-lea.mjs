import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin/lib/index.js');

const EXECUTE = process.argv.includes('--execute');
const PROJECT_ID = 'glowmanage';
const SOURCE_TENANT = 'mlea';
const TARGET_TENANT = 'lea';

const app = admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: PROJECT_ID,
});
const db = app.firestore();

const sourceRef = db.collection('tenants').doc(SOURCE_TENANT);
const targetRef = db.collection('tenants').doc(TARGET_TENANT);

async function commitBatchOps(ops) {
  if (!EXECUTE || ops.length === 0) return;
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = db.batch();
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      batch.set(op.ref, op.data, op.merge ? { merge: true } : undefined);
    }
    await batch.commit();
  }
}

function deepReplaceMleaStrings(value) {
  if (typeof value === 'string') {
    return value
      .replace(/https?:\/\/mlea\.kosun\.pro/gi, 'https://lea.kosun.pro')
      .replace(/mlea\.kosun\.pro/gi, 'lea.kosun.pro');
  }
  if (Array.isArray(value)) {
    return value.map(deepReplaceMleaStrings);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepReplaceMleaStrings(v);
    }
    return out;
  }
  return value;
}

async function migratePages() {
  const srcCol = sourceRef.collection('kos_web_ai_documents');
  const tgtCol = targetRef.collection('kos_web_ai_documents');

  const [srcSnap, tgtSnap] = await Promise.all([srcCol.get(), tgtCol.get()]);
  const existingIds = new Set();
  const existingSlugs = new Set();
  const existingHome = [];

  tgtSnap.forEach((d) => {
    existingIds.add(d.id);
    const data = d.data();
    if (data.slug) existingSlugs.add(String(data.slug).toLowerCase());
    if (data.isHomePage) existingHome.push(d.id);
  });

  const ops = [];
  const summary = [];

  srcSnap.forEach((d) => {
    const raw = deepReplaceMleaStrings(d.data());
    const newId = existingIds.has(d.id) ? `mlea_${d.id}` : d.id;

    let newSlug = raw.slug || d.id;
    let isHomePage = Boolean(raw.isHomePage);

    if (isHomePage && existingHome.length > 0) {
      isHomePage = false;
      newSlug = existingSlugs.has('mlea-home') ? `mlea-home-${d.id}` : 'mlea-home';
    } else if (existingSlugs.has(String(newSlug).toLowerCase())) {
      newSlug = `mlea-${newSlug}`;
    }

    existingIds.add(newId);
    existingSlugs.add(String(newSlug).toLowerCase());

    const migratedDoc = {
      ...raw,
      pageId: newId,
      slug: newSlug,
      isHomePage,
      migratedFrom: SOURCE_TENANT,
      migratedAt: new Date().toISOString(),
    };

    ops.push({ ref: tgtCol.doc(newId), data: migratedDoc, merge: false });
    summary.push({ srcId: d.id, targetId: newId, slug: newSlug, isHomePage, title: raw.pageTitle || '' });
  });

  await commitBatchOps(ops);
  return { sourceCount: srcSnap.size, targetExistingCount: tgtSnap.size, importedCount: ops.length, summary };
}

async function migrateSimpleCollection(collectionName, { dedupeByUrl = false } = {}) {
  const srcCol = sourceRef.collection(collectionName);
  const tgtCol = targetRef.collection(collectionName);

  const [srcSnap, tgtSnap] = await Promise.all([srcCol.get(), tgtCol.get()]);
  const existingIds = new Set();
  const existingUrls = new Set();

  tgtSnap.forEach((d) => {
    existingIds.add(d.id);
    const data = d.data();
    if (dedupeByUrl && data.url) existingUrls.add(data.url);
  });

  const ops = [];
  let skippedDuplicate = 0;

  srcSnap.forEach((d) => {
    const data = deepReplaceMleaStrings(d.data());
    if (dedupeByUrl && data.url && existingUrls.has(data.url)) {
      skippedDuplicate++;
      return;
    }
    if (existingIds.has(d.id)) {
      skippedDuplicate++;
      return;
    }
    ops.push({
      ref: tgtCol.doc(d.id),
      data: {
        ...data,
        migratedFrom: SOURCE_TENANT,
        migratedAt: new Date().toISOString(),
      },
      merge: false,
    });
  });

  await commitBatchOps(ops);
  return {
    collection: collectionName,
    sourceCount: srcSnap.size,
    targetExistingCount: tgtSnap.size,
    importedCount: ops.length,
    skippedDuplicate,
  };
}

function mergeArrayByKeyOrValue(targetArr = [], sourceArr = [], keyField) {
  const result = Array.isArray(targetArr) ? [...targetArr] : [];
  const seen = new Set(
    result.map((item) => (keyField && item && typeof item === 'object' ? item[keyField] : JSON.stringify(item)))
  );
  for (const item of Array.isArray(sourceArr) ? sourceArr : []) {
    const key = keyField && item && typeof item === 'object' ? item[keyField] : JSON.stringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

async function migrateBrandDnaAndStyles() {
  const srcDnaRef = sourceRef.collection('settings').doc('kos_branding_dna');
  const tgtDnaRef = targetRef.collection('settings').doc('kos_branding_dna');
  const backupRef = targetRef.collection('settings').doc('kos_branding_dna_backup_before_mlea');

  const [srcSnap, tgtSnap, srcTenantSnap, tgtTenantSnap] = await Promise.all([
    srcDnaRef.get(),
    tgtDnaRef.get(),
    sourceRef.get(),
    targetRef.get(),
  ]);

  const ops = [];
  const srcDna = srcSnap.exists ? srcSnap.data() : {};
  const tgtDna = tgtSnap.exists ? tgtSnap.data() : {};

  if (tgtSnap.exists) {
    ops.push({
      ref: backupRef,
      data: { ...tgtDna, backedUpAt: new Date().toISOString() },
      merge: false,
    });
  }

  const mergedIdentity = {
    ...(srcDna.identity || {}),
    ...(tgtDna.identity || {}),
    // Preserve LEA's primary companyName & logoUrl if present
    companyName: tgtDna.identity?.companyName || srcDna.identity?.companyName || 'מרכז לאה',
    logoUrl: tgtDna.identity?.logoUrl || srcDna.identity?.logoUrl || '',
    slogan: tgtDna.identity?.slogan || srcDna.identity?.slogan || '',
    tagline: tgtDna.identity?.tagline || srcDna.identity?.tagline || '',
    vibeImages: mergeArrayByKeyOrValue(tgtDna.identity?.vibeImages, srcDna.identity?.vibeImages),
  };

  // Merge designTokens: keep MLEA's designTokens/archetype/preset while preserving any explicit LEA overrides if needed
  const mergedDesignTokens = {
    ...(tgtDna.designTokens || {}),
    ...(srcDna.designTokens || {}),
  };

  const mergedDna = {
    ...srcDna,
    ...tgtDna,
    identity: mergedIdentity,
    designTokens: mergedDesignTokens,
    coreServices: mergeArrayByKeyOrValue(tgtDna.coreServices, srcDna.coreServices, 'id'),
    flagshipProducts: mergeArrayByKeyOrValue(tgtDna.flagshipProducts, srcDna.flagshipProducts, 'id'),
    uiVocabulary: {
      ...(srcDna.uiVocabulary || {}),
      ...(tgtDna.uiVocabulary || {}),
    },
    voice: {
      ...(srcDna.voice || {}),
      ...(tgtDna.voice || {}),
    },
    trust: {
      ...(srcDna.trust || {}),
      ...(tgtDna.trust || {}),
    },
    migratedStylesFrom: SOURCE_TENANT,
    updatedAt: new Date().toISOString(),
  };

  ops.push({ ref: tgtDnaRef, data: mergedDna, merge: true });

  // Merge missing design/module fields on tenant root doc without overwriting existing LEA fields
  if (srcTenantSnap.exists && tgtTenantSnap.exists) {
    const srcRoot = srcTenantSnap.data();
    const tgtRoot = tgtTenantSnap.data();
    const mergedModules = Array.from(
      new Set([...(tgtRoot.activeModules || []), ...(srcRoot.activeModules || [])])
    );
    const rootPatch = {
      activeModules: mergedModules,
      updatedAt: new Date().toISOString(),
    };
    for (const field of ['archetypeId', 'themeColors', 'compassConfig', 'welcomeExperience', 'aboutStory', 'tagline', 'branches']) {
      if (srcRoot[field] !== undefined && tgtRoot[field] === undefined) {
        rootPatch[field] = srcRoot[field];
      }
    }
    ops.push({ ref: targetRef, data: rootPatch, merge: true });
  }

  await commitBatchOps(ops);
  return {
    dnaMerged: true,
    backupCreated: tgtSnap.exists,
    designTokens: mergedDesignTokens,
  };
}

async function main() {
  console.log(`\n=== MLEA -> LEA Non-Destructive Migration (${EXECUTE ? 'EXECUTE' : 'DRY-RUN'}) ===\n`);

  const pagesRes = await migratePages();
  console.log('1. Pages (kos_web_ai_documents):', {
    sourceCount: pagesRes.sourceCount,
    targetExistingCount: pagesRes.targetExistingCount,
    importedCount: pagesRes.importedCount,
  });
  pagesRes.summary.forEach((p) => {
    console.log(`   - ${p.srcId} -> ${p.targetId} (slug: /${p.slug}, home: ${p.isHomePage}) | ${p.title}`);
  });

  const collectionsToMigrate = [
    { name: 'custom_html_landing_pages', dedupeByUrl: false },
    { name: 'kos_web_pages', dedupeByUrl: false },
    { name: 'sdo_media_items', dedupeByUrl: true },
    { name: 'sdo_media_vault', dedupeByUrl: true },
    { name: 'sdo_media_folders', dedupeByUrl: false },
    { name: 'media', dedupeByUrl: true },
    { name: 'mod_forms', dedupeByUrl: false },
    { name: 'mod_kos_tube_channels', dedupeByUrl: false },
    { name: 'mod_kos_tube_pages', dedupeByUrl: false },
    { name: 'mod_kos_tube_videos', dedupeByUrl: false },
    { name: 'products', dedupeByUrl: false },
    { name: 'cognitive_nodes', dedupeByUrl: false },
    { name: 'kos_branding_to', dedupeByUrl: false },
  ];

  console.log('\n2. Supporting Collections & Assets:');
  for (const col of collectionsToMigrate) {
    const res = await migrateSimpleCollection(col.name, { dedupeByUrl: col.dedupeByUrl });
    console.log(
      `   - ${res.collection}: source=${res.sourceCount}, existing=${res.targetExistingCount}, import=${res.importedCount}, skipped=${res.skippedDuplicate}`
    );
  }

  const brandRes = await migrateBrandDnaAndStyles();
  console.log('\n3. Brand DNA & Styles:', brandRes);

  console.log(`\n=== Done (${EXECUTE ? 'COMMITTED TO FIRESTORE' : 'DRY-RUN ONLY - pass --execute to commit'}) ===\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
