import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileType,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DocumentAnalysisResult,
  ExportSectionsConfig,
  VideoAnalysisResult,
} from '../types/summarizer';
import { exportBriefFile, type ExportFormat } from '../utils/exportBrief';

interface DownloadSummaryButtonProps {
  mode: 'document' | 'video';
  docResult?: DocumentAnalysisResult | null;
  videoResult?: VideoAnalysisResult | null;
  sections: ExportSectionsConfig;
  onUpdateSections: (next: ExportSectionsConfig) => void;
  onOpenPreviewModal: () => void;
  onDownloaded: (filename: string) => void;
}

export const DownloadSummaryButton: React.FC<DownloadSummaryButtonProps> = ({
  mode,
  docResult,
  videoResult,
  sections,
  onUpdateSections,
  onOpenPreviewModal,
  onDownloaded,
}) => {
  const [open, setOpen] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const hasData = mode === 'document' ? !!docResult : !!videoResult;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleExport = async (format: ExportFormat) => {
    if (!hasData || exporting) return;
    setExporting(format);
    try {
      const filename = await exportBriefFile({
        format,
        mode,
        docResult,
        videoResult,
        sections,
      });
      onDownloaded(filename);
      setOpen(false);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div ref={menuRef} className="relative inline-flex items-center">
      {/* Split Button */}
      <button
        type="button"
        disabled={!hasData || exporting !== null}
        onClick={() => handleExport('docx')}
        className="px-3.5 py-2 rounded-l-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{exporting ? `Exporting .${exporting}...` : 'Download Summary'}</span>
      </button>
      <button
        type="button"
        disabled={!hasData}
        onClick={() => setOpen((v) => !v)}
        aria-label="Choose download format and export options"
        className="px-2 py-2 rounded-r-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-slate-950 border-l border-slate-950/20 flex items-center justify-center transition-colors shrink-0"
      >
        <ChevronDown className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-[#0D1424] border border-slate-700/90 shadow-2xl z-40 overflow-hidden">
          <div className="p-2 space-y-1">
            <button
              type="button"
              onClick={() => handleExport('docx')}
              className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/80 text-left flex items-center justify-between gap-2 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-100">Word Document (.docx)</div>
                  <div className="text-[11px] text-slate-400">Formatted sections &amp; native tables</div>
                </div>
              </div>
              <span className="font-mono text-[11px] text-cyan-300">.docx</span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/80 text-left flex items-center justify-between gap-2 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-100">Formatted PDF (.pdf)</div>
                  <div className="text-[11px] text-slate-400">Paginated executive report</div>
                </div>
              </div>
              <span className="font-mono text-[11px] text-emerald-300">.pdf</span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('txt')}
              className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/80 text-left flex items-center justify-between gap-2 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <FileType className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-100">Plain Text (.txt)</div>
                  <div className="text-[11px] text-slate-400">ASCII tables ready for email/notes</div>
                </div>
              </div>
              <span className="font-mono text-[11px] text-amber-300">.txt</span>
            </button>
          </div>

          <div className="border-t border-slate-800 p-2 space-y-1.5 bg-slate-950/40">
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className="w-full px-3 py-1.5 rounded-lg hover:bg-slate-800/70 text-xs font-medium text-slate-300 flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                <span>Customize Export Sections</span>
              </span>
              <span className="text-[11px] text-slate-400">{showCustomize ? 'Hide' : 'Edit'}</span>
            </button>

            {showCustomize && (
              <div className="px-3 py-2 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sections.includeSummary}
                    onChange={(e) =>
                      onUpdateSections({ ...sections, includeSummary: e.target.checked })
                    }
                    className="accent-cyan-500 rounded"
                  />
                  <span>Executive Summary</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sections.includeTables}
                    onChange={(e) =>
                      onUpdateSections({ ...sections, includeTables: e.target.checked })
                    }
                    className="accent-cyan-500 rounded"
                  />
                  <span>Key Tables &amp; Metrics</span>
                </label>
                {mode === 'document' ? (
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sections.includeRedFlags}
                      onChange={(e) =>
                        onUpdateSections({ ...sections, includeRedFlags: e.target.checked })
                      }
                      className="accent-cyan-500 rounded"
                    />
                    <span>Red-Flag &amp; Risk Callouts</span>
                  </label>
                ) : (
                  <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sections.includeActionItems}
                      onChange={(e) =>
                        onUpdateSections({ ...sections, includeActionItems: e.target.checked })
                      }
                      className="accent-cyan-500 rounded"
                    />
                    <span>Action Items &amp; Decisions</span>
                  </label>
                )}
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sections.includeQaLog}
                    onChange={(e) =>
                      onUpdateSections({ ...sections, includeQaLog: e.target.checked })
                    }
                    className="accent-cyan-500 rounded"
                  />
                  <span>Citation Q&amp;A Log</span>
                </label>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenPreviewModal();
              }}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Open Executive Brief Preview</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface ExecutiveBriefModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'document' | 'video';
  docResult?: DocumentAnalysisResult | null;
  videoResult?: VideoAnalysisResult | null;
  sections: ExportSectionsConfig;
  onUpdateSections: (next: ExportSectionsConfig) => void;
  onDownloaded: (filename: string) => void;
}

export const ExecutiveBriefModal: React.FC<ExecutiveBriefModalProps> = ({
  isOpen,
  onClose,
  mode,
  docResult,
  videoResult,
  sections,
  onUpdateSections,
  onDownloaded,
}) => {
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  if (!isOpen) return null;

  const isDoc = mode === 'document' && !!docResult;
  const title = isDoc ? docResult!.fileName : videoResult?.title || 'Executive Brief';
  const summaryText = isDoc ? docResult!.executiveSummary : videoResult?.executiveSummary ?? '';
  const tables = isDoc ? docResult!.extractedTables : videoResult?.extractedTables ?? [];
  const qaHistory = isDoc ? docResult!.qaHistory : videoResult?.qaHistory ?? [];

  const handleExport = async (format: ExportFormat) => {
    setExporting(format);
    try {
      const filename = await exportBriefFile({
        format,
        mode,
        docResult,
        videoResult,
        sections,
      });
      onDownloaded(filename);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[#0B1220] border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-cyan-400">Executive Brief Preview</p>
            <h2 className="text-lg font-semibold text-slate-100 truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Customize Export Sections Bar */}
        <div className="px-6 py-3 border-b border-slate-800/80 bg-slate-950/50 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-medium text-slate-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export Sections:</span>
            </span>
            <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={sections.includeSummary}
                onChange={(e) =>
                  onUpdateSections({ ...sections, includeSummary: e.target.checked })
                }
                className="accent-cyan-500"
              />
              <span>Executive Summary</span>
            </label>
            <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={sections.includeTables}
                onChange={(e) =>
                  onUpdateSections({ ...sections, includeTables: e.target.checked })
                }
                className="accent-cyan-500"
              />
              <span>Key Tables</span>
            </label>
            {isDoc ? (
              <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sections.includeRedFlags}
                  onChange={(e) =>
                    onUpdateSections({ ...sections, includeRedFlags: e.target.checked })
                  }
                  className="accent-cyan-500"
                />
                <span>Red Flags</span>
              </label>
            ) : (
              <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sections.includeActionItems}
                  onChange={(e) =>
                    onUpdateSections({ ...sections, includeActionItems: e.target.checked })
                  }
                  className="accent-cyan-500"
                />
                <span>Action Items</span>
              </label>
            )}
            <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={sections.includeQaLog}
                onChange={(e) =>
                  onUpdateSections({ ...sections, includeQaLog: e.target.checked })
                }
                className="accent-cyan-500"
              />
              <span>Q&amp;A Log</span>
            </label>
          </div>
        </div>

        {/* Scrollable Preview Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-300">
          {sections.includeSummary && (
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-slate-100">Executive Summary</h3>
              <p className="leading-relaxed text-slate-300">{summaryText}</p>
              {isDoc && docResult!.keyTakeaways.length > 0 && (
                <ul className="pt-2 space-y-2">
                  {docResult!.keyTakeaways.map((tk) => (
                    <li key={tk.id} className="text-xs text-slate-300">
                      <span className="font-semibold text-slate-100">{tk.title}</span>{' '}
                      <span className="font-mono text-cyan-300">[{tk.citationRef}]</span> — {tk.detail}
                    </li>
                  ))}
                </ul>
              )}
              {!isDoc && videoResult && videoResult.chapters.length > 0 && (
                <ul className="pt-2 space-y-1.5">
                  {videoResult.chapters.map((ch) => (
                    <li key={ch.id} className="text-xs text-slate-300">
                      <span className="font-mono text-cyan-300">[{ch.timestamp}]</span>{' '}
                      <span className="font-semibold text-slate-100">{ch.title}:</span> {ch.summary}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {isDoc && sections.includeRedFlags && docResult!.redFlags.length > 0 && (
            <section className="space-y-2 pt-4 border-t border-slate-800/80">
              <h3 className="text-base font-semibold text-slate-100">Red-Flag &amp; Risk Callouts</h3>
              <div className="space-y-2.5">
                {docResult!.redFlags.map((rf) => (
                  <div
                    key={rf.id}
                    className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{rf.clauseTitle}</span>
                      <span className="font-mono text-cyan-300">{rf.citationRef}</span>
                    </div>
                    <p className="text-slate-300">{rf.summary}</p>
                    <p className="text-emerald-300/90">Recommendation: {rf.recommendation}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!isDoc && sections.includeActionItems && videoResult && videoResult.actionItems.length > 0 && (
            <section className="space-y-2 pt-4 border-t border-slate-800/80">
              <h3 className="text-base font-semibold text-slate-100">Action Items &amp; Decisions</h3>
              <div className="space-y-2">
                {videoResult.actionItems.map((act) => (
                  <div key={act.id} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs">
                    <span className="font-mono text-cyan-300">[{act.timestamp}]</span>{' '}
                    <span className="font-semibold text-slate-100">{act.owner}:</span> {act.item}
                  </div>
                ))}
              </div>
            </section>
          )}

          {sections.includeTables && tables.length > 0 && (
            <section className="space-y-3 pt-4 border-t border-slate-800/80">
              <h3 className="text-base font-semibold text-slate-100">Extracted Key Tables</h3>
              {tables.map((tbl) => (
                <div key={tbl.id} className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/70 text-slate-300">
                      <tr>
                        {tbl.headers.map((h, i) => (
                          <th key={i} className="px-3 py-2 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {tbl.rows.map((r, rIdx) => (
                        <tr key={rIdx}>
                          {r.map((c, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 font-mono tabular-nums text-slate-200">
                              {String(c)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          )}

          {sections.includeQaLog && (
            <section className="space-y-2 pt-4 border-t border-slate-800/80">
              <h3 className="text-base font-semibold text-slate-100">Q&amp;A Log</h3>
              {qaHistory.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No questions asked yet in this workspace. Ask questions in the Q&amp;A panel to include them here.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {qaHistory.map((m) => (
                    <div key={m.id} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                      <span className="font-semibold text-cyan-300">
                        {m.role === 'user' ? 'Question: ' : 'Answer: '}
                      </span>
                      <span>{m.content}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Modal Footer Download Actions */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Client-side instant generation · Selected sections only
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('txt')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-400/60 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FileType className="w-3.5 h-3.5 text-amber-400" />
              <span>{exporting === 'txt' ? 'Generating...' : 'Download .txt'}</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('pdf')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400/60 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>{exporting === 'pdf' ? 'Generating...' : 'Download .pdf'}</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('docx')}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'docx' ? 'Generating...' : 'Download Word (.docx)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
