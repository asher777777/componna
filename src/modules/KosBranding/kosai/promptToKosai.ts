/**
 * KOSAI AI Bridge - KosBranding Module
 * Connects Brand DNA prompts to the KOSAI modelsAiService central monopoly contract.
 * Guarantees model governance (gemini-3.8-flash-lite), zero direct external fetch calls, and token caps.
 */

import {
  BUILD_BRAND_SUMMARY_PARAGRAPH_PROMPT,
  BUILD_BRAND_DISCOVERY_PROMPT,
  BUILD_BRAND_REPHRASE_PROMPT,
  BUILD_STEP_ASSISTANCE_PROMPT,
  BUILD_CONTENT_STRATEGIES_PROMPT,
  BUILD_FLAGSHIP_PRODUCT_PROMPT,
  BUILD_CORE_SERVICE_PROMPT,
  BUILD_BUSINESS_PACKAGES_PROMPT,
  BUILD_ECOSYSTEM_ITEMS_PROMPT,
  BUILD_PERSONA_PROMPT,
  BUILD_OBJECTION_PROMPT,
  BUILD_MARKET_RESEARCH_PROMPT,
  BUILD_AUDIENCE_AND_PERSONAS_FROM_ESSENCE_PROMPT,
  BUILD_BRAND_UI_VOCABULARY_PROMPT,
} from '../prompts/brandPrompts';
import { kosaiBrandContract } from '../../KosAi/modelsAiService/brandAiContract';
import { BrandDna } from '../types/brandDna';

export interface KosaiBrandDispatchOptions {
  apiKey?: string;
  tenantId?: string;
  skipCache?: boolean;
}

/**
 * מפיק פסקת תמצית מותג דחוסה של 250-300 מילים ("מועט המחזיק את המרובה") מתוך קולקציית ה-Brand DNA
 */
export async function dispatchBrandSummaryParagraphToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<{ summaryParagraph: string; wordCount: number }> {
  const prompt = BUILD_BRAND_SUMMARY_PARAGRAPH_PROMPT(brand);
  const result = await kosaiBrandContract.generateBrandSummaryParagraph(prompt, {
    skipCache: options?.skipCache,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מחלץ Brand DNA מלא מתוך תמלול ראיון
 */
export async function dispatchBrandDiscoveryToKosai(
  interviewNotes: string,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const prompt = BUILD_BRAND_DISCOVERY_PROMPT(interviewNotes);
  const result = await kosaiBrandContract.generateBrandDnaFromInterview(prompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * משכתב טקסט לפי קול ושפת המותג
 */
export async function dispatchBrandRephraseToKosai(
  originalText: string,
  brand: BrandDna,
  customInstructions?: string,
  options?: KosaiBrandDispatchOptions
): Promise<string> {
  const { systemContext, userPrompt } = BUILD_BRAND_REPHRASE_PROMPT(originalText, brand, customInstructions);
  const result = await kosaiBrandContract.rephraseTextWithBrandVoice(userPrompt, {
    systemInstruction: systemContext,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר הצעות סיוע לשלב בשאלון המיתוג המודרך
 */
export async function dispatchStepAssistanceToKosai(
  stepId: string,
  brand: BrandDna,
  userDraft?: string,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const prompt = BUILD_STEP_ASSISTANCE_PROMPT(stepId, brand, userDraft);
  const result = await kosaiBrandContract.generateStepAssistance(prompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר אסטרטגיות תוכן (עמוד שירות ועמוד מכירה)
 */
export async function dispatchContentStrategiesToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any[]> {
  const prompt = BUILD_CONTENT_STRATEGIES_PROMPT(brand);
  const result = await kosaiBrandContract.generateContentStrategies(prompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר פריט ישות כללי (פרסונה, מוצר דגל, פריטי אקו-סיסטם)
 */
export async function dispatchEntityItemToKosai(
  prompt: string,
  options?: KosaiBrandDispatchOptions & {
    systemInstruction?: string;
    maxOutputTokens?: number;
    responseMimeType?: 'application/json' | 'text/plain';
  }
): Promise<any> {
  const result = await kosaiBrandContract.generateEntityItem(prompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
    systemInstruction: options?.systemInstruction,
    maxOutputTokens: options?.maxOutputTokens,
    responseMimeType: options?.responseMimeType,
  });
  return result.data;
}

/**
 * מייצר מוצר דגל מלא (Flagship Product) עם כל שדות החוזה עבור קומפוננטת ה-UI והטננט
 */
export async function dispatchFlagshipProductToKosai(
  idea: string,
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_FLAGSHIP_PRODUCT_PROMPT(idea, brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    responseMimeType: 'text/plain',
    maxOutputTokens: 3500,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר שירות מרכזי מלא (Core Service) עם כל שדות החוזה עבור קומפוננטת ה-UI והטננט
 */
export async function dispatchCoreServiceToKosai(
  idea: string,
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_CORE_SERVICE_PROMPT(idea, brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    responseMimeType: 'text/plain',
    maxOutputTokens: 3500,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר 3 חבילות שירות לעסקים (Business Packages)
 */
export async function dispatchBusinessPackagesToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_BUSINESS_PACKAGES_PROMPT(brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    maxOutputTokens: 1500,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר 3 פריטים חדשים לאקו-סיסטם של המותג (שירותים, אירועים, קהילות)
 */
export async function dispatchEcosystemItemsToKosai(
  brand: BrandDna,
  category: string,
  currentItems: string[],
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_ECOSYSTEM_ITEMS_PROMPT(brand, category, currentItems);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    maxOutputTokens: 800,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר פרסונת לקוח מותאמת ל-Brand DNA
 */
export async function dispatchPersonaToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_PERSONA_PROMPT(brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    maxOutputTokens: 800,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר התנגדות לקוח ומענה מנצח מותאם ל-Brand DNA
 */
export async function dispatchObjectionToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_OBJECTION_PROMPT(brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    maxOutputTokens: 800,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מריץ סוכן מחקר שוק ומתחרים מלא
 */
export async function dispatchMarketResearchToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_MARKET_RESEARCH_PROMPT(brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    maxOutputTokens: 1600,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}

/**
 * מייצר קהלים, פרסונות והתנגדויות מתוך תמצית המותג (Brand Essence)
 */
export async function dispatchAudienceAndPersonasFromEssenceToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_AUDIENCE_AND_PERSONAS_FROM_ESSENCE_PROMPT(brand);
  const result = await kosaiBrandContract.generateEntityItem(userPrompt, {
    systemInstruction: systemContext,
    responseMimeType: 'application/json',
    maxOutputTokens: 3500,
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
  });
  return result.data;
}




/**
 * מפיק ערכת שפת ממשק, כפתורים וכותרות (Brand UI Vocabulary) מותאמת אישית מתוך קולקציית המיתוג
 */
export async function dispatchBrandUiVocabularyToKosai(
  brand: BrandDna,
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const { systemContext, userPrompt } = BUILD_BRAND_UI_VOCABULARY_PROMPT(brand);
  const result = await kosaiBrandContract.generateBrandUiVocabulary(userPrompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
    systemInstruction: systemContext,
    maxOutputTokens: 3500,
  });
  return result.data;
}

/**
 * מנתח אתר סרוק באמצעות KOSAI ומפיק תוכן, צבעים, אלמנטים עיצוביים ופריסה לפי בחירת המשתמש
 */
export async function dispatchWebsiteLearnToKosai(
  prompt: string,
  options?: KosaiBrandDispatchOptions & { systemInstruction?: string }
): Promise<any> {
  const result = await kosaiBrandContract.analyzeScrapedWebsite(prompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
    systemInstruction: options?.systemInstruction,
    maxOutputTokens: 2400,
  });
  return result.data;
}

/**
 * מייצר 4 עצי שירות לקוחות בוואטסאפ (שיווק, מכירה, סיוע טכני, שירות לקוחות)
 * כולל ערכים סמנטיים, מילות מפתח נרדפות וכפתורים מתוך נתוני ה-Brand DNA של הטננט.
 */
export async function dispatchWhatsAppServiceTreesToKosai(
  brand: BrandDna,
  extraContext: {
    tenantId: string;
    pages?: Array<{ title: string; slug: string; url: string }>;
  },
  options?: KosaiBrandDispatchOptions
): Promise<any> {
  const company = brand.identity?.companyName || extraContext.tenantId;
  const purpose = brand.identity?.organizationPurpose || '';
  const vision = brand.identity?.shortVision || brand.identity?.companyVision || '';
  const uvp = brand.audience?.mainUvp || '';
  const services = (brand.ecosystem?.services || []).join(', ');
  const flagship = ((brand.ecosystem as any)?.flagshipProducts || [])
    .map((p: any) => `${p.name || p.title}${p.price ? ` (${p.price})` : ''}: ${p.shortDescription || p.description || ''}`)
    .join(' | ');
  const coreServices = ((brand.ecosystem as any)?.coreServices || [])
    .map((s: any) => `${s.name || s.title}: ${s.shortDescription || s.description || ''}`)
    .join(' | ');
  const packages = (brand.ecosystem?.businessPackages || [])
    .map((pkg: any) => `${pkg.name}: ${pkg.price || ''} - ${pkg.description || ''}`)
    .join(' | ');
  const objections = ((brand.audience as any)?.objections || [])
    .map((o: any) => `שאלה/התנגדות: ${o.objection} -> מענה: ${o.counterResponse}`)
    .join(' | ');
  const pagesList = (extraContext.pages || [])
    .map((p) => `${p.title} (${p.url})`)
    .join(' | ');

  const systemInstruction = `אתה ארכיטקט בוטים ושירות לקוחות בוואטסאפ עבור מערכת KOSUN26.
תפקידך להפיק מבנה JSON מדויק של 4 עצי שיחה חכמים (שיווק, מכירה, סיוע טכני, שירות לקוחות) המבוססים 100% על נתוני המותג.
הנחיות איכות קריטיות:
1. כתוב תשובות שלמות, חמות, ברורות ומניעות לפעולה בעברית טבעית (2-5 משפטים מסודרים עם נקודות תבליט כשצריך — לעולם לא משפטים קטועים או כלליים).
2. שמור על טקסט כפתור קצר וברור (עד 24 תווים) שיישלח כאפשרות לחיצה בוואטסאפ.
3. הטמע בכל צומת ערכים סמנטיים עשירים (semanticKeywords, semanticIntents, synonyms) כדי שהשרת ידע להצליב שאלות חופשיות של לקוחות לצומת המתאים.`;

  const userPrompt = `
נתוני המותג של הטננט (${extraContext.tenantId}):
- שם העסק: ${company}
- ייעוד: ${purpose}
- חזון: ${vision}
- הצעת ערך (UVP): ${uvp}
- שירותים: ${services}
- מוצרי דגל: ${flagship}
- שירותי ליבה: ${coreServices}
- חבילות ומחירים: ${packages}
- שאלות נפוצות / התנגדויות: ${objections}
- טלפון: ${brand.trust?.contactPhone || ''} | וואטסאפ: ${brand.trust?.whatsappSupportNumber || ''} | כתובת: ${brand.trust?.officeAddress || ''}
- דפים וקישורים קיימים: ${pagesList}

החזר אובייקט JSON תקני בדיוק במבנה הבא (ללא טקסט נוסף):
{
  "welcomeMessage": "הודעת פתיחה חמה קצרה של העסק ללקוח שנכנס לוואטסאפ",
  "nodes": [
    {
      "id": "marketing_root",
      "category": "marketing",
      "parentId": null,
      "title": "אודות ושיווק",
      "buttonText": "אודות ושיווק",
      "replyText": "תשובה קצרה על העסק, החזון והייחודיות...",
      "links": [{ "label": "לאתר הראשי", "url": "https://${extraContext.tenantId}.kosun.pro", "type": "showcase" }],
      "childrenIds": ["marketing_why", "marketing_testimonials"],
      "semanticKeywords": ["אודות", "מי אתם", "מה אתם עושים", "חזון", "מידע"],
      "semanticIntents": ["היכרות עם העסק", "בירור כללי על המותג"],
      "synonyms": ["רקע", "פרופיל", "הסבר"]
    }
  ]
}

דרישות חובה:
1. צור בדיוק 4 ענפי שורש עם המזהים: "marketing_root" (category: "marketing"), "sales_root" (category: "sales"), "tech_support_root" (category: "tech_support"), "customer_service_root" (category: "customer_service").
2. תחת כל ענף שורש צור לפחות 2-3 צמתי משנה (childrenIds) שמשתמשים ישירות בשירותים, המוצרים, החבילות, הזמנים והשאלות של המותג.
3. לכל צומת הוסף 4-8 מילים ב-semanticKeywords, 2-3 כוונות ב-semanticIntents, ו-3-5 מילים נרדפות ב-synonyms בעברית טבעית של לקוחות.
4. שמור על buttonText קצר (עד 22 תווים) כדי שיתאים לכפתורי WhatsApp.
`.trim();

  const result = await kosaiBrandContract.generateWhatsAppServiceTrees(userPrompt, {
    apiKey: options?.apiKey,
    tenantId: options?.tenantId,
    systemInstruction,
    maxOutputTokens: 4500,
  });
  return result.data;
}
