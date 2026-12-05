import React, { useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  Plus,
  Trash2,
  Image as ImageIcon,
  FileText,
  Download,
  ChevronRight,
} from 'lucide-react';
import type { MindNode, NodeAttachment, NodeShape } from '../types';
import { sanitizeExternalUrl } from '../lib/mindmapLayout';
import { readAttachmentFile } from '../lib/exportImport';

interface NodeInspectorProps {
  node: MindNode | null;
  readOnly: boolean;
  onClose: () => void;
  onUpdateNode: (nodeId: string, patch: Partial<MindNode>) => void;
  onDeleteNode: (nodeId: string) => void;
}

const COLOR_SWATCHES = [
  '#2563EB',
  '#0D9488',
  '#4F46E5',
  '#D97706',
  '#E11D48',
  '#0284C7',
  '#16A34A',
  '#475569',
];

const SHAPES: Array<{ id: NodeShape; label: string }> = [
  { id: 'rounded', label: 'Afgerond' },
  { id: 'pill', label: 'Pil' },
  { id: 'rectangle', label: 'Rechthoek' },
];

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  node,
  readOnly,
  onClose,
  onUpdateNode,
  onDeleteNode,
}) => {
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<NodeAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!node) return null;

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    const safeUrl = sanitizeExternalUrl(linkUrl);
    if (!safeUrl) {
      setLinkError('Voer een geldige website-URL in (bijv. https://voorbeeld.nl).');
      return;
    }
    const cleanTitle = linkTitle.trim() || new URL(safeUrl).hostname;
    onUpdateNode(node.id, {
      links: [
        ...node.links,
        {
          id: `lnk_${Date.now()}`,
          title: cleanTitle,
          url: safeUrl,
        },
      ],
    });
    setLinkTitle('');
    setLinkUrl('');
  };

  const handleRemoveLink = (linkId: string) => {
    onUpdateNode(node.id, {
      links: node.links.filter((l) => l.id !== linkId),
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const added: NodeAttachment[] = [];
      for (let i = 0; i < files.length; i++) {
        added.push(await readAttachmentFile(files[i]));
      }
      onUpdateNode(node.id, {
        attachments: [...node.attachments, ...added],
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Bestand kon niet worden geïmporteerd.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = (attId: string) => {
    onUpdateNode(node.id, {
      attachments: node.attachments.filter((a) => a.id !== attId),
    });
  };

  return (
    <>
      <aside className="fixed inset-y-0 right-0 z-30 w-full max-w-sm lg:static lg:w-96 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-hidden shadow-xl lg:shadow-none">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Knooppunt bewerken
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Paneel sluiten"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Tekst
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={node.text}
              onChange={(e) => onUpdateNode(node.id, { text: e.target.value })}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Notities
            </label>
            <textarea
              rows={3}
              disabled={readOnly}
              value={node.notes}
              onChange={(e) => onUpdateNode(node.id, { notes: e.target.value })}
              placeholder="Schrijf toelichting of aandachtspunten…"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
            />
          </div>

          {/* Color & Shape */}
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Takkleur
              </span>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onUpdateNode(node.id, { color: hex })}
                    aria-label={`Kleur ${hex}`}
                    style={{ backgroundColor: hex }}
                    className={`w-9 h-9 rounded-full transition-transform cursor-pointer ${
                      node.color === hex
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-105'
                        : 'opacity-85 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Vorm
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onUpdateNode(node.id, { shape: s.id })}
                    className={`min-h-[38px] text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      node.shape === s.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Website Links */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Website-links ({node.links.length})
              </span>
            </div>

            {node.links.length > 0 && (
              <ul className="space-y-2 mb-3">
                {node.links.map((lnk) => (
                  <li
                    key={lnk.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <a
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 min-w-0 text-sm text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{lnk.title}</span>
                    </a>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLink(lnk.id)}
                        aria-label="Link verwijderen"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {!readOnly && (
              <form onSubmit={handleAddLink} className="space-y-2">
                <input
                  type="text"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="Linktitel (bijv. Documentatie)"
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://voorbeeld.nl"
                    className="flex-1 min-h-[40px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Toevoegen</span>
                  </button>
                </div>
                {linkError && <p className="text-xs text-red-600 dark:text-red-400">{linkError}</p>}
              </form>
            )}
          </div>

          {/* Attachments: Images & PDF */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Afbeeldingen & PDF-bestanden ({node.attachments.length})
              </span>
            </div>

            {node.attachments.length > 0 && (
              <div className="space-y-2.5 mb-3">
                {node.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-3"
                  >
                    {att.type === 'image' ? (
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        onClick={() => setPreviewAttachment(att)}
                        className="w-12 h-12 rounded-lg object-cover shrink-0 cursor-pointer border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment(att)}
                        className="w-12 h-12 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <FileText className="w-5 h-5" />
                      </button>
                    )}

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment(att)}
                        className="block w-full text-left text-xs font-medium text-slate-900 dark:text-slate-100 truncate hover:underline cursor-pointer"
                      >
                        {att.name}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {att.type === 'pdf' ? 'PDF' : 'Afbeelding'} · {(att.size / 1024).toFixed(0)} KB
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <a
                        href={att.dataUrl}
                        download={att.name}
                        title="Downloaden naar apparaat"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          aria-label="Bijlage verwijderen"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Afbeelding of PDF importeren</span>
                </button>
                {uploadError && <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{uploadError}</p>}
              </>
            )}
          </div>

          {!readOnly && node.parentId !== null && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onDeleteNode(node.id)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Knooppunt en subtakken verwijderen</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Attachment Preview Lightbox */}
      {previewAttachment && (
        <div
          onClick={() => setPreviewAttachment(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {previewAttachment.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewAttachment.dataUrl}
                  download={previewAttachment.name}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Opslaan</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              {previewAttachment.type === 'image' ? (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.name}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[72vh] rounded-lg object-contain"
                />
              ) : (
                <iframe
                  title={previewAttachment.name}
                  src={previewAttachment.dataUrl}
                  className="w-full h-[70vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
