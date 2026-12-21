import * as admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import * as crypto from 'crypto';

const STORAGE_BUCKET = 'glowmanage.firebasestorage.app';

export interface BrandCompletenessReport {
  scorePct: number;
  companyName: string;
  hasIdentity: boolean;
  hasColors: boolean;
  hasLogoOrVibe: boolean;
  hasLogo: boolean;
  hasServices: boolean;
  hasVoiceAndFaq: boolean;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  slogan: string;
  summaryTextHe: string;
}

export async function computeBrandCompleteness(
  db: admin.firestore.Firestore,
  tenantId: string
): Promise<BrandCompletenessReport> {
  const [kosBrandSnap, defSnap, tenantSnap] = await Promise.all([
    db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
    db.doc(`tenants/${tenantId}/brand_dna/default`).get(),
    db.collection('tenants').doc(tenantId).get(),
  ]);

  const kb = kosBrandSnap.exists ? (kosBrandSnap.data() as any) : {};
  const def = defSnap.exists ? (defSnap.data() as any) : {};
  const tenant = tenantSnap.exists ? (tenantSnap.data() as any) : {};

  const companyName = String(
    kb?.identity?.companyName || def?.brandName || tenant?.companyName || tenant?.clientName || tenantId
  ).trim();
  const slogan = String(kb?.identity?.slogan || def?.taglineHe || '').trim();
  const primaryHex = String(kb?.designTokens?.primaryColor || def?.palette?.primaryHex || '#4c1d95').trim();
  const secondaryHex = String(kb?.designTokens?.secondaryColor || def?.palette?.secondaryHex || '#7c3aed').trim();
  const accentHex = String(kb?.designTokens?.accentColor || def?.palette?.accentHex || '#d97706').trim();

  const logoUrl = String(kb?.identity?.logoUrl || '').trim();
  const vibeImages: string[] = Array.isArray(kb?.identity?.vibeImages) ? kb.identity.vibeImages.filter(Boolean) : [];
  const services: string[] = Array.isArray(kb?.ecosystem?.services) ? kb.ecosystem.services.filter(Boolean) : [];
  const powerWords: string[] = Array.isArray(kb?.voice?.powerWords) ? kb.voice.powerWords.filter(Boolean) : [];
  const objections: any[] = Array.isArray(kb?.audience?.commonObjections) ? kb.audience.commonObjections : [];

  const hasIdentity = Boolean(companyName && companyName !== tenantId && slogan);
  const hasColors = Boolean(kb?.designTokens?.primaryColor || def?.palette?.primaryHex);
  const hasLogo = Boolean(logoUrl);
  const hasLogoOrVibe = hasLogo || vibeImages.length > 0;
  const hasServices = services.length > 0;
  const hasVoiceAndFaq = powerWords.length > 0 && objections.length > 0;

  let scorePct = 0;
  if (hasIdentity) scorePct += 20;
  if (hasColors) scorePct += 20;
  if (hasLogoOrVibe) scorePct += 20;
  if (hasServices) scorePct += 20;
  if (hasVoiceAndFaq) scorePct += 20;

  const lines = [
    `📊 *מוכנות המותג של ${companyName}: ${scorePct}%*`,
    `${hasIdentity ? '✅' : '⬜'} שם העסק וסלוגן`,
    `${hasColors ? '✅' : '⬜'} צבעי המותג והאווירה`,
    `${hasLogo ? '✅' : '⬜'} לוגו (${vibeImages.length} תמונות אווירה בענן)`,
    `${hasServices ? '✅' : '⬜'} שירותים מרכזיים (${services.length})`,
    `${hasVoiceAndFaq ? '✅' : '⬜'} שפה, מילות כוח ושאלות נפוצות של לקוחות`,
  ];

  return {
    scorePct,
    companyName,
    hasIdentity,
    hasColors,
    hasLogoOrVibe,
    hasLogo,
    hasServices,
    hasVoiceAndFaq,
    primaryHex,
    secondaryHex,
    accentHex,
    slogan,
    summaryTextHe: lines.join('\n'),
  };
}

async function saveMediaAssetToCloud(
  db: admin.firestore.Firestore,
  tenantId: string,
  name: string,
  url: string,
  mimeType: string,
  tags: string[]
): Promise<void> {
  const id = `brand_${Date.now()}`;
  const nowMs = Date.now();
  await db
    .collection('tenants')
    .doc(tenantId)
    .collection('sdo_media_items')
    .doc(id)
    .set({
      id,
      name,
      url,
      mimeType,
      type: 'image',
      tags,
      size: 24000,
      createdAt: nowMs,
      updatedAt: nowMs,
    });
}

export async function saveBrandLogoFromUrl(
  db: admin.firestore.Firestore,
  tenantId: string,
  logoUrl: string,
  companyName: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await Promise.all([
    saveMediaAssetToCloud(db, tenantId, `לוגו — ${companyName}`, logoUrl, 'image/png', ['לוגו', 'מיתוג']),
    db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set(
      {
        identity: { logoUrl },
        updatedAt: nowIso,
        updatedAtIso: nowIso,
      },
      { merge: true }
    ),
  ]);

  const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
  const homeSnap = await homeRef.get();
  if (homeSnap.exists) {
    await homeRef.set(
      {
        globalSettings: { logoUrl },
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }
}

export async function generateAndSaveBrandLogoSvg(
  db: admin.firestore.Firestore,
  tenantId: string,
  companyName: string,
  primaryHex: string,
  secondaryHex: string,
  accentHex: string
): Promise<{ logoUrl: string }> {
  const cleanName = companyName.trim() || tenantId;
  const initials = cleanName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase() || 'K';

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`,
    `<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">`,
    `<stop offset="0%" stop-color="${primaryHex}"/>`,
    `<stop offset="100%" stop-color="${secondaryHex}"/>`,
    `</linearGradient></defs>`,
    `<rect width="512" height="512" rx="112" fill="url(#g)"/>`,
    `<circle cx="256" cy="210" r="110" fill="none" stroke="${accentHex}" stroke-width="10" opacity="0.9"/>`,
    `<text x="256" y="236" text-anchor="middle" font-family="Arial, sans-serif" font-size="96" font-weight="bold" fill="#ffffff">${initials}</text>`,
    `<text x="256" y="405" text-anchor="middle" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#ffffff" opacity="0.95">${cleanName.slice(0, 18).replace(/[<>&"]/g, '')}</text>`,
    `</svg>`,
  ].join('');

  const token = crypto.randomUUID();
  const storagePath = `tenants/${tenantId}/branding/logo_${Date.now()}.svg`;
  const bucket = admin.storage().bucket(STORAGE_BUCKET);
  await bucket.file(storagePath).save(Buffer.from(svg, 'utf-8'), {
    metadata: {
      contentType: 'image/svg+xml',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });

  const encodedPath = encodeURIComponent(storagePath);
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o/${encodedPath}?alt=media&token=${token}`;
  await saveBrandLogoFromUrl(db, tenantId, logoUrl, cleanName);
  return { logoUrl };
}

export async function saveBrandVibeImage(
  db: admin.firestore.Firestore,
  tenantId: string,
  imageUrl: string
): Promise<{ count: number }> {
  const nowIso = new Date().toISOString();
  const brandRef = db.doc(`tenants/${tenantId}/settings/kos_branding_dna`);
  const snap = await brandRef.get();
  const prev: string[] = Array.isArray(snap.data()?.identity?.vibeImages)
    ? snap.data()!.identity.vibeImages
    : [];
  const nextImages = [imageUrl, ...prev.filter((u) => u !== imageUrl)].slice(0, 10);

  await Promise.all([
    saveMediaAssetToCloud(db, tenantId, `תמונת אווירה (${nextImages.length})`, imageUrl, 'image/jpeg', ['אווירה', 'מיתוג']),
    brandRef.set(
      {
        identity: { vibeImages: nextImages },
        updatedAt: nowIso,
        updatedAtIso: nowIso,
      },
      { merge: true }
    ),
  ]);

  const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
  const homeSnap = await homeRef.get();
  if (homeSnap.exists) {
    const hero = homeSnap.data()?.sections?.['hero-1'];
    if (hero && !hero.bgImageUrl) {
      await homeRef.set(
        {
          sections: {
            'hero-1': {
              ...hero,
              bgImageUrl: imageUrl,
              imageUrl,
            },
          },
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
  }

  return { count: nextImages.length };
}

export async function saveBrandServices(
  db: admin.firestore.Firestore,
  tenantId: string,
  rawServicesText: string
): Promise<{ services: string[] }> {
  const services = rawServicesText
    .split(/\n|,|•|-/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1)
    .slice(0, 8);

  const finalServices = services.length ? services : [rawServicesText.trim()];
  const nowIso = new Date().toISOString();

  await db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set(
    {
      ecosystem: { services: finalServices },
      updatedAt: nowIso,
      updatedAtIso: nowIso,
    },
    { merge: true }
  );

  const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
  const homeSnap = await homeRef.get();
  if (homeSnap.exists) {
    const existingSrv = homeSnap.data()?.sections?.['services-1'] || {
      id: 'services-1',
      type: 'services',
      visible: true,
      layout: 'grid-3',
      title: 'השירותים שלנו',
    };
    await homeRef.set(
      {
        sections: {
          'services-1': {
            ...existingSrv,
            items: finalServices.map((s, idx) => ({
              id: `srv_${idx + 1}`,
              title: s.length > 48 ? `${s.slice(0, 45)}...` : s,
              description: s,
            })),
          },
        },
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }

  return { services: finalServices };
}

export async function generateAndSaveBrandCopyVoice(
  db: admin.firestore.Firestore,
  tenantId: string,
  userNotes: string,
  geminiKey: string
): Promise<{ powerWords: string[]; forbiddenWords: string[]; mainUvp: string; faqCount: number }> {
  const report = await computeBrandCompleteness(db, tenantId);
  let powerWords = ['ליווי אישי', 'תוצאות', 'שקיפות', 'דיוק', 'ביטחון'];
  let forbiddenWords = ['זול', 'חובבני', 'סתם'];
  let mainUvp = `${report.companyName} — ליווי מקצועי ומדויק שמביא שקט נפשי ותוצאות אמיתיות.`;
  let commonObjections: Array<{ id: string; objection: string; rebuttal: string }> = [
    {
      id: 'obj_1',
      objection: 'איך יודעים שזה מתאים לי?',
      rebuttal: 'מתחילים בשיחת אבחון קצרה ומדויקת לצרכים שלך, בלי התחייבות מראש.',
    },
    {
      id: 'obj_2',
      objection: 'כמה זמן לוקח לראות התקדמות?',
      rebuttal: 'כבר במפגשים הראשונים מקבלים בהירות מלאה ותוכנית פעולה ברורה.',
    },
  ];

  if (geminiKey) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const prompt = [
        `עבור העסק "${report.companyName}" (${report.slogan || 'ללא סלוגן'}). הערות הלקוח: "${userNotes}".`,
        'החזר JSON תקין בלבד בעברית פשוטה ויומיומית עם:',
        'powerWords (5 מילים/ביטויים שמחזקים את המותג),',
        'forbiddenWords (3 מילים שלא מתאימות למותג),',
        'mainUvp (משפט הבטחת ערך חד ומושך),',
        'commonObjections (מערך של 3 אובייקטים {objection, rebuttal} — שאלות נפוצות של לקוחות ותשובה משכנעת).',
      ].join('\n');

      for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            generationConfig: {
              maxOutputTokens: 700,
              temperature: 0.55,
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingBudget: 0 },
            } as any,
          });
          const res = await model.generateContent(prompt);
          const parsed = JSON.parse(res.response.text().trim());
          if (Array.isArray(parsed?.powerWords) && parsed.powerWords.length) {
            powerWords = parsed.powerWords.map((w: any) => String(w).trim()).filter(Boolean).slice(0, 6);
          }
          if (Array.isArray(parsed?.forbiddenWords) && parsed.forbiddenWords.length) {
            forbiddenWords = parsed.forbiddenWords.map((w: any) => String(w).trim()).filter(Boolean).slice(0, 5);
          }
          if (parsed?.mainUvp) {
            mainUvp = String(parsed.mainUvp).trim();
          }
          if (Array.isArray(parsed?.commonObjections) && parsed.commonObjections.length) {
            commonObjections = parsed.commonObjections.slice(0, 4).map((o: any, i: number) => ({
              id: `obj_${i + 1}`,
              objection: String(o?.objection || '').trim(),
              rebuttal: String(o?.rebuttal || '').trim(),
            })).filter((o: any) => o.objection && o.rebuttal);
          }
          break;
        } catch {
          // Try next model
        }
      }
    } catch {
      // Keep fallback
    }
  }

  const nowIso = new Date().toISOString();
  await db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set(
    {
      voice: { powerWords, forbiddenWords },
      audience: { mainUvp, commonObjections },
      updatedAt: nowIso,
      updatedAtIso: nowIso,
    },
    { merge: true }
  );

  // Sync commonObjections into home page FAQ section
  const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
  const homeSnap = await homeRef.get();
  if (homeSnap.exists) {
    const data = homeSnap.data() || {};
    const prevOrder: string[] = Array.isArray(data.sectionOrder) ? data.sectionOrder : [];
    const nextOrder = prevOrder.includes('faq-1') ? prevOrder : [...prevOrder, 'faq-1'];
    await homeRef.set(
      {
        sectionOrder: nextOrder,
        sections: {
          'faq-1': {
            id: 'faq-1',
            type: 'faq',
            visible: true,
            title: 'שאלות ותשובות נפוצות',
            subtitle: 'כל מה שחשוב לדעת',
            items: commonObjections.map((o) => ({
              id: o.id,
              question: o.objection,
              answer: o.rebuttal,
            })),
          },
        },
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }

  return { powerWords, forbiddenWords, mainUvp, faqCount: commonObjections.length };
}
