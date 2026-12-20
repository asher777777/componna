"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAndDeliverContractPdf = void 0;
const admin = require("firebase-admin");
const crypto = require("crypto");
const pdf_lib_1 = require("pdf-lib");
const pricingCatalog_1 = require("./pricingCatalog");
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharpMod = require('sharp');
const sharp = sharpMod.default || sharpMod;
function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}
function formatHeDateTime(iso) {
    try {
        const d = new Date(iso);
        return d.toLocaleString('he-IL', {
            timeZone: 'Asia/Jerusalem',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });
    }
    catch (_a) {
        return iso;
    }
}
async function fetchMasterKosunLogoPng(db) {
    var _a;
    try {
        const [masterSnap, brandMainSnap, brandSettingsSnap] = await Promise.all([
            db.doc('tenants/_master').get(),
            db.doc('tenants/_master/mod_brand_dna/main').get(),
            db.doc('tenants/_master/settings/brand_dna').get(),
        ]);
        const candidates = [
            brandMainSnap.exists ? brandMainSnap.data() : null,
            brandSettingsSnap.exists ? brandSettingsSnap.data() : null,
            masterSnap.exists ? masterSnap.data() : null,
        ];
        let logoUrl = '';
        for (const docData of candidates) {
            if (!docData)
                continue;
            const candidate = ((_a = docData === null || docData === void 0 ? void 0 : docData.identity) === null || _a === void 0 ? void 0 : _a.logoUrl) ||
                (docData === null || docData === void 0 ? void 0 : docData.brandLogoUrl) ||
                (docData === null || docData === void 0 ? void 0 : docData.logoUrl) ||
                '';
            if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
                logoUrl = candidate.trim();
                break;
            }
        }
        if (!logoUrl)
            return null;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        try {
            const res = await fetch(logoUrl, { signal: controller.signal });
            if (!res.ok)
                return null;
            const arrBuf = await res.arrayBuffer();
            const rawBuf = Buffer.from(arrBuf);
            if (!rawBuf.length)
                return null;
            return await sharp(rawBuf)
                .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
                .png()
                .toBuffer();
        }
        finally {
            clearTimeout(timeoutId);
        }
    }
    catch (err) {
        console.warn('[contractPdfService] Master KOSUN logo fetch skipped:', err);
        return null;
    }
}
function buildPage1Svg(data) {
    const itemsSvg = data.purchasedItemsHe.slice(0, 8).map((item, idx) => {
        const y = 620 + idx * 44;
        return `
      <rect x="75" y="${y - 26}" width="1090" height="36" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>
      <text x="1140" y="${y}" font-family="Arial, sans-serif" font-size="22" fill="#0f172a" text-anchor="start" direction="rtl">✓ ${escapeXml(item.slice(0, 78))}</text>
    `;
    }).join('\n');
    const highlightsStartY = 620 + Math.min(8, data.purchasedItemsHe.length) * 44 + 65;
    const highlightsSvg = data.highlightsHe.slice(0, 6).map((hl, idx) => {
        const y = highlightsStartY + 55 + idx * 40;
        return `
      <text x="1130" y="${y}" font-family="Arial, sans-serif" font-size="21" fill="#1e293b" text-anchor="start" direction="rtl">★ ${escapeXml(hl.slice(0, 78))}</text>
    `;
    }).join('\n');
    const titleX = data.hasMasterLogo ? 1045 : 1165;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
    <rect width="1240" height="1754" fill="#f8fafc"/>
    <!-- Executive KOSUN Top Letterhead -->
    <rect x="0" y="0" width="1240" height="205" fill="#07111f"/>
    <rect x="0" y="200" width="1240" height="6" fill="#f59e0b"/>
    ${data.hasMasterLogo ? '<rect x="1030" y="34" width="136" height="136" rx="22" fill="#0f172a" stroke="#f59e0b" stroke-width="2.5"/>' : ''}
    <text x="${titleX}" y="82" font-family="Arial, sans-serif" font-size="38" font-weight="bold" fill="#fbbf24" text-anchor="start" direction="rtl">KOSUN · משרדים דיגיטליים ונכסים מניבים</text>
    <text x="${titleX}" y="124" font-family="Arial, sans-serif" font-size="21" fill="#e2e8f0" text-anchor="start" direction="rtl">הסכם שכירות משרד דיגיטלי, כתב הקצאה ואישור תנאי שימוש</text>
    <rect x="75" y="42" width="290" height="118" rx="14" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="95" y="78" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#38bdf8" text-anchor="start">Contract: ${escapeXml(data.contractId)}</text>
    <text x="95" y="110" font-family="Arial, sans-serif" font-size="17" fill="#cbd5e1" text-anchor="start">Issued: ${escapeXml(data.startedAtFormatted)}</text>
    <text x="95" y="140" font-family="Arial, sans-serif" font-size="16" fill="#fbbf24" text-anchor="start">Status: ACTIVE · VERIFIED</text>

    <!-- Bento Grid: Tenant & Deal Details -->
    <rect x="640" y="240" width="525" height="270" rx="18" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="640" y="240" width="525" height="52" rx="18" fill="#0f172a"/>
    <text x="1135" y="274" font-family="Arial, sans-serif" font-size="23" font-weight="bold" fill="#fbbf24" text-anchor="start" direction="rtl">פרטי השוכר והמשרד</text>
    <text x="1135" y="334" font-family="Arial, sans-serif" font-size="21" fill="#0f172a" font-weight="bold" text-anchor="start" direction="rtl">בעל המשרד: ${escapeXml(data.clientName)}</text>
    <text x="1135" y="376" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">וואטסאפ מאומת: ${escapeXml(data.ownerPhone || 'לא הוזן')}</text>
    <text x="1135" y="418" font-family="Arial, sans-serif" font-size="20" fill="#0369a1" font-weight="bold" text-anchor="start" direction="rtl">כתובת: https://${escapeXml(data.fullDomain)}</text>
    <text x="1135" y="460" font-family="Arial, sans-serif" font-size="19" fill="#475569" text-anchor="start" direction="rtl">תוכנית: ${escapeXml(data.purchaseTitleHe.slice(0, 42))}</text>

    <rect x="75" y="240" width="535" height="270" rx="18" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="75" y="240" width="535" height="52" rx="18" fill="#0f172a"/>
    <text x="580" y="274" font-family="Arial, sans-serif" font-size="23" font-weight="bold" fill="#38bdf8" text-anchor="start" direction="rtl">סיכום חיוב ותנאי ניסיון</text>
    <text x="580" y="334" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">חיוב נוכחי: ₪${escapeXml(String(data.amountILS))}</text>
    <text x="580" y="376" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">אמצעי: ${escapeXml(data.paymentMethodHe)}</text>
    <text x="580" y="418" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">תחילה: ${escapeXml(data.startedAtFormatted)}</text>
    <text x="580" y="460" font-family="Arial, sans-serif" font-size="19" fill="#92400e" font-weight="bold" text-anchor="start" direction="rtl">חידוש הבא: ${escapeXml(data.nextBillingFormatted)}</text>

    <!-- Purchased Items -->
    <text x="1165" y="565" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">פירוט הנכסים והעובדים שהוקצו למשרד</text>
    ${itemsSvg}

    <!-- Highlights Box -->
    <rect x="75" y="${highlightsStartY}" width="1090" height="310" rx="18" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
    <text x="1135" y="${highlightsStartY + 44}" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#92400e" text-anchor="start" direction="rtl">המעלות והיתרונות המובטחים של המשרד שלך</text>
    ${highlightsSvg}

    <!-- Footer -->
    <line x1="75" y1="1660" x2="1165" y2="1660" stroke="#cbd5e1" stroke-width="2"/>
    <text x="1165" y="1700" font-family="Arial, sans-serif" font-size="18" fill="#475569" text-anchor="start" direction="rtl">KOSUN Digital Offices · כל אינטרקציה היא נכס · עמוד 1 מתוך 2</text>
  </svg>`;
}
function buildPage2Svg(data) {
    const keywordsSvg = data.keywords.slice(0, 9).map((kw, idx) => {
        const y = 195 + idx * 54;
        return `
      <rect x="75" y="${y - 32}" width="1090" height="44" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>
      <text x="1140" y="${y - 3}" font-family="Arial, sans-serif" font-size="21" font-weight="bold" fill="#0369a1" text-anchor="start" direction="rtl">${escapeXml(kw.command)}</text>
      <text x="860" y="${y - 3}" font-family="Arial, sans-serif" font-size="20" fill="#1e293b" text-anchor="start" direction="rtl">${escapeXml(kw.description.slice(0, 58))}</text>
    `;
    }).join('\n');
    const policyY = 710;
    const sigY = 1220;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
    <rect width="1240" height="1754" fill="#ffffff"/>
    <rect x="0" y="0" width="1240" height="90" fill="#0b1120"/>
    <rect x="0" y="86" width="1240" height="5" fill="#d97706"/>
    <text x="1165" y="56" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#fbbf24" text-anchor="start" direction="rtl">מדריך פקודות וואטסאפ, אמנת שירות וחתימות</text>

    <!-- WhatsApp Keywords -->
    <text x="1165" y="145" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">מילות מפתח זמינות עבורך בוואטסאפ (תפעול ישיר מהנייד)</text>
    ${keywordsSvg}

    <!-- Refund & Complaint Rules -->
    <rect x="75" y="${policyY}" width="1090" height="475" rx="16" fill="#f1f5f9" stroke="#94a3b8" stroke-width="2"/>
    <text x="1135" y="${policyY + 42}" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">חוקי החזר כספי, תנאי ניסיון, איסור מינוס והגשת תלונה</text>
    <line x1="95" y1="${policyY + 58}" x2="1145" y2="${policyY + 58}" stroke="#cbd5e1" stroke-width="2"/>

    <text x="1135" y="${policyY + 95}" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">1. תקופת ניסיון חינם והמשך מנוי:</text>
    <text x="1135" y="${policyY + 125}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">החודש הראשון ניתן במסגרת מענק הקמה של 200 ₪ חינם. בתום חודש הניסיון (30 ימים),</text>
    <text x="1135" y="${policyY + 152}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">המשך פעילות המשרד והעובדים יחייב הזנת פרטי אשראי תקפים.</text>

    <text x="1135" y="${policyY + 192}" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">2. שקיפות מלאה וללא מינוס:</text>
    <text x="1135" y="${policyY + 222}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">המערכת פועלת בשיטת יתרה מראש בלבד — אין אצלנו מינוס או צבירת חובות,</text>
    <text x="1135" y="${policyY + 249}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">ובהגעה ל-0 יתרה המשרד מוקפא אוטומטית.</text>

    <text x="1135" y="${policyY + 289}" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">3. בקשת החזר כספי:</text>
    <text x="1135" y="${policyY + 319}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">ניתן לבקש החזר כספי על יתרת ארנק שנרכשה בכרטיס אשראי ולא נוצלה, בתוך 14 ימים ממועד הטעינה,</text>
    <text x="1135" y="${policyY + 346}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">בניכוי עמלת סליקה (2%) ושווי שימוש/עובדים שכבר סופקו בפועל. מענקי מתנה אינם ניתנים לפדיון מזומן.</text>

    <text x="1135" y="${policyY + 386}" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">4. הגשת תלונה או ערעור:</text>
    <text x="1135" y="${policyY + 416}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">בכל תקלה או תלונה יש לשלוח בוואטסאפ את המילה &quot;תלונה&quot; או לפנות דרך כפתור התמיכה במשרד הניהול.</text>
    <text x="1135" y="${policyY + 443}" font-family="Arial, sans-serif" font-size="19" fill="#334155" text-anchor="start" direction="rtl">כל פנייה נרשמת כנכס שירות מתועד ומקבלת מענה אנושי תוך 24 שעות עסקים.</text>

    <!-- Dual Signatures Block -->
    <rect x="75" y="${sigY}" width="510" height="330" rx="14" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
    <text x="560" y="${sigY + 42}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">חתימת השוכר / הלקוח</text>
    <text x="560" y="${sigY + 76}" font-family="Arial, sans-serif" font-size="19" fill="#475569" text-anchor="start" direction="rtl">שם: ${escapeXml(data.clientName)} | טלפון: ${escapeXml(data.ownerPhone || 'לא הוזן')}</text>
    <line x1="105" y1="${sigY + 260}" x2="555" y2="${sigY + 260}" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 4"/>
    <text x="555" y="${sigY + 296}" font-family="Arial, sans-serif" font-size="17" fill="#64748b" text-anchor="start" direction="rtl">נחתם דיגיטלית בתאריך: ${escapeXml(data.signedAtFormatted)}</text>

    <rect x="655" y="${sigY}" width="510" height="330" rx="14" fill="#fffbeb" stroke="#d97706" stroke-width="2"/>
    <text x="1140" y="${sigY + 42}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#92400e" text-anchor="start" direction="rtl">אישור וחתימת הנהלת KOSUN</text>
    <text x="1140" y="${sigY + 76}" font-family="Arial, sans-serif" font-size="19" fill="#78350f" text-anchor="start" direction="rtl">מורשה חתימה דיגיטלי · מערכת משרדי KOSUN</text>
    <!-- Official Stamp Graphic -->
    <circle cx="910" cy="${sigY + 175}" r="74" fill="none" stroke="#b45309" stroke-width="4" stroke-dasharray="8 4"/>
    <circle cx="910" cy="${sigY + 175}" r="62" fill="none" stroke="#d97706" stroke-width="2"/>
    <text x="910" y="${sigY + 168}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#b45309" text-anchor="middle">KOSUN</text>
    <text x="910" y="${sigY + 196}" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#92400e" text-anchor="middle">VERIFIED OFFICE</text>
    <text x="1140" y="${sigY + 296}" font-family="Arial, sans-serif" font-size="17" fill="#78350f" text-anchor="start" direction="rtl">אסמכתא: ${escapeXml(data.contractId)} · חתום ומאומת</text>

    <line x1="75" y1="1660" x2="1165" y2="1660" stroke="#e2e8f0" stroke-width="2"/>
    <text x="1165" y="1700" font-family="Arial, sans-serif" font-size="18" fill="#64748b" text-anchor="start" direction="rtl">KOSUN Digital Offices · כל אינטרקציה היא נכס · עמוד 2 מתוך 2</text>
  </svg>`;
}
/**
 * Generates a signed 2-page A4 RTL Hebrew PDF contract on KOSUN letterhead,
 * embeds the client's digital signature image + KOSUN official stamp,
 * stores it in Firebase Storage & Firestore, and optionally sends it via WhatsApp.
 */
async function generateAndDeliverContractPdf(input) {
    const nowIso = input.startedAtIso || new Date().toISOString();
    const nextIso = input.nextBillingAtIso ||
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const contractId = `KSN-${new Date().getUTCFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const startedAtFormatted = formatHeDateTime(nowIso);
    const nextBillingFormatted = formatHeDateTime(nextIso);
    const keywords = (0, pricingCatalog_1.getAvailableWhatsAppKeywords)(input.hiredAgentIds);
    const masterLogoPng = await fetchMasterKosunLogoPng(input.db);
    const page1Svg = buildPage1Svg({
        contractId,
        startedAtFormatted,
        nextBillingFormatted,
        clientName: input.clientName || input.tenantId,
        ownerPhone: input.ownerPhone || '',
        fullDomain: input.fullDomain,
        purchaseTitleHe: input.purchaseTitleHe,
        amountILS: input.amountILS,
        paymentMethodHe: input.paymentMethodHe,
        transactionId: input.transactionId || contractId,
        purchasedItemsHe: input.purchasedItemsHe,
        highlightsHe: input.highlightsHe,
        hasMasterLogo: Boolean(masterLogoPng),
    });
    const page2Svg = buildPage2Svg({
        contractId,
        clientName: input.clientName || input.tenantId,
        ownerPhone: input.ownerPhone || '',
        signedAtFormatted: startedAtFormatted,
        keywords,
    });
    const [page1Png, page2Png] = await Promise.all([
        sharp(Buffer.from(page1Svg, 'utf-8')).png({ compressionLevel: 8 }).toBuffer(),
        sharp(Buffer.from(page2Svg, 'utf-8')).png({ compressionLevel: 8 }).toBuffer(),
    ]);
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const p1Img = await pdfDoc.embedPng(page1Png);
    const p2Img = await pdfDoc.embedPng(page2Png);
    // Standard A4 size in PDF points: 595.28 x 841.89
    const A4_W = 595.28;
    const A4_H = 841.89;
    const page1 = pdfDoc.addPage([A4_W, A4_H]);
    page1.drawImage(p1Img, { x: 0, y: 0, width: A4_W, height: A4_H });
    if (masterLogoPng) {
        try {
            const logoImg = await pdfDoc.embedPng(masterLogoPng);
            const dims = logoImg.scaleToFit(56, 56);
            // Top-right of Page 1 letterhead (dark header height ~91pt from top)
            page1.drawImage(logoImg, {
                x: A4_W - 28 - dims.width,
                y: A4_H - 45 - dims.height / 2,
                width: dims.width,
                height: dims.height,
            });
        }
        catch (logoEmbedErr) {
            console.warn('[contractPdfService] Failed to embed master KOSUN logo:', logoEmbedErr);
        }
    }
    const page2 = pdfDoc.addPage([A4_W, A4_H]);
    page2.drawImage(p2Img, { x: 0, y: 0, width: A4_W, height: A4_H });
    // Embed client's handwritten digital signature inside the left signature box on Page 2
    if (input.signatureDataUrl && input.signatureDataUrl.startsWith('data:image/')) {
        try {
            const base64Part = input.signatureDataUrl.split(',')[1] || '';
            const rawSigBuf = Buffer.from(base64Part, 'base64');
            const normalizedSigPng = await sharp(rawSigBuf).png().toBuffer();
            const sigImg = await pdfDoc.embedPng(normalizedSigPng);
            // Left signature box in SVG: x=75..585 (of 1240), y=1230..1560 (from top of 1754)
            // In PDF points (origin bottom-left): x ~ 55..265, y ~ 130..210
            const dims = sigImg.scaleToFit(190, 75);
            page2.drawImage(sigImg, {
                x: 68,
                y: 132,
                width: dims.width,
                height: dims.height,
            });
        }
        catch (sigErr) {
            console.warn('[contractPdfService] Failed to embed signature image:', sigErr);
        }
    }
    const pdfBytes = await pdfDoc.save();
    const pdfBuffer = Buffer.from(pdfBytes);
    const storagePath = `tenants/${input.tenantId}/contracts/${contractId}.pdf`;
    const downloadToken = crypto.randomUUID();
    const bucket = admin.storage().bucket();
    const fileRef = bucket.file(storagePath);
    await fileRef.save(pdfBuffer, {
        resumable: false,
        contentType: 'application/pdf',
        metadata: {
            metadata: {
                firebaseStorageDownloadTokens: downloadToken,
                contractId,
                tenantId: input.tenantId,
            },
        },
    });
    const encodedPath = encodeURIComponent(storagePath);
    const pdfUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;
    await input.db
        .collection('tenants')
        .doc(input.tenantId)
        .collection('contracts')
        .doc(contractId)
        .set({
        contractId,
        tenantId: input.tenantId,
        clientName: input.clientName,
        ownerPhone: input.ownerPhone,
        fullDomain: input.fullDomain,
        purchaseTitleHe: input.purchaseTitleHe,
        amountILS: input.amountILS,
        paymentMethodHe: input.paymentMethodHe,
        transactionId: input.transactionId || contractId,
        purchasedItemsHe: input.purchasedItemsHe,
        highlightsHe: input.highlightsHe,
        whatsappKeywords: keywords,
        hasClientSignature: Boolean(input.signatureDataUrl),
        pdfUrl,
        storagePath,
        signedAtIso: nowIso,
        nextBillingAtIso: nextIso,
        createdAtMs: Date.now(),
    });
    // Save signed PDF to Tenant's KosCloud
    try {
        const foldersCol = input.db
            .collection('tenants')
            .doc(input.tenantId)
            .collection('sdo_media_folders');
        const existingFolders = await foldersCol
            .where('name', '==', 'חוזים ומסמכים משפטיים')
            .limit(1)
            .get();
        let folderId;
        const nowTs = Date.now();
        if (!existingFolders.empty) {
            folderId = existingFolders.docs[0].id;
        }
        else {
            const folderRef = foldersCol.doc();
            folderId = folderRef.id;
            await folderRef.set({
                id: folderId,
                name: 'חוזים ומסמכים משפטיים',
                parentId: null,
                createdAt: nowTs,
                updatedAt: nowTs,
            });
        }
        const mediaItemId = `contract_${contractId}`;
        await input.db
            .collection('tenants')
            .doc(input.tenantId)
            .collection('sdo_media_items')
            .doc(mediaItemId)
            .set({
            id: mediaItemId,
            name: `הסכם שירות חתום — ${contractId}.pdf`,
            url: pdfUrl,
            mimeType: 'application/pdf',
            type: 'document',
            size: pdfBuffer.length,
            folderId,
            tags: ['הסכם', 'חוזה', 'KOSUN'],
            createdAt: nowTs,
            updatedAt: nowTs,
        });
    }
    catch (cloudErr) {
        console.warn('[contractPdfService] Failed to save contract to KosCloud:', cloudErr);
    }
    // Deliver to WhatsApp if chatId is known
    let whatsappSent = false;
    let whatsappError;
    if (input.whatsappChatId) {
        try {
            const [tenantKeysSnap, masterKeysSnap] = await Promise.all([
                input.db.doc(`tenants/${input.tenantId}/settings/api_keys`).get(),
                input.db.doc('tenants/_master/settings/api_keys').get(),
            ]);
            const apiKeys = Object.assign(Object.assign({}, (masterKeysSnap.exists ? masterKeysSnap.data() : {})), (tenantKeysSnap.exists ? tenantKeysSnap.data() : {}));
            if (apiKeys.greenApiInstanceId && apiKeys.greenApiToken) {
                await (0, whatsappFlyerLanding_1.sendGreenApiFileByUrl)(String(apiKeys.greenApiInstanceId), String(apiKeys.greenApiToken), input.whatsappChatId, pdfUrl, `${contractId}.pdf`, `📄 ההסכם הרשמי והחתום של המשרד שלך (${input.purchaseTitleHe}) — כולל פירוט הנכסים, מילות מפתח בוואטסאפ ואמנת השירות.`);
                whatsappSent = true;
            }
            else {
                whatsappError = 'חסרים מפתחות Green API (greenApiInstanceId / greenApiToken)';
            }
        }
        catch (waErr) {
            whatsappError = (waErr === null || waErr === void 0 ? void 0 : waErr.message) || 'שליחת הוואטסאפ נכשלה';
            console.warn('[contractPdfService] WhatsApp PDF delivery failed:', waErr);
        }
    }
    else {
        whatsappError = 'לא הוזן מספר וואטסאפ לשליחת המסמך';
    }
    return {
        contractId,
        pdfUrl,
        storagePath,
        signedAtIso: nowIso,
        whatsappSent,
        whatsappError,
    };
}
exports.generateAndDeliverContractPdf = generateAndDeliverContractPdf;
//# sourceMappingURL=contractPdfService.js.map