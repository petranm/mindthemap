import React, { useRef, useState } from 'react';
import { X, FileImage, FileText, FileCode, FileJson, Upload } from 'lucide-react';
import type { MindMapProject } from '../types';
import {
  exportAsMarkdown,
  exportAsPdf,
  exportAsPng,
  exportAsSvg,
  exportProjectAsJson,
} from '../lib/exportImport';

interface ExportImportModalProps {
  project: MindMapProject;
  darkMode: boolean;
  canEdit: boolean;
  onImportFile: (file: File) => Promise<void>;
  onAuditExport: (format: string) => void;
  onClose: () => void;
}

export const ExportImportModal: React.FC<ExportImportModalProps> = ({
  project,
  darkMode,
  canEdit,
  onImportFile,
  onAuditExport,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runExport = async (format: string, fn: () => void | Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onAuditExport(format);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Exporteren mislukt.');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await onImportFile(file);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Importeren mislukt.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exporteren & Importeren
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-sm">
              Actief project: {project.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Mindmap exporteren naar apparaat
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => runExport('PDF', () => exportAsPdf(project))}
                className="min-h-[56px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left flex items-center gap-3 cursor-pointer"
              >
                <FileText className="w-5 h-5 text-red-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">PDF-document</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Diagram + klikbare links</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => runExport('PNG', () => exportAsPng(project, darkMode))}
                className="min-h-[56px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left flex items-center gap-3 cursor-pointer"
              >
                <FileImage className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">PNG-afbeelding</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Hoge resolutie (2x)</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => runExport('SVG', () => exportAsSvg(project, darkMode))}
                className="min-h-[56px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left flex items-center gap-3 cursor-pointer"
              >
                <FileCode className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">SVG-vector</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Haarscherp schaalbaar</div>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => runExport('JSON', () => exportProjectAsJson(project))}
                className="min-h-[56px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left flex items-center gap-3 cursor-pointer"
              >
                <FileJson className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">JSON-project</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Inclusief bijlagen & links</div>
                </div>
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => runExport('Markdown', () => exportAsMarkdown(project))}
              className="mt-3 w-full min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Structuuroverzicht exporteren als Markdown (.md)
            </button>
          </div>

          {canEdit && (
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                Bestand importeren naar lokale werkruimte
              </h3>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.md,.txt,application/json,text/markdown"
                onChange={handleImport}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Kies JSON-project, back-up of Markdown-bestand</span>
              </button>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Tip: losse afbeeldingen (PNG/JPG/WebP) en PDF-bestanden importeert u rechtstreeks in het rechterpaneel van elk knooppunt.
              </p>
            </div>
          )}

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>
      </div>
    </div>
  );
};
