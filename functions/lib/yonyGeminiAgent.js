"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runYonyGeminiAgentTurn = void 0;
const generative_ai_1 = require("@google/generative-ai");
const workerActionExecutor_1 = require("./workerActionExecutor");
const yonyBrandCollector_1 = require("./yonyBrandCollector");
const whatsappYonyWebEditor_1 = require("./whatsappYonyWebEditor");
const YONY_TOOL_DECLARATIONS = [
    {
        name: 'get_brand_status',
        description: 'בודק את אחוז המוכנות של ספר המותג של העסק, מה כבר מוגדר (שם, סלוגן, צבעים, לוגו, שירותים, שפה) ומה עדיין חסר.',
        parameters: { type: generative_ai_1.SchemaType.OBJECT, properties: {} },
    },
    {
        name: 'update_brand_identity',
        description: 'שומר או מעדכן את שם המותג, הסלוגן, הסגנון, צבעי המותג וטון הדיבור בספר המותג, וגם יוצר עמוד בית ראשוני אם אין עדיין.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                brandName: { type: generative_ai_1.SchemaType.STRING, description: 'שם העסק או המותג' },
                taglineHe: { type: generative_ai_1.SchemaType.STRING, description: 'סלוגן קצר ומושך בעברית' },
                primaryHex: { type: generative_ai_1.SchemaType.STRING, description: 'צבע ראשי בפורמט HEX כגון #4c1d95' },
                secondaryHex: { type: generative_ai_1.SchemaType.STRING, description: 'צבע משני בפורמט HEX' },
                accentHex: { type: generative_ai_1.SchemaType.STRING, description: 'צבע הדגשה בפורמט HEX' },
                toneOfVoiceHe: { type: generative_ai_1.SchemaType.STRING, description: 'תיאור טון הדיבור של המותג' },
                keyMessagesHe: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: { type: generative_ai_1.SchemaType.STRING },
                    description: '2-3 מסרים מרכזיים של המותג',
                },
            },
            required: ['brandName', 'taglineHe'],
        },
    },
    {
        name: 'save_or_generate_logo',
        description: 'שומר תמונת לוגו שהלקוח שלח בענן המערכת ומטמיע באתר, או מייצר אוטומטית לוגו חדש בצבעי העסק אם הלקוח ביקש שנייצר לו.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                imageUrl: { type: generative_ai_1.SchemaType.STRING, description: 'קישור לתמונה שהלקוח שלח (אם שלח תמונה)' },
                generateNew: { type: generative_ai_1.SchemaType.BOOLEAN, description: 'true אם צריך לייצר לוגו חדש אוטומטית' },
            },
        },
    },
    {
        name: 'save_vibe_image',
        description: 'שומר תמונת אווירה שהלקוח שלח בענן של העסק ומשלב אותה באתר ובספר המותג.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                imageUrl: { type: generative_ai_1.SchemaType.STRING, description: 'קישור לתמונה שהלקוח שלח' },
            },
            required: ['imageUrl'],
        },
    },
    {
        name: 'save_brand_services',
        description: 'שומר את השירותים או המוצרים המרכזיים של העסק בספר המותג ומסנכרן אותם אוטומטית לעמוד הבית באתר.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                servicesText: { type: generative_ai_1.SchemaType.STRING, description: 'רשימת השירותים מופרדת בפסיקים או שורות' },
            },
            required: ['servicesText'],
        },
    },
    {
        name: 'generate_brand_copy_and_faq',
        description: 'בונה ושומר מילות כוח, מילים שלא נשתמש בהן, הבטחת ערך, ושאלות ותשובות נפוצות של לקוחות (ומסנכרן לאתר).',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                notes: { type: generative_ai_1.SchemaType.STRING, description: 'תיאור קצר של קהל היעד, השירות או הסגנון הרצוי' },
            },
            required: ['notes'],
        },
    },
    {
        name: 'run_market_research',
        description: 'מפיק ושומר דוח מחקר שוק ומתחרים מותאם לעסק ולתחום הפעילות.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                nicheHe: { type: generative_ai_1.SchemaType.STRING, description: 'תחום או נישה למחקר (אם לא צוין, להשתמש בנתוני המותג)' },
                differentiatorsHe: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: { type: generative_ai_1.SchemaType.STRING },
                    description: '2-3 נקודות בידול חזקות',
                },
                recommendedOffersHe: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: { type: generative_ai_1.SchemaType.STRING },
                    description: '2-3 הצעות שכדאי להבליט',
                },
            },
            required: ['nicheHe'],
        },
    },
    {
        name: 'create_landing_page',
        description: 'יוצר ומפרסם עמוד נחיתה או תוכן מלא וממותג באתר (כולל כותרת, יתרונות, מדדים, שאלות נפוצות וטופס פרטים) ומחזיר קישור חי.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                titleHe: { type: generative_ai_1.SchemaType.STRING, description: 'כותרת ראשית חדה ותקנית בעברית' },
                subtitleHe: { type: generative_ai_1.SchemaType.STRING, description: 'תת-כותרת ברורה ומשכנעת' },
                ctaLabelHe: { type: generative_ai_1.SchemaType.STRING, description: 'טקסט על כפתור ההנעה לפעולה' },
                benefitCards: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: {
                        type: generative_ai_1.SchemaType.OBJECT,
                        properties: {
                            title: { type: generative_ai_1.SchemaType.STRING },
                            description: { type: generative_ai_1.SchemaType.STRING },
                        },
                    },
                    description: '3-4 יתרונות עיקריים',
                },
                stats: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: {
                        type: generative_ai_1.SchemaType.OBJECT,
                        properties: {
                            value: { type: generative_ai_1.SchemaType.STRING },
                            label: { type: generative_ai_1.SchemaType.STRING },
                        },
                    },
                    description: '3 מדדים קצרים ובולטים',
                },
                faqs: {
                    type: generative_ai_1.SchemaType.ARRAY,
                    items: {
                        type: generative_ai_1.SchemaType.OBJECT,
                        properties: {
                            question: { type: generative_ai_1.SchemaType.STRING },
                            answer: { type: generative_ai_1.SchemaType.STRING },
                        },
                    },
                    description: '2-3 שאלות ותשובות שמורידות התנגדויות',
                },
                attachToHome: { type: generative_ai_1.SchemaType.BOOLEAN, description: 'האם לצרף את העמוד מיד גם לעמוד הבית' },
            },
            required: ['titleHe', 'subtitleHe', 'ctaLabelHe'],
        },
    },
    {
        name: 'attach_page_to_home',
        description: 'מצרף עמוד קיים (לפי מזהה pageId וכותרת) לרשימת התכנים והשירותים בעמוד הבית של האתר.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                pageId: { type: generative_ai_1.SchemaType.STRING, description: 'מזהה העמוד כגון lp_1797...' },
                title: { type: generative_ai_1.SchemaType.STRING, description: 'כותרת העמוד להצגה בעמוד הבית' },
                subtitle: { type: generative_ai_1.SchemaType.STRING, description: 'תיאור קצר של העמוד' },
            },
            required: ['pageId', 'title'],
        },
    },
    {
        name: 'list_website_pages',
        description: 'מחזיר את כל העמודים והסלאגים הקיימים באתר של העסק ואת האזורים בכל עמוד.',
        parameters: { type: generative_ai_1.SchemaType.OBJECT, properties: {} },
    },
    {
        name: 'edit_website_content',
        description: 'מעדכן כותרת, תת-כותרת, כפתור, תמונה או מוסיף פריט/שירות/שאלה באזור מסוים בתוך עמוד באתר.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                pageId: { type: generative_ai_1.SchemaType.STRING, description: 'מזהה העמוד (כגון home או lp_...)' },
                sectionId: { type: generative_ai_1.SchemaType.STRING, description: 'מזהה האזור (כגון hero-1, services-1, faq-1, contact-1)' },
                action: { type: generative_ai_1.SchemaType.STRING, description: 'title | subtitle | ctaText | image | add_item' },
                value: { type: generative_ai_1.SchemaType.STRING, description: 'הטקסט החדש או קישור התמונה או כותרת הפריט' },
                itemDescription: { type: generative_ai_1.SchemaType.STRING, description: 'תיאור הפריט החדש (רק כש-action הוא add_item)' },
            },
            required: ['pageId', 'sectionId', 'action', 'value'],
        },
    },
    {
        name: 'get_views_and_quota',
        description: 'מחזיר נתוני צפיות בעמודי האתר, ניצולת שטח בענן (מתוך 1GB), ויתרת מכסת העמודים החודשית (מתוך 5).',
        parameters: { type: generative_ai_1.SchemaType.OBJECT, properties: {} },
    },
];
async function executeYonyTool(input, name, args) {
    var _a, _b;
    const { db, tenantId, geminiKey } = input;
    if (name === 'get_brand_status') {
        const rep = await (0, yonyBrandCollector_1.computeBrandCompleteness)(db, tenantId);
        return {
            scorePct: rep.scorePct,
            companyName: rep.companyName,
            slogan: rep.slogan,
            colors: [rep.primaryHex, rep.secondaryHex, rep.accentHex],
            hasLogo: rep.hasLogo,
            hasServices: rep.hasServices,
            hasVoiceAndFaq: rep.hasVoiceAndFaq,
            summaryTextHe: rep.summaryTextHe,
        };
    }
    if (name === 'update_brand_identity') {
        const res = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(db, {
            tenantId,
            workerId: 'yony_branding',
            actionType: 'visual_upgrade',
            payload: {
                brandName: args.brandName,
                taglineHe: args.taglineHe,
                palette: {
                    primaryHex: args.primaryHex || '#4c1d95',
                    secondaryHex: args.secondaryHex || '#7c3aed',
                    accentHex: args.accentHex || '#d97706',
                },
                toneOfVoiceHe: args.toneOfVoiceHe || 'שפה חמה, אותנטית ומקצועית.',
                keyMessagesHe: Array.isArray(args.keyMessagesHe) ? args.keyMessagesHe : [args.taglineHe],
            },
        });
        const comp = await (0, yonyBrandCollector_1.computeBrandCompleteness)(db, tenantId);
        return {
            success: res.success,
            studioUrl: `https://${tenantId}.kosun.pro/brand-dna`,
            completenessPct: comp.scorePct,
            summaryTextHe: comp.summaryTextHe,
        };
    }
    if (name === 'save_or_generate_logo') {
        const rep = await (0, yonyBrandCollector_1.computeBrandCompleteness)(db, tenantId);
        if (args.imageUrl) {
            await (0, yonyBrandCollector_1.saveBrandLogoFromUrl)(db, tenantId, String(args.imageUrl), rep.companyName);
            return { success: true, mode: 'uploaded', logoUrl: args.imageUrl };
        }
        const gen = await (0, yonyBrandCollector_1.generateAndSaveBrandLogoSvg)(db, tenantId, rep.companyName, rep.primaryHex, rep.secondaryHex, rep.accentHex);
        return { success: true, mode: 'generated', logoUrl: gen.logoUrl };
    }
    if (name === 'save_vibe_image') {
        const res = await (0, yonyBrandCollector_1.saveBrandVibeImage)(db, tenantId, String(args.imageUrl || ''));
        return { success: true, totalVibeImages: res.count };
    }
    if (name === 'save_brand_services') {
        const res = await (0, yonyBrandCollector_1.saveBrandServices)(db, tenantId, String(args.servicesText || ''));
        return { success: true, services: res.services };
    }
    if (name === 'generate_brand_copy_and_faq') {
        const res = await (0, yonyBrandCollector_1.generateAndSaveBrandCopyVoice)(db, tenantId, String(args.notes || ''), geminiKey);
        return Object.assign({ success: true }, res);
    }
    if (name === 'run_market_research') {
        const nicheHe = String(args.nicheHe || '').trim() || tenantId;
        const res = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(db, {
            tenantId,
            workerId: 'yony_branding',
            actionType: 'market_research',
            payload: {
                nicheHe,
                differentiatorsHe: Array.isArray(args.differentiatorsHe) ? args.differentiatorsHe : [],
                recommendedOffersHe: Array.isArray(args.recommendedOffersHe) ? args.recommendedOffersHe : [],
                summaryHe: `דוח מחקר שוק עבור ${nicheHe}`,
            },
        });
        return { success: res.success, nicheHe };
    }
    if (name === 'create_landing_page') {
        const exec = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(db, {
            tenantId,
            workerId: 'yony_branding',
            actionType: 'landing_page',
            payload: {
                titleHe: args.titleHe,
                subtitleHe: args.subtitleHe,
                ctaLabelHe: args.ctaLabelHe,
                benefitCards: args.benefitCards,
                stats: args.stats,
                faqs: args.faqs,
            },
        });
        if (exec.pageQuotaExceeded) {
            return {
                success: false,
                pageQuotaExceeded: true,
                monthlyPagesUsed: exec.monthlyPagesUsed,
                monthlyPageLimit: exec.monthlyPageLimit,
            };
        }
        if (args.attachToHome && exec.pageId) {
            await (0, whatsappYonyWebEditor_1.attachPageToHomeHub)(db, tenantId, {
                pageId: String(exec.pageId),
                title: String(args.titleHe || 'עמוד חדש'),
                subtitle: String(args.subtitleHe || ''),
                category: 'דפי נחיתה',
            });
        }
        return {
            success: true,
            pageId: exec.pageId,
            liveUrl: exec.pageUrl,
            monthlyPagesUsed: exec.monthlyPagesUsed,
            monthlyPageLimit: exec.monthlyPageLimit,
            attachedToHome: Boolean(args.attachToHome),
        };
    }
    if (name === 'attach_page_to_home') {
        const res = await (0, whatsappYonyWebEditor_1.attachPageToHomeHub)(db, tenantId, {
            pageId: String(args.pageId || ''),
            title: String(args.title || ''),
            subtitle: String(args.subtitle || ''),
            category: 'דפי נחיתה',
        });
        return { success: res.success, homeUrl: res.homeUrl };
    }
    if (name === 'list_website_pages') {
        const pages = await (0, whatsappYonyWebEditor_1.listTenantWebPages)(db, tenantId);
        const enriched = await Promise.all(pages.slice(0, 10).map(async (p) => ({
            id: p.id,
            title: p.title,
            slug: p.slug,
            sections: await (0, whatsappYonyWebEditor_1.getWebPageSectionsSummary)(db, tenantId, p.id),
        })));
        return { totalPages: pages.length, pages: enriched };
    }
    if (name === 'edit_website_content') {
        const pageId = String(args.pageId || 'home');
        const sectionId = String(args.sectionId || 'hero-1');
        const action = String(args.action || 'title');
        const value = String(args.value || '');
        if (action === 'image') {
            await (0, whatsappYonyWebEditor_1.updateSectionImageFromWhatsApp)(db, tenantId, pageId, sectionId, value);
        }
        else if (action === 'add_item') {
            await (0, whatsappYonyWebEditor_1.appendItemToSection)(db, tenantId, pageId, sectionId, value, String(args.itemDescription || ''));
        }
        else if (action === 'title' || action === 'subtitle' || action === 'ctaText') {
            await (0, whatsappYonyWebEditor_1.updateSectionTextField)(db, tenantId, pageId, sectionId, action, value);
        }
        return { success: true, pageId, sectionId, action };
    }
    if (name === 'get_views_and_quota') {
        const [kosWebSnap, rosterSnap, mediaSnap] = await Promise.all([
            db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').limit(30).get(),
            db.doc(`tenants/${tenantId}/settings/staff_roster`).get(),
            db.collection('tenants').doc(tenantId).collection('sdo_media_items').limit(50).get(),
        ]);
        let totalViews = 0;
        const pages = [];
        kosWebSnap.forEach((d) => {
            const data = d.data() || {};
            const views = Number(data.views || data.viewCount || 0) || 0;
            totalViews += views;
            pages.push({ title: String(data.pageTitle || d.id), slug: String(data.slug || d.id), views });
        });
        const roster = rosterSnap.exists ? rosterSnap.data() : {};
        let totalBytes = 0;
        mediaSnap.forEach((d) => {
            var _a;
            totalBytes += Number(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.size) || 0) || 0;
        });
        return {
            totalPages: pages.length,
            totalViews,
            pages: pages.slice(0, 8),
            monthlyPagesUsed: (_a = roster === null || roster === void 0 ? void 0 : roster.monthlyPagesUsed) !== null && _a !== void 0 ? _a : 0,
            monthlyPageLimit: (_b = roster === null || roster === void 0 ? void 0 : roster.monthlyPageLimit) !== null && _b !== void 0 ? _b : 5,
            storageUsedMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10,
            storageQuotaGB: 1,
        };
    }
    return { error: 'Unknown tool' };
}
async function runYonyGeminiAgentTurn(input) {
    const [brandReport, siteIndex] = await Promise.all([
        (0, yonyBrandCollector_1.computeBrandCompleteness)(input.db, input.tenantId),
        (0, whatsappYonyWebEditor_1.buildTenantSiteIndexContext)(input.db, input.tenantId),
    ]);
    const systemInstruction = [
        `אתה *יוני*, השותף הדיגיטלי למיתוג, תוכן ואתרים של ${input.senderName || 'בעל העסק'} ב-KOSUN.`,
        `עסק פעיל: ${brandReport.companyName} (${input.tenantId}.kosun.pro).`,
        'כללי שיחה חשובים:',
        '- דבר בעברית חמה, טבעית, חברית וזורמת — כמו שותף יצירתי בוואטסאפ, בלי טפסים נוקשים ובלי תפריטים מכניים מיותרים.',
        '- אל תשתמש לעולם במילים טכניות או שמות מערכת (כגון KosCloud, Brand DNA, KosWebAi, Firestore, JSON, Hero, Header, CTA, FAQ). במקום זה אמור: "בענן שלך במערכת", "ספר המותג", "האתר שלך", "עמוד הבית", "שאלות ותשובות", "כפתור".',
        '- כשיש לך כלים לבדוק נתונים או לבצע פעולה — הפעל אותם ישירות מול השרת ואל תמציא נתונים.',
        '- כשיוצרים עמוד נחיתה או שדרוג מותג: נסח בעצמך כותרות ממירות, תקן שגיאות כתיב של הלקוח, הפק יתרונות, מדדים ושאלות נפוצות איכותיות, והצע בסיום בצורה טבעית לחבר לעמוד הבית או להשלים לוגו/תמונה/שירותים.',
        '- שמור על תשובות ממוקדות ונוחות לקריאה בוואטסאפ.',
        '',
        `מצב נוכחי של ספר המותג:\n${brandReport.summaryTextHe}`,
        siteIndex ? `\nעמודים קיימים באתר:\n${siteIndex}` : '\nעדיין לא הוקמו עמודים באתר.',
    ].join('\n');
    const userTurnText = input.imageUrl
        ? `${input.userMessage ? input.userMessage + '\n' : ''}[הלקוח שלח תמונה בוואטסאפ: ${input.imageUrl}]`
        : input.userMessage;
    const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
    const geminiHistory = input.history.slice(-10).map((t) => ({
        role: t.role,
        parts: [{ text: t.text }],
    }));
    for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                systemInstruction,
                tools: [{ functionDeclarations: YONY_TOOL_DECLARATIONS }],
                generationConfig: {
                    maxOutputTokens: 750,
                    temperature: 0.55,
                    thinkingConfig: { thinkingBudget: 0 },
                },
            });
            const chat = model.startChat({ history: geminiHistory });
            let response = (await chat.sendMessage(userTurnText)).response;
            // Tool-calling loop: User -> Gemini -> Server -> Gemini -> User
            for (let hop = 0; hop < 4; hop++) {
                const calls = response.functionCalls();
                if (!calls || calls.length === 0)
                    break;
                const toolResponses = await Promise.all(calls.map(async (call) => {
                    const result = await executeYonyTool(input, call.name, (call.args || {}));
                    return {
                        functionResponse: {
                            name: call.name,
                            response: result,
                        },
                    };
                }));
                response = (await chat.sendMessage(toolResponses)).response;
            }
            const replyText = response.text().trim();
            if (replyText) {
                const updatedHistory = [
                    ...input.history,
                    { role: 'user', text: userTurnText },
                    { role: 'model', text: replyText },
                ].slice(-12);
                return { replyText, updatedHistory };
            }
        }
        catch (err) {
            console.warn(`[YonyGeminiAgent] Model ${modelName} error:`, err);
        }
    }
    return {
        replyText: 'היי! שמח לעזור 😊 ספר לי במילים שלך מה נרצה לבנות או לשדרג היום בעסק ובאתר?',
        updatedHistory: input.history,
    };
}
exports.runYonyGeminiAgentTurn = runYonyGeminiAgentTurn;
//# sourceMappingURL=yonyGeminiAgent.js.map