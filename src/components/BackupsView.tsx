import React, { useRef, useState } from 'react';
import {
  HardDrive,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  FolderSync,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import type { BackupSettings, LocalBackupEntry, MindMapProject } from '../types';
import { exportAllProjectsBackup } from '../lib/exportImport';

interface BackupsViewProps {
  projects: MindMapProject[];
  backups: LocalBackupEntry[];
  settings: BackupSettings;
  canEdit: boolean;
  onUpdateSettings: (next: BackupSettings) => void;
  onTriggerManualBackup: () => Promise<void>;
  onRestoreBackup: (entry: LocalBackupEntry) => Promise<void>;
  onDeleteBackup: (backupId: string) => Promise<void>;
  onImportBackupFile: (file: File) => Promise<void>;
}

export const BackupsView: React.FC<BackupsViewProps> = ({
  projects,
  backups,
  settings,
  canEdit,
  onUpdateSettings,
  onTriggerManualBackup,
  onRestoreBackup,
  onDeleteBackup,
  onImportBackupFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const totalLocalBytes = projects.reduce(
    (sum, p) => sum + new Blob([JSON.stringify(p)]).size,
    0
  );

  const supportsFileSystemSave =
    typeof window !== 'undefined' && 'showSaveFilePicker' in window;

  const handleSaveDirectlyToDeviceFile = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bundle = {
        format: 'denkveld-backup-v1',
        exportedAt: new Date().toISOString(),
        projectCount: projects.length,
        projects,
      };
      const jsonText = JSON.stringify(bundle, null, 2);

      if (supportsFileSystemSave) {
        const picker = (window as unknown as {
          showSaveFilePicker: (opts: unknown) => Promise<{
            createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
          }>;
        }).showSaveFilePicker;

        const handle = await picker({
          suggestedName: `denkveld-lokale-opslag-${new Date().toISOString().slice(0, 10)}.json`,
          types: [
            {
              description: 'DenkVeld Back-upbestand (.json)',
              accept: { 'application/json': ['.json'] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(jsonText);
        await writable.close();
        setStatusMessage('Volledige back-up direct op uw apparaat opgeslagen.');
      } else {
        exportAllProjectsBackup(projects);
        setStatusMessage('Back-upbestand gedownload naar uw apparaat (Bestanden / Downloads).');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage('Kon bestand niet opslaan op het apparaat.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      await onImportBackupFile(file);
      setStatusMessage(`Bestand "${file.name}" succesvol geïmporteerd naar uw lokale opslag.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Importeren mislukt.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSnapshotNow = async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      await onTriggerManualBackup();
      setStatusMessage('Momentopname lokaal opgeslagen in uw apparaatkluis.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSnapshot = (entry: LocalBackupEntry) => {
    const blob = new Blob([JSON.stringify(entry.payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `denkveld-snapshot-${entry.createdAt.slice(0, 16).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6 sm:p-8 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Apparaatopslag & Automatische Back-up
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Uw mindmaps, afbeeldingen en PDF-bijlagen staan opgeslagen op uw eigen apparaat in IndexedDB en kunnen elk moment naar een bestand worden weggeschreven.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleSnapshotNow}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Clock className="w-4 h-4" />
              <span>Nu back-up maken</span>
            </button>
            <button
              type="button"
              onClick={handleSaveDirectlyToDeviceFile}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FolderSync className="w-4 h-4" />
              <span>Opslaan op apparaat (.json)</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
            {errorMessage}
          </div>
        )}

        {/* Summary & Settings Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Lokale Apparaatkluis
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  IndexedDB browseropslag op dit apparaat
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Lokale projecten</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {projects.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Gebruikte grootte</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {(totalLocalBytes / 1024).toFixed(1)} KB
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Opgeslagen momentopnamen</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {backups.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Laatste auto-back-up</dt>
                <dd className="mt-1 text-sm font-medium font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {settings.lastRunAt
                    ? new Date(settings.lastRunAt).toLocaleTimeString('nl-NL', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Nog niet'}
                </dd>
              </div>
            </dl>

            {canEdit && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.md,.txt,application/json,text/markdown"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Project of back-up importeren (.json / .md)</span>
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Instellingen automatische back-up
            </h2>

            <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Automatische back-up inschakelen
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Maakt op de achtergrond periodiek lokale momentopnamen van uw projecten.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoBackupEnabled}
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    autoBackupEnabled: !settings.autoBackupEnabled,
                  })
                }
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  settings.autoBackupEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {settings.autoBackupEnabled ? 'Ingeschakeld' : 'Uitgeschakeld'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Back-upinterval
                </label>
                <select
                  value={settings.intervalMinutes}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, intervalMinutes: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  <option value={2}>Elke 2 minuten</option>
                  <option value={5}>Elke 5 minuten</option>
                  <option value={15}>Elke 15 minuten</option>
                  <option value={30}>Elke 30 minuten</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Maximaal aantal momentopnamen
                </label>
                <select
                  value={settings.maxSnapshots}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, maxSnapshots: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  <option value={10}>Laatste 10 momentopnamen</option>
                  <option value={20}>Laatste 20 momentopnamen</option>
                  <option value={50}>Laatste 50 momentopnamen</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Snapshots Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Opgeslagen momentopnamen op dit apparaat
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {backups.length} versies
            </span>
          </div>

          {backups.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Er zijn nog geen momentopnamen opgeslagen. Klik op &ldquo;Nu back-up maken&rdquo; om direct een herstelpunt vast te leggen.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-5">Tijdstip</th>
                    <th className="py-3 px-5">Inhoud</th>
                    <th className="py-3 px-5">Type</th>
                    <th className="py-3 px-5 text-right">Knooppunten</th>
                    <th className="py-3 px-5 text-right">Grootte</th>
                    <th className="py-3 px-5 text-right">Acties</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {backups.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {new Date(b.createdAt).toLocaleString('nl-NL')}
                      </td>
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                        {b.projectTitle}
                      </td>
                      <td className="py-3 px-5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {b.kind === 'auto'
                          ? 'Automatisch'
                          : b.kind === 'pre-restore'
                            ? 'Voor herstel'
                            : 'Handmatig'}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {b.nodeCount}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {(b.sizeBytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onRestoreBackup(b)}
                              className="min-h-[38px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Herstellen</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadSnapshot(b)}
                            title="Downloaden"
                            className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBackup(b.id)}
                            title="Verwijderen"
                            className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
