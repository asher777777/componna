import React, { useState, useEffect, useMemo } from 'react';
import {
  BusinessCardSectionConfig,
  BusinessCardLayoutPreset,
  BusinessCardSocialLinks,
} from '../../types/sectionConfigs';
import { PageBuilderInput, PageBuilderTextarea, safeJsonStringify } from '../../ui/PageBuilderInput';
import { PageBuilderColorPicker } from '../../ui/PageBuilderColorPicker';
import { PageBuilderImageUpload } from '../../ui/PageBuilderImageUpload';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { BrandDnaContract } from '../../../../core/contracts';
import { resolveLiveBrandDna } from '../../services/brandSectionHydrator';
import { STYLE_PRESET_DEFINITIONS } from '../../styles';
import {
  Save,
  X,
  ChevronDown,
  Sparkles,
  Palette,
  LayoutTemplate,
  FileText,
  Phone,
  Share2,
  CheckCircle2,
  Wand2,
  Image as ImageIcon,
} from 'lucide-react';
import { clsx } from 'clsx';

export type BusinessCardAccordionSection =
  | 'layouts'
  | 'identity'
  | 'services'
  | 'contact_social'
  | 'colors';

export interface BusinessCardEditorProps {
  config: BusinessCardSectionConfig;
  onChange: (updated: BusinessCardSectionConfig) => void;
  onClose?: () => void;
}

export const BusinessCardEditor: React.FC<BusinessCardEditorProps> = ({
  config,
  onChange,
  onClose,
}) => {
  const { getCapability } = useHostCapabilities();
  const rawBrandDna = getCapability<BrandDnaContract>('brand-dna')?.getBrandDna() || null;
  const brandDna = resolveLiveBrandDna(rawBrandDna);

  const [formData, setFormData] = useState<BusinessCardSectionConfig>({ ...config });
  const [initialData, setInitialData] = useState<BusinessCardSectionConfig>({ ...config });
  const [openSection, setOpenSection] = useState<BusinessCardAccordionSection | null>('layouts');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    setFormData({ ...config });
    setInitialData({ ...config });
  }, [config]);

  const isDirty = useMemo(
    () => safeJsonStringify(formData) !== safeJsonStringify(initialData),
    [formData, initialData]
  );

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const updateField = <K extends keyof BusinessCardSectionConfig>(
    key: K,
    value: BusinessCardSectionConfig[K]
  ) => {
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      onChange(next);
      return next;
    });
  };

  const updateSocial = (key: keyof BusinessCardSocialLinks, value: string) => {
    setFormData((prev) => {
      const next: BusinessCardSectionConfig = {
        ...prev,
        socialLinks: {
          ...(prev.socialLinks || {}),
          [key]: value,
        },
      };
      onChange(next);
      return next;
    });
  };

  const handleSyncFromBrand = () => {
    const next: BusinessCardSectionConfig = {
      ...formData,
      useBrandIdentity: true,
      useBrandColors: true,
      logoUrl: brandDna.identity?.logoUrl || formData.logoUrl || '',
      title: brandDna.identity?.companyName || formData.title || '',
      slogan: brandDna.identity?.slogan || formData.slogan || '',
      description:
        brandDna.identity?.organizationPurpose ||
        brandDna.audience?.mainUvp ||
        formData.description ||
        '',
      phone: brandDna.trust?.contactPhone || formData.phone || '',
      whatsapp: brandDna.trust?.whatsappSupportNumber || formData.whatsapp || '',
      email: brandDna.trust?.contactEmail || formData.email || '',
      address: brandDna.trust?.officeAddress || formData.address || '',
    };
    setFormData(next);
    onChange(next);
    showToast('פרטי הכרטיס סונכרנו ממיתוג העסק!');
  };

  const handleSave = () => {
    onChange(formData);
    setInitialData(formData);
    showToast('השינויים נשמרו בהצלחה');
  };

  const toggleAccordion = (section: BusinessCardAccordionSection) => {
    setOpenSection((prev) => (prev === section ? null : section));
  };

  const activeLayout = formData.layout || 'auto';

  return (
    <div className="flex flex-col gap-4 text-right font-sans" dir="rtl">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-500" />
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            עריכת כרטיס ביקור דיגיטלי
          </h3>
          {isDirty && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
              יש שינויים
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSyncFromBrand}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20 flex items-center gap-1 transition-colors cursor-pointer"
            title="משיכת לוגו, כותרת, סלוגן ופרטי קשר מהמותג"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>סנכרן ממותג</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>שמור</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת עורך"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {toastMessage && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. Styles & Layout from sectionThemePresets */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleAccordion('layouts')}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-indigo-500" />
            <span>סגנון עיצוב (6 הסגנונות מקובץ הסגנונות) וגודל</span>
          </span>
          <ChevronDown
            className={clsx('w-4 h-4 transition-transform', openSection === 'layouts' && 'rotate-180')}
          />
        </button>

        {openSection === 'layouts' && (
          <div className="p-4 pt-2 space-y-4 border-t border-slate-200/70 dark:border-slate-800/70">
            {/* Auto preset option */}
            <button
              type="button"
              onClick={() => updateField('layout', 'auto')}
              className={clsx(
                'w-full p-2.5 rounded-xl border text-right flex items-center justify-between transition-all cursor-pointer',
                activeLayout === 'auto'
                  ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              )}
            >
              <span className="text-xs font-bold">אוטומטי (לפי סגנון ברירת המחדל של העסק)</span>
              {activeLayout === 'auto' && <CheckCircle2 className="w-4 h-4 text-indigo-500" />}
            </button>

            {/* 6 Style Presets from sectionThemePresets.ts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STYLE_PRESET_DEFINITIONS.map((preset) => {
                const Icon = preset.icon;
                const isActive = activeLayout === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateField('layout', preset.id as BusinessCardLayoutPreset)}
                    className={clsx(
                      'p-3 rounded-xl border text-right flex flex-col gap-1.5 transition-all cursor-pointer',
                      isActive
                        ? 'border-indigo-500 bg-indigo-500/10 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                        <Icon className="w-3.5 h-3.5 text-indigo-500" />
                        <span>{preset.letter}. {preset.shortLabel}</span>
                      </span>
                      <div className="flex items-center gap-1">
                        {preset.swatches.slice(0, 3).map((hex, idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                      {preset.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Card Size & Icon Button Shape */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">גודל כרטיס</span>
                <select
                  value={formData.objectScale || 'normal'}
                  onChange={(e) =>
                    updateField('objectScale', e.target.value as BusinessCardSectionConfig['objectScale'])
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="compact">קומפקטי</option>
                  <option value="normal">מאוזן (ברירת מחדל)</option>
                  <option value="large">רחב</option>
                  <option value="massive">מורחב</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">צורת כפתורי אייקון</span>
                <select
                  value={formData.buttonShape || 'auto'}
                  onChange={(e) =>
                    updateField('buttonShape', e.target.value as BusinessCardSectionConfig['buttonShape'])
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="auto">לפי הסגנון הנבחר</option>
                  <option value="pill">קפסולה עגולה (Pill)</option>
                  <option value="rounded">מעוגל מודרני (Rounded)</option>
                  <option value="chiseled">מסותת (Chiseled)</option>
                  <option value="sharp">חד 90° (Sharp)</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 2. Logo, Title & Slogan */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleAccordion('identity')}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-indigo-500" />
            <span>לוגו בראש הכרטיס / כותרת וסלוגן</span>
          </span>
          <ChevronDown
            className={clsx('w-4 h-4 transition-transform', openSection === 'identity' && 'rotate-180')}
          />
        </button>

        {openSection === 'identity' && (
          <div className="p-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-slate-800/70">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                משוך אוטומטית לוגו, שם עסק, סלוגן ופרטים מ-BrandDNA
              </span>
              <input
                type="checkbox"
                checked={formData.useBrandIdentity !== false}
                onChange={(e) => updateField('useBrandIdentity', e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
            </label>

            <PageBuilderImageUpload
              label="לוגו בראש הכרטיס (אם ריק ואין לוגו מותג — יוצגו כותרת וסלוגן)"
              value={formData.logoUrl || ''}
              onChange={(url) => updateField('logoUrl', url)}
            />

            <PageBuilderInput
              label="כותרת העסק (מוצגת כשאין לוגו)"
              value={formData.title || ''}
              onValueChange={(val) => updateField('title', val)}
              placeholder={brandDna.identity?.companyName || 'שם העסק או המותג'}
            />

            <PageBuilderInput
              label="סלוגן (מוצג מתחת לכותרת כשאין לוגו)"
              value={formData.slogan || ''}
              onValueChange={(val) => updateField('slogan', val)}
              placeholder={brandDna.identity?.slogan || 'משפט מפתח קצר ומדויק'}
            />

            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                הצג כותרת וסלוגן גם כאשר יש לוגו
              </span>
              <input
                type="checkbox"
                checked={Boolean(formData.showTitleWhenLogoPresent)}
                onChange={(e) => updateField('showTitleWhenLogoPresent', e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
            </label>
          </div>
        )}
      </div>

      {/* 3. Services Essence */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleAccordion('services')}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-500" />
            <span>מהות השירותים ותגית</span>
          </span>
          <ChevronDown
            className={clsx('w-4 h-4 transition-transform', openSection === 'services' && 'rotate-180')}
          />
        </button>

        {openSection === 'services' && (
          <div className="p-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-slate-800/70">
            <PageBuilderInput
              label="תגית עליונה (אופציונלי)"
              value={formData.badge || ''}
              onValueChange={(val) => updateField('badge', val)}
              placeholder="לדוגמה: כרטיס ביקור דיגיטלי"
            />
            <PageBuilderTextarea
              label="טקסט קצר על מהות השירותים"
              rows={3}
              value={formData.description || ''}
              onValueChange={(val) => updateField('description', val)}
              placeholder="תאר בקצרה את השירותים המרכזיים שהעסק מציע..."
            />
          </div>
        )}
      </div>

      {/* 4. Contact & Social Media Icons */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleAccordion('contact_social')}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-indigo-500" />
            <span>אייקוני התקשרות ורשתות חברתיות</span>
          </span>
          <ChevronDown
            className={clsx(
              'w-4 h-4 transition-transform',
              openSection === 'contact_social' && 'rotate-180'
            )}
          />
        </button>

        {openSection === 'contact_social' && (
          <div className="p-4 pt-2 space-y-4 border-t border-slate-200/70 dark:border-slate-800/70">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                הצג טקסט ליד אייקוני ההתקשרות
              </span>
              <input
                type="checkbox"
                checked={Boolean(formData.showContactLabels)}
                onChange={(e) => updateField('showContactLabels', e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <PageBuilderInput
                label="טלפון"
                value={formData.phone || ''}
                onValueChange={(val) => updateField('phone', val)}
                placeholder="050-0000000"
                dir="ltr"
              />
              <PageBuilderInput
                label="וואטסאפ"
                value={formData.whatsapp || ''}
                onValueChange={(val) => updateField('whatsapp', val)}
                placeholder="0500000000"
                dir="ltr"
              />
              <PageBuilderInput
                label="אימייל"
                value={formData.email || ''}
                onValueChange={(val) => updateField('email', val)}
                placeholder="hello@business.co.il"
                dir="ltr"
              />
              <PageBuilderInput
                label="אתר אינטרנט"
                value={formData.website || ''}
                onValueChange={(val) => updateField('website', val)}
                placeholder="https://example.co.il"
                dir="ltr"
              />
            </div>

            <PageBuilderInput
              label="כתובת (פותח ניווט Waze)"
              value={formData.address || ''}
              onValueChange={(val) => updateField('address', val)}
              placeholder="רחוב ועיר"
            />

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-700 dark:text-slate-200">
                <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                <span>עמודים ברשתות החברתיות</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <PageBuilderInput
                  label="Instagram"
                  value={formData.socialLinks?.instagram || ''}
                  onValueChange={(val) => updateSocial('instagram', val)}
                  placeholder="https://instagram.com/..."
                  dir="ltr"
                />
                <PageBuilderInput
                  label="Facebook"
                  value={formData.socialLinks?.facebook || ''}
                  onValueChange={(val) => updateSocial('facebook', val)}
                  placeholder="https://facebook.com/..."
                  dir="ltr"
                />
                <PageBuilderInput
                  label="LinkedIn"
                  value={formData.socialLinks?.linkedin || ''}
                  onValueChange={(val) => updateSocial('linkedin', val)}
                  placeholder="https://linkedin.com/in/..."
                  dir="ltr"
                />
                <PageBuilderInput
                  label="TikTok"
                  value={formData.socialLinks?.tiktok || ''}
                  onValueChange={(val) => updateSocial('tiktok', val)}
                  placeholder="https://tiktok.com/@..."
                  dir="ltr"
                />
                <PageBuilderInput
                  label="YouTube"
                  value={formData.socialLinks?.youtube || ''}
                  onValueChange={(val) => updateSocial('youtube', val)}
                  placeholder="https://youtube.com/@..."
                  dir="ltr"
                />
                <PageBuilderInput
                  label="Telegram"
                  value={formData.socialLinks?.telegram || ''}
                  onValueChange={(val) => updateSocial('telegram', val)}
                  placeholder="https://t.me/..."
                  dir="ltr"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Colors & Brand Tokens */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleAccordion('colors')}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-indigo-500" />
            <span>צבעים ומיתוג (דריסה ידנית)</span>
          </span>
          <ChevronDown
            className={clsx('w-4 h-4 transition-transform', openSection === 'colors' && 'rotate-180')}
          />
        </button>

        {openSection === 'colors' && (
          <div className="p-4 pt-2 space-y-3 border-t border-slate-200/70 dark:border-slate-800/70">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                השתמש בצבעי המיתוג (BrandDNA)
              </span>
              <input
                type="checkbox"
                checked={formData.useBrandColors !== false}
                onChange={(e) => updateField('useBrandColors', e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <PageBuilderColorPicker
                label="צבע רקע אזור"
                value={formData.backgroundColor || ''}
                onChange={(val) => updateField('backgroundColor', val)}
              />
              <PageBuilderColorPicker
                label="צבע רקע כרטיס"
                value={formData.cardBackgroundColor || ''}
                onChange={(val) => updateField('cardBackgroundColor', val)}
              />
              <PageBuilderColorPicker
                label="צבע כותרת"
                value={formData.titleColor || ''}
                onChange={(val) => updateField('titleColor', val)}
              />
              <PageBuilderColorPicker
                label="צבע סלוגן / הדגשה"
                value={formData.subtitleColor || ''}
                onChange={(val) => updateField('subtitleColor', val)}
              />
              <PageBuilderColorPicker
                label="צבע טקסט תיאור"
                value={formData.descriptionColor || ''}
                onChange={(val) => updateField('descriptionColor', val)}
              />
              <PageBuilderColorPicker
                label="צבע הדגשה (Accent)"
                value={formData.accentColor || ''}
                onChange={(val) => updateField('accentColor', val)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
