import React, { useEffect, useState } from 'react';
import { Plus, Trash2, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import {
  EditorialLandingArchetype,
  EditorialLandingMode,
  EditorialLandingSectionConfig,
} from '../../types/sectionConfigs';
import { SectionStylePresetSelector } from '../../ui/SectionStylePresetSelector';
import { PageBuilderImageUpload } from '../../ui/PageBuilderImageUpload';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { FormBuilderContract, FormItemSummary } from '../../../../core/contracts';

export interface EditorialLandingEditorProps {
  config: EditorialLandingSectionConfig;
  onChange?: (updated: EditorialLandingSectionConfig) => void;
  onUpdate?: (partial: Partial<EditorialLandingSectionConfig>) => void;
}

export const EditorialLandingEditor: React.FC<EditorialLandingEditorProps> = ({
  config,
  onChange,
  onUpdate,
}) => {
  const { getCapability } = useHostCapabilities();
  const formBuilder = getCapability<FormBuilderContract>('form-builder');
  const [forms, setForms] = useState<FormItemSummary[]>([]);

  const emitUpdate = (partial: Partial<EditorialLandingSectionConfig>) => {
    if (onChange) {
      onChange({ ...config, ...partial });
    } else if (onUpdate) {
      onUpdate(partial);
    }
  };

  useEffect(() => {
    let active = true;
    formBuilder
      ?.getForms?.()
      .then((list: FormItemSummary[]) => {
        if (active && Array.isArray(list)) setForms(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [formBuilder]);

  const highlights = Array.isArray(config.highlights) ? config.highlights : [];
  const mediaGallery = Array.isArray(config.mediaGallery) ? config.mediaGallery : [];

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {/* Mode & Archetype */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">סוג תצוגה (מצב עמוד)</span>
          <select
            value={config.mode || 'landing'}
            onChange={(e) => emitUpdate({ mode: e.target.value as EditorialLandingMode })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold"
          >
            <option value="landing">דף נחיתה שיווקי / אירוע</option>
            <option value="article">כתבה / מאמר מידע</option>
            <option value="field_update">עדכון מהשטח</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">פריסת תוכן (Archetype)</span>
          <select
            value={config.archetype || 'conversion_split'}
            onChange={(e) => emitUpdate({ archetype: e.target.value as EditorialLandingArchetype })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold"
          >
            <option value="conversion_split">מפוצל המרה + תמונה</option>
            <option value="editorial_article">מגזין / כתבה נקייה</option>
            <option value="field_journal">יומן עדכון מהשטח</option>
            <option value="hero_immersive">רקע אווירה רחב</option>
          </select>
        </label>
      </div>

      {/* Style Preset (Controlled by stylePresetTheme.ts) */}
      <SectionStylePresetSelector
        value={config.stylePreset || 'standard'}
        onChange={(preset) => emitUpdate({ stylePreset: preset })}
      />

      {/* Core Copy */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">תגית עליונה</span>
            <input
              type="text"
              value={config.badge || ''}
              onChange={(e) => emitUpdate({ badge: e.target.value })}
              placeholder="לדוגמה: עדכון מהשטח / סדנת עומק"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">כפתור הנעה לפעולה (CTA)</span>
            <input
              type="text"
              value={config.ctaText || ''}
              onChange={(e) => emitUpdate({ ctaText: e.target.value })}
              placeholder="לשמירת מקום והרשמה"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">כותרת ראשית</span>
          <input
            type="text"
            value={config.headline || ''}
            onChange={(e) => emitUpdate({ headline: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">תת-כותרת / תקציר ערך</span>
          <input
            type="text"
            value={config.subtitle || ''}
            onChange={(e) => emitUpdate({ subtitle: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">גוף התוכן / הכתבה</span>
          <textarea
            rows={4}
            value={config.bodyText || ''}
            onChange={(e) => emitUpdate({ bodyText: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm resize-y"
          />
        </label>

        {/* Metadata Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            placeholder="תאריך / מועד"
            value={config.publishDate || ''}
            onChange={(e) => emitUpdate({ publishDate: e.target.value })}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="שעה"
            value={config.timeLabel || ''}
            onChange={(e) => emitUpdate({ timeLabel: e.target.value })}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="מיקום"
            value={config.locationLabel || ''}
            onChange={(e) => emitUpdate({ locationLabel: e.target.value })}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="עלות / כניסה"
            value={config.priceLabel || ''}
            onChange={(e) => emitUpdate({ priceLabel: e.target.value })}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="שם כותב / מנחה"
            value={config.authorName || ''}
            onChange={(e) => emitUpdate({ authorName: e.target.value })}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
        </div>
      </div>

      {/* Hero Image & Alt via KOSCLOUD */}
      <div className="space-y-2 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <ImageIcon className="w-4 h-4 text-indigo-500" />
          <span>תמונת Hero ראשית (נבחרת מ-KOSCLOUD)</span>
        </div>
        <PageBuilderImageUpload
          label="תמונת Hero"
          value={config.heroImageUrl || ''}
          onChange={(url) => emitUpdate({ heroImageUrl: url })}
        />
        <input
          type="text"
          placeholder="תיאור תמונה ל-SEO ונגישות (Alt Text)"
          value={config.heroImageAlt || ''}
          onChange={(e) => emitUpdate({ heroImageAlt: e.target.value })}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        />
      </div>

      {/* Highlights (with Brand Icon name) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">יתרונות / נקודות מפתח (כרטיסי Bento)</span>
          <button
            type="button"
            onClick={() =>
              emitUpdate({
                highlights: [
                  ...highlights,
                  { id: `hl_${Date.now()}`, title: 'נקודה חדשה', description: '', iconName: 'Sparkles' },
                ],
              })
            }
            className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>הוסף כרטיס</span>
          </button>
        </div>

        {highlights.map((hl, idx) => (
          <div key={hl.id || idx} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="כותרת"
                value={hl.title}
                onChange={(e) => {
                  const next = [...highlights];
                  next[idx] = { ...next[idx], title: e.target.value };
                  emitUpdate({ highlights: next });
                }}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                placeholder="אייקון (למשל Sparkles)"
                value={hl.iconName || ''}
                onChange={(e) => {
                  const next = [...highlights];
                  next[idx] = { ...next[idx], iconName: e.target.value };
                  emitUpdate({ highlights: next });
                }}
                className="w-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => emitUpdate({ highlights: highlights.filter((_, i) => i !== idx) })}
                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                aria-label="מחק כרטיס"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              placeholder="פירוט קצר"
              value={hl.description}
              onChange={(e) => {
                const next = [...highlights];
                next[idx] = { ...next[idx], description: e.target.value };
                emitUpdate({ highlights: next });
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
          </div>
        ))}
      </div>

      {/* Media Gallery */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">גלריית תמונות / וידאו (לכתבות ועדכוני שטח)</span>
          <button
            type="button"
            onClick={() =>
              emitUpdate({
                mediaGallery: [
                  ...mediaGallery,
                  { id: `med_${Date.now()}`, type: 'image', url: '', caption: '' },
                ],
              })
            }
            className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>הוסף מדיה</span>
          </button>
        </div>
        {mediaGallery.map((m, idx) => (
          <div key={m.id || idx} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center gap-2">
              <select
                value={m.type}
                onChange={(e) => {
                  const next = [...mediaGallery];
                  next[idx] = { ...next[idx], type: e.target.value as 'image' | 'video' };
                  emitUpdate({ mediaGallery: next });
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-bold"
              >
                <option value="image">תמונה</option>
                <option value="video">וידאו</option>
              </select>
              <input
                type="text"
                placeholder="כיתוב קצר"
                value={m.caption || ''}
                onChange={(e) => {
                  const next = [...mediaGallery];
                  next[idx] = { ...next[idx], caption: e.target.value };
                  emitUpdate({ mediaGallery: next });
                }}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => emitUpdate({ mediaGallery: mediaGallery.filter((_, i) => i !== idx) })}
                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                aria-label="הסר מדיה"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <PageBuilderImageUpload
              label="קובץ מדיה"
              value={m.url}
              onChange={(url) => {
                const next = [...mediaGallery];
                next[idx] = { ...next[idx], url };
                emitUpdate({ mediaGallery: next });
              }}
            />
          </div>
        ))}
      </div>

      {/* KFS Form Picker */}
      <div className="space-y-2 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            <FileSpreadsheet className="w-4 h-4 text-indigo-500" />
            <span>שילוב טופס KFS בתחתית האזור</span>
          </div>
          <input
            type="checkbox"
            checked={config.showEmbeddedForm !== false}
            onChange={(e) => emitUpdate({ showEmbeddedForm: e.target.checked })}
            className="rounded border-slate-300 text-indigo-600"
          />
        </div>
        {config.showEmbeddedForm !== false && (
          <select
            value={config.formId || ''}
            onChange={(e) => emitUpdate({ formId: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
          >
            <option value="">-- בחר טופס מבונה הטפסים --</option>
            {forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};
