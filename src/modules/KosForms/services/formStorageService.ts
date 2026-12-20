import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  Firestore,
  increment,
} from 'firebase/firestore';
import { db } from '../../../services/firebase';
import { SmartFormDefinition } from '../types';
import { DEFAULT_FORMS_COLLECTION } from '../config/constants';

/**
 * Fetch all smart forms
 */
export async function getSmartForms(
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
): Promise<SmartFormDefinition[]> {
  const targetDb = customFirestore || db;
  if (!targetDb) return [];

  try {
    const collRef = collection(targetDb, collectionName);
    const q = query(collRef, orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);

    return snapshot.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as SmartFormDefinition[];
  } catch (error) {
    console.warn('Error fetching smart forms:', error);
    return [];
  }
}

/**
 * Real-time listener for smart forms
 */
export function subscribeSmartForms(
  onData: (forms: SmartFormDefinition[]) => void,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION,
  ownerId?: string
) {
  const targetDb = customFirestore || db;
  if (!targetDb) return () => {};

  const collRef = collection(targetDb, collectionName);
  const q = ownerId 
    ? query(collRef, where('ownerId', '==', ownerId)) 
    : query(collRef, orderBy('updatedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const forms = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as SmartFormDefinition[];
      onData(forms);
    },
    (err) => {
      console.warn('Smart forms subscription error:', err);
    }
  );
}

/**
 * Increment live form view counter immediately when a visitor opens the form.
 */
export async function recordSmartFormView(
  formId: string,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
): Promise<void> {
  const targetDb = customFirestore || db;
  if (!targetDb || !formId) return;
  try {
    await updateDoc(doc(targetDb, collectionName, formId), {
      viewsCount: increment(1),
      lastViewedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[recordSmartFormView] Skipped for ${formId}:`, err);
  }
}

/**
 * Fetch single form definition by ID
 */
export async function getSmartFormById(
  formId: string,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
): Promise<SmartFormDefinition | null> {
  const targetDb = customFirestore || db;
  if (!targetDb || !formId) return null;

  try {
    const docRef = doc(targetDb, collectionName, formId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      const data = docSnap.data() as any;
      if (!Array.isArray(data.steps) && Array.isArray(data.fields)) {
        const steps = data.fields.map((f: any, idx: number) => {
          const rawType = String(f?.type || 'text').toLowerCase();
          const fieldType =
            rawType === 'tel'
              ? 'phone'
              : rawType === 'select'
                ? 'single_choice'
                : rawType === 'checkbox'
                  ? 'multi_choice'
                  : rawType;
          const labelLower = String(f?.label || '').toLowerCase();
          const mappingKey =
            rawType === 'tel' || labelLower.includes('טלפון') || labelLower.includes('נייד')
              ? 'conta_phone'
              : rawType === 'email' || labelLower.includes('אימייל') || labelLower.includes('מייל')
                ? 'email'
                : labelLower.includes('שם')
                  ? 'conta_name'
                  : f?.name || `field_${idx + 1}`;
          return {
            id: String(f?.id || `step_${idx + 1}`),
            order: idx,
            title: String(f?.label || `שדה ${idx + 1}`),
            fieldType,
            iconName: rawType === 'tel' ? 'Phone' : rawType === 'email' ? 'Mail' : 'User',
            placeholder: String(f?.placeholder || f?.label || '').trim(),
            required: Boolean(f?.required),
            mappingKey,
            options: Array.isArray(f?.options)
              ? f.options.map((opt: any, oIdx: number) =>
                  typeof opt === 'string'
                    ? { id: `opt_${oIdx + 1}`, label: opt, value: opt }
                    : opt
                )
              : undefined,
          };
        });
        return {
          id: docSnap.id,
          title: data.title || 'טופס לידים',
          slug: data.slug || docSnap.id,
          description: data.description || '',
          tone: data.tone || 'innovative_tech',
          steps,
          theme: data.theme || {
            primaryColor: '#0f172a',
            accentColor: '#06b6d4',
            backgroundColor: '#020617',
            textColor: '#f8fafc',
            cardBackground: '#0f172a',
            borderRadius: 'xl',
            showProgressBar: true,
            showStepNumbers: true,
            luxuryBorder: true,
            buttonStyle: 'gradient',
            displayMode: 'standard_card',
          },
          completion: data.completion || {
            title: 'הפרטים נקלטו בהצלחה!',
            subtitle: data.autoReplyHe || 'תודה שפנית אלינו, נחזור אליך בהקדם.',
            iconName: 'CheckCircle2',
            showRedirectButton: false,
          },
          createdAt: data.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
          status: data.status === 'active' ? 'published' : data.status || 'published',
          isCrmSyncEnabled: data.isCrmSyncEnabled ?? true,
        } as SmartFormDefinition;
      }
      return { id: docSnap.id, ...data } as SmartFormDefinition;
    }
    return null;
  } catch (error) {
    console.error(`Error fetching form ${formId}:`, error);
    return null;
  }
}

/**
 * Remove undefined values recursively to avoid Firestore SDK crashes
 */
function cleanUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => (typeof item === 'object' && item !== null ? cleanUndefined(item) : item)) as any;
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
          cleaned[key] = cleanUndefined(value);
        } else {
          cleaned[key] = value;
        }
      }
    }
    return cleaned as T;
  }
  return obj;
}

/**
 * Save / Update a Smart Form definition
 */
export async function saveSmartForm(
  form: Partial<SmartFormDefinition>,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
): Promise<string> {
  const targetDb = customFirestore || db;
  if (!targetDb) throw new Error('Firestore is not initialized');

  const now = new Date().toISOString();
  const formId = form.id || `form_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;

  const dataToSave: SmartFormDefinition = {
    id: formId,
    title: form.title || 'טופס ללא שם',
    slug: form.slug || formId,
    description: form.description || '',
    category: form.category || 'כללי',
    tone: form.tone || 'executive_luxury',
    toneDescription: form.toneDescription || '',
    steps: form.steps || [],
    theme: form.theme || ({} as any),
    completion: form.completion || ({} as any),
    createdAt: form.createdAt || now,
    updatedAt: now,
    createdBy: form.createdBy || 'system',
    status: form.status || 'published',
    viewsCount: form.viewsCount || 0,
    startsCount: form.startsCount || 0,
    submissionsCount: form.submissionsCount || 0,
    isCrmSyncEnabled: form.isCrmSyncEnabled ?? true,
    crmDefaultTags: form.crmDefaultTags || ['טופס דיגיטלי'],
    crmDefaultCommunity: form.crmDefaultCommunity || '',
  };

  const cleanedData = cleanUndefined(dataToSave);
  const docRef = doc(targetDb, collectionName, formId);
  await setDoc(docRef, cleanedData, { merge: true });

  return formId;
}

/**
 * Delete a Smart Form
 */
export async function deleteSmartForm(
  formId: string,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
): Promise<void> {
  const targetDb = customFirestore || db;
  if (!targetDb || !formId) return;

  const docRef = doc(targetDb, collectionName, formId);
  await deleteDoc(docRef);
}

/**
 * Increment form view counter
 */
export async function trackFormView(
  formId: string,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
) {
  const targetDb = customFirestore || db;
  if (!targetDb || !formId) return;

  try {
    const docRef = doc(targetDb, collectionName, formId);
    await updateDoc(docRef, {
      viewsCount: increment(1),
    });
  } catch (e) {
    // Ignore tracking errors
  }
}

/**
 * Increment form start counter
 */
export async function trackFormStart(
  formId: string,
  customFirestore?: Firestore,
  collectionName: string = DEFAULT_FORMS_COLLECTION
) {
  const targetDb = customFirestore || db;
  if (!targetDb || !formId) return;

  try {
    const docRef = doc(targetDb, collectionName, formId);
    await updateDoc(docRef, {
      startsCount: increment(1),
    });
  } catch (e) {
    // Ignore tracking errors
  }
}
