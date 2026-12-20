import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Palette,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { VideoBannerSectionConfig } from '../../types/sectionConfigs';
import { STYLE_PRESET_DEFINITIONS } from '../../styles/sectionThemePresets';
import { applyStylePresetToSection } from '../../services/brandSectionHydrator';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { MediaPickerContract, TenantStylePreset } from '../../../../core/contracts';
import { PageBuilderInput } from '../../ui/PageBuilderInput';
import { PageBuilderColorPicker } from '../../ui/PageBuilderColorPicker';

export interface VideoBannerEditorProps {
  config: VideoBannerSectionConfig;
  onChange: (updated: VideoBannerSectionConfig) => void;
  onClose?: () => void;
  onSave?: (updated: VideoBannerSectionConfig) => Promise<void> | void;
}

export const VideoBannerEditor: React.FC<VideoBannerEditorProps> = ({
  config,
  onChange,
  onClose,
  onSave,
}) => {
  const { getCapability } = useHostCapabilities();
  const [formData, setFormData] = useState<VideoBannerSectionConfig>(config);
  const [openAcc, setOpenAcc] = useState<'content' | 'media' | 'style' | null>('media');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setFormData(config);
  }, [config]);

  const commit = (next: VideoBannerSectionConfig) => {
    setFormData(next);
    onChange(next);
  };

  const updateField = <K extends keyof VideoBannerSectionConfig>(
    key: K,
    val: VideoBannerSectionConfig[K]
  ) => {
    commit({ ...formData, [key]: val });
  };

  const activePreset = (formData.stylePreset || formData.layout || 'standard') as TenantStylePreset;

  const handleSelectPreset = (presetId: TenantStylePreset) => {
    const styled = applyStylePresetToSection(
      { ...formData, stylePreset: presetId, layout: presetId },
      presetId
    );
    commit(styled as VideoBannerSectionConfig);
  };

  const handlePickMedia = async (target: 'video' | number) => {
    const picker = getCapability<MediaPickerContract>('media-picker');
    if (!picker) return;
    const selected = await picker.openPicker({
      accept: target === 'video' ? 'video/*' : 'image/*',
    });
    const url = Array.isArray(selected) ? selected[0] : selected;
    if (!url) return;
    if (target === 'video') {
      updateField('videoUrl', url);
    } else {
      const nextImages = [...(formData.images || [])];
      nextImages[target] = { ...(nextImages[target] || {}), url };
      updateField('images', nextImages);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (onSave) {
        await onSave(formData);
      } else {
        onChange(formData);
      }
      onClose?.();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="bg-[#0f1117] border border-white/10 rounded-3xl shadow-2xl overflow-hidden text-white font-sans"
      dir="rtl"
    >
      {/* Top Bar */}
      <div className="p-4 border-b border-white/10 bg-slate-900/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center">
            <Play className="w-4 h-4 fill-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-black">באנר תמונות ונגן וידאו</h3>
            <p className="text-[10px] text-slate-400">תמונות מתחלפות המריצות וידאו במודאל</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'שומר...' : 'שמור'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 transition cursor-pointer"
              title="סגור"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
        {/* 6 Style Presets Bar */}
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              6 סגנונות עיצוב המותג
            </span>
            <span className="text-indigo-400 font-bold">
              פעיל: {STYLE_PRESET_DEFINITIONS.find((s) => s.id === activePreset)?.shortLabel || activePreset}
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {STYLE_PRESET_DEFINITIONS.map((preset) => {
              const Icon = preset.icon;
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id as TenantStylePreset)}
                  title={`${preset.letter}. ${preset.shortLabel}`}
                  className={clsx(
                    'flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[10px] font-bold transition-all cursor-pointer',
                    isSelected
                      ? 'bg-indigo-600/25 border-indigo-400 text-white shadow-md'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate max-w-full">{preset.letter}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accordion 1: Banner Images & Video */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenAcc(openAcc === 'media' ? null : 'media')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold hover:bg-white/5 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-400" />
              1. תמונות באנר וקישור הווידאו
            </span>
            <ChevronDown className={clsx('w-4 h-4 transition-transform', openAcc === 'media' && 'rotate-180')} />
          </button>

          {openAcc === 'media' && (
            <div className="p-3.5 border-t border-white/10 space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">
                    קישור וידאו להפעלה בלחיצה (YouTube / Vimeo / MP4)
                  </label>
                  <button
                    type="button"
                    onClick={() => handlePickMedia('video')}
                    className="text-[10px] font-bold text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    בחר מגלריה
                  </button>
                </div>
                <input
                  type="text"
                  value={formData.videoUrl || ''}
                  onChange={(e) => updateField('videoUrl', e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  dir="ltr"
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">
                    תמונות הבאנר המתחלפות ({(formData.images || []).length})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateField('images', [...(formData.images || []), { url: '', title: '' }])
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    הוסף תמונה
                  </button>
                </div>

                {(formData.images || []).map((img, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={img.url || ''}
                        onChange={(e) => {
                          const next = [...(formData.images || [])];
                          next[idx] = { ...next[idx], url: e.target.value };
                          updateField('images', next);
                        }}
                        placeholder="קישור לתמונה (https://...)"
                        dir="ltr"
                        className="flex-1 bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handlePickMedia(idx)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-amber-400 cursor-pointer"
                        title="בחר מגלריה"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = (formData.images || []).filter((_, i) => i !== idx);
                          updateField('images', next);
                        }}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 cursor-pointer"
                        title="מחק תמונה"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">יחס גובה-רוחב</label>
                  <select
                    value={formData.aspectRatio || '21:9'}
                    onChange={(e) => updateField('aspectRatio', e.target.value as any)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    <option value="21:9">21:9 (קולנועי רחב — BOKO)</option>
                    <option value="16:9">16:9 (וידאו סטנדרטי)</option>
                    <option value="4:3">4:3 (גבוה ומודגש)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">החלפה אוטומטית (שניות)</label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={formData.autoPlaySeconds ?? 5}
                    onChange={(e) => updateField('autoPlaySeconds', Number(e.target.value) || 5)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Accordion 2: Content & CTA */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenAcc(openAcc === 'content' ? null : 'content')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold hover:bg-white/5 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Type className="w-4 h-4 text-indigo-400" />
              2. כותרות וכפתור פעולה (אופציונלי)
            </span>
            <ChevronDown className={clsx('w-4 h-4 transition-transform', openAcc === 'content' && 'rotate-180')} />
          </button>

          {openAcc === 'content' && (
            <div className="p-3.5 border-t border-white/10 space-y-2.5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-slate-300">
                <input
                  type="checkbox"
                  checked={formData.showTitleOverlay !== false}
                  onChange={(e) => updateField('showTitleOverlay', e.target.checked)}
                  className="rounded border-slate-600 text-indigo-500"
                />
                <span>הצג כותרת וכפתור מעל התמונה (כבוי = מעל הבאנר)</span>
              </label>

              <PageBuilderInput
                label="תגית עליונה"
                value={formData.badge || ''}
                onChange={(e) => updateField('badge', e.target.value)}
                placeholder="למשל: צפו בסרטון"
              />
              <PageBuilderInput
                label="כותרת"
                value={formData.title || ''}
                onChange={(e) => updateField('title', e.target.value)}
                placeholder="אופציונלי — השאר ריק לבאנר נקי"
              />
              <PageBuilderInput
                label="תת-כותרת"
                value={formData.subtitle || ''}
                onChange={(e) => updateField('subtitle', e.target.value)}
                placeholder="אופציונלי"
              />
              <div className="grid grid-cols-2 gap-2">
                <PageBuilderInput
                  label="טקסט כפתור"
                  value={formData.ctaButtonText || ''}
                  onChange={(e) => updateField('ctaButtonText', e.target.value)}
                  placeholder="לדוגמה: תרום עכשיו"
                />
                <PageBuilderInput
                  label="קישור כפתור"
                  value={formData.ctaButtonUrl || ''}
                  onChange={(e) => updateField('ctaButtonUrl', e.target.value)}
                  placeholder="#contact"
                />
              </div>
            </div>
          )}
        </div>

        {/* Accordion 3: Shapes & Colors */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenAcc(openAcc === 'style' ? null : 'style')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold hover:bg-white/5 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-pink-400" />
              3. צורות, השחרה וצבעים
            </span>
            <ChevronDown className={clsx('w-4 h-4 transition-transform', openAcc === 'style' && 'rotate-180')} />
          </button>

          {openAcc === 'style' && (
            <div className="p-3.5 border-t border-white/10 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">צורת כפתור הפעלה</label>
                  <select
                    value={formData.buttonShape || 'auto'}
                    onChange={(e) => updateField('buttonShape', e.target.value as any)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    <option value="auto">אוטומטי לפי סגנון</option>
                    <option value="pill">עגול מלא (Pill)</option>
                    <option value="rounded">מעוגל (Rounded)</option>
                    <option value="sharp">חד (Sharp 90°)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">
                    עוצמת השחרה ({formData.overlayOpacity ?? 35}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    value={formData.overlayOpacity ?? 35}
                    onChange={(e) => updateField('overlayOpacity', Number(e.target.value))}
                    className="w-full accent-indigo-500 mt-2"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-slate-300">
                <input
                  type="checkbox"
                  checked={formData.useBrandColors !== false}
                  onChange={(e) => updateField('useBrandColors', e.target.checked)}
                  className="rounded border-slate-600 text-indigo-500"
                />
                <span>השתמש בצבעי המותג (Brand DNA)</span>
              </label>

              <PageBuilderColorPicker
                label="צבע הדגשה וכפתור Play"
                value={formData.accentColor || '#f59e0b'}
                onChange={(c) => updateField('accentColor', c)}
              />
              <PageBuilderColorPicker
                label="צבע כותרת"
                value={formData.titleColor || '#ffffff'}
                onChange={(c) => updateField('titleColor', c)}
              />
              <PageBuilderColorPicker
                label="צבע רקע אזור"
                value={formData.backgroundColor || 'transparent'}
                onChange={(c) => updateField('backgroundColor', c)}
              />

              <PageBuilderInput
                label="מזהה עוגן (Anchor ID)"
                value={formData.anchorId || 'videoBanner'}
                onChange={(e) => updateField('anchorId', e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
