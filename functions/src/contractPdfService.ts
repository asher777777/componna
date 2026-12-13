import * as admin from 'firebase-admin';
import * as crypto from 'crypto';
import { PDFDocument } from 'pdf-lib';
import {
  AgentId,
  getAvailableWhatsAppKeywords,
} from './pricingCatalog';
import { sendGreenApiFileByUrl } from './whatsappFlyerLanding';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharpMod = require('sharp');
const sharp: (input?: Buffer) => import('sharp').Sharp = sharpMod.default || sharpMod;

export interface GenerateContractPdfInput {
  db: admin.firestore.Firestore;
  tenantId: string;
  clientName: string;
  ownerPhone: string;
  fullDomain: string;
  purchaseTitleHe: string;
  amountILS: number;
  paymentMethodHe: string;
  transactionId?: string;
  purchasedItemsHe: string[];
  highlightsHe: string[];
  hiredAgentIds: AgentId[];
  signatureDataUrl?: string;
  whatsappChatId?: string;
  startedAtIso?: string;
  nextBillingAtIso?: string;
}

export interface GeneratedContractResult {
  contractId: string;
  pdfUrl: string;
  storagePath: string;
  signedAtIso: string;
  whatsappSent: boolean;
  whatsappError?: string;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatHeDateTime(iso: string): string {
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
  } catch {
    return iso;
  }
}

function buildPage1Svg(data: {
  contractId: string;
  startedAtFormatted: string;
  nextBillingFormatted: string;
  clientName: string;
  ownerPhone: string;
  fullDomain: string;
  purchaseTitleHe: string;
  amountILS: number;
  paymentMethodHe: string;
  transactionId: string;
  purchasedItemsHe: string[];
  highlightsHe: string[];
}): string {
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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
    <rect width="1240" height="1754" fill="#ffffff"/>
    <!-- Official KOSUN Top Letterhead -->
    <rect x="0" y="0" width="1240" height="190" fill="#0b1120"/>
    <rect x="0" y="186" width="1240" height="6" fill="#d97706"/>
    <text x="1165" y="78" font-family="Arial, sans-serif" font-size="42" font-weight="bold" fill="#fbbf24" text-anchor="start" direction="rtl">KOSUN · משרדים דיגיטליים ונכסים מניבים</text>
    <text x="1165" y="122" font-family="Arial, sans-serif" font-size="22" fill="#cbd5e1" text-anchor="start" direction="rtl">אישור עסקה, כתב הקצאת נכס דיגיטלי והסכם שכירות משרד רשמי</text>
    <text x="75" y="78" font-family="Arial, sans-serif" font-size="20" fill="#94a3b8" text-anchor="start">Contract ID: ${escapeXml(data.contractId)}</text>
    <text x="75" y="114" font-family="Arial, sans-serif" font-size="19" fill="#94a3b8" text-anchor="start">Date: ${escapeXml(data.startedAtFormatted)}</text>

    <!-- Deal Summary Box -->
    <rect x="75" y="235" width="1090" height="275" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
    <text x="1135" y="285" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">פרטי השוכר והמשרד הדיגיטלי</text>
    <line x1="95" y1="305" x2="1145" y2="305" stroke="#e2e8f0" stroke-width="2"/>

    <text x="1135" y="348" font-family="Arial, sans-serif" font-size="22" fill="#334155" text-anchor="start" direction="rtl">שם מלא / בעל המשרד: ${escapeXml(data.clientName)}</text>
    <text x="1135" y="388" font-family="Arial, sans-serif" font-size="22" fill="#334155" text-anchor="start" direction="rtl">טלפון וואטסאפ מאומת: ${escapeXml(data.ownerPhone || 'לא הוזן')}</text>
    <text x="1135" y="428" font-family="Arial, sans-serif" font-size="22" fill="#0369a1" font-weight="bold" text-anchor="start" direction="rtl">כתובת המשרד: https://${escapeXml(data.fullDomain)}</text>
    <text x="1135" y="468" font-family="Arial, sans-serif" font-size="22" fill="#334155" text-anchor="start" direction="rtl">מהות הרכישה: ${escapeXml(data.purchaseTitleHe)} | סכום: ₪${escapeXml(String(data.amountILS))}</text>

    <text x="105" y="348" font-family="Arial, sans-serif" font-size="20" fill="#475569" text-anchor="start">Start: ${escapeXml(data.startedAtFormatted)}</text>
    <text x="105" y="388" font-family="Arial, sans-serif" font-size="20" fill="#475569" text-anchor="start">Next Renewal: ${escapeXml(data.nextBillingFormatted)}</text>
    <text x="105" y="428" font-family="Arial, sans-serif" font-size="20" fill="#475569" text-anchor="start">Payment: ${escapeXml(data.paymentMethodHe)}</text>
    <text x="105" y="468" font-family="Arial, sans-serif" font-size="18" fill="#64748b" text-anchor="start">Ref: ${escapeXml(data.transactionId)}</text>

    <!-- Purchased Items -->
    <text x="1165" y="565" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">פירוט הנכסים והעובדים שהוקצו למשרד</text>
    ${itemsSvg}

    <!-- Highlights Box -->
    <rect x="75" y="${highlightsStartY}" width="1090" height="310" rx="16" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
    <text x="1135" y="${highlightsStartY + 42}" font-family="Arial, sans-serif" font-size="25" font-weight="bold" fill="#92400e" text-anchor="start" direction="rtl">המעלות והיתרונות המובטחים של המשרד שלך</text>
    ${highlightsSvg}

    <!-- Footer -->
    <line x1="75" y1="1660" x2="1165" y2="1660" stroke="#e2e8f0" stroke-width="2"/>
    <text x="1165" y="1700" font-family="Arial, sans-serif" font-size="18" fill="#64748b" text-anchor="start" direction="rtl">KOSUN Digital Offices · כל אינטרקציה היא נכס · עמוד 1 מתוך 2</text>
  </svg>`;
}

function buildPage2Svg(data: {
  contractId: string;
  clientName: string;
  ownerPhone: string;
  signedAtFormatted: string;
  keywords: Array<{ command: string; description: string }>;
}): string {
  const keywordsSvg = data.keywords.slice(0, 9).map((kw, idx) => {
    const y = 195 + idx * 54;
    return `
      <rect x="75" y="${y - 32}" width="1090" height="44" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>
      <text x="1140" y="${y - 3}" font-family="Arial, sans-serif" font-size="21" font-weight="bold" fill="#0369a1" text-anchor="start" direction="rtl">${escapeXml(kw.command)}</text>
      <text x="860" y="${y - 3}" font-family="Arial, sans-serif" font-size="20" fill="#1e293b" text-anchor="start" direction="rtl">${escapeXml(kw.description.slice(0, 58))}</text>
    `;
  }).join('\n');

  const policyY = 740;
  const sigY = 1230;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
    <rect width="1240" height="1754" fill="#ffffff"/>
    <rect x="0" y="0" width="1240" height="90" fill="#0b1120"/>
    <rect x="0" y="86" width="1240" height="5" fill="#d97706"/>
    <text x="1165" y="56" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#fbbf24" text-anchor="start" direction="rtl">מדריך פקודות וואטסאפ, אמנת שירות וחתימות</text>

    <!-- WhatsApp Keywords -->
    <text x="1165" y="145" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">מילות מפתח זמינות עבורך בוואטסאפ (תפעול ישיר מהנייד)</text>
    ${keywordsSvg}

    <!-- Refund & Complaint Rules -->
    <rect x="75" y="${policyY}" width="1090" height="410" rx="16" fill="#f1f5f9" stroke="#94a3b8" stroke-width="2"/>
    <text x="1135" y="${policyY + 46}" font-family="Arial, sans-serif" font-size="25" font-weight="bold" fill="#0f172a" text-anchor="start" direction="rtl">חוקי החזר כספי, ביטול עסקה והגשת תלונה</text>
    <line x1="95" y1="${policyY + 64}" x2="1145" y2="${policyY + 64}" stroke="#cbd5e1" stroke-width="2"/>

    <text x="1135" y="${policyY + 110}" font-family="Arial, sans-serif" font-size="21" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">1. שקיפות והיעדר מינוס:</text>
    <text x="1135" y="${policyY + 144}" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">המשרד פועל ללא התחייבות מתמשכת וללא אפשרות לצבירת חוב (מינוס). בהגעה ל-0 יתרה המשרד מוקפא אוטומטית.</text>

    <text x="1135" y="${policyY + 196}" font-family="Arial, sans-serif" font-size="21" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">2. בקשת החזר כספי:</text>
    <text x="1135" y="${policyY + 230}" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">ניתן לבקש החזר כספי על יתרת ארנק שנרכשה בכרטיס אשראי ולא נוצלה, בתוך 14 ימים ממועד הטעינה,</text>
    <text x="1135" y="${policyY + 262}" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">בניכוי עמלת סליקה (2%) ושווי שימוש/עובדים שכבר סופקו בפועל. מענקי מתנה (100 מטבעות) אינם ניתנים לפדיון מזומן.</text>

    <text x="1135" y="${policyY + 314}" font-family="Arial, sans-serif" font-size="21" font-weight="bold" fill="#1e293b" text-anchor="start" direction="rtl">3. הגשת תלונה או ערעור:</text>
    <text x="1135" y="${policyY + 348}" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">בכל תקלה או תלונה יש לשלוח בוואטסאפ את המילה &quot;תלונה&quot; או לפנות דרך כפתור התמיכה במשרד הניהול.</text>
    <text x="1135" y="${policyY + 380}" font-family="Arial, sans-serif" font-size="20" fill="#334155" text-anchor="start" direction="rtl">כל פנייה נרשמת כנכס שירות מתועד ומקבלת מענה אנושי תוך 24 שעות עסקים.</text>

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
export async function generateAndDeliverContractPdf(
  input: GenerateContractPdfInput
): Promise<GeneratedContractResult> {
  const nowIso = input.startedAtIso || new Date().toISOString();
  const nextIso =
    input.nextBillingAtIso ||
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const contractId = `KSN-${new Date().getUTCFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const startedAtFormatted = formatHeDateTime(nowIso);
  const nextBillingFormatted = formatHeDateTime(nextIso);
  const keywords = getAvailableWhatsAppKeywords(input.hiredAgentIds);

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

  const pdfDoc = await PDFDocument.create();
  const p1Img = await pdfDoc.embedPng(page1Png);
  const p2Img = await pdfDoc.embedPng(page2Png);

  // Standard A4 size in PDF points: 595.28 x 841.89
  const A4_W = 595.28;
  const A4_H = 841.89;

  const page1 = pdfDoc.addPage([A4_W, A4_H]);
  page1.drawImage(p1Img, { x: 0, y: 0, width: A4_W, height: A4_H });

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
    } catch (sigErr) {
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

  // Deliver to WhatsApp if chatId is known
  let whatsappSent = false;
  let whatsappError: string | undefined;

  if (input.whatsappChatId) {
    try {
      const [tenantKeysSnap, masterKeysSnap] = await Promise.all([
        input.db.doc(`tenants/${input.tenantId}/settings/api_keys`).get(),
        input.db.doc('tenants/_master/settings/api_keys').get(),
      ]);
      const apiKeys = {
        ...(masterKeysSnap.exists ? masterKeysSnap.data() : {}),
        ...(tenantKeysSnap.exists ? tenantKeysSnap.data() : {}),
      } as Record<string, any>;

      if (apiKeys.greenApiInstanceId && apiKeys.greenApiToken) {
        await sendGreenApiFileByUrl(
          String(apiKeys.greenApiInstanceId),
          String(apiKeys.greenApiToken),
          input.whatsappChatId,
          pdfUrl,
          `${contractId}.pdf`,
          `📄 ההסכם הרשמי והחתום של המשרד שלך (${input.purchaseTitleHe}) — כולל פירוט הנכסים, מילות מפתח בוואטסאפ ואמנת השירות.`
        );
        whatsappSent = true;
      } else {
        whatsappError = 'חסרים מפתחות Green API (greenApiInstanceId / greenApiToken)';
      }
    } catch (waErr: any) {
      whatsappError = waErr?.message || 'שליחת הוואטסאפ נכשלה';
      console.warn('[contractPdfService] WhatsApp PDF delivery failed:', waErr);
    }
  } else {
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
