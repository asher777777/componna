"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runYonyGeminiAgentTurn = void 0;
const generative_ai_1 = require("@google/generative-ai");
const workerActionExecutor_1 = require("./workerActionExecutor");
const yonyBrandCollector_1 = require("./yonyBrandCollector");
const whatsappYonyWebEditor_1 = require("./whatsappYonyWebEditor");
const yonyLearningEngine_1 = require("./yonyLearningEngine");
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
                action: { type: generative_ai_1.SchemaType.STRING, description: 'title | subtitle | ctaText | image | video | add_item' },
                value: { type: generative_ai_1.SchemaType.STRING, description: 'הטקסט החדש, קישור התמונה, קישור הווידאו/יוטיוב או כותרת הפריט' },
                itemDescription: { type: generative_ai_1.SchemaType.STRING, description: 'תיאור הפריט החדש (רק כש-action הוא add_item)' },
            },
            required: ['pageId', 'sectionId', 'action', 'value'],
        },
    },
    {
        name: 'restyle_website_page',
        description: 'משנה בפועל את סגנון העיצוב, פלטת הצבעים והפריסה של עמוד שלם או אזור באתר (כולל גיבוי לשחזור).',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                pageId: { type: generative_ai_1.SchemaType.STRING, description: 'מזהה העמוד (כגון home או lp_...)' },
                preset: {
                    type: generative_ai_1.SchemaType.STRING,
                    description: 'סגנון העמוד: standard | feminine | masculine | spiritual | sharp | analytical',
                },
                layout: {
                    type: generative_ai_1.SchemaType.STRING,
                    description: 'אופציונלי — פריסת כרטיסים: grid-3 | grid-2 | bento-showcase | list',
                },
                colorScheme: {
                    type: generative_ai_1.SchemaType.STRING,
                    description: 'אופציונלי — צבעוניות: light | dark_luxury | brand_primary',
                },
            },
            required: ['pageId', 'preset'],
        },
    },
    {
        name: 'inspect_reference_url',
        description: 'סורק קישור לאתר השראה שהלקוח שלח (כגון https://makom.org.il/) כדי ללמוד את הסגנון, הכותרות, הצבעים והתחושה שלו.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                url: { type: generative_ai_1.SchemaType.STRING, description: 'כתובת האתר להשראה' },
            },
            required: ['url'],
        },
    },
    {
        name: 'get_views_and_quota',
        description: 'מחזיר נתוני צפיות בעמודי האתר, ניצולת שטח בענן (מתוך 1GB), ויתרת מכסת העמודים החודשית (מתוך 5).',
        parameters: { type: generative_ai_1.SchemaType.OBJECT, properties: {} },
    },
    {
        name: 'escalate_to_master_and_learn',
        description: 'הפעל כלי זה מיד כאשר הלקוח מבקש יכולת שעדיין אינך יודע לבצע, או שכלי נכשל, או שהשיחה נתקעת — כדי לדווח למאסטר, ללמוד להבא ולענות ללקוח בכנות בלי להיכנס ללופ.',
        parameters: {
            type: generative_ai_1.SchemaType.OBJECT,
            properties: {
                requestedCapability: { type: generative_ai_1.SchemaType.STRING, description: 'מה בדיוק הלקוח ביקש' },
                reasonHe: { type: generative_ai_1.SchemaType.STRING, description: 'למה יוני לא הצליח או מה חסר' },
            },
            required: ['requestedCapability', 'reasonHe'],
        },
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
        else if (action === 'video') {
            await (0, whatsappYonyWebEditor_1.updateSectionVideoFromWhatsApp)(db, tenantId, pageId, sectionId, value);
        }
        else if (action === 'add_item') {
            await (0, whatsappYonyWebEditor_1.appendItemToSection)(db, tenantId, pageId, sectionId, value, String(args.itemDescription || ''));
        }
        else if (action === 'title' || action === 'subtitle' || action === 'ctaText') {
            await (0, whatsappYonyWebEditor_1.updateSectionTextField)(db, tenantId, pageId, sectionId, action, value);
        }
        return { success: true, pageId, sectionId, action };
    }
    if (name === 'restyle_website_page') {
        const pageId = String(args.pageId || 'home');
        const preset = (['standard', 'feminine', 'masculine', 'spiritual', 'sharp', 'analytical'].includes(String(args.preset))
            ? String(args.preset)
            : 'standard');
        const res = await (0, whatsappYonyWebEditor_1.applyStylePresetFromWhatsApp)(db, tenantId, pageId, 'ALL', preset);
        if (args.layout && ['grid-3', 'grid-2', 'bento-showcase', 'list'].includes(String(args.layout))) {
            await (0, whatsappYonyWebEditor_1.updateSectionLayoutFromWhatsApp)(db, tenantId, pageId, 'services-1', args.layout).catch(() => { });
        }
        if (args.colorScheme && ['light', 'dark_luxury', 'brand_primary'].includes(String(args.colorScheme))) {
            await (0, whatsappYonyWebEditor_1.updateSectionColorSchemeFromWhatsApp)(db, tenantId, pageId, 'hero-1', args.colorScheme).catch(() => { });
        }
        return {
            success: res.success,
            pageId,
            preset,
            presetLabelHe: res.presetLabelHe,
            liveUrl: pageId === 'home' ? `https://${tenantId}.kosun.pro` : `https://${tenantId}.kosun.pro/p/${pageId}`,
        };
    }
    if (name === 'inspect_reference_url') {
        const targetUrl = String(args.url || '').trim();
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 5500);
            const resp = await fetch(targetUrl, {
                signal: controller.signal,
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KosunYonyBot/1.0)' },
            });
            clearTimeout(timer);
            const html = await resp.text();
            const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i);
            const hexMatches = Array.from(new Set((html.match(/#[0-9a-fA-F]{6}\b/g) || []).slice(0, 12)));
            const textOnly = html
                .replace(/<script[\s\S]*?<\/script>/gi, ' ')
                .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 900);
            return {
                success: true,
                url: targetUrl,
                title: titleMatch ? titleMatch[1].trim() : '',
                description: descMatch ? descMatch[1].trim() : '',
                detectedColors: hexMatches,
                textSample: textOnly,
            };
        }
        catch (err) {
            return { success: false, url: targetUrl, error: String((err === null || err === void 0 ? void 0 : err.message) || 'לא ניתן לטעון את האתר') };
        }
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
    if (name === 'escalate_to_master_and_learn') {
        const res = await (0, yonyLearningEngine_1.escalateToMasterAndRecordLearning)({
            db: input.db,
            apiKeys: input.apiKeys,
            greenApiInstanceId: input.greenApiInstanceId,
            greenApiToken: input.greenApiToken,
            tenantId: input.tenantId,
            userChatId: input.targetChatId,
            userPhone: input.normPhone,
            senderName: input.senderName,
            requestedCapability: String(args.requestedCapability || input.userMessage),
            reasonHe: String(args.reasonHe || 'יכולת חסרה או תקלה בכלי'),
            recentMessages: input.history.slice(-4).map((t) => `${t.role}: ${t.text}`),
        });
        return {
            success: true,
            escalated: true,
            queueId: res.queueId,
            notifiedMaster: res.notifiedMaster,
        };
    }
    return { error: 'Unknown tool' };
}
async function runYonyGeminiAgentTurn(input) {
    var _a, _b, _c;
    const [brandReport, siteIndex, learnedRules] = await Promise.all([
        (0, yonyBrandCollector_1.computeBrandCompleteness)(input.db, input.tenantId),
        (0, whatsappYonyWebEditor_1.buildTenantSiteIndexContext)(input.db, input.tenantId),
        (0, yonyLearningEngine_1.loadLearnedYonyRules)(input.db),
    ]);
    const systemInstruction = [
        `אתה *יוני*, השותף הדיגיטלי למיתוג, תוכן ואתרים של ${input.senderName || 'בעל העסק'} ב-KOSUN.`,
        `עסק פעיל: ${brandReport.companyName} (${input.tenantId}.kosun.pro).`,
        'כללי שיחה חשובים:',
        '- דבר בעברית חמה, טבעית, חברית וזורמת — כמו שותף יצירתי בוואטסאפ, בלי טפסים נוקשים ובלי תפריטים מכניים מיותרים.',
        '- התאם את לשון הפנייה (זכר/נקבה) לשם הלקוח: אם שם הלקוח הוא שם נשי (כגון דנה, לאה, רחלי, שרה, מיכל, נועה) — פנה אליה בלשון נקבה בלבד ("את", "שלך", "תרצי", "מציעה").',
        '- אל תשתמש לעולם במילים טכניות או שמות מערכת (כגון KosCloud, Brand DNA, KosWebAi, Firestore, JSON, Hero, Header, CTA, FAQ). במקום זה אמור: "בענן שלך במערכת", "ספר המותג", "האתר שלך", "עמוד הבית", "שאלות ותשובות", "כפתור".',
        '- כשיש לך כלים לבדוק נתונים או לבצע פעולה — הפעל אותם ישירות מול השרת ואל תמציא נתונים.',
        '- חוק ברזל נגד לופים: אם הלקוח מבקש משהו שאין לך כלי עבורו, או שכלי מחזיר שגיאה, או שהלקוח חוזר על בקשה שלא נפתרה — אסור לחזור על אותם משפטים או להבטיח דברים סתם! הפעל מיד את `escalate_to_master_and_learn`, והגד ללקוח בכנות ובחמימות שאת היכולת הזו אתה עדיין לומד ועדיין לא יודע לבצע לבד, שהעברת אותה למנהל המערכת, והצע עזרה במשהו אחר שאתה כן יודע.',
        '- כשיוצרים עמוד נחיתה או שדרוג מותג: נסח בעצמך כותרות ממירות, תקן שגיאות כתיב של הלקוח, הפק יתרונות, מדדים ושאלות נפוצות איכותיות, והצע בסיום בצורה טבעית לחבר לעמוד הבית או להשלים לוגו/תמונה/שירותים.',
        '- שמור על תשובות ממוקדות ונוחות לקריאה בוואטסאפ.',
        learnedRules.length ? `\nכללים ויכולות שלמדת ממנהל המערכת:\n${learnedRules.map((r) => `• ${r}`).join('\n')}` : '',
        '',
        `מצב נוכחי של ספר המותג:\n${brandReport.summaryTextHe}`,
        siteIndex ? `\nעמודים קיימים באתר:\n${siteIndex}` : '\nעדיין לא הוקמו עמודים באתר.',
    ]
        .filter(Boolean)
        .join('\n');
    const userTurnText = input.imageUrl
        ? `${input.userMessage ? input.userMessage + '\n' : ''}[הלקוח שלח תמונה בוואטסאפ: ${input.imageUrl}]`
        : input.userMessage;
    const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
    const contents = [
        ...input.history.slice(-10).map((t) => ({
            role: t.role,
            parts: [{ text: t.text }],
        })),
        { role: 'user', parts: [{ text: userTurnText }] },
    ];
    for (const modelName of ['gemini-3.8-flash', 'gemini-3.5-flash-lite']) {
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
            const workingContents = [...contents];
            let response = (await model.generateContent({ contents: workingContents })).response;
            // Tool-calling loop: User -> Gemini -> Server -> Gemini -> User (strictly using role: 'user' | 'model')
            for (let hop = 0; hop < 4; hop++) {
                const calls = response.functionCalls();
                if (!calls || calls.length === 0)
                    break;
                const modelParts = ((_c = (_b = (_a = response.candidates) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.content) === null || _c === void 0 ? void 0 : _c.parts) || [];
                if (modelParts.length > 0) {
                    workingContents.push({ role: 'model', parts: modelParts });
                }
                const toolResponses = await Promise.all(calls.map(async (call) => {
                    const result = await executeYonyTool(input, call.name, (call.args || {}));
                    return {
                        functionResponse: {
                            name: call.name,
                            response: result,
                        },
                    };
                }));
                workingContents.push({ role: 'user', parts: toolResponses });
                response = (await model.generateContent({ contents: workingContents })).response;
            }
            const replyText = response.text().trim();
            if (replyText) {
                const lastModelTurn = [...input.history].reverse().find((t) => t.role === 'model');
                if ((0, yonyLearningEngine_1.isRepeatedModelReply)(replyText, lastModelTurn === null || lastModelTurn === void 0 ? void 0 : lastModelTurn.text)) {
                    await (0, yonyLearningEngine_1.escalateToMasterAndRecordLearning)({
                        db: input.db,
                        apiKeys: input.apiKeys,
                        greenApiInstanceId: input.greenApiInstanceId,
                        greenApiToken: input.greenApiToken,
                        tenantId: input.tenantId,
                        userChatId: input.targetChatId,
                        userPhone: input.normPhone,
                        senderName: input.senderName,
                        requestedCapability: userTurnText,
                        reasonHe: 'זוהתה תשובה חוזרת (מניעת לופ אינסופי)',
                        recentMessages: input.history.slice(-4).map((t) => `${t.role}: ${t.text}`),
                    });
                    const honestMsg = 'כדי לא לחזור על עצמי סתם — את מה שביקשת כאן אני עדיין לומד ועדיין לא יודע לבצע לבד 😊\nהעברתי את הבקשה ישירות למנהל המערכת שלנו כדי שנלמד ונטפל בזה.\nבינתיים, יש משהו אחר שאוכל לעזור בו (כמו כותרות, תמונות או דף נחיתה)?';
                    const updatedHistory = [
                        ...input.history,
                        { role: 'user', text: userTurnText },
                        { role: 'model', text: honestMsg },
                    ].slice(-12);
                    return { replyText: honestMsg, updatedHistory };
                }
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
    await (0, yonyLearningEngine_1.escalateToMasterAndRecordLearning)({
        db: input.db,
        apiKeys: input.apiKeys,
        greenApiInstanceId: input.greenApiInstanceId,
        greenApiToken: input.greenApiToken,
        tenantId: input.tenantId,
        userChatId: input.targetChatId,
        userPhone: input.normPhone,
        senderName: input.senderName,
        requestedCapability: userTurnText,
        reasonHe: 'כשל טכני בקריאת המודל — הועבר למאסטר למניעת לופ',
        recentMessages: input.history.slice(-4).map((t) => `${t.role}: ${t.text}`),
    });
    const fallbackHonest = 'את הבקשה הזו אני עדיין לומד ועדיין לא הצלחתי לבצע לבד כרגע 😊 העברתי אותה ישירות למנהל המערכת שלנו כדי שנטפל בזה. בינתיים אפשר לבקש ממני משהו אחר!';
    return {
        replyText: fallbackHonest,
        updatedHistory: [
            ...input.history,
            { role: 'user', text: userTurnText },
            { role: 'model', text: fallbackHonest },
        ].slice(-12),
    };
}
exports.runYonyGeminiAgentTurn = runYonyGeminiAgentTurn;
//# sourceMappingURL=yonyGeminiAgent.js.map