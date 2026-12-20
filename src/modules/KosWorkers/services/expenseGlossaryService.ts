import type { FirebaseApp } from 'firebase/app';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { FirebaseStorageMediaService } from '../../KosCloudStore/services/firebaseStorageMediaService';

export interface ExpenseGlossaryData {
  suppliers: string[];
  cardsLast4: string[];
  bankAccounts: string[];
  updatedAtIso: string;
}

function getStorageKey(tenantId: string): string {
  return `kosworkers_expense_glossary_${tenantId || '_master'}`;
}

function mergeUnique(existing: string[], incoming: string[], max = 20): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...incoming, ...existing]) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export async function loadExpenseGlossary(params: {
  db?: Firestore | null;
  tenantId: string;
}): Promise<ExpenseGlossaryData> {
  const { db, tenantId } = params;
  const fallback: ExpenseGlossaryData = {
    suppliers: [],
    cardsLast4: [],
    bankAccounts: [],
    updatedAtIso: new Date().toISOString(),
  };

  let localData: ExpenseGlossaryData | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(getStorageKey(tenantId));
      if (raw) localData = JSON.parse(raw) as ExpenseGlossaryData;
    } catch {}
  }

  let remoteData: ExpenseGlossaryData | null = null;
  if (db && tenantId && tenantId !== '_master') {
    try {
      const snap = await getDoc(doc(db, 'tenants', tenantId, 'settings', 'expense_glossary'));
      if (snap.exists()) {
        remoteData = snap.data() as ExpenseGlossaryData;
      }
    } catch {}
  }

  const merged: ExpenseGlossaryData = {
    suppliers: mergeUnique(localData?.suppliers || [], remoteData?.suppliers || []),
    cardsLast4: mergeUnique(localData?.cardsLast4 || [], remoteData?.cardsLast4 || []),
    bankAccounts: mergeUnique(localData?.bankAccounts || [], remoteData?.bankAccounts || []),
    updatedAtIso: remoteData?.updatedAtIso || localData?.updatedAtIso || fallback.updatedAtIso,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getStorageKey(tenantId), JSON.stringify(merged));
    } catch {}
  }

  return merged;
}

export async function saveExpenseGlossaryEntry(params: {
  db?: Firestore | null;
  tenantId: string;
  supplierName?: string;
  cardLast4?: string;
  bankAccountNumber?: string;
}): Promise<ExpenseGlossaryData> {
  const { db, tenantId, supplierName, cardLast4, bankAccountNumber } = params;
  const current = await loadExpenseGlossary({ db, tenantId });

  const updated: ExpenseGlossaryData = {
    suppliers: supplierName?.trim()
      ? mergeUnique(current.suppliers, [supplierName.trim()])
      : current.suppliers,
    cardsLast4: cardLast4?.trim()
      ? mergeUnique(current.cardsLast4, [cardLast4.trim()])
      : current.cardsLast4,
    bankAccounts: bankAccountNumber?.trim()
      ? mergeUnique(current.bankAccounts, [bankAccountNumber.trim()])
      : current.bankAccounts,
    updatedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getStorageKey(tenantId), JSON.stringify(updated));
    } catch {}
  }

  if (db && tenantId && tenantId !== '_master') {
    try {
      await setDoc(
        doc(db, 'tenants', tenantId, 'settings', 'expense_glossary'),
        updated,
        { merge: true }
      );
    } catch {}
  }

  return updated;
}

export async function uploadExpenseInvoiceToKosCloud(params: {
  firebaseApp: FirebaseApp | null | undefined;
  db?: Firestore | null;
  tenantId: string;
  file: File;
  supplierName?: string;
  expenseDate?: string;
}): Promise<{ fileUrl: string; fileName: string }> {
  const { firebaseApp, db, tenantId, file, supplierName, expenseDate } = params;
  const cleanSupplier = (supplierName || 'חשבונית_הוצאה').replace(/[\\/:*?"<>|]/g, '_').trim();
  const datePart = (expenseDate || new Date().toISOString().slice(0, 10)).replace(/[\\/:*?"<>|]/g, '-').trim();
  const ext = file.name.includes('.')
    ? file.name.split('.').pop()?.toLowerCase() || (file.type.includes('pdf') ? 'pdf' : 'jpg')
    : file.type.includes('pdf')
      ? 'pdf'
      : 'jpg';

  const fileName = `${cleanSupplier} - ${datePart}.${ext}`;

  if (db && tenantId) {
    try {
      await setDoc(
        doc(db, 'tenants', tenantId, 'media_folders', 'expenses'),
        {
          id: 'expenses',
          name: 'הוצאות',
          parentId: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch {}
  }

  if (!firebaseApp) {
    throw new Error('אין חיבור פעיל לאחסון KosCloud.');
  }

  const fileUrl = await FirebaseStorageMediaService.uploadFileToStorage(
    firebaseApp,
    file,
    fileName,
    undefined,
    {
      folderId: 'expenses',
      tags: ['kosworkers', 'expenses', cleanSupplier],
    },
    tenantId
  );

  return { fileUrl, fileName };
}
