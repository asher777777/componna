import React, { useRef, useState } from 'react';
import { CheckCircle2, FolderUp, Loader2, UploadCloud, X } from 'lucide-react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import {
  FolderUploadProgress,
  importWorkerFolderToCloud,
} from '../services/workerFolderUploadService';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerFolderUploaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (worker: WorkerBundleDTO) => void;
}

/**
 * 100% Fullscreen Zero-Code Worker Onboarding Modal:
 * Allows uploading an entire local worker folder (assets + JSON manifests) directly to
 * glowmanage Storage & Firestore so the dumb UI renders the new worker immediately.
 */
export const WorkerFolderUploaderModal: React.FC<WorkerFolderUploaderModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const { db } = useSystemConnection();
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [workerIdOverride, setWorkerIdOverride] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<FolderUploadProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importedWorker, setImportedWorker] = useState<WorkerBundleDTO | null>(null);

  if (!isOpen) return null;

  const handleSelectFolder = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    setSelectedFiles(list);
    setErrorMsg(null);
    setImportedWorker(null);
  };

  const handleStartImport = async () => {
    if (!db || selectedFiles.length === 0) return;
    setErrorMsg(null);
    try {
      const result = await importWorkerFolderToCloud({
        db,
        files: selectedFiles,
        workerIdOverride: workerIdOverride.trim() || undefined,
        onProgress: setProgress,
      });
      setImportedWorker(result);
      onImported(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'שגיאה בהעלאת תיקיית העובד.');
    }
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <div dir="rtl" className="fixed inset-0 z-50 bg-slate-950 text-slate-100 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-5 py-10 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
              <FolderUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white">השמת עובד דיגיטלי חדש מהתיקייה</h2>
              <p className="text-xs text-slate-400">
                בחר תיקיית עובד (קבצי JSON + תמונות WebP + אודיו + וידאו) — המערכת תעלה ותמפה הכול אוטומטית
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 space-y-5">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              מזהה עובד (אופציונלי, באנגלית — למשל itay_reception)
            </label>
            <input
              type="text"
              dir="ltr"
              value={workerIdOverride}
              onChange={(e) => setWorkerIdOverride(e.target.value)}
              placeholder="itay_reception"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-4 py-2.5 text-sm text-white font-mono"
            />
          </div>

          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported by Chromium/Edge/Firefox
            webkitdirectory=""
            onChange={handleSelectFolder}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="w-full rounded-2xl border-2 border-dashed border-slate-700 hover:border-emerald-400 bg-slate-950/60 p-8 flex flex-col items-center justify-center gap-2 transition"
          >
            <UploadCloud className="w-10 h-10 text-emerald-400" />
            <span className="text-sm font-bold text-white">
              {selectedFiles.length > 0
                ? `נבחרו ${selectedFiles.length} קבצים מתוך התיקייה`
                : 'לחץ לבחירת תיקיית עובד מהמחשב'}
            </span>
            <span className="text-xs text-slate-400">
              נתמך: worker.manifest.json, profile.json, client-ui-manifest.json, segments/*, WebP/JPG/WAV/MP4
            </span>
          </button>

          {progress && progress.phase !== 'done' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  <span>מעלה: {progress.currentFile}</span>
                </span>
                <span className="font-mono">{pct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {importedWorker && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center gap-3 text-sm text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                העובד <strong>{importedWorker.identity.nameHe}</strong> ({importedWorker.workerId}) הושם בהצלחה בענן וזמין מיד במצבת המשרד.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={selectedFiles.length === 0 || (progress !== null && progress.phase !== 'done')}
            onClick={handleStartImport}
            className="w-full rounded-2xl py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm transition disabled:opacity-50"
          >
            העלה נכסים והפעל עובד במערכת
          </button>
        </div>
      </div>
    </div>
  );
};
