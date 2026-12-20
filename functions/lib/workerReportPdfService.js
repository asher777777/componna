"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAndStoreWorkerReportPdf = exports.buildWorkerReportPdfBuffer = exports.parseMarkdownToSections = void 0;
const admin = require("firebase-admin");
const crypto = require("crypto");
const pdf_lib_1 = require("pdf-lib");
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
function stripMarkdownTokens(line) {
    return line
        .replace(/^#{1,6}\s*/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/__(.+?)__/g, '$1')
        .replace(/`(.+?)`/g, '$1')
        .trim();
}
function parseMarkdownToSections(markdown) {
    const lines = String(markdown || '').split(/\r?\n/);
    const sections = [];
    for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed)
            continue;
        if (/^[-*_]{3,}$/.test(trimmed)) {
            sections.push({ kind: 'divider', text: '' });
            continue;
        }
        if (/^###\s+/.test(trimmed) || /^##\s+/.test(trimmed) || /^#\s+/.test(trimmed)) {
            sections.push({ kind: 'heading', text: stripMarkdownTokens(trimmed) });
            continue;
        }
        if (/^\*\*[^*]+\*\*:?$/.test(trimmed)) {
            sections.push({ kind: 'subheading', text: stripMarkdownTokens(trimmed) });
            continue;
        }
        if (/^[-*•]\s+/.test(trimmed) || /^\d+[.)]\s+/.test(trimmed)) {
            const cleaned = stripMarkdownTokens(trimmed.replace(/^[-*•]\s+|^\d+[.)]\s+/, ''));
            if (cleaned)
                sections.push({ kind: 'bullet', text: cleaned });
            continue;
        }
        const cleaned = stripMarkdownTokens(trimmed);
        if (cleaned) {
            sections.push({ kind: 'paragraph', text: cleaned });
        }
    }
    return sections;
}
exports.parseMarkdownToSections = parseMarkdownToSections;
function wrapRtlLine(text, maxChars) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
        if ((current + ' ' + word).trim().length <= maxChars) {
            current = (current + ' ' + word).trim();
        }
        else {
            if (current)
                lines.push(current);
            current = word;
        }
    }
    if (current)
        lines.push(current);
    return lines.length ? lines : [''];
}
function formatIsraeliPhoneDisplay(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.startsWith('972') && digits.length >= 11) {
        const local = `0${digits.slice(3)}`;
        if (local.length === 10) {
            return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
        }
        return local;
    }
    return digits || '054-456-7299';
}
async function fetchMasterBrandHeaderInfo(db) {
    var _a;
    const fallback = {
        websiteUrl: 'https://kosun.pro',
        whatsappBotDisplay: '054-456-7299',
        whatsappBotDigits: '972544567299',
    };
    try {
        const [masterSnap, brandMainSnap, brandSettingsSnap] = await Promise.all([
            db.doc('tenants/_master').get(),
            db.doc('tenants/_master/mod_brand_dna/main').get(),
            db.doc('tenants/_master/settings/brand_dna').get(),
        ]);
        const masterData = masterSnap.exists ? masterSnap.data() || {} : {};
        const rawDomain = String(masterData.fullDomain || 'kosun.pro').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        const websiteUrl = rawDomain && rawDomain !== 'admin.kosun.pro' ? `https://${rawDomain}` : 'https://kosun.pro';
        const rawPhone = String(masterData.kosunPhone || masterData.whatsappPhone || masterData.ownerPhone || '972544567299').replace(/\D/g, '');
        const whatsappBotDigits = rawPhone.startsWith('0')
            ? `972${rawPhone.slice(1)}`
            : rawPhone || '972544567299';
        const whatsappBotDisplay = formatIsraeliPhoneDisplay(whatsappBotDigits);
        const candidates = [
            brandMainSnap.exists ? brandMainSnap.data() : null,
            brandSettingsSnap.exists ? brandSettingsSnap.data() : null,
            masterData,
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
        let logoDataUri;
        if (logoUrl) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 4000);
            try {
                const res = await fetch(logoUrl, { signal: controller.signal });
                if (res.ok) {
                    const rawBuf = Buffer.from(await res.arrayBuffer());
                    if (rawBuf.length > 0) {
                        const pngBuf = await sharp(rawBuf)
                            .resize(140, 140, { fit: 'inside', withoutEnlargement: true })
                            .png()
                            .toBuffer();
                        logoDataUri = `data:image/png;base64,${pngBuf.toString('base64')}`;
                    }
                }
            }
            finally {
                clearTimeout(timeoutId);
            }
        }
        return {
            logoDataUri,
            websiteUrl,
            whatsappBotDisplay,
            whatsappBotDigits,
        };
    }
    catch (err) {
        console.warn('[workerReportPdfService] Master brand fetch fallback:', err);
        return fallback;
    }
}
function buildReportPageSvg(params) {
    const { reportId, titleHe, workerNameHe, workerRoleHe, clientName, dateFormatted, accentHex, masterBrand, pageNumber, totalPages, bodySvgNodes, } = params;
    const cleanWebsite = masterBrand.websiteUrl.replace(/^https?:\/\//i, '');
    const hasLogo = Boolean(masterBrand.logoDataUri);
    const titleX = 1144;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050d1a"/>
      <stop offset="55%" stop-color="#0a182b"/>
      <stop offset="100%" stop-color="#040b16"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0%" stop-color="${escapeXml(accentHex)}"/>
      <stop offset="50%" stop-color="#eab308"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
    <linearGradient id="headerCard" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f223a"/>
      <stop offset="100%" stop-color="#091526"/>
    </linearGradient>
  </defs>

  <!-- Executive Dark Frame -->
  <rect width="1240" height="1754" fill="url(#bgGrad)"/>
  <rect x="40" y="40" width="1160" height="1674" rx="24" fill="#0b1a2e" stroke="#1e3a5f" stroke-width="2"/>
  <rect x="52" y="52" width="1136" height="1650" rx="18" fill="none" stroke="#d4af37" stroke-opacity="0.22" stroke-width="1"/>
  <rect x="40" y="40" width="1160" height="10" rx="5" fill="url(#accentBar)"/>

  <!-- Executive Letterhead Bar -->
  <rect x="76" y="72" width="1088" height="118" rx="16" fill="url(#headerCard)" stroke="#234268" stroke-width="1.5"/>

  ${hasLogo
        ? `<rect x="1044" y="86" width="96" height="90" rx="14" fill="#071220" stroke="#d4af37" stroke-opacity="0.45" stroke-width="1.2"/>
         <image href="${masterBrand.logoDataUri}" x="1052" y="92" width="80" height="78" preserveAspectRatio="xMidYMid meet"/>`
        : `<rect x="1044" y="86" width="96" height="90" rx="14" fill="#071220" stroke="${escapeXml(accentHex)}" stroke-width="1.5"/>
         <text x="1092" y="140" text-anchor="middle" font-family="Heebo, Arial, sans-serif" font-size="26" font-weight="900" fill="${escapeXml(accentHex)}">KOSUN</text>`}

  <text x="1024" y="116" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="23" font-weight="800" fill="#f8fafc">
    KOSUN · מסמך משרד דיגיטלי רשמי
  </text>
  <text x="1024" y="146" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="18" fill="#d4af37">
    רשות ניהול ותפעול חכמה לעסקים · תקן איכות רשמי
  </text>
  <text x="1024" y="172" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="16" fill="#94a3b8">
    סימוכין: ${escapeXml(reportId)}  |  תאריך הנפקה: ${escapeXml(dateFormatted)}
  </text>

  <!-- Official Contact & WhatsApp Bot Box (Top Left) -->
  <rect x="96" y="88" width="370" height="86" rx="12" fill="#071220" stroke="#1e3a5f" stroke-width="1.2"/>
  <text x="448" y="118" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="17" font-weight="700" fill="#38bdf8">
    אתר רשמי: ${escapeXml(cleanWebsite)}
  </text>
  <text x="448" y="144" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="17" font-weight="700" fill="#34d399">
    בוט שאלות בוואטסאפ: ${escapeXml(masterBrand.whatsappBotDisplay)}
  </text>
  <text x="448" y="166" text-anchor="start" font-family="Heebo, Arial, sans-serif" font-size="14" fill="#94a3b8">
    https://wa.me/${escapeXml(masterBrand.whatsappBotDigits)}
  </text>

  <!-- Document Title & Executive Metadata -->
  <text x="${titleX}" y="242" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="38" font-weight="800" fill="#ffffff">
    ${escapeXml(titleHe)}
  </text>
  <text x="${titleX}" y="282" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="21" fill="#cbd5e1">
    הוכן עבור: ${escapeXml(clientName)}   ·   נערך ע״י: ${escapeXml(workerNameHe)}${workerRoleHe ? ` (${escapeXml(workerRoleHe)})` : ''}
  </text>

  <line x1="88" y1="306" x2="1152" y2="306" stroke="#d4af37" stroke-opacity="0.5" stroke-width="1.5"/>
  <line x1="88" y1="312" x2="1152" y2="312" stroke="#1e3a5f" stroke-width="1"/>

  <!-- Report Body -->
  ${bodySvgNodes}

  <!-- Executive Footer -->
  <line x1="88" y1="1604" x2="1152" y2="1604" stroke="#d4af37" stroke-opacity="0.4" stroke-width="1.2"/>
  <text x="1144" y="1638" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="17" font-weight="600" fill="#cbd5e1">
    KOSUN Digital Office  ·  ${escapeXml(cleanWebsite)}  ·  בוט וואטסאפ לשאלות: ${escapeXml(masterBrand.whatsappBotDisplay)}
  </text>
  <text x="1144" y="1668" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="15" fill="#64748b">
    מסמך זה הופק ונחתם דיגיטלית במערכת KOSUN ונשמר בכספת הענן KosCloudStore של המשרד
  </text>
  <rect x="92" y="1622" width="170" height="44" rx="10" fill="#071220" stroke="#1e3a5f" stroke-width="1"/>
  <text x="177" y="1650" text-anchor="middle" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="17" font-weight="700" fill="#d4af37">
    עמוד ${pageNumber} מתוך ${totalPages}
  </text>
</svg>`;
}
async function buildWorkerReportPdfBuffer(params) {
    const sections = parseMarkdownToSections(params.markdownContent);
    const accentHex = params.accentHex || '#fbbf24';
    const clientName = params.clientName || 'המשרד שלך';
    const reportId = params.reportId || `DOC-${Date.now()}`;
    const masterBrand = params.masterBrand || {
        websiteUrl: 'https://kosun.pro',
        whatsappBotDisplay: '054-456-7299',
        whatsappBotDigits: '972544567299',
    };
    const dateFormatted = new Date().toLocaleDateString('he-IL', {
        timeZone: 'Asia/Jerusalem',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    // Paginate rendered SVG nodes cleanly (Y from 362 to 1560)
    const pagesNodes = [[]];
    let y = 362;
    const maxY = 1560;
    const ensureSpace = (needed) => {
        if (y + needed > maxY) {
            pagesNodes.push([]);
            y = 362;
        }
    };
    for (const sec of sections) {
        if (sec.kind === 'divider') {
            ensureSpace(28);
            pagesNodes[pagesNodes.length - 1].push(`<line x1="96" y1="${y}" x2="1144" y2="${y}" stroke="#1e3a5f" stroke-width="1.5"/>`);
            y += 28;
            continue;
        }
        if (sec.kind === 'heading') {
            const wrapped = wrapRtlLine(sec.text, 44);
            ensureSpace(wrapped.length * 42 + 32);
            y += 14;
            for (const line of wrapped) {
                pagesNodes[pagesNodes.length - 1].push(`<text x="1144" y="${y}" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="30" font-weight="800" fill="${escapeXml(accentHex)}">${escapeXml(line)}</text>`);
                y += 42;
            }
            y += 10;
            continue;
        }
        if (sec.kind === 'subheading') {
            const wrapped = wrapRtlLine(sec.text, 52);
            ensureSpace(wrapped.length * 36 + 18);
            y += 8;
            for (const line of wrapped) {
                pagesNodes[pagesNodes.length - 1].push(`<text x="1144" y="${y}" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="25" font-weight="700" fill="#7dd3fc">${escapeXml(line)}</text>`);
                y += 36;
            }
            y += 6;
            continue;
        }
        if (sec.kind === 'bullet') {
            const wrapped = wrapRtlLine(sec.text, 58);
            ensureSpace(wrapped.length * 34 + 14);
            pagesNodes[pagesNodes.length - 1].push(`<circle cx="1132" cy="${y - 8}" r="5" fill="${escapeXml(accentHex)}"/>`);
            for (const line of wrapped) {
                pagesNodes[pagesNodes.length - 1].push(`<text x="1114" y="${y}" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="23" fill="#e2e8f0">${escapeXml(line)}</text>`);
                y += 34;
            }
            y += 8;
            continue;
        }
        const wrapped = wrapRtlLine(sec.text, 62);
        ensureSpace(wrapped.length * 34 + 16);
        for (const line of wrapped) {
            pagesNodes[pagesNodes.length - 1].push(`<text x="1144" y="${y}" text-anchor="start" direction="rtl" font-family="Heebo, Arial, sans-serif" font-size="23" fill="#e2e8f0">${escapeXml(line)}</text>`);
            y += 34;
        }
        y += 12;
    }
    const totalPages = pagesNodes.length;
    const pagePngs = await Promise.all(pagesNodes.map((nodes, idx) => {
        const svg = buildReportPageSvg({
            reportId,
            titleHe: params.titleHe,
            workerNameHe: params.workerNameHe,
            workerRoleHe: params.workerRoleHe || '',
            clientName,
            dateFormatted,
            accentHex,
            masterBrand,
            pageNumber: idx + 1,
            totalPages,
            bodySvgNodes: nodes.join('\n'),
        });
        return sharp(Buffer.from(svg, 'utf-8')).png({ compressionLevel: 8 }).toBuffer();
    }));
    const pdfDoc = await pdf_lib_1.PDFDocument.create();
    const A4_W = 595.28;
    const A4_H = 841.89;
    for (const pngBuf of pagePngs) {
        const embedded = await pdfDoc.embedPng(pngBuf);
        const page = pdfDoc.addPage([A4_W, A4_H]);
        page.drawImage(embedded, { x: 0, y: 0, width: A4_W, height: A4_H });
    }
    const pdfBytes = await pdfDoc.save();
    return {
        pdfBuffer: Buffer.from(pdfBytes),
        pageCount: totalPages,
    };
}
exports.buildWorkerReportPdfBuffer = buildWorkerReportPdfBuffer;
async function generateAndStoreWorkerReportPdf(input) {
    const nowIso = new Date().toISOString();
    const reportId = `rep_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const masterBrand = await fetchMasterBrandHeaderInfo(input.db);
    const { pdfBuffer, pageCount } = await buildWorkerReportPdfBuffer({
        reportId,
        titleHe: input.titleHe,
        workerNameHe: input.workerNameHe,
        workerRoleHe: input.workerRoleHe,
        clientName: input.clientName,
        markdownContent: input.markdownContent,
        accentHex: input.accentHex,
        masterBrand,
    });
    const storagePath = `tenants/${input.tenantId}/worker_reports/${reportId}.pdf`;
    const downloadToken = crypto.randomUUID();
    const bucket = admin.storage().bucket();
    const fileRef = bucket.file(storagePath);
    await fileRef.save(pdfBuffer, {
        resumable: false,
        contentType: 'application/pdf',
        metadata: {
            metadata: {
                firebaseStorageDownloadTokens: downloadToken,
                reportId,
                tenantId: input.tenantId,
                workerId: input.workerId,
            },
        },
    });
    const encodedPath = encodeURIComponent(storagePath);
    const pdfUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;
    // Register in tenant's KosCloudStore (`media_items`) so user can access it anytime
    const kosCloudItemId = `doc_${reportId}`;
    await input.db
        .collection('tenants')
        .doc(input.tenantId)
        .collection('media_items')
        .doc(kosCloudItemId)
        .set({
        id: kosCloudItemId,
        name: `${input.titleHe} — ${input.workerNameHe}.pdf`,
        url: pdfUrl,
        storagePath,
        type: 'document',
        mimeType: 'application/pdf',
        size: pdfBuffer.length,
        folderId: 'worker_reports',
        tags: ['kosworkers', input.workerId, 'pdf'],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdAtIso: nowIso,
    });
    let whatsappSent = false;
    let whatsappError;
    if (input.sendWhatsApp && input.recipientPhone) {
        try {
            const [tenantKeysSnap, masterKeysSnap] = await Promise.all([
                input.db.doc(`tenants/${input.tenantId}/settings/api_keys`).get(),
                input.db.doc('tenants/_master/settings/api_keys').get(),
            ]);
            const apiKeys = Object.assign(Object.assign({}, (masterKeysSnap.exists ? masterKeysSnap.data() : {})), (tenantKeysSnap.exists ? tenantKeysSnap.data() : {}));
            const digits = String(input.recipientPhone).replace(/\D/g, '');
            const normalizedPhone = digits.startsWith('0') ? `972${digits.slice(1)}` : digits;
            const chatId = normalizedPhone ? `${normalizedPhone}@c.us` : '';
            if (chatId && apiKeys.greenApiInstanceId && apiKeys.greenApiToken) {
                await (0, whatsappFlyerLanding_1.sendGreenApiFileByUrl)(String(apiKeys.greenApiInstanceId), String(apiKeys.greenApiToken), chatId, pdfUrl, `${reportId}.pdf`, `📄 ${input.titleHe} — הוכן עבורך על ידי ${input.workerNameHe} ונשמר ב-KosCloud.`);
                whatsappSent = true;
            }
            else {
                whatsappError = 'חסרים מפתחות Green API או מספר טלפון תקין';
            }
        }
        catch (err) {
            whatsappError = (err === null || err === void 0 ? void 0 : err.message) || 'שליחת הוואטסאפ נכשלה';
        }
    }
    return {
        reportId,
        pdfUrl,
        storagePath,
        kosCloudItemId,
        pageCount,
        whatsappSent,
        whatsappError,
        createdAtIso: nowIso,
    };
}
exports.generateAndStoreWorkerReportPdf = generateAndStoreWorkerReportPdf;
//# sourceMappingURL=workerReportPdfService.js.map