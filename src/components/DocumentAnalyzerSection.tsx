import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  FileSpreadsheet,
  FileText,
  Presentation,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  AudienceLens,
  DocumentAnalysisResult,
  ExportSectionsConfig,
  QACitation,
  QAMessage,
} from '../types/summarizer';
import { KnowledgeGraph3D } from './KnowledgeGraph3D';
import { ExtractedTableView } from './ExtractedTableView';
import { CitationChatPanel } from './CitationChatPanel';
import { DownloadSummaryButton } from './DownloadCenter';

interface DocumentAnalyzerSectionProps {
  activeDoc: DocumentAnalysisResult;
  presets: DocumentAnalysisResult[];
  recentDocs: DocumentAnalysisResult[];
  exportSections: ExportSectionsConfig;
  onSelectDoc: (doc: DocumentAnalysisResult) => void;
  onUpdateDoc: (updated: DocumentAnalysisResult) => void;
  onUpdateExportSections: (next: ExportSectionsConfig) => void;
  onOpenPreviewModal: () => void;
  onDownloaded: (filename: string) => void;
}

const LENS_OPTIONS: Array<{ id: AudienceLens; label: string; hint: string }> = [
  { id: 'executive', label: 'Executive Bottom-Line', hint: 'Strategy & bottom-line exposure' },
  { id: 'legal', label: 'Legal & Red-Flag Audit', hint: 'Liability, renewal & indemnity' },
  { id: 'analyst', label: 'Data & Metrics Analyst', hint: 'KPIs, margins & cell variance' },
];

const SEVERITY_STYLE = {
  high: 'text-rose-300 border-rose-500/35 bg-rose-500/8',
  medium: 'text-amber-300 border-amber-500/35 bg-amber-500/8',
  low: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/8',
};

const SEVERITY_LABEL = {
  high: 'High Risk',
  medium: 'Medium Risk',
  low: 'Low Risk',
};

export const DocumentAnalyzerSection: React.FC<DocumentAnalyzerSectionProps> = ({
  activeDoc,
  presets,
  recentDocs,
  exportSections,
  onSelectDoc,
  onUpdateDoc,
  onUpdateExportSections,
  onOpenPreviewModal,
  onDownloaded,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const segmentRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSwitchingLens, setIsSwitchingLens] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [highlightedSegmentId, setHighlightedSegmentId] = useState<string | null>(null);

  const handleUploadFile = async (file: File) => {
    setErrorMsg(null);
    setSelectedTopic(null);
    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('lens', activeDoc.lens);

      const res = await fetch('/api/analyze/document', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to analyze document.');
      }
      onSelectDoc(data as DocumentAnalysisResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze file.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLensChange = async (nextLens: AudienceLens) => {
    if (nextLens === activeDoc.lens || isSwitchingLens || isAnalyzing) return;
    setErrorMsg(null);
    setSelectedTopic(null);

    // Check local cache first (used by presets & previously viewed lenses)
    const cached = activeDoc.lensCache?.[nextLens];
    if (cached) {
      onUpdateDoc({
        ...activeDoc,
        lens: nextLens,
        executiveSummary: cached.executiveSummary,
        keyTakeaways: cached.keyTakeaways,
        redFlags: cached.redFlags,
        knowledgeGraph: cached.knowledgeGraph,
      });
      return;
    }

    setIsSwitchingLens(true);
    try {
      const contextText =
        activeDoc.rawContextForChat ||
        activeDoc.sourceSegments.map((s) => `[${s.refLabel}] ${s.title}\n${s.content}`).join('\n\n');

      const res = await fetch('/api/analyze/lens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: activeDoc.fileName,
          lens: nextLens,
          contextText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to switch audience lens.');
      }

      onUpdateDoc({
        ...activeDoc,
        lens: nextLens,
        executiveSummary: data.executiveSummary,
        keyTakeaways: data.keyTakeaways,
        redFlags: data.redFlags,
        knowledgeGraph: data.knowledgeGraph,
        lensCache: {
          ...activeDoc.lensCache,
          [activeDoc.lens]: {
            executiveSummary: activeDoc.executiveSummary,
            keyTakeaways: activeDoc.keyTakeaways,
            redFlags: activeDoc.redFlags,
            knowledgeGraph: activeDoc.knowledgeGraph,
          },
          [nextLens]: data,
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lens switch failed.');
    } finally {
      setIsSwitchingLens(false);
    }
  };

  const jumpToCitation = (refText: string, refId?: string) => {
    const normalized = refText.toLowerCase().trim();
    const target =
      activeDoc.sourceSegments.find((s) => refId && s.id === refId) ||
      activeDoc.sourceSegments.find(
        (s) =>
          s.refLabel.toLowerCase() === normalized ||
          normalized.includes(s.refLabel.toLowerCase()) ||
          s.refLabel.toLowerCase().includes(normalized.split('!')[0])
      ) ||
      activeDoc.sourceSegments[0];

    if (!target) return;
    setHighlightedSegmentId(target.id);
    const el = segmentRefs.current[target.id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleAskQuestion = async (question: string) => {
    setErrorMsg(null);
    const userMsg: QAMessage = {
      id: `q-${Date.now()}`,
      role: 'user',
      content: question,
      citations: [],
      createdAt: new Date().toISOString(),
    };

    const updatedHistory = [...activeDoc.qaHistory, userMsg];
    onUpdateDoc({ ...activeDoc, qaHistory: updatedHistory });
    setIsAsking(true);

    try {
      const context =
        activeDoc.rawContextForChat ||
        [
          `Executive Summary: ${activeDoc.executiveSummary}`,
          ...activeDoc.sourceSegments.map((s) => `[${s.refLabel}] ${s.title}\n${s.content}`),
          ...activeDoc.extractedTables.map(
            (t) => `Table "${t.title}" (${t.sourceRef}): ${t.headers.join(' | ')}`
          ),
        ].join('\n\n');

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'document',
          question,
          context,
          history: updatedHistory,
          availableRefs: activeDoc.sourceSegments.map((s) => ({
            id: s.id,
            label: s.refLabel,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to answer question.');
      }

      const assistantMsg: QAMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        citations: Array.isArray(data.citations) ? data.citations : [],
        createdAt: new Date().toISOString(),
      };

      onUpdateDoc({
        ...activeDoc,
        qaHistory: [...updatedHistory, assistantMsg],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Q&A request failed.');
    } finally {
      setIsAsking(false);
    }
  };

  const filteredTakeaways = selectedTopic
    ? activeDoc.keyTakeaways.filter((t) =>
        t.topicTags.some((tag) => tag.toLowerCase() === selectedTopic.toLowerCase())
      )
    : activeDoc.keyTakeaways;

  const filteredRedFlags = selectedTopic
    ? activeDoc.redFlags.filter((r) =>
        r.topicTags.some((tag) => tag.toLowerCase() === selectedTopic.toLowerCase())
      )
    : activeDoc.redFlags;

  const busy = isAnalyzing || isSwitchingLens;

  return (
    <div className="space-y-6">
      {/* Intake & Sample Presets Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Drag-and-Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleUploadFile(dropped);
          }}
          className={`lg:col-span-5 rounded-2xl border border-dashed p-5 flex flex-col justify-between transition-colors ${
            isDragging
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-700/90 bg-slate-900/50 hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.pptx,.xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) handleUploadFile(chosen);
              e.target.value = '';
            }}
          />

          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/12 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Upload Document or Spreadsheet
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Drop a PDF, Word (.docx), PowerPoint (.pptx), or Excel (.xlsx / .csv) file to extract plain-English briefs, risk audits, and tables.
              </p>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400 font-mono">PDF · DOCX · PPTX · XLSX · CSV</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? 'Analyzing File...' : 'Select File'}
            </button>
          </div>
        </div>

        {/* Built-In Samples & Session History */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/90 bg-slate-900/45 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Built-In Enterprise Samples &amp; Recent Files
              </h3>
              <span className="text-xs text-slate-400">Instant live exploration</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {presets.map((preset) => {
                const isActive = activeDoc.id === preset.id;
                const Icon =
                  preset.fileType === 'xlsx'
                    ? FileSpreadsheet
                    : preset.fileType === 'pptx'
                      ? Presentation
                      : FileText;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelectedTopic(null);
                      setErrorMsg(null);
                      onSelectDoc(preset);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                      isActive
                        ? 'border-cyan-500/60 bg-cyan-500/10'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-cyan-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="font-mono text-[11px] text-slate-400 uppercase">
                        {preset.fileType}
                      </span>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {preset.fileName.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {preset.fileSizeLabel} · Sample
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {recentDocs.filter((d) => !d.isPreset).length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs text-slate-400 shrink-0">Session History:</span>
              {recentDocs
                .filter((d) => !d.isPreset)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedTopic(null);
                      onSelectDoc(item);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs border whitespace-nowrap shrink-0 transition-colors ${
                      activeDoc.id === item.id
                        ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {item.fileName}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="px-4 py-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Workspace Toolbar: File Header + Audience Lens Switcher + Download Center */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/55 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono uppercase text-cyan-300">{activeDoc.fileType}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{activeDoc.fileSizeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{activeDoc.sourceSegments.length} indexed source sections</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-100 truncate mt-0.5">
            {activeDoc.fileName}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Audience Lens Switcher */}
          <div
            role="group"
            aria-label="Audience Lens Switcher"
            className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-950/85 border border-slate-800 gap-1"
          >
            {LENS_OPTIONS.map((option) => {
              const active = activeDoc.lens === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleLensChange(option.id)}
                  title={option.hint}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <DownloadSummaryButton
            mode="document"
            docResult={activeDoc}
            sections={exportSections}
            onUpdateSections={onUpdateExportSections}
            onOpenPreviewModal={onOpenPreviewModal}
            onDownloaded={onDownloaded}
          />
        </div>
      </div>

      {/* Main Split: Executive Summary & 3D Knowledge Graph */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Summary + Takeaways + Red Flags */}
        <div className="xl:col-span-7 space-y-6">
          {/* Executive Summary */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/55 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-100">
                Plain-English Executive Summary
              </h3>
              {selectedTopic && (
                <button
                  type="button"
                  onClick={() => setSelectedTopic(null)}
                  className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Filtered: {selectedTopic}</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {busy ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="h-4 bg-slate-800 rounded w-full" />
                <div className="h-4 bg-slate-800 rounded w-11/12" />
                <div className="h-4 bg-slate-800 rounded w-4/5" />
              </div>
            ) : (
              <p className="text-sm text-slate-300 leading-relaxed">{activeDoc.executiveSummary}</p>
            )}

            {/* Key Takeaways */}
            <div className="pt-3 border-t border-slate-800/80 space-y-3">
              <h4 className="text-xs font-semibold text-slate-400">
                Key Takeaways ({filteredTakeaways.length})
              </h4>
              {busy ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-14 bg-slate-800/70 rounded-xl" />
                  <div className="h-14 bg-slate-800/70 rounded-xl" />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTakeaways.map((tk) => (
                    <div
                      key={tk.id}
                      className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-medium text-slate-100">{tk.title}</div>
                        <p className="text-xs text-slate-400 leading-relaxed">{tk.detail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToCitation(tk.citationRef)}
                        className="px-2 py-1 rounded-md bg-cyan-500/12 border border-cyan-500/35 text-cyan-300 hover:bg-cyan-500/20 font-mono text-[11px] tabular-nums flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <span>{tk.citationRef}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Red-Flag / Risk Callouts */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/55 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="text-base font-semibold text-slate-100">
                  Red-Flag &amp; Risk Callouts
                </h3>
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                {filteredRedFlags.length} flagged items
              </span>
            </div>

            {busy ? (
              <div className="h-24 rounded-xl bg-slate-800/60 animate-pulse" />
            ) : filteredRedFlags.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                No risk callouts match the selected 3D topic filter. Reset the graph filter to view all risks.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredRedFlags.map((rf) => (
                  <div
                    key={rf.id}
                    className="p-4 rounded-xl border border-slate-800 bg-slate-950/65 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                            SEVERITY_STYLE[rf.severity]
                          }`}
                        >
                          {SEVERITY_LABEL[rf.severity]}
                        </span>
                        <h4 className="text-sm font-semibold text-slate-100 truncate">
                          {rf.clauseTitle}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToCitation(rf.citationRef)}
                        className="font-mono text-[11px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span>{rf.citationRef}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{rf.summary}</p>
                    <p className="text-xs text-emerald-300/90 leading-relaxed">
                      Recommended Action: {rf.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Interactive 3D Three.js Knowledge Graph + Source Inspector */}
        <div className="xl:col-span-5 space-y-6 flex flex-col">
          <KnowledgeGraph3D
            graph={activeDoc.knowledgeGraph}
            selectedTopic={selectedTopic}
            onSelectTopic={setSelectedTopic}
            isAnalyzing={busy}
          />

          {/* Interactive Source Inspector (Jump-to-Page / Slide / Sheet Cell) */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/55 flex flex-col overflow-hidden flex-1 min-h-[260px]">
            <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Source Citation Inspector
                </h3>
              </div>
              <span className="text-xs text-slate-400">Pages · Slides · Cells</span>
            </div>

            <div className="p-3 space-y-2.5 max-h-[300px] overflow-y-auto">
              {activeDoc.sourceSegments.length === 0 ? (
                <p className="text-xs text-slate-400 p-2">
                  Indexed source excerpts will appear here once analyzed.
                </p>
              ) : (
                activeDoc.sourceSegments.map((seg) => {
                  const isHighlighted = highlightedSegmentId === seg.id;
                  return (
                    <div
                      key={seg.id}
                      ref={(el) => {
                        segmentRefs.current[seg.id] = el;
                      }}
                      className={`p-3 rounded-xl border transition-colors ${
                        isHighlighted
                          ? 'border-cyan-400/80 bg-cyan-500/12'
                          : 'border-slate-800/80 bg-slate-950/65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {seg.title}
                        </span>
                        <span className="font-mono text-[11px] text-cyan-300 shrink-0 tabular-nums">
                          {seg.refLabel}
                        </span>
                      </div>
                      <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                        {seg.content}
                      </pre>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Extracted Key Tables & Interactive Charts */}
      {activeDoc.extractedTables.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              Auto-Extracted Key Tables &amp; Metrics
            </h3>
            <span className="text-xs text-slate-400">
              Toggle chart view or copy CSV directly
            </span>
          </div>
          <div className="grid grid-cols-1 gap-5">
            {activeDoc.extractedTables.map((table) => (
              <ExtractedTableView
                key={table.id}
                table={table}
                onCitationClick={(ref) => jumpToCitation(ref)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Citation-Linked Q&A */}
      <CitationChatPanel
        mode="document"
        messages={activeDoc.qaHistory}
        isAsking={isAsking}
        suggestedQuestions={[
          'What are the biggest financial or contractual risks here?',
          'Summarize the exact payment terms and renewal deadlines.',
          'Which metrics or benchmarks require immediate follow-up?',
        ]}
        onAskQuestion={handleAskQuestion}
        onCitationClick={(cite: QACitation) => jumpToCitation(cite.label, cite.refId)}
      />
    </div>
  );
};
