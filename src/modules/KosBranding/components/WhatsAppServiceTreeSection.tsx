import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Save,
  Plus,
  Trash2,
  Link2,
  Tags,
  ShieldCheck,
  RefreshCw,
  ShoppingBag,
  Megaphone,
  Wrench,
  Headphones,
} from 'lucide-react';
import { useBrandDna } from '../context/BrandDnaContext';
import { useTenantScope } from '../../../core/tenant';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { getModuleGeminiKey } from '../../../core/connection/tenantApiKeys';
import {
  ServiceTreeCategory,
  ServiceTreeLink,
  ServiceTreeNode,
  SERVICE_TREE_CATEGORY_META,
  TenantWhatsAppServiceTreeDoc,
} from '../types/whatsappServiceTree';
import {
  buildWaMeLink,
  generateAndRegisterTenantServiceTree,
  loadTenantWhatsAppServiceTree,
  saveTenantWhatsAppServiceTree,
} from '../services/whatsappServiceTreeService';

const CATEGORY_ICONS: Record<ServiceTreeCategory, React.ComponentType<{ className?: string }>> = {
  marketing: Megaphone,
  sales: ShoppingBag,
  tech_support: Wrench,
  customer_service: Headphones,
};

export const WhatsAppServiceTreeSection: React.FC = () => {
  const { brandDna } = useBrandDna();
  const { tenantId: scopedTenantId } = useTenantScope();
  const { db } = useSystemConnection();

  const tenantId = scopedTenantId || '_master';

  const [treeDoc, setTreeDoc] = useState<TenantWhatsAppServiceTreeDoc | null>(null);
  const [previousKeyword, setPreviousKeyword] = useState<string>('');
  const [desiredKeyword, setDesiredKeyword] = useState<string>('');
  const [managerPhonesInput, setManagerPhonesInput] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<ServiceTreeCategory>('marketing');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('marketing_root');

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedKw, setCopiedKw] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    if (!db) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    loadTenantWhatsAppServiceTree(db, tenantId)
      .then((loaded) => {
        if (!mounted) return;
        if (loaded) {
          setTreeDoc(loaded);
          setPreviousKeyword(loaded.keyword);
          setDesiredKeyword(loaded.keyword);
          setManagerPhonesInput((loaded.managerPhones || []).join(', '));
          const firstRoot = loaded.branches?.[activeCategory]?.rootNodeId || `${activeCategory}_root`;
          setSelectedNodeId(firstRoot);
        } else {
          setDesiredKeyword(tenantId === '_master' ? 'קושאן' : tenantId);
          const defaultPhones = [
            brandDna.trust?.whatsappSupportNumber,
            brandDna.trust?.contactPhone,
          ]
            .filter(Boolean)
            .join(', ');
          setManagerPhonesInput(defaultPhones);
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [db, tenantId]);

  const categoryNodes = useMemo(() => {
    if (!treeDoc?.nodes) return [];
    return Object.values(treeDoc.nodes).filter((n) => n.category === activeCategory);
  }, [treeDoc, activeCategory]);

  const selectedNode: ServiceTreeNode | null = useMemo(() => {
    if (!treeDoc?.nodes) return null;
    return treeDoc.nodes[selectedNodeId] || categoryNodes[0] || null;
  }, [treeDoc, selectedNodeId, categoryNodes]);

  const handleGenerateAndRegister = async () => {
    if (!db) return;
    setIsGenerating(true);
    setStatusMessage(null);
    try {
      const apiKey = getModuleGeminiKey('KosBranding');
      const extraPhones = managerPhonesInput
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const generated = await generateAndRegisterTenantServiceTree({
        db,
        tenantId,
        brandDna,
        desiredKeyword: desiredKeyword.trim() || undefined,
        extraManagerPhones: extraPhones,
        apiKey: apiKey || undefined,
      });

      setTreeDoc(generated);
      setPreviousKeyword(generated.keyword);
      setDesiredKeyword(generated.keyword);
      setManagerPhonesInput((generated.managerPhones || []).join(', '));
      setSelectedNodeId(`${activeCategory}_root`);
      setStatusMessage('עצי השירות והערכים הסמנטיים נוצרו ונרשמו בהצלחה בשער המנג׳ר!');
    } catch (err: any) {
      console.error('[WhatsAppServiceTreeSection] Generation failed:', err);
      setStatusMessage(`שגיאה ביצירת העץ: ${err?.message || 'נסה שוב'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveTree = async () => {
    if (!db || !treeDoc) return;
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const phones = managerPhonesInput
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const kw = desiredKeyword.trim() || treeDoc.keyword;
      const updated = await saveTenantWhatsAppServiceTree(
        db,
        {
          ...treeDoc,
          keyword: kw,
          managerPhones: phones,
          waMeLink: buildWaMeLink(treeDoc.managerGatewayPhone, kw),
        },
        previousKeyword
      );
      setTreeDoc(updated);
      setPreviousKeyword(updated.keyword);
      setStatusMessage('השינויים נשמרו וסונכרנו עם שרת הוואטסאפ!');
    } catch (err: any) {
      setStatusMessage(`שגיאה בשמירה: ${err?.message || 'נסה שוב'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const updateSelectedNode = (patch: Partial<ServiceTreeNode>) => {
    if (!treeDoc || !selectedNode) return;
    setTreeDoc({
      ...treeDoc,
      nodes: {
        ...treeDoc.nodes,
        [selectedNode.id]: {
          ...selectedNode,
          ...patch,
        },
      },
    });
  };

  const handleAddChildNode = () => {
    if (!treeDoc) return;
    const rootId = `${activeCategory}_root`;
    const parent = selectedNode || treeDoc.nodes[rootId];
    if (!parent) return;

    const newId = `${activeCategory}_${Date.now().toString(36)}`;
    const newNode: ServiceTreeNode = {
      id: newId,
      category: activeCategory,
      parentId: parent.id,
      title: 'נושא חדש',
      buttonText: 'נושא חדש',
      replyText: 'הזן כאן את המענה ללקוח...',
      links: [],
      childrenIds: [],
      semanticKeywords: [],
      semanticIntents: [],
      synonyms: [],
    };

    setTreeDoc({
      ...treeDoc,
      nodes: {
        ...treeDoc.nodes,
        [parent.id]: {
          ...parent,
          childrenIds: [...(parent.childrenIds || []), newId],
        },
        [newId]: newNode,
      },
    });
    setSelectedNodeId(newId);
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!treeDoc || nodeId.endsWith('_root')) return;
    const target = treeDoc.nodes[nodeId];
    if (!target) return;

    const nextNodes = { ...treeDoc.nodes };
    delete nextNodes[nodeId];

    if (target.parentId && nextNodes[target.parentId]) {
      nextNodes[target.parentId] = {
        ...nextNodes[target.parentId],
        childrenIds: (nextNodes[target.parentId].childrenIds || []).filter((id) => id !== nodeId),
      };
    }

    setTreeDoc({ ...treeDoc, nodes: nextNodes });
    setSelectedNodeId(`${activeCategory}_root`);
  };

  const copyText = (value: string, which: 'link' | 'kw') => {
    navigator.clipboard?.writeText(value);
    if (which === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setCopiedKw(true);
      setTimeout(() => setCopiedKw(false), 1800);
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-5 h-5 animate-spin" />
        <span>טוען נתוני שירות לקוחות וואטסאפ...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header & Registration Card */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/80 to-white dark:from-emerald-950/30 dark:to-slate-900 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-lg">
              <MessageSquare className="w-5 h-5" />
              <span>עצי שירות לקוחות בוואטסאפ (שער המנג׳ר)</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              שואב את נתוני המיתוג העסקיים, יוצר 4 עצים (שיווק, מכירה, סיוע טכני ושירות לקוחות) עם ערכים סמנטיים, ומנפיק מילת מפתח וקישור ישיר ללקוחות דרך חשבון הוואטסאפ של המנג׳ר.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateAndRegister}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm disabled:opacity-60 transition"
            >
              {isGenerating ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{treeDoc ? 'ייצר מחדש מנתוני המותג' : 'הרשם וייצר עצי שירות'}</span>
            </button>

            {treeDoc && (
              <button
                type="button"
                onClick={handleSaveTree}
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-semibold text-sm shadow-sm disabled:opacity-60 transition"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'שומר...' : 'שמור שינויים'}</span>
              </button>
            )}
          </div>
        </div>

        {statusMessage && (
          <div className="mt-4 px-4 py-2.5 rounded-xl bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-sm font-medium">
            {statusMessage}
          </div>
        )}

        {/* Keyword, Manager Phones & Shareable Link */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-800/80 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              מילת מפתח ייחודית לטננט (כניסת לקוחות)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={desiredKeyword}
                onChange={(e) => setDesiredKeyword(e.target.value)}
                placeholder="למשל: מדרש-לאה"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent text-sm font-semibold"
              />
              <button
                type="button"
                onClick={() => copyText(desiredKeyword, 'kw')}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                title="העתק מילת מפתח"
              >
                {copiedKw ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800/80 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              מספרי מנהל מורשים (לזיהוי אוטומטי של מצב ניהול)
            </label>
            <input
              type="text"
              value={managerPhonesInput}
              onChange={(e) => setManagerPhonesInput(e.target.value)}
              placeholder="0501234567, 052..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent text-sm"
              dir="ltr"
            />
          </div>

          <div className="bg-white dark:bg-slate-800/80 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              קישור מוכן לשיתוף עם לקוחות (WhatsApp Gateway)
            </label>
            {treeDoc?.waMeLink ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={treeDoc.waMeLink}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/50 text-xs text-slate-600 dark:text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyText(treeDoc.waMeLink, 'link')}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                  title="העתק קישור"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
                <a
                  href={treeDoc.waMeLink}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  title="פתח בוואטסאפ"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-2">לחץ על &quot;הרשם וייצר עצי שירות&quot; להפקת הקישור</p>
            )}
          </div>
        </div>
      </div>

      {/* 4 Trees Editor */}
      {treeDoc && (
        <div className="space-y-4">
          {/* Welcome message editor */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              הודעת פתיחה ללקוח בעת כניסה עם מילת המפתח
            </label>
            <textarea
              rows={2}
              value={treeDoc.welcomeMessage}
              onChange={(e) => setTreeDoc({ ...treeDoc, welcomeMessage: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>

          {/* Branch Tabs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {(Object.keys(SERVICE_TREE_CATEGORY_META) as ServiceTreeCategory[]).map((cat) => {
              const Icon = CATEGORY_ICONS[cat];
              const meta = SERVICE_TREE_CATEGORY_META[cat];
              const isActive = activeCategory === cat;
              const count = Object.values(treeDoc.nodes).filter((n) => n.category === cat).length;

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat);
                    setSelectedNodeId(`${cat}_root`);
                  }}
                  className={`flex items-center justify-between p-3 rounded-xl border text-right transition ${
                    isActive
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="font-semibold text-sm">{meta.label}</span>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Master-Detail: Nodes List + Selected Node Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Nodes List */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                  צמתי העץ ({SERVICE_TREE_CATEGORY_META[activeCategory].label})
                </h4>
                <button
                  type="button"
                  onClick={handleAddChildNode}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  הוסף צומת
                </button>
              </div>

              <div className="space-y-1.5">
                {categoryNodes.map((node) => {
                  const isSel = selectedNode?.id === node.id;
                  const isRoot = node.id.endsWith('_root');
                  return (
                    <div
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`cursor-pointer p-2.5 rounded-lg border flex items-center justify-between transition ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {isRoot ? `★ ${node.title}` : `↳ ${node.title}`}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          כפתור: {node.buttonText} • {node.semanticKeywords?.length || 0} ערכים סמנטיים
                        </div>
                      </div>
                      {!isRoot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNode(node.id);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="מחק צומת"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Selected Node Editor */}
            {selectedNode && (
              <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      כותרת הצומת
                    </label>
                    <input
                      type="text"
                      value={selectedNode.title}
                      onChange={(e) => updateSelectedNode({ title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      טקסט בכפתור וואטסאפ (עד 24 תווים)
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={selectedNode.buttonText}
                      onChange={(e) => updateSelectedNode({ buttonText: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    תשובת המערכת ללקוח
                  </label>
                  <textarea
                    rows={4}
                    value={selectedNode.replyText}
                    onChange={(e) => updateSelectedNode({ replyText: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                  />
                </div>

                {/* Links */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Link2 className="w-3.5 h-3.5" />
                      קישורים מצורפים (תשלום / הצגה / תמיכה)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedNode({
                          links: [
                            ...(selectedNode.links || []),
                            { label: 'קישור חדש', url: 'https://', type: 'showcase' },
                          ],
                        })
                      }
                      className="text-xs font-semibold text-emerald-600 hover:underline"
                    >
                      + הוסף קישור
                    </button>
                  </div>
                  {(selectedNode.links || []).map((lnk: ServiceTreeLink, idx: number) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={lnk.label}
                        onChange={(e) => {
                          const next = [...(selectedNode.links || [])];
                          next[idx] = { ...lnk, label: e.target.value };
                          updateSelectedNode({ links: next });
                        }}
                        placeholder="תיאור"
                        className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                      />
                      <input
                        type="text"
                        value={lnk.url}
                        dir="ltr"
                        onChange={(e) => {
                          const next = [...(selectedNode.links || [])];
                          next[idx] = { ...lnk, url: e.target.value };
                          updateSelectedNode({ links: next });
                        }}
                        placeholder="https://..."
                        className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                      />
                      <select
                        value={lnk.type}
                        onChange={(e) => {
                          const next = [...(selectedNode.links || [])];
                          next[idx] = { ...lnk, type: e.target.value as ServiceTreeLink['type'] };
                          updateSelectedNode({ links: next });
                        }}
                        className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                      >
                        <option value="showcase">הצגה</option>
                        <option value="payment">תשלום</option>
                        <option value="support">תמיכה</option>
                        <option value="other">אחר</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const next = (selectedNode.links || []).filter((_, i) => i !== idx);
                          updateSelectedNode({ links: next });
                        }}
                        className="col-span-1 p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Semantic Values */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3 border border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Tags className="w-4 h-4 text-emerald-600" />
                    <span>ערכים סמנטיים להצלבת שאלות בשרת</span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      מילות מפתח סמנטיות (מופרדות בפסיק)
                    </label>
                    <input
                      type="text"
                      value={(selectedNode.semanticKeywords || []).join(', ')}
                      onChange={(e) =>
                        updateSelectedNode({
                          semanticKeywords: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        כוונות משתמש (Intents)
                      </label>
                      <input
                        type="text"
                        value={(selectedNode.semanticIntents || []).join(', ')}
                        onChange={(e) =>
                          updateSelectedNode({
                            semanticIntents: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        מילים נרדפות (Synonyms)
                      </label>
                      <input
                        type="text"
                        value={(selectedNode.synonyms || []).join(', ')}
                        onChange={(e) =>
                          updateSelectedNode({
                            synonyms: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manager Gateway Info Footer */}
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>
          מספרי המנהל הרשומים למעלה מזוהים אוטומטית כשהם שולחים הודעה למספר המנג׳ר ומקבלים תפריט ניהול ונתונים עסקיים של הטננט.
        </span>
      </div>
    </div>
  );
};
