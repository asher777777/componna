import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Globe,
  Layers,
  Loader2,
  Palette,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { BrandDna, TenantStylePreset } from '../../../core/contracts';
import { resolveCurrentTenantId, ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { PageBuilderConfig } from '../types/pageBuilder.types';
import { SECTION_REGISTRY } from '../registry/sectionRegistry';
import {
  applyPageDesignTemplateToPage,
  ApplyPageTemplateOptions,
  PageDesignTemplateRepository,
  PublicPageDesignTemplate,
} from '../services/pageDesignTemplateService';
import { PRESET_TITLE_MAP } from '../services/pageStylePresetService';
import { getPageBlueprints, hydrateBlueprintWithBrandDna } from '../blueprints/pageBlueprints';
import { PageTemplateBlueprint } from '../types';

export interface PageDesignTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: PageBuilderConfig;
  brandDna?: BrandDna | null;
  onApplyUpdatedPage: (updatedPage: PageBuilderConfig) => void;
  initialTab?: 'blueprints' | 'browse' | 'save';
}

const STYLE_FILTERS: Array<{ id: TenantStylePreset | 'all'; label: string }> = [
  { id: 'all', label: 'הכל' },
  { id: 'standard', label: 'סטנדרטי' },
  { id: 'feminine', label: 'נשי ורך' },
  { id: 'masculine', label: 'גברי ועוצמתי' },
  { id: 'spiritual', label: 'רוחני' },
  { id: 'sharp', label: 'חד וטכנולוגי' },
  { id: 'analytical', label: 'אנליטי' },
];

export const PageDesignTemplateModal: React.FC<PageDesignTemplateModalProps> = ({
  isOpen,
  onClose,
  currentPage,
  brandDna,
  onApplyUpdatedPage,
  initialTab = 'blueprints',
}) => {
  const { db } = useSystemConnection();
  const [activeTab, setActiveTab] = useState<'blueprints' | 'browse' | 'save'>(initialTab);
  const pageBlueprints = getPageBlueprints();
  const [styleFilter, setStyleFilter] = useState<TenantStylePreset | 'all'>('all');
  const [templates, setTemplates] = useState<PublicPageDesignTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [colorMode, setColorMode] = useState<ApplyPageTemplateOptions['colorMode']>('keep_tenant_brand_colors');
  const [missingBehavior, setMissingBehavior] = useState<ApplyPageTemplateOptions['missingSectionBehavior']>('skip');

  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [savePreset, setSavePreset] = useState<TenantStylePreset>(
    (['standard', 'feminine', 'masculine', 'spiritual', 'sharp', 'analytical'].includes(
      String(currentPage.globalSettings?.theme || '')
    )
      ? (currentPage.globalSettings?.theme as TenantStylePreset)
      : 'standard')
  );

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const effTenant = typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID;

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    loadTemplates();
  }, [isOpen, styleFilter, initialTab]);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4000);
  };

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const list = await PageDesignTemplateRepository.getTemplates(
        { stylePreset: styleFilter === 'all' ? undefined : styleFilter },
        db
      );
      setTemplates(list);
    } catch (err) {
      console.warn('[PageDesignTemplateModal] Failed to load templates', err);
      showFeedback('error', 'שגיאה בטעינת תבניות העיצוב הציבוריות');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim()) {
      showFeedback('error', 'נא להזין שם לתבנית העיצוב');
      return;
    }
    setSaving(true);
    try {
      const saved = await PageDesignTemplateRepository.saveTemplate(
        currentPage,
        {
          name: saveName.trim(),
          description: saveDesc.trim(),
          category: currentPage.pageCategory || 'all',
          stylePreset: savePreset,
          authorTenantId: effTenant,
        },
        db
      );
      showFeedback(
        'success',
        `התבנית "${saved.name}" נשמרה בהצלחה בספרייה הציבורית (${saved.sectionOrder.length} אזורים, ללא תוכן טננט).`
      );
      setSaveName('');
      setSaveDesc('');
      setActiveTab('browse');
      await loadTemplates();
    } catch (err: any) {
      showFeedback('error', err?.message || 'שגיאה בשמירת תבנית העיצוב');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyBlueprint = (bp: PageTemplateBlueprint) => {
    const hydrated = hydrateBlueprintWithBrandDna(bp.config, brandDna);
    const updatedPage: PageBuilderConfig = {
      ...hydrated,
      pageId: currentPage.pageId,
      slug: currentPage.slug,
      isHomePage: currentPage.isHomePage ?? bp.config.isHomePage,
      pageCategory: currentPage.pageCategory || bp.config.pageCategory,
      published: currentPage.published ?? true,
    };
    onApplyUpdatedPage(updatedPage);
    showFeedback(
      'success',
      `תבנית העמוד "${bp.title}" הוחלה בהצלחה (${updatedPage.sectionOrder.length} אזורים)!`
    );
    setTimeout(() => {
      onClose();
    }, 700);
  };

  const handleApplyTemplate = (tpl: PublicPageDesignTemplate) => {
    const res = applyPageDesignTemplateToPage(currentPage, tpl, {
      colorMode,
      missingSectionBehavior: missingBehavior,
      extraSectionBehavior: 'append_end',
      brandDna,
      tenantId: effTenant,
    });
    onApplyUpdatedPage(res.updatedPage);
    showFeedback(
      'success',
      `תבנית "${tpl.name}" הוחלה! (${res.stats.matchedCount} אזורים עודכנו עם התוכן שלך, ${res.stats.createdCount} נוצרו).`
    );
    setTimeout(() => {
      onClose();
    }, 800);
  };

  const handleDeleteTemplate = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('למחוק תבנית עיצוב ציבורית זו?')) return;
    try {
      await PageDesignTemplateRepository.deleteTemplate(id, db);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      showFeedback('success', 'התבנית נמחקה');
    } catch {
      showFeedback('error', 'שגיאה במחיקת התבנית');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md"
      dir="rtl"
    >
      <div className="relative w-full max-w-4xl bg-[#090b10] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg">
              <Palette className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">
                תבניות עיצוב וסדר אזורים חוצות-טננטים
              </h2>
              <p className="text-xs text-slate-400">
                החלף סדר אזורים וסגנון עיצובי בין טננטים — התוכן, הטקסטים והמדיה של הטננט נשמרים במלואם.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-5 pt-4 border-b border-slate-800/80 bg-slate-900/30 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('blueprints')}
            className={clsx(
              'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
              activeTab === 'blueprints'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            )}
          >
            <Layers className="w-4 h-4 text-amber-400" />
            גלריית תבניות עמודים ({pageBlueprints.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('browse')}
            className={clsx(
              'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
              activeTab === 'browse'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            )}
          >
            <Globe className="w-4 h-4" />
            ספריית תבניות עיצוב ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('save')}
            className={clsx(
              'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
              activeTab === 'save'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            )}
          >
            <BookmarkPlus className="w-4 h-4" />
            שמור עמוד זה כתבנית עיצוב
          </button>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className={clsx(
              'mx-5 mt-4 px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-2',
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            )}
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'blueprints' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pageBlueprints.map((bp, idx) => (
                <div
                  key={bp.id}
                  className={clsx(
                    'p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3',
                    idx === 0
                      ? 'border-amber-500/50 bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-950 shadow-lg shadow-amber-500/10'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={clsx(
                          'px-2.5 py-0.5 rounded-full text-[10px] font-bold border',
                          idx === 0
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300'
                        )}
                      >
                        {bp.badge || bp.category}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {bp.config.sectionOrder.length} אזורים
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-white">{bp.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                      {bp.description}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {bp.sectionTypes.slice(0, 6).map((st) => (
                        <span
                          key={st}
                          className="px-2 py-0.5 rounded-md bg-slate-800/80 text-[10px] text-slate-300 font-mono"
                        >
                          {SECTION_REGISTRY[st as keyof typeof SECTION_REGISTRY]?.name || st}
                        </span>
                      ))}
                      {bp.sectionTypes.length > 6 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-[10px] text-slate-400">
                          +{bp.sectionTypes.length - 6}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyBlueprint(bp)}
                    className={clsx(
                      'w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer',
                      idx === 0
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    )}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>החל תבנית עמוד זו</span>
                  </button>
                </div>
              ))}
            </div>
          ) : activeTab === 'browse' ? (
            <>
              {/* Apply options bar */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                    התנהגות צבעים בעת החלה
                  </label>
                  <select
                    value={colorMode}
                    onChange={(e) => setColorMode(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="keep_tenant_brand_colors">
                      שמור על צבעי המותג של הטננט (החלף סדר וסגנון בלבד)
                    </option>
                    <option value="template_colors">
                      החל גם את פלטת הצבעים של התבנית
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                    אזורים שקיימים בתבנית אך חסרים בדף
                  </label>
                  <select
                    value={missingBehavior}
                    onChange={(e) => setMissingBehavior(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="skip">
                      דלג על אזורים חסרים (השאר רק מה שקיים בטננט)
                    </option>
                    <option value="create_with_brand_dna">
                      צור אזורים חסרים אוטומטית מה־Brand DNA של הטננט
                    </option>
                  </select>
                </div>
              </div>

              {/* Style filter */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {STYLE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStyleFilter(f.id)}
                    className={clsx(
                      'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all',
                      styleFilter === f.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* List */}
              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  טוען תבניות עיצוב...
                </div>
              ) : templates.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-800 rounded-2xl">
                  <Layers className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-300">אין עדיין תבניות שמורות בספרייה</p>
                  <p className="text-xs text-slate-500 mt-1">
                    עצב עמוד אחד כרצונך ועבור ללשונית &quot;שמור עמוד זה כתבנית עיצוב&quot;.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/50 transition-all flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-black text-white">{tpl.name}</h3>
                            {tpl.description && (
                              <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                                {tpl.description}
                              </p>
                            )}
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[10px] font-bold whitespace-nowrap">
                            {PRESET_TITLE_MAP[tpl.stylePreset] || tpl.stylePreset}
                          </span>
                        </div>

                        {/* Swatches + Meta */}
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          {tpl.globalTheme?.primaryColor && (
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/20"
                              style={{ backgroundColor: tpl.globalTheme.primaryColor }}
                              title={`צבע ראשי: ${tpl.globalTheme.primaryColor}`}
                            />
                          )}
                          {tpl.globalTheme?.secondaryColor && (
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/20"
                              style={{ backgroundColor: tpl.globalTheme.secondaryColor }}
                              title={`צבע משני: ${tpl.globalTheme.secondaryColor}`}
                            />
                          )}
                          <span>מקור: {tpl.authorTenantId}</span>
                          <span>•</span>
                          <span>{tpl.sectionOrder?.length || 0} אזורים</span>
                        </div>

                        {/* Section order preview */}
                        <div className="flex flex-wrap gap-1">
                          {(tpl.sectionOrder || []).slice(0, 8).map((slot, idx) => {
                            const label =
                              (SECTION_REGISTRY as any)?.[slot.type]?.name || slot.type;
                            return (
                              <span
                                key={`${slot.slotKey}_${idx}`}
                                className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-300"
                              >
                                {idx + 1}. {label}
                              </span>
                            );
                          })}
                          {(tpl.sectionOrder || []).length > 8 && (
                            <span className="px-2 py-0.5 text-[10px] text-slate-500">
                              +{(tpl.sectionOrder || []).length - 8}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => handleApplyTemplate(tpl)}
                          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all"
                        >
                          <Download className="w-3.5 h-3.5" />
                          החל תבנית (שמור תוכן)
                        </button>
                        {(effTenant === ROOT_TENANT_ID || tpl.authorTenantId === effTenant) && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteTemplate(e, tpl.id)}
                            className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors"
                            title="מחק תבנית"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <form onSubmit={handleSaveTemplate} className="space-y-4 max-w-xl mx-auto">
              <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-200 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-indigo-400" />
                <div>
                  שמירת התבנית מחלצת רק את <strong>סדר האזורים ({currentPage.sectionOrder?.length || 0})</strong>,
                  עיצוב כל אזור (פריסה, צורות, מרווחים, רקעים) וההגדרות הגלובליות.{' '}
                  <strong>שום טקסט, תמונה או פרטי קשר של הטננט הנוכחי לא נשמרים בתבנית.</strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  שם התבנית *
                </label>
                <input
                  type="text"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="למשל: דף בית בוטיק עם גלריית וידאו ומחירון"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  תיאור קצר
                </label>
                <textarea
                  value={saveDesc}
                  onChange={(e) => setSaveDesc(e.target.value)}
                  rows={2}
                  placeholder="מה מייחד את הסדר והסגנון של תבנית זו?"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  סגנון משויך
                </label>
                <select
                  value={savePreset}
                  onChange={(e) => setSavePreset(e.target.value as TenantStylePreset)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                >
                  {STYLE_FILTERS.filter((f) => f.id !== 'all').map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-black transition-all"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookmarkPlus className="w-4 h-4" />}
                שמור כתבנית עיצוב ציבורית לכל הטננטים
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
